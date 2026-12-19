'use strict';
/**
 * Public enquiry endpoint: POST /api/enquiries (JSON or form-encoded).
 * Saves to the admin inbox. Protected by: same-origin check, honeypot field,
 * per-IP rate limit (6 per 10 minutes) and strict length limits.
 */
const express = require('express');
const auth = require('../lib/auth');

const FIELDS = { name: 120, phone: 40, email: 160, destination: 80, dates: 120, travellers: 20, style: 80, message: 3000, page: 300 };

function clean(body) {
  const out = {};
  for (const [k, max] of Object.entries(FIELDS)) {
    const v = body && body[k];
    out[k] = typeof v === 'string' || typeof v === 'number' ? String(v).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').trim().slice(0, max) : '';
  }
  return out;
}

function validate(e) {
  const fields = {};
  if (!e.name) fields.name = 'Please enter your name.';
  if (!e.phone || e.phone.replace(/\D/g, '').length < 7) fields.phone = 'Please enter a phone or WhatsApp number we can reach you on.';
  if (e.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e.email)) fields.email = 'Please check your email address.';
  if (e.travellers && !/^\d{1,3}$/.test(e.travellers)) fields.travellers = 'Please enter a number.';
  return fields;
}

function enquiryRouter({ config, store, log = console }) {
  const r = express.Router();
  const limiter = auth.createLimiter({ max: 6, windowMs: 10 * 60 * 1000 });
  const expectedHost = (() => { try { return new URL(config.siteUrl).host; } catch { return null; } })();

  r.post('/', express.json({ limit: '20kb' }), express.urlencoded({ extended: false, limit: '20kb' }), async (req, res) => {
    res.set('Cache-Control', 'no-store');
    // Same-origin: browsers always send Origin on cross-site POSTs.
    const origin = req.get('Origin');
    if (origin) {
      let host = null;
      try { host = new URL(origin).host; } catch { /* invalid */ }
      if (!host || (host !== req.get('Host') && host !== expectedHost)) return res.status(403).json({ error: 'Please submit the form from the website.' });
    }
    if (!store) return res.status(503).json({ error: 'Online enquiries are not available right now. Please use WhatsApp.', fallback: 'whatsapp' });
    const gate = limiter.check(req.ip);
    if (!gate.ok) { res.set('Retry-After', String(gate.retryAfter)); return res.status(429).json({ error: 'You have sent several enquiries already. Please wait a few minutes, or message us on WhatsApp.' }); }
    // Honeypot: bots fill every field. Pretend success so they don't retry.
    if (req.body && req.body.website) return res.status(201).json({ ok: true });
    const e = clean(req.body);
    const fields = validate(e);
    if (Object.keys(fields).length) return res.status(400).json({ error: 'Please check the highlighted fields.', fields });
    try {
      await store.create({ ...e, ip: req.ip });
      return res.status(201).json({ ok: true });
    } catch (err) {
      log.error('[enquiries]', err);
      return res.status(500).json({ error: 'We could not save your enquiry. Please try WhatsApp instead.', fallback: 'whatsapp' });
    }
  });
  return r;
}

/** MongoDB-backed store (used by server/index.js). */
function mongoEnquiryStore() {
  const { Enquiry } = require('../models');
  return { create: (doc) => Enquiry.create(doc) };
}

module.exports = { enquiryRouter, mongoEnquiryStore, validate, clean };
