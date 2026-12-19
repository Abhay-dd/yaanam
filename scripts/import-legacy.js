#!/usr/bin/env node
/**
 * One-time migration: converts the legacy offline CMS data (_legacy/cms-data.js)
 * into clean seed data (scripts/seed-data/content.json) and copies ONLY the images
 * the site actually uses into public/images (the local fallback / upload source).
 *
 * Usage: node scripts/import-legacy.js
 * Safe to re-run. Does not touch MongoDB or Cloudinary (that is `npm run seed`).
 */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
const LEGACY = path.join(ROOT, '_legacy');
const OUT = path.join(__dirname, 'seed-data', 'content.json');

const sandbox = { window: {} };
vm.runInNewContext(fs.readFileSync(path.join(LEGACY, 'cms-data.js'), 'utf8'), sandbox);
const C = sandbox.window.YAANAM_CONTENT;
if (!C) throw new Error('Could not read window.YAANAM_CONTENT from _legacy/cms-data.js');

const arr = (v) => (Array.isArray(v) ? v : []);
const clean = (p) => String(p || '').trim().replace(/^(?:\.\.\/|\.\/)+/, '').replace(/^\/+/, '');
const images = new Set();
const img = (p) => { const c = clean(p); if (c) images.add(c); return c; };
const str = (v) => (v == null ? '' : String(v));

const destinations = arr(C.destinations).map((d, i) => ({
  name: str(d.name),
  slug: str(d.slug).toLowerCase(),
  region: d.region === 'International' ? 'International' : 'India',
  order: i,
  published: true,
  hero: img(d.hero || `images/heroes/${d.slug}.jpg`),
  card: img(d.card || d.hero),
  identity: str(d.identity),
  description: str(d.description),
  experiences: arr(d.experiences).map((x) => ({ title: str(x.title), text: str(x.text), image: img(x.image) })),
  places: arr(d.places).map((x) => ({ title: str(x.title), text: str(x.text), image: img(x.image) })),
  journeys: arr(d.journeys).map((x) => ({ title: str(x.title), text: str(x.text), image: img(x.image) })),
  faqs: [],
  seo: { title: '', description: '', image: '' },
}));

const destByName = new Map(destinations.map((d) => [d.name.toLowerCase(), d]));
const cardInfo = new Map();
for (const d of arr(C.destinations)) for (const x of arr(d.packages)) cardInfo.set(x.slug, x);

const packages = arr(C.packages).map((p, i) => {
  const dest = destByName.get(str(p.destination).toLowerCase());
  const card = cardInfo.get(p.slug) || {};
  const image = img(p.image || `images/heroes/${str(p.destination).toLowerCase()}.jpg`);
  const cardImage = card.image ? img(card.image) : '';
  return {
    name: str(p.name),
    slug: str(p.slug).toLowerCase(),
    destinationSlug: dest ? dest.slug : str(p.destination).toLowerCase(),
    order: i,
    published: true,
    duration: str(p.duration),
    price: str(p.price || 'Request a Quote'),
    image,
    cardImage: cardImage && cardImage !== image ? cardImage : '',
    summary: str(p.summary),
    cardText: card.text && card.text !== p.summary ? str(card.text) : '',
    overview: str(p.overview),
    highlights: arr(p.highlights).map(str),
    itinerary: arr(p.itinerary).map((x) => ({ day: str(x.day), text: str(x.text) })),
    inclusions: arr(p.inclusions).map(str),
    exclusions: arr(p.exclusions).map(str),
    notes: arr(p.notes).map(str),
    faqs: [],
    seo: { title: '', description: '', image: '' },
  };
});

const h = C.homepage || {};
const site = {
  key: 'site',
  settings: { siteName: str(C.settings?.siteName || 'YAANAM ROUTES'), tagline: str(C.settings?.tagline || 'A Route to Remember'), logo: img('images/yaanam-routes-logo.png') },
  contact: { ...C.contact },
  business: {
    legalName: 'Yaanam Routes',
    description: 'A Kerala-based travel agency and Destination Management Company creating experiential journeys around culture, food, heritage, nature and local life.',
    streetAddress: '', locality: '', region: 'Kerala', postalCode: '', country: 'IN',
    foundingYear: '', priceRange: '',
    areaServed: ['India', 'Maldives'],
    sameAs: [C.contact?.instagram].filter(Boolean),
  },
  seo: {
    brandName: 'Yaanam Routes',
    homeTitle: 'Yaanam Routes | Experiential Journeys across India & the Maldives',
    homeDescription: str(C.seo?.homeDescription),
    destinationsTitle: 'Destinations | Yaanam Routes',
    destinationsDescription: 'Explore Yaanam Routes experiential destinations across the Maldives and India: Kerala, Kashmir, Goa, Maharashtra, Rajasthan, Agra and Delhi.',
    socialTitle: str(C.seo?.socialTitle),
    socialDescription: str(C.seo?.socialDescription),
    socialImage: img('images/heroes/maldives.jpg'),
    favicon: '',
  },
  appearance: { ...C.appearance },
  navigation: arr(C.navigation).map((x) => ({ label: str(x.label), href: str(x.href), enabled: x.enabled !== false, style: str(x.style) })),
  footer: {
    description: 'A Kerala-based travel agency and Destination Management Company creating experiential journeys around culture, food, heritage, nature and local life.',
    copyright: '© Yaanam Routes. All rights reserved.',
    exploreLinks: [
      { label: 'Home', href: 'index.html', enabled: true },
      { label: 'Destinations', href: 'destinations.html', enabled: true },
      { label: 'Experiences', href: 'index.html#experiences', enabled: true },
      { label: 'Featured Journeys', href: 'index.html#featured', enabled: true },
      { label: 'Plan Your Journey', href: 'index.html#contact', enabled: true },
    ],
    popularDestinations: ['maldives', 'kerala', 'kashmir', 'goa', 'rajasthan', 'delhi'].map((s) => ({
      label: destinations.find((d) => d.slug === s)?.name || s, href: `destinations/${s}.html`, enabled: true,
    })),
  },
  homepage: {
    hero: { ...h.hero, slides: arr(h.hero?.slides).map(img) },
    valueStrip: arr(h.valueStrip),
    about: h.about || {},
    why: h.why || {},
    featuredJourneys: h.featuredJourneys || {},
    travellers: h.travellers || {},
    customerJourneys: { tag: str(h.customerJourneys?.tag), title: str(h.customerJourneys?.title), text: str(h.customerJourneys?.text), photos: [] },
    testimonials: { tag: str(h.testimonials?.tag), title: str(h.testimonials?.title), items: [] },
    cta: { ...(h.cta || {}), enabled: false },
    planSection: h.planSection || {},
    faqs: [],
  },
};

// Logo + the one background referenced from style.css are needed locally too.
images.add('images/yaanam-routes-logo.png');
images.add('images/yaanam-routes-logo.svg');
images.add('images/destinations/kerala.svg');

let copied = 0, bytes = 0;
for (const rel of images) {
  const src = path.join(LEGACY, rel);
  if (!fs.existsSync(src)) { console.warn('  ! missing image', rel); continue; }
  const dst = path.join(ROOT, 'public', rel);
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  fs.copyFileSync(src, dst);
  copied++; bytes += fs.statSync(src).size;
}

fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, JSON.stringify({ site, destinations, packages, images: [...images].sort() }, null, 2) + '\n');
console.log(`Wrote ${path.relative(ROOT, OUT)}: ${destinations.length} destinations, ${packages.length} packages`);
console.log(`Copied ${copied} referenced images (${(bytes / 1048576).toFixed(1)} MB) to public/images`);
