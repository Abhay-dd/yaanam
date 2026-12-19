#!/usr/bin/env node
/**
 * Loads the website content into MongoDB Atlas and uploads the images it uses to Cloudinary.
 *
 *   npm run seed                 first-time import; never overwrites content you edited in the admin
 *   npm run seed -- --force      re-import content from scripts/seed-data/content.json (overwrites!)
 *   npm run seed -- --skip-images
 *   npm run seed -- --replace-images   re-upload every photo from public/images
 *   npm run seed -- --photos-only      update ONLY photo fields in the database from content.json
 *                                       (keeps every text edit made in the admin)
 *
 * Safe to re-run: unchanged images are skipped; a photo file you REPLACED in public/images
 * (same file name, new picture) is re-uploaded over its Cloudinary copy, so every page
 * using it updates. Content still pointing at a local path is re-linked to Cloudinary.
 */
'use strict';
const fs = require('fs');
const crypto = require('crypto');
const path = require('path');
const { loadConfig, EnvError } = require('../server/config/env');
const { connectDb, disconnectDb } = require('../server/config/db');
const { configureCloudinary, verifyCloudinary, cloudinary, explainCloudinaryError } = require('../server/config/cloudinary');
const { SiteSettings, Destination, Package, Media } = require('../server/models');

const ROOT = path.join(__dirname, '..');
const DATA = path.join(__dirname, 'seed-data', 'content.json');
const args = new Set(process.argv.slice(2));
const FORCE = args.has('--force');
const SKIP_IMAGES = args.has('--skip-images');
const REPLACE_UNTRACKED = args.has('--replace-images'); // re-upload every local photo
const PHOTOS_ONLY = args.has('--photos-only');

function publicIdFor(folder, rel) {
  return `${folder}/${rel.replace(/^images\//, '').replace(/\.[a-z0-9]+$/i, '')}`;
}

/** Replace every string that exactly matches a mapped local path. */
function relink(value, map) {
  if (typeof value === 'string') return map.get(value.replace(/^(?:\.\.\/|\.\/)+/, '').replace(/^\/+/, '')) || value;
  if (Array.isArray(value)) return value.map((v) => relink(v, map));
  if (value && typeof value === 'object' && !(value instanceof Date) && !value._bsontype) {
    const out = {};
    for (const [k, v] of Object.entries(value)) out[k] = relink(v, map);
    return out;
  }
  return value;
}

