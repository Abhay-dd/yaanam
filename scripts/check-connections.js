#!/usr/bin/env node
/** Validates .env and proves MongoDB Atlas + Cloudinary credentials work. Prints no secrets. */
'use strict';
const { loadConfig, EnvError } = require('../server/config/env');
const { connectDb, disconnectDb } = require('../server/config/db');
const { configureCloudinary, verifyCloudinary } = require('../server/config/cloudinary');

async function main() {
  let ok = true;
  let config;
  try {
    config = loadConfig();
    console.log('✓ .env is complete and valid');
    console.log(`  SITE_URL=${config.siteUrl}  NODE_ENV=${config.nodeEnv}  PORT=${config.port}`);
  } catch (err) {
    console.error(err instanceof EnvError ? `✗ ${err.message}` : err);
    process.exit(1);
  }

  try {
    await connectDb(config.mongo);
    const { SiteSettings, Destination, Package, Media } = require('../server/models');
    const [site, d, p, m] = await Promise.all([SiteSettings.countDocuments(), Destination.countDocuments(), Package.countDocuments(), Media.countDocuments()]);
    console.log(`✓ MongoDB Atlas reachable (database "${config.mongo.dbName}")`);
    console.log(`  ${d} destinations, ${p} packages, ${m} media items${site ? '' : ': content not imported yet, run `npm run seed`'}`);
  } catch (err) {
    ok = false;
    console.error(`✗ MongoDB: ${err.message}`);
  } finally {
    await disconnectDb().catch(() => {});
  }

  try {
    configureCloudinary(config.cloudinary);
    await verifyCloudinary();
    console.log(`✓ Cloudinary credentials accepted (cloud "${config.cloudinary.cloudName}")`);
  } catch (err) {
    ok = false;
    console.error(`✗ Cloudinary: ${err.message}`);
  }

  console.log(ok ? '\nAll connections OK.' : '\nFix the items marked ✗ above, then run `npm run check` again.');
  process.exit(ok ? 0 : 1);
}

main();
