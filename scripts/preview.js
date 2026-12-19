#!/usr/bin/env node
/**
 * Preview the public website WITHOUT MongoDB Atlas or Cloudinary.
 *   npm run preview      → http://localhost:3000
 * Uses scripts/seed-data/content.json and the local images in public/images.
 * The admin dashboard is disabled in preview (it needs the database).
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { staticContentProvider } = require('../server/services/content');
const { createApp } = require('../server/app');

const port = Number(process.env.PORT) || 3000;
const data = JSON.parse(fs.readFileSync(path.join(__dirname, 'seed-data', 'content.json'), 'utf8'));

const app = createApp({
  config: { isProd: false, nodeEnv: 'preview', siteUrl: `http://localhost:${port}`, port, trustProxy: false, admin: null },
  content: staticContentProvider(data),
});

app.listen(port, () => {
  console.log(`Preview running at http://localhost:${port}`);
  console.log('Content comes from scripts/seed-data/content.json; images from public/images (not Cloudinary).');
  console.log('The admin dashboard needs MongoDB, so it is unavailable in preview. Press Ctrl+C to stop.');
});
