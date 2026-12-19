'use strict';
/**
 * Single source of configuration. Every credential is read from `.env`
 * (or the host's environment variables) and validated here, once.
 * Nothing else in the app reads process.env directly.
 */
const path = require('path');

require('dotenv').config({ path: path.join(__dirname, '..', '..', '.env') });

class EnvError extends Error {
  constructor(problems) {
    super('Invalid configuration:\n  - ' + problems.join('\n  - ') + '\n\nCopy .env.example to .env and fill in your own values (see README.md).');
    this.name = 'EnvError';
    this.problems = problems;
  }
}

const PLACEHOLDER = /^(your[_-]|replace[_-]?me|changeme|change[_-]me|xxx|<)|<password>|<username>|<cluster>/i;

/**
 * @param {object} [options]
 * @param {string[]} [options.require] which groups must be valid: 'mongo', 'cloudinary', 'admin'
 * @param {NodeJS.ProcessEnv} [options.env]
 */
function loadConfig({ require: groups = ['mongo', 'cloudinary', 'admin'], env = process.env } = {}) {
  const problems = [];
  const get = (k) => String(env[k] ?? '').trim();
  const need = (k, label = k) => {
    const v = get(k);
    if (!v) problems.push(`${label} is missing`);
    else if (PLACEHOLDER.test(v)) problems.push(`${label} still contains a placeholder value`);
    return v;
  };

  const nodeEnv = get('NODE_ENV') || 'development';
  const isProd = nodeEnv === 'production';

  const port = Number(get('PORT') || 3000);
  if (!Number.isInteger(port) || port < 1 || port > 65535) problems.push('PORT must be a whole number between 1 and 65535');

  let siteUrl = get('SITE_URL') || `http://localhost:${port}`;
  try {
    const u = new URL(siteUrl);
    if (!/^https?:$/.test(u.protocol)) throw new Error();
    siteUrl = (u.origin + u.pathname).replace(/\/+$/, '');
  } catch {
    problems.push('SITE_URL must be a full URL, e.g. https://www.yaanamroutes.com');
  }
  if (isProd && !get('SITE_URL')) problems.push('SITE_URL is required when NODE_ENV=production (used for canonical URLs, sitemap and schema)');

  const config = {
    nodeEnv,
    isProd,
    port,
    siteUrl,
    trustProxy: get('TRUST_PROXY') === 'true' || isProd,
    mongo: null,
    cloudinary: null,
    admin: null,
  };

  if (groups.includes('mongo')) {
    const uri = need('MONGODB_URI');
    if (uri && !/^mongodb(\+srv)?:\/\//.test(uri)) problems.push('MONGODB_URI must start with mongodb+srv:// (Atlas) or mongodb://');
    config.mongo = { uri, dbName: get('MONGODB_DB_NAME') || 'yaanam_routes' };
  }

  if (groups.includes('cloudinary')) {
    const cloudName = need('CLOUDINARY_CLOUD_NAME');
    const apiKey = need('CLOUDINARY_API_KEY');
    const apiSecret = need('CLOUDINARY_API_SECRET');
    if (cloudName && !/^[a-z0-9_-]+$/i.test(cloudName)) problems.push('CLOUDINARY_CLOUD_NAME should be the short cloud name (letters, numbers, - or _), not a URL');
    if (apiKey && !/^\d+$/.test(apiKey)) problems.push('CLOUDINARY_API_KEY should be the numeric API key from the Cloudinary console');
    const folder = (get('CLOUDINARY_FOLDER') || 'yaanam-routes').replace(/^\/+|\/+$/g, '');
    if (!/^[a-z0-9_\-/]+$/i.test(folder)) problems.push('CLOUDINARY_FOLDER may only contain letters, numbers, -, _ and /');
    config.cloudinary = { cloudName, apiKey, apiSecret, folder };
  }

  if (groups.includes('admin')) {
    const email = need('ADMIN_EMAIL').toLowerCase();
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) problems.push('ADMIN_EMAIL must be a valid email address');
    const passwordHash = need('ADMIN_PASSWORD_HASH');
    if (passwordHash && !/^scrypt\$[A-Za-z0-9_-]+\$[A-Za-z0-9_-]+$/.test(passwordHash)) {
      problems.push('ADMIN_PASSWORD_HASH must be generated with `npm run hash-password` (format scrypt$...$...)');
    }
    const sessionSecret = need('SESSION_SECRET');
    if (sessionSecret && sessionSecret.length < 32) problems.push('SESSION_SECRET must be at least 32 characters (see .env.example for a generator command)');
    const hours = Number(get('ADMIN_SESSION_HOURS') || 12);
    config.admin = { email, passwordHash, sessionSecret, sessionHours: Number.isFinite(hours) && hours > 0 ? Math.min(hours, 168) : 12 };
  }

  if (problems.length) throw new EnvError(problems);
  return Object.freeze(config);
}

module.exports = { loadConfig, EnvError };