async function uploadImages(list, folder) {
  const map = new Map();
  const raster = list.filter((p) => /\.(jpe?g|png|webp|avif|gif)$/i.test(p));
  let uploaded = 0, replaced = 0, existing = 0, failed = 0;
  const queue = [...raster];
  const worker = async () => {
    while (queue.length) {
      const rel = queue.shift();
      const publicId = publicIdFor(folder, rel);
      const file = path.join(ROOT, 'public', rel);
      try {
        if (!fs.existsSync(file)) throw new Error('file not found in public/' + rel);
        const hash = crypto.createHash('sha1').update(fs.readFileSync(file)).digest('hex');
        const known = await Media.findOne({ publicId }).lean();
        if (known && (known.sourceHash === hash || !known.sourceHash && !REPLACE_UNTRACKED)) {
          if (!known.sourceHash) await Media.updateOne({ publicId }, { $set: { sourceHash: hash } });
          map.set(rel, publicId); existing++; continue;
        }
        const r = await cloudinary.uploader.upload(file, { public_id: publicId, overwrite: true, invalidate: true, unique_filename: false, resource_type: 'image' });
        await Media.updateOne({ publicId: r.public_id }, {
          $set: { url: r.secure_url, width: r.width, height: r.height, format: r.format, bytes: r.bytes, folder: path.posix.dirname(r.public_id), legacyPath: rel, sourceHash: hash, name: path.basename(rel).replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ') },
        }, { upsert: true });
        map.set(rel, r.public_id);
        if (known) replaced++; else uploaded++;
        process.stdout.write(`  ${known ? '↻ replaced' : '↑'} ${rel} → ${r.public_id} (${Math.round(r.bytes / 1024)} KB)\n`);
      } catch (err) {
        failed++;
        console.error(`  ✗ ${rel}: ${err.http_code || err.error ? explainCloudinaryError(err) : err.message}`);
      }
    }
  };
  await Promise.all(Array.from({ length: 4 }, worker));
  return { map, uploaded, replaced, existing, failed };
}

async function upsertContent(data, map) {
  const report = { created: 0, overwritten: 0, kept: 0 };
  const site = relink(data.site, map);
  const current = await SiteSettings.findOne({ key: 'site' });
  if (!current) { await SiteSettings.create(site); report.created++; }
  else if (FORCE) { current.set(site); await current.save(); report.overwritten++; }
  else report.kept++;

  for (const [Model, list] of [[Destination, data.destinations], [Package, data.packages]]) {
    for (const raw of list) {
      const doc = relink(raw, map);
      const found = await Model.findOne({ slug: doc.slug });
      if (!found) { await Model.create(doc); report.created++; }
      else if (FORCE) { found.set(doc); await found.save(); report.overwritten++; }
      else report.kept++;
    }
  }
  return report;
}

/** Point any remaining local paths in the DB at their Cloudinary copies (doesn't touch text). */
async function relinkExisting(map) {
  if (!map.size) return 0;
  let changed = 0;
  for (const Model of [SiteSettings, Destination, Package]) {
    for (const doc of await Model.find()) {
      const before = doc.toObject();
      const after = relink(before, map);
      if (JSON.stringify(before) !== JSON.stringify(after)) {
        delete after._id; delete after.__v; delete after.createdAt; delete after.updatedAt; delete after.key;
        doc.set(after);
        await doc.save();
        changed++;
      }
    }
  }
  return changed;
}

/** Copy only image fields from the seed data onto existing documents (matched by slug, list items by position). */
async function applyPhotosOnly(data, map) {
  const L = (v) => (typeof v === 'string' && v ? relink(v, map) : v);
  let changed = 0;
  const site = await SiteSettings.findOne({ key: 'site' });
  if (site && data.site.homepage?.hero?.slides) {
    site.set('homepage.hero.slides', data.site.homepage.hero.slides.map(L));
    await site.save(); changed++;
  }
  for (const d of data.destinations) {
    const doc = await Destination.findOne({ slug: d.slug });
    if (!doc) continue;
    doc.hero = L(d.hero); doc.card = L(d.card);
    for (const key of ['places', 'experiences', 'journeys']) {
      const items = doc.get(key) || [];
      (d[key] || []).forEach((src, i) => { if (items[i]) items[i].image = L(src.image); });
    }
    await doc.save(); changed++;
  }
  for (const p of data.packages) {
    const doc = await Package.findOne({ slug: p.slug });
    if (!doc) continue;
    doc.image = L(p.image); doc.cardImage = L(p.cardImage) || '';
    await doc.save(); changed++;
  }
  return changed;
}

async function main() {
  const config = loadConfig({ require: ['mongo', 'cloudinary'] });
  const data = JSON.parse(fs.readFileSync(DATA, 'utf8'));

  configureCloudinary(config.cloudinary);
  await connectDb(config.mongo);
  console.log(`✓ MongoDB Atlas connected (database "${config.mongo.dbName}")`);

  let map = new Map();
  if (!SKIP_IMAGES) {
    await verifyCloudinary();
    console.log(`✓ Cloudinary connected (cloud "${config.cloudinary.cloudName}", folder "${config.cloudinary.folder}")`);
    console.log(`Uploading ${data.images.length} referenced images (already-uploaded ones are skipped)…`);
    const r = await uploadImages(data.images, config.cloudinary.folder);
    map = r.map;
    console.log(`Images: ${r.uploaded} new, ${r.replaced} replaced, ${r.existing} unchanged, ${r.failed} failed`);
  }

  // Make sure unique indexes exist before inserting.
  await Promise.all([SiteSettings.init(), Destination.init(), Package.init(), Media.init()]);
  if (PHOTOS_ONLY) {
    // Creates anything missing (first run) but never overwrites existing documents.
    const created = await upsertContent(data, map);
    if (created.created) console.log(`Imported ${created.created} missing document(s).`);
    const n = await applyPhotosOnly(data, map);
    console.log(`Photos updated in ${n} document(s); all text was left unchanged.`);
    console.log('Done. Restart the site (or wait 60 seconds) to see the new photos.');
    return;
  }
  const report = await upsertContent(data, map);
  const relinked = await relinkExisting(map);
  console.log(`Content: ${report.created} created, ${report.overwritten} overwritten, ${report.kept} kept as-is${report.kept && !FORCE ? ' (use --force to overwrite from seed data)' : ''}`);
  if (relinked) console.log(`Re-linked local image paths to Cloudinary in ${relinked} document(s)`);
  console.log('Done. Start the site with: npm start');
}

main()
  .catch((err) => {
    console.error(err instanceof EnvError ? err.message : `✗ ${err.message}`);
    process.exitCode = 1;
  })
  .finally(() => disconnectDb().catch(() => {}));
