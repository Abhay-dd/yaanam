'use strict';
const express = require('express');
const { renderHome } = require('../views/home');
const { renderDirectory, renderDestination } = require('../views/destinations');
const { renderPackage } = require('../views/package');
const fs = require('fs');
const path = require('path');
const { renderError, renderSetupNeeded, renderCredits, robotsTxt, sitemapXml, llmsTxt } = require('../views/misc');

const CREDITS_FILE = path.join(__dirname, '..', '..', 'scripts', 'seed-data', 'credits.json');
function loadCredits() { try { return JSON.parse(fs.readFileSync(CREDITS_FILE, 'utf8')); } catch { return {}; } }

function publicRouter({ config, content }) {
  const r = express.Router();

  async function context(req) {
    const editMode = Boolean(req.admin) && req.query.edit === '1';
    const drafts = Boolean(req.admin) && (req.query.preview === '1' || editMode);
    const data = await content.load({ drafts });
    if (!data) return null;
    return { ...data, drafts, editMode, siteUrl: config.siteUrl, isProd: config.isProd };
  }

  function sendHtml(res, html, ctx, status = 200) {
    res.status(status);
    res.set('Cache-Control', ctx && ctx.drafts ? 'private, no-store' : 'public, max-age=0, s-maxage=300, stale-while-revalidate=86400');
    if (!config.isProd) res.set('X-Robots-Tag', 'noindex');
    res.type('html').send(html);
  }

  // Wraps handlers: loads content, shows the setup page if the DB has not been seeded.
  const page = (fn) => async (req, res, next) => {
    try {
      const ctx = await context(req);
      if (!ctx) return res.status(503).set('Retry-After', '60').type('html').send(renderSetupNeeded());
      return await fn(req, res, ctx, next);
    } catch (err) {
      return next(err);
    }
  };

  r.get('/index.html', (req, res) => res.redirect(301, '/'));
  r.get('/', page((req, res, ctx) => sendHtml(res, renderHome(ctx), ctx)));

  r.get('/destinations', (req, res) => res.redirect(301, '/destinations.html'));
  r.get('/destinations.html', page((req, res, ctx) => sendHtml(res, renderDirectory(ctx), ctx)));

  r.get('/destinations/:slug.html', page((req, res, ctx, next) => {
    const d = ctx.destinations.find((x) => x.slug === req.params.slug);
    return d ? sendHtml(res, renderDestination(ctx, d), ctx) : next();
  }));
  // Extensionless URLs -> canonical .html (unknown *.html slugs fall through to the 404 page).
  const toHtml = (prefix) => (req, res, next) => (/\.html$/i.test(req.params.slug) || !/^[a-z0-9-]+$/i.test(req.params.slug)
    ? next()
    : res.redirect(301, `${prefix}/${req.params.slug.toLowerCase()}.html`));
  r.get('/destinations/:slug', toHtml('/destinations'));

  r.get('/packages/:slug.html', page((req, res, ctx, next) => {
    const p = ctx.packages.find((x) => x.slug === req.params.slug);
    return p ? sendHtml(res, renderPackage(ctx, p), ctx) : next();
  }));
  r.get('/packages/:slug', toHtml('/packages'));

  r.get('/credits.html', page((req, res, ctx) => sendHtml(res, renderCredits(ctx, loadCredits()), ctx)));

  r.get('/robots.txt', (req, res) => {
    res.set('Cache-Control', 'public, max-age=3600').type('text/plain').send(robotsTxt(config));
  });

  r.get('/sitemap.xml', page((req, res, ctx) => {
    res.set('Cache-Control', 'public, max-age=3600').type('application/xml').send(sitemapXml(ctx));
  }));

  r.get('/llms.txt', page((req, res, ctx) => {
    res.set('Cache-Control', 'public, max-age=3600').type('text/plain; charset=utf-8').send(llmsTxt(ctx));
  }));

  // 404 for anything else, rendered in the site's own design.
  r.use(page((req, res, ctx) => sendHtml(res, renderError(ctx, { status: 404 }), ctx, 404)));

  return r;
}

module.exports = { publicRouter };
