'use strict';
const path = require('path');
const express = require('express');
const helmet = require('helmet');
const compression = require('compression');
const auth = require('./lib/auth');
const { publicRouter } = require('./routes/public');
const { adminRouter } = require('./routes/admin');
const { enquiryRouter } = require('./routes/enquiries');
const { dbStatus } = require('./config/db');

const PUBLIC_DIR = path.join(__dirname, '..', 'public');

/**
 * @param {object} deps
 * @param {object} deps.config  from loadConfig()
 * @param {object} deps.content content provider (mongoContentProvider() or staticContentProvider())
 * @param {object} [deps.enquiries] enquiry store with create(doc); without it the form falls back to WhatsApp
 */
function createApp({ config, content, enquiries = null, log = console }) {
  const app = express();
  app.disable('x-powered-by');
  if (config.trustProxy) app.set('trust proxy', 1);

  app.use(helmet({
    contentSecurityPolicy: {
      useDefaults: true,
      directives: {
        'default-src': ["'self'"],
        'img-src': ["'self'", 'data:', 'blob:', 'https://res.cloudinary.com'],
        'script-src': ["'self'"],
        'style-src': ["'self'", "'unsafe-inline'"],
        'connect-src': ["'self'"],
        'frame-ancestors': ["'self'"],
        'form-action': ["'self'", 'https://wa.me'],
        'upgrade-insecure-requests': config.isProd ? [] : null,
      },
    },
    crossOriginEmbedderPolicy: false,
    strictTransportSecurity: config.isProd ? undefined : false,
  }));
  app.use(compression());

  // Identify a signed-in admin (used for the admin API and ?preview=1 draft previews).
  app.use((req, res, next) => {
    if (config.admin) {
      const token = auth.parseCookies(req.headers.cookie)[auth.COOKIE];
      req.admin = token ? auth.unsign(token, config.admin.sessionSecret) : null;
    }
    next();
  });

  app.get('/healthz', (req, res) => res.set('Cache-Control', 'no-store').json({ ok: dbStatus() === 'connected', database: dbStatus() }));

  app.use('/api/enquiries', enquiryRouter({ config, store: enquiries, log }));
  if (config.admin) app.use('/api/admin', adminRouter({ config, content, log }));
  else {
    // Preview mode: explain instead of a bare 404 on the admin sign-in screen.
    app.use('/api/admin', (req, res) => res.status(503).set('Cache-Control', 'no-store').json({
      error: 'The admin panel is off in preview mode. Stop the preview (Ctrl+C) and run “npm start” instead (it needs MongoDB Atlas and the admin settings in .env).',
    }));
  }

  app.use('/admin', (req, res, next) => { res.set('X-Robots-Tag', 'noindex, nofollow'); res.set('Cache-Control', 'no-cache'); next(); });
  app.use(express.static(PUBLIC_DIR, {
    index: ['index.html'],
    redirect: true,
    setHeaders(res, file) {
      if (file.includes(`${path.sep}images${path.sep}`)) res.set('Cache-Control', 'public, max-age=2592000');
      else if (!file.includes(`${path.sep}admin${path.sep}`)) res.set('Cache-Control', 'public, max-age=3600, stale-while-revalidate=86400');
    },
  }));

  app.use(publicRouter({ config, content }));

  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    log.error('[server]', err);
    if (res.headersSent) return;
    res.status(500).type('html').send('<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Error | Yaanam Routes</title><link rel="stylesheet" href="/style.css"></head><body><main><section class="section"><div class="container"><div class="custom"><h2>Something went wrong.</h2><p>Please try again in a moment.</p><a class="btn btn-primary" href="/">Back to home</a></div></div></section></main></body></html>');
  });

  return app;
}

module.exports = { createApp };
