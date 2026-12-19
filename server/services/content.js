'use strict';
/**
 * Loads everything a public page needs in one round-trip set, with a short in-memory
 * cache. Admin writes call invalidate() so changes appear on the site immediately.
 */
const { SiteSettings, Destination, Package, Media } = require('../models');

const TTL_MS = 60 * 1000;

function mongoContentProvider() {
  let cache = null;
  let cachedAt = 0;
  let inflight = null;

  async function fetchAll(drafts) {
    const filter = drafts ? {} : { published: true };
    const [site, destinations, packages, media] = await Promise.all([
      SiteSettings.findOne({ key: 'site' }).lean(),
      Destination.find(filter).sort({ order: 1, name: 1 }).lean(),
      Package.find(filter).sort({ order: 1, name: 1 }).lean(),
      Media.find({}, { publicId: 1, width: 1, height: 1, _id: 0 }).lean(),
    ]);
    if (!site) return null;
    return {
      site,
      destinations,
      packages,
      media: new Map(media.map((m) => [m.publicId, { width: m.width, height: m.height }])),
    };
  }

  return {
    async load({ drafts = false } = {}) {
      if (drafts) return fetchAll(true); // admin preview: never cached
      if (cache && Date.now() - cachedAt < TTL_MS) return cache;
      if (!inflight) {
        inflight = fetchAll(false)
          .then((data) => { cache = data; cachedAt = Date.now(); return data; })
          .finally(() => { inflight = null; });
      }
      return inflight;
    },
    invalidate() { cache = null; cachedAt = 0; },
  };
}

/** In-memory provider (tests / offline rendering from scripts/seed-data/content.json). */
function staticContentProvider(data) {
  const ready = data && {
    site: data.site,
    destinations: [...data.destinations].filter((d) => d.published !== false).sort((a, b) => a.order - b.order),
    packages: [...data.packages].filter((p) => p.published !== false).sort((a, b) => a.order - b.order),
    media: data.media instanceof Map ? data.media : new Map(),
  };
  return { async load() { return ready || null; }, invalidate() {} };
}

module.exports = { mongoContentProvider, staticContentProvider };
