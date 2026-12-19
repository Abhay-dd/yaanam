'use strict';
/**
 * Vercel entry point. Vercel runs this as a serverless function (see vercel.json); files in
 * public/ are served directly by Vercel's CDN. Locally, keep using `npm start` (server/index.js).
 * Set the same variables as .env in Vercel → Project → Settings → Environment Variables.
 */
const { loadConfig, EnvError } = require('../server/config/env');
const { connectDb } = require('../server/config/db');
const { configureCloudinary } = require('../server/config/cloudinary');
const { mongoContentProvider } = require('../server/services/content');
const { createApp } = require('../server/app');
const { mongoEnquiryStore } = require('../server/routes/enquiries');

let ready; // reused while the function instance stays warm

function init() {
  if (!ready) {
    ready = (async () => {
      const config = loadConfig();
      configureCloudinary(config.cloudinary);
      await connectDb(config.mongo);
      return createApp({ config, content: mongoContentProvider(), enquiries: mongoEnquiryStore() });
    })().catch((err) => { ready = null; throw err; });
  }
  return ready;
}

module.exports = async (req, res) => {
  try {
    const app = await init();
    return app(req, res);
  } catch (err) {
    const msg = err instanceof EnvError ? err.message : err.message || String(err);
    console.error('[startup] ' + msg);
    res.statusCode = 503;
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.end('The website could not start. The site owner can see the reason in Vercel → Deployments → Logs.\n\n'
      + (err instanceof EnvError ? 'Missing or invalid settings: add the environment variables from .env.example in Vercel → Settings → Environment Variables, then redeploy.' : ''));
  }
};
