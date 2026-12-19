#!/usr/bin/env node
/**
 * Deletes old images from Cloudinary, keeping the logo and every image the website uses.
 *
 *   node scripts/cleanup-cloudinary.js               dry run: lists what WOULD be deleted
 *   node scripts/cleanup-cloudinary.js --yes         delete them (cannot be undone)
 *   node scripts/cleanup-cloudinary.js --whole-account --yes
 *        also consider images outside this site's folder (CLOUDINARY_FOLDER). Careful:
 *        that includes images other websites or apps on the same Cloudinary account use.
 *
 * "Used by the website" = every Cloudinary public ID referenced in MongoDB (site settings,
 * destinations, packages). Run `npm run seed -- --photos-only` first so the new photos are
 * the ones referenced, otherwise the old photos still count as "in use" and are kept.
 */
'use strict';
const { loadConfig, EnvError } = require('../server/config/env');
const { connectDb, disconnectDb } = require('../server/config/db');
const { configureCloudinary, cloudinary, explainCloudinaryError } = require('../server/config/cloudinary');
const { SiteSettings, Destination, Package, Media } = require('../server/models');

/**
 * Delete every image under `prefix` except the public IDs in `keep`.
 * Uses the Admin API: resources() to list (500 per page) and delete_resources() (100 per call).
 * @param {object} api       cloudinary.api (injectable for tests)
 * @param {object} opts
 * @param {string} [opts.prefix]  only consider public IDs starting with this ('' = whole account)
 * @param {Set<string>} opts.keep public IDs that must never be deleted (logo + in-use images)
 * @param {boolean} [opts.dryRun=true]
 * @returns {Promise<{found:number, kept:string[], deleted:string[], failed:object}>}
 */
async function deleteAllImagesExcept(api, { prefix = '', keep, dryRun = true }) {
  if (!(keep instanceof Set) || keep.size === 0) throw new Error('Refusing to run without a list of images to keep.');
  const all = [];
  let cursor;
  do {
    const page = await api.resources({ type: 'upload', resource_type: 'image', max_results: 500, ...(prefix ? { prefix } : {}), ...(cursor ? { next_cursor: cursor } : {}) });
    all.push(...page.resources.map((r) => r.public_id));
    cursor = page.next_cursor;
  } while (cursor);

  const kept = all.filter((id) => keep.has(id));
  const doomed = all.filter((id) => !keep.has(id));
  const result = { found: all.length, kept, deleted: [], failed: {} };
  if (dryRun) { result.deleted = doomed; return result; }

  for (let i = 0; i < doomed.length; i += 100) {
    const batch = doomed.slice(i, i + 100);
    const r = await api.delete_resources(batch, { type: 'upload', resource_type: 'image', invalidate: true });
    for (const [id, status] of Object.entries(r.deleted || {})) {
      if (status === 'deleted' || status === 'not_found') result.deleted.push(id);
      else result.failed[id] = status;
    }
  }
  return result;
}

/** Public IDs referenced anywhere in the website content, plus the logo. */
async function referencedImages(folder) {
  const keep = new Set([`${folder}/yaanam-routes-logo`]);
  const docs = await Promise.all([SiteSettings.find().lean(), Destination.find().lean(), Package.find().lean()]);
  const looksLikeId = (v) => typeof v === 'string' && /^[\w-]+(\/[\w.-]+)+$/.test(v) && !/\.(jpe?g|png|svg|webp|avif|gif)$/i.test(v);
  JSON.stringify(docs, (k, v) => { if (looksLikeId(v)) keep.add(v); return v; });
  const site = docs[0][0];
  if (site?.settings?.logo && looksLikeId(site.settings.logo)) keep.add(site.settings.logo);
  return { keep, contentDocs: docs.flat().length };
}

async function main() {
  const args = new Set(process.argv.slice(2));
  const yes = args.has('--yes');
  const wholeAccount = args.has('--whole-account');
  const config = loadConfig({ require: ['mongo', 'cloudinary'] });
  configureCloudinary(config.cloudinary);
  await connectDb(config.mongo);

  const folder = config.cloudinary.folder;
  const { keep, contentDocs } = await referencedImages(folder);
  if (!contentDocs) throw new Error('The database has no website content yet. Run `npm run seed` first, so the script knows which images to keep.');
  console.log(`Keeping the logo and ${keep.size - 1} image(s) used by the website.`);

  const prefix = wholeAccount ? '' : `${folder}/`;
  const r = await deleteAllImagesExcept(cloudinary.api, { prefix, keep, dryRun: !yes });
  console.log(`Found ${r.found} image(s) in ${wholeAccount ? 'the whole Cloudinary account' : `folder "${folder}"`}; ${r.kept.length} kept.`);

  if (!yes) {
    console.log(`Would delete ${r.deleted.length} image(s):`);
    r.deleted.slice(0, 30).forEach((id) => console.log('  - ' + id));
    if (r.deleted.length > 30) console.log(`  … and ${r.deleted.length - 30} more`);
    console.log('\nDry run only. Nothing was deleted. Add --yes to delete them.');
    return;
  }
  const n = (await Media.deleteMany({ publicId: { $in: r.deleted } })).deletedCount;
  console.log(`Deleted ${r.deleted.length} image(s) from Cloudinary and ${n} entr${n === 1 ? 'y' : 'ies'} from the admin media library.`);
  const failed = Object.keys(r.failed);
  if (failed.length) { console.log(`${failed.length} could not be deleted:`); failed.forEach((id) => console.log(`  ✗ ${id}: ${r.failed[id]}`)); process.exitCode = 1; }
}

if (require.main === module) {
  main()
    .catch((err) => { console.error(err instanceof EnvError ? err.message : `✗ ${err.http_code ? explainCloudinaryError(err) : err.message}`); process.exitCode = 1; })
    .finally(() => disconnectDb().catch(() => {}));
}

module.exports = { deleteAllImagesExcept, referencedImages };
