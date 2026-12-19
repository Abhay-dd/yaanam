'use strict';
/**
 * Admin JSON API, mounted at /api/admin. Every route except login requires a valid
 * session cookie; every state-changing request also requires the X-Requested-With
 * header (blocks cross-site form posts / CSRF together with SameSite=Strict cookies).
 */
const express = require('express');
const multer = require('multer');
const path = require('path');
const { SiteSettings, Destination, Package, Media, Enquiry, ENQUIRY_STATUS } = require('../models');
const refs = require('../lib/refs');
const auth = require('../lib/auth');
const images = require('../lib/images');
const { dbStatus } = require('../config/db');
const cloud = require('../config/cloudinary');

const UPLOAD_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/avif', 'image/gif']);
const SETTINGS_FIELDS = ['settings', 'contact', 'business', 'seo', 'appearance', 'navigation', 'footer', 'homepage'];
const STRIP = ['_id', '__v', 'createdAt', 'updatedAt', 'key'];

const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const clean = (body) => { const o = { ...(body || {}) }; STRIP.forEach((k) => delete o[k]); return o; };
const httpError = (status, message, extra) => Object.assign(new Error(message), { status, expose: true, ...extra });

function adminRouter({ config, content, log = console }) {
  const r = express.Router();
  const secure = config.isProd;
  const limiter = auth.createLimiter();
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 15 * 1024 * 1024, files: 20 },
    fileFilter: (req, file, cb) => (UPLOAD_TYPES.has(file.mimetype) ? cb(null, true) : cb(httpError(415, `${file.originalname}: only JPEG, PNG, WebP, AVIF or GIF images can be uploaded`))),
  });

  r.use(express.json({ limit: '2mb' }));
  r.use((req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });

  // ---- Session -------------------------------------------------------------
  r.post('/login', wrap(async (req, res) => {
    const gate = limiter.check(req.ip);
    if (!gate.ok) { res.set('Retry-After', String(gate.retryAfter)); throw httpError(429, 'Too many login attempts. Please wait a few minutes and try again.'); }
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');
    const okEmail = auth.safeEqual(email, config.admin.email);
    const okPassword = auth.verifyPassword(password, config.admin.passwordHash); // always computed: constant-ish time
    if (!okEmail || !okPassword) throw httpError(401, 'Incorrect email or password.');
    limiter.reset(req.ip);
    const maxAge = config.admin.sessionHours * 3600;
    const token = auth.sign({ sub: config.admin.email, exp: Date.now() + maxAge * 1000 }, config.admin.sessionSecret);
    res.set('Set-Cookie', auth.sessionCookie(token, { maxAgeSeconds: maxAge, secure }));
    res.json({ ok: true });
  }));

  r.post('/logout', (req, res) => { res.set('Set-Cookie', auth.clearCookie(secure)); res.json({ ok: true }); });

  r.use((req, res, next) => {
    if (!req.admin) return next(httpError(401, 'Please sign in.'));
    if (req.method !== 'GET' && req.get('X-Requested-With') !== 'yaanam-admin') return next(httpError(403, 'Missing request header.'));
    return next();
  });

  // Any successful write refreshes the public site cache.
  r.use((req, res, next) => {
    if (req.method !== 'GET') res.on('finish', () => { if (res.statusCode < 400) content.invalidate(); });
    next();
  });

  r.get('/me', (req, res) => res.json({ email: req.admin.sub, cloudName: images.getCloudName(), siteUrl: config.siteUrl, folder: cloud.getFolder() }));

  // ---- Dashboard status ----------------------------------------------------
  let cloudCheck = { at: 0, value: null };
  r.get('/status', wrap(async (req, res) => {
    if (Date.now() - cloudCheck.at > 60000) {
      let value;
      try {
        await cloud.verifyCloudinary();
        value = { ok: true };
        try {
          const u = await cloud.cloudinary.api.usage();
          value.usage = { plan: u.plan, storageBytes: u.storage?.usage, bandwidthBytes: u.bandwidth?.usage, creditsUsedPercent: u.credits?.used_percent };
        } catch { /* usage is optional */ }
      } catch (e) { value = { ok: false, error: e.message }; }
      cloudCheck = { at: Date.now(), value };
    }
    const [destinations, packages, media, drafts, newEnquiries] = await Promise.all([
      Destination.countDocuments(), Package.countDocuments(), Media.countDocuments(),
      Promise.all([Destination.countDocuments({ published: false }), Package.countDocuments({ published: false })]),
      Enquiry.countDocuments({ status: 'new' }),
    ]);
    const local = await countLocalImages();
    res.json({ database: { status: dbStatus() }, cloudinary: cloudCheck.value, counts: { destinations, packages, media, drafts: drafts[0] + drafts[1], localImages: local, newEnquiries } });
  }));

  async function countLocalImages() {
    const [site, ds, ps] = await Promise.all([SiteSettings.findOne({ key: 'site' }).lean(), Destination.find().lean(), Package.find().lean()]);
    let n = 0;
    JSON.stringify([site, ds, ps], (k, v) => { if (typeof v === 'string' && images.kind(v) === 'local' && /\.(jpe?g|png|webp|avif|gif)$/i.test(v)) n++; return v; });
    return n;
  }

  // ---- Site settings (singleton) ------------------------------------------
  r.get('/settings', wrap(async (req, res) => {
    res.json(await SiteSettings.findOne({ key: 'site' }).lean() || {});
  }));

  r.put('/settings', wrap(async (req, res) => {
    const body = clean(req.body);
    const $set = {};
    for (const k of SETTINGS_FIELDS) if (body[k] !== undefined) $set[k] = body[k];
    const doc = await SiteSettings.findOneAndUpdate({ key: 'site' }, { $set }, { returnDocument: 'after', upsert: true, runValidators: true, setDefaultsOnInsert: true }).lean();
    res.json(doc);
  }));

  // ---- Destinations & packages (shared CRUD) ------------------------------
  function crud(Model, name, { listFields, onSlugChange, beforeDelete }) {
    const base = `/${name}`;
    r.get(base, wrap(async (req, res) => {
      res.json(await Model.find({}, listFields).sort({ order: 1, name: 1 }).lean());
    }));
    r.get(`${base}/:id`, wrap(async (req, res) => {
      const doc = await Model.findById(req.params.id).lean();
      if (!doc) throw httpError(404, 'Not found.');
      res.json(doc);
    }));
    r.post(base, wrap(async (req, res) => {
      const body = clean(req.body);
      if (body.order === undefined) body.order = (await Model.countDocuments());
      const doc = await Model.create(body);
      res.status(201).json(doc.toObject());
    }));
    r.put(`${base}/:id`, wrap(async (req, res) => {
      const doc = await Model.findById(req.params.id);
      if (!doc) throw httpError(404, 'Not found.');
      const oldSlug = doc.slug;
      doc.set(clean(req.body));
      await doc.save();
      if (onSlugChange && oldSlug !== doc.slug) await onSlugChange(oldSlug, doc.slug);
      res.json(doc.toObject());
    }));
    r.delete(`${base}/:id`, wrap(async (req, res) => {
      const doc = await Model.findById(req.params.id);
      if (!doc) throw httpError(404, 'Not found.');
      if (beforeDelete) await beforeDelete(doc, req);
      await doc.deleteOne();
      res.json({ ok: true });
    }));
    r.post(`${base}/reorder`, wrap(async (req, res) => {
      const ids = Array.isArray(req.body?.ids) ? req.body.ids : [];
      await Model.bulkWrite(ids.map((id, i) => ({ updateOne: { filter: { _id: id }, update: { $set: { order: i } } } })));
      res.json({ ok: true });
    }));
  }

  crud(Destination, 'destinations', {
    listFields: { name: 1, slug: 1, region: 1, published: 1, order: 1, card: 1, identity: 1, updatedAt: 1 },
    onSlugChange: (from, to) => Package.updateMany({ destinationSlug: from }, { $set: { destinationSlug: to } }),
    beforeDelete: async (doc) => {
      const n = await Package.countDocuments({ destinationSlug: doc.slug });
      if (n) throw httpError(409, `${doc.name} still has ${n} package(s). Move or delete them first.`);
    },
  });

  crud(Package, 'packages', {
    listFields: { name: 1, slug: 1, destinationSlug: 1, duration: 1, published: 1, order: 1, image: 1, updatedAt: 1 },
    onSlugChange: (from, to) => SiteSettings.updateOne({ key: 'site' }, { $set: { 'homepage.featuredJourneys.packageSlugs.$[s]': to } }, { arrayFilters: [{ s: from }] }),
    beforeDelete: (doc) => SiteSettings.updateOne({ key: 'site' }, { $pull: { 'homepage.featuredJourneys.packageSlugs': doc.slug } }),
  });

  // ---- Media library (Cloudinary) -----------------------------------------
  r.get('/media', wrap(async (req, res) => {
    const q = String(req.query.q || '').trim();
    const limit = Math.min(Number(req.query.limit) || 60, 200);
    const page = Math.max(Number(req.query.page) || 1, 1);
    const filter = q ? { $or: ['name', 'alt', 'publicId'].map((f) => ({ [f]: { $regex: q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' } })) } : {};
    const [items, total] = await Promise.all([
      Media.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
      Media.countDocuments(filter),
    ]);
    res.json({ total, page, limit, items: items.map((m) => ({ ...m, thumb: images.thumb(m.publicId, 320) })) });
  }));

  r.post('/media', upload.array('files', 20), wrap(async (req, res) => {
    const files = req.files || [];
    if (!files.length) throw httpError(400, 'Choose at least one image to upload.');
    const folder = `${cloud.getFolder()}/uploads`;
    const saved = [];
    for (const f of files) {
      const base = path.parse(f.originalname).name;
      const result = await cloud.uploadBuffer(f.buffer, { folder, use_filename: true, unique_filename: true, overwrite: false, filename_override: base });
      const doc = await Media.create({
        publicId: result.public_id, url: result.secure_url, width: result.width, height: result.height,
        format: result.format, bytes: result.bytes, folder, name: base.replace(/[-_]+/g, ' '), alt: String(req.body?.alt || ''),
      });
      saved.push({ ...doc.toObject(), thumb: images.thumb(doc.publicId, 320) });
    }
    res.status(201).json({ items: saved });
  }));

  r.patch('/media/:id', wrap(async (req, res) => {
    const doc = await Media.findById(req.params.id);
    if (!doc) throw httpError(404, 'Not found.');
    if (req.body?.name !== undefined) doc.name = req.body.name;
    if (req.body?.alt !== undefined) doc.alt = req.body.alt;
    await doc.save();
    res.json(doc.toObject());
  }));

  async function usageOf(publicId) {
    const needle = JSON.stringify(publicId);
    const where = [];
    const site = await SiteSettings.findOne({ key: 'site' }).lean();
    if (site && JSON.stringify(site).includes(needle)) where.push('Homepage / site settings');
    for (const d of await Destination.find().lean()) if (JSON.stringify(d).includes(needle)) where.push(`Destination: ${d.name}`);
    for (const p of await Package.find().lean()) if (JSON.stringify(p).includes(needle)) where.push(`Package: ${p.name}`);
    return where;
  }

  r.get('/media/:id/usage', wrap(async (req, res) => {
    const doc = await Media.findById(req.params.id).lean();
    if (!doc) throw httpError(404, 'Not found.');
    const slots = (await allSlots()).filter((x) => x.value === doc.publicId);
    res.json({ usedIn: await usageOf(doc.publicId), slots });
  }));

  r.delete('/media/:id', wrap(async (req, res) => {
    const doc = await Media.findById(req.params.id);
    if (!doc) throw httpError(404, 'Not found.');
    const usedIn = await usageOf(doc.publicId);
    if (usedIn.length && req.query.force !== '1') throw httpError(409, 'This image is still used on the website.', { usedIn });
    try {
      await cloud.cloudinary.uploader.destroy(doc.publicId, { invalidate: true });
    } catch (e) {
      throw httpError(502, cloud.explainCloudinaryError(e));
    }
    await doc.deleteOne();
    res.json({ ok: true });
  }));

  // ---- Click-to-edit & photo slots (shared ref system, see server/lib/refs.js) ----
  const MODELS = { destination: Destination, package: Package };
  /** Apply [{ref, value}] atomically per document. Returns the number of documents saved. */
  async function applyRefs(changes) {
    if (!Array.isArray(changes) || !changes.length) throw httpError(400, 'Nothing to save.');
    if (changes.length > 300) throw httpError(400, 'Too many changes at once.');
    const groups = new Map();
    for (const c of changes) {
      const parsed = refs.parseRef(c && c.ref);
      const key = parsed.kind + ':' + (parsed.slug || '');
      if (!groups.has(key)) groups.set(key, { kind: parsed.kind, slug: parsed.slug, items: [] });
      groups.get(key).items.push({ ...parsed, value: c.value });
    }
    const loaded = [];
    for (const g of groups.values()) {
      const doc = g.kind === 'site' ? await SiteSettings.findOne({ key: 'site' }) : await MODELS[g.kind].findOne({ slug: g.slug });
      if (!doc) throw httpError(404, `Not found: ${g.kind} ${g.slug || ''}`.trim());
      const obj = doc.toObject();
      const touched = new Set();
      for (const it of g.items) { refs.setIn(obj, it.segs, typeof it.value === 'string' ? it.value : ''); touched.add(it.segs[0]); }
      for (const top of touched) doc.set(top, obj[top]);
      await doc.validate();
      loaded.push(doc);
    }
    for (const doc of loaded) await doc.save(); // only after every document validated
    return loaded.length;
  }

  r.patch('/inline', wrap(async (req, res) => {
    const saved = await applyRefs(req.body && req.body.changes);
    res.json({ ok: true, saved });
  }));

  async function allSlots() {
    const [site, destinations, packages] = await Promise.all([SiteSettings.findOne({ key: 'site' }).lean(), Destination.find().sort({ order: 1 }).lean(), Package.find().sort({ order: 1 }).lean()]);
    return refs.imageSlots({ site: site || {}, destinations, packages });
  }

  r.get('/slots', wrap(async (req, res) => {
    const slots = await allSlots();
    res.json({ slots: slots.map((x) => ({ ...x, thumb: x.value ? thumbFor(x.value) : '' })) });
  }));

  /** Place one image in many slots, or clear slots: { image, add: [refs], remove: [refs] } */
  r.put('/slots', wrap(async (req, res) => {
    const image = String(req.body?.image || '');
    const add = Array.isArray(req.body?.add) ? req.body.add : [];
    const remove = Array.isArray(req.body?.remove) ? req.body.remove : [];
    if (add.length && !image) throw httpError(400, 'Choose an image first.');
    const changes = add.map((ref) => ({ ref, value: image })).concat(remove.map((ref) => ({ ref, value: '' })));
    for (const c of changes) {
      const p = refs.parseRef(c.ref);
      const isPhoto = /(^|\.)(hero|card|image|cardImage|logo|socialImage|favicon)$/.test(p.path) || /^homepage\.hero\.slides\.(\d+|\+)$/.test(p.path);
      if (!isPhoto) throw httpError(400, 'That is not a photo slot.');
    }
    await applyRefs(changes);
    // Removing a hero slide leaves an empty entry; drop empties so the slideshow stays clean.
    if (remove.some((ref) => /^site:homepage\.hero\.slides\./.test(ref))) {
      await SiteSettings.updateOne({ key: 'site' }, { $pull: { 'homepage.hero.slides': '' } });
    }
    if (remove.some((ref) => /^package:[^:]+:gallery\./.test(ref))) {
      await Package.updateMany({}, { $pull: { gallery: { image: '' } } });
    }
    res.json({ ok: true });
  }));

  function thumbFor(v) {
    if (images.kind(v) === 'cloudinary') return images.thumb(v, 160);
    if (images.kind(v) === 'local') return '/' + v.replace(/^(?:\.\.\/|\.\/)+/, '').replace(/^\/+/, '');
    return v;
  }

  r.post('/media/bulk-delete', wrap(async (req, res) => {
    const ids = Array.isArray(req.body?.ids) ? req.body.ids.slice(0, 200) : [];
    if (!ids.length) throw httpError(400, 'Select at least one image.');
    const force = req.body?.force === true;
    const docs = await Media.find({ _id: { $in: ids } });
    const slots = await allSlots();
    const inUse = docs.filter((d) => slots.some((x) => x.value === d.publicId));
    if (inUse.length && !force) {
      return res.status(409).json({ error: `${inUse.length} of the selected images are used on the website.`, inUse: inUse.map((d) => ({ id: d._id, name: d.name, usedIn: slots.filter((x) => x.value === d.publicId).map((x) => `${x.group} › ${x.label}`) })) });
    }
    const deleted = []; const failed = [];
    for (const d of docs) {
      try { await cloud.cloudinary.uploader.destroy(d.publicId, { invalidate: true }); await d.deleteOne(); deleted.push(String(d._id)); } catch (e) { failed.push({ id: d._id, error: cloud.explainCloudinaryError(e) }); }
    }
    if (force && inUse.length) {
      const changes = slots.filter((x) => inUse.some((d) => d.publicId === x.value)).map((x) => ({ ref: x.ref, value: '' }));
      if (changes.length) await applyRefs(changes);
      await SiteSettings.updateOne({ key: 'site' }, { $pull: { 'homepage.hero.slides': '' } });
    }
    res.json({ ok: true, deleted: deleted.length, failed });
  }));

  // ---- Enquiries inbox -----------------------------------------------------
  r.get('/enquiries', wrap(async (req, res) => {
    const filter = {};
    if (ENQUIRY_STATUS.includes(req.query.status)) filter.status = req.query.status;
    const q = String(req.query.q || '').trim();
    if (q) {
      const re = { $regex: q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' };
      filter.$or = ['name', 'phone', 'email', 'destination', 'message'].map((f) => ({ [f]: re }));
    }
    const limit = Math.min(Number(req.query.limit) || 50, 200);
    const page = Math.max(Number(req.query.page) || 1, 1);
    const [items, total, counts] = await Promise.all([
      Enquiry.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
      Enquiry.countDocuments(filter),
      Enquiry.aggregate([{ $group: { _id: '$status', n: { $sum: 1 } } }]),
    ]);
    res.json({ items, total, page, limit, counts: Object.fromEntries(counts.map((c) => [c._id, c.n])) });
  }));

  r.get('/enquiries.csv', wrap(async (req, res) => {
    const rows = await Enquiry.find().sort({ createdAt: -1 }).limit(5000).lean();
    const cols = ['createdAt', 'status', 'name', 'phone', 'email', 'destination', 'dates', 'travellers', 'style', 'message', 'notes', 'page'];
    // Prefix formula-like cells so spreadsheets don't execute them (CSV injection).
    const cell = (v) => { let s = v instanceof Date ? v.toISOString() : String(v ?? ''); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
    res.set('Content-Disposition', `attachment; filename="enquiries-${new Date().toISOString().slice(0, 10)}.csv"`);
    res.type('text/csv').send('﻿' + [cols.join(',')].concat(rows.map((r2) => cols.map((c) => cell(r2[c])).join(','))).join('\r\n'));
  }));

  r.patch('/enquiries/:id', wrap(async (req, res) => {
    const $set = {};
    if (req.body?.status !== undefined) { if (!ENQUIRY_STATUS.includes(req.body.status)) throw httpError(400, 'Unknown status.'); $set.status = req.body.status; }
    if (req.body?.notes !== undefined) $set.notes = String(req.body.notes).slice(0, 5000);
    const doc = await Enquiry.findByIdAndUpdate(req.params.id, { $set }, { returnDocument: 'after', runValidators: true }).lean();
    if (!doc) throw httpError(404, 'Not found.');
    res.json(doc);
  }));

  r.post('/enquiries/bulk', wrap(async (req, res) => {
    const ids = Array.isArray(req.body?.ids) ? req.body.ids.slice(0, 500) : [];
    if (!ids.length) throw httpError(400, 'Select at least one enquiry.');
    if (req.body.action === 'delete') { const r2 = await Enquiry.deleteMany({ _id: { $in: ids } }); return res.json({ ok: true, n: r2.deletedCount }); }
    if (ENQUIRY_STATUS.includes(req.body.action)) { const r2 = await Enquiry.updateMany({ _id: { $in: ids } }, { $set: { status: req.body.action } }); return res.json({ ok: true, n: r2.modifiedCount }); }
    throw httpError(400, 'Unknown action.');
  }));

  r.delete('/enquiries/:id', wrap(async (req, res) => {
    const doc = await Enquiry.findByIdAndDelete(req.params.id);
    if (!doc) throw httpError(404, 'Not found.');
    res.json({ ok: true });
  }));

  // ---- Errors --------------------------------------------------------------
  // eslint-disable-next-line no-unused-vars
  r.use((err, req, res, next) => {
    if (err instanceof multer.MulterError) {
      const msg = err.code === 'LIMIT_FILE_SIZE' ? 'Each image must be 15 MB or smaller.' : err.code === 'LIMIT_FILE_COUNT' ? 'Upload up to 20 images at a time.' : err.message;
      return res.status(400).json({ error: msg });
    }
    if (err.name === 'ValidationError') {
      const fields = Object.fromEntries(Object.entries(err.errors || {}).map(([k, v]) => [k, v.message]));
      return res.status(400).json({ error: 'Please fix the highlighted fields.', fields });
    }
    if (err.code === 11000) {
      const key = Object.keys(err.keyValue || {})[0] || 'value';
      return res.status(409).json({ error: `That ${key} is already in use. Choose a different one.`, fields: { [key]: 'Already in use' } });
    }
    if (err.name === 'CastError') return res.status(404).json({ error: 'Not found.' });
    if (err.type === 'entity.too.large') return res.status(413).json({ error: 'That request is too large.' });
    if (err instanceof refs.RefError) return res.status(400).json({ error: err.message });
    if (err.expose && err.status) return res.status(err.status).json({ error: err.message, ...(err.usedIn ? { usedIn: err.usedIn } : {}) });
    log.error('[admin]', err);
    return res.status(500).json({ error: 'Something went wrong on the server. Check the server log for details.' });
  });

  return r;
}

module.exports = { adminRouter };
