'use strict';
/**
 * MongoDB Atlas collections:
 *   sitesettings  – one document (key "site"): brand, contact, SEO, homepage sections, navigation, footer
 *   destinations  – one document per destination page
 *   packages      – one document per journey/package page (linked by destinationSlug)
 *   media         – Cloudinary asset registry (dimensions, alt text) used for srcset/width/height
 *   enquiries     – submissions from the website enquiry form (admin inbox)
 * Images in content are stored as a Cloudinary public ID string (or a local path before migration).
 */
const mongoose = require('mongoose');
const { Schema } = mongoose;

const S = (extra = {}) => ({ type: String, trim: true, default: '', ...extra });
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const opts = { _id: false };

const TextItem = new Schema({ title: S({ maxlength: 200 }), text: S({ maxlength: 2000 }) }, opts);
const ImageItem = new Schema({ title: S({ maxlength: 200 }), text: S({ maxlength: 2000 }), image: S() }, opts);
const Faq = new Schema({ question: S({ maxlength: 300 }), answer: S({ maxlength: 3000 }) }, opts);
const Seo = new Schema({ title: S({ maxlength: 70 }), description: S({ maxlength: 170 }), image: S() }, opts);
const Link = new Schema({ label: S({ maxlength: 60 }), href: S({ maxlength: 300 }), enabled: { type: Boolean, default: true }, style: S() }, opts);

const SiteSettings = new Schema({
  key: { type: String, default: 'site', unique: true, immutable: true },
  settings: { siteName: S(), tagline: S(), logo: S() },
  contact: { phone1: S(), phone2: S(), whatsapp: S(), email: S({ lowercase: true }), instagram: S(), address: S({ maxlength: 300 }), mapUrl: S(), hours: S({ maxlength: 120 }), responseTime: S({ maxlength: 120 }) },
  business: {
    legalName: S(), description: S({ maxlength: 600 }),
    streetAddress: S(), locality: S(), region: S(), postalCode: S(), country: S({ default: 'IN' }),
    foundingYear: S(), priceRange: S(),
    areaServed: { type: [String], default: [] },
    sameAs: { type: [String], default: [] },
  },
  seo: {
    brandName: S({ default: 'Yaanam Routes' }),
    homeTitle: S({ maxlength: 70 }), homeDescription: S({ maxlength: 170 }),
    destinationsTitle: S({ maxlength: 70 }), destinationsDescription: S({ maxlength: 170 }),
    socialTitle: S(), socialDescription: S(), socialImage: S(), favicon: S(),
  },
  appearance: {
    accent: S({ match: [/^(#[0-9a-fA-F]{6})?$/, 'Accent must be a hex colour like #0B8F95'] }),
    radius: { type: Number, min: 0, max: 40 },
    buttonRadius: { type: Number, min: 0, max: 50 },
    headerBlur: { type: Number, min: 0, max: 24 },
  },
  navigation: { type: [Link], default: [] },
  footer: {
    description: S(), copyright: S(),
    exploreLinks: { type: [Link], default: [] },
    popularDestinations: { type: [Link], default: [] },
  },
  homepage: {
    hero: {
      eyebrow: S(), title: S(), text: S(),
      primaryText: S(), primaryLink: S(), secondaryText: S(), secondaryLink: S(),
      slides: { type: [String], default: [] },
      interval: { type: Number, default: 5000, min: 2000, max: 30000 },
    },
    valueStrip: { type: [TextItem], default: [] },
    about: { tag: S(), title: S(), quote: S(), paragraphs: { type: [String], default: [] }, image: S(), imageAlt: S() },
    why: { tag: S(), title: S(), text: S(), items: { type: [TextItem], default: [] } },
    destinationsSection: { tag: S(), title: S(), text: S() },
    featuredJourneys: { tag: S(), title: S(), text: S(), packageSlugs: { type: [String], default: [] } },
    travellers: { tag: S(), title: S(), items: { type: [new Schema({ title: S({ maxlength: 200 }), text: S({ maxlength: 2000 }), image: S() }, opts)], default: [] } },
    customerJourneys: {
      tag: S(), title: S(), text: S(),
      photos: { type: [new Schema({ image: S(), alt: S(), destination: S(), journeyTitle: S(), story: S({ maxlength: 1000 }) }, opts)], default: [] },
    },
    testimonials: {
      tag: S(), title: S(),
      items: { type: [new Schema({ name: S(), quote: S({ maxlength: 1000 }), destination: S(), image: S(), featured: { type: Boolean, default: true } }, opts)], default: [] },
    },
    cta: { enabled: { type: Boolean, default: false }, eyebrow: S(), title: S(), text: S(), button: S(), link: S() },
    planSection: { tag: S(), title: S(), text: S(), button: S(), whatsappButton: S(), note: S({ maxlength: 300 }), steps: { type: [TextItem], default: [] } },
    // Drag-and-drop section order and visibility (ids from server/views/home.js SECTION_IDS).
    sectionOrder: { type: [String], default: [] },
    hiddenSections: { type: [String], default: [] },
    faqs: { type: [Faq], default: [] },
  },
}, { timestamps: true, minimize: false });

const Destination = new Schema({
  name: S({ required: [true, 'Name is required'], maxlength: 80 }),
  slug: S({ required: [true, 'Slug is required'], lowercase: true, unique: true, match: [SLUG, 'Slug may only use lowercase letters, numbers and hyphens'] }),
  region: { type: String, enum: ['India', 'International'], default: 'India' },
  order: { type: Number, default: 0 },
  published: { type: Boolean, default: true },
  hero: S(),
  card: S(),
  identity: S({ maxlength: 120 }),
  description: S({ maxlength: 3000 }),
  experiences: { type: [ImageItem], default: [] },
  places: { type: [ImageItem], default: [] },
  journeys: { type: [ImageItem], default: [] },
  faqs: { type: [Faq], default: [] },
  seo: { type: Seo, default: () => ({}) },
}, { timestamps: true, minimize: false });
Destination.index({ published: 1, order: 1 });

const Package = new Schema({
  name: S({ required: [true, 'Name is required'], maxlength: 120 }),
  slug: S({ required: [true, 'Slug is required'], lowercase: true, unique: true, match: [SLUG, 'Slug may only use lowercase letters, numbers and hyphens'] }),
  destinationSlug: S({ required: [true, 'Destination is required'], lowercase: true }),
  order: { type: Number, default: 0 },
  published: { type: Boolean, default: true },
  duration: S({ maxlength: 60 }),
  price: S({ default: 'Request a Quote', maxlength: 60 }),
  image: S(),
  cardImage: S(),
  summary: S({ maxlength: 1000 }),
  cardText: S({ maxlength: 600 }),
  overview: S({ maxlength: 3000 }),
  highlights: { type: [String], default: [] },
  itinerary: { type: [new Schema({ day: S({ maxlength: 40 }), text: S({ maxlength: 2000 }) }, opts)], default: [] },
  inclusions: { type: [String], default: [] },
  exclusions: { type: [String], default: [] },
  notes: { type: [String], default: [] },
  gallery: { type: [new Schema({ image: S(), caption: S({ maxlength: 200 }) }, opts)], default: [] },
  faqs: { type: [Faq], default: [] },
  seo: { type: Seo, default: () => ({}) },
}, { timestamps: true, minimize: false });
Package.index({ destinationSlug: 1, order: 1 });
Package.index({ published: 1, order: 1 });

const Media = new Schema({
  publicId: { type: String, required: true, unique: true, trim: true },
  url: S(),
  width: Number,
  height: Number,
  format: S(),
  bytes: Number,
  name: S({ maxlength: 200 }),
  alt: S({ maxlength: 300 }),
  folder: S(),
  legacyPath: S(),
  sourceHash: S(), // SHA-1 of the local file it was uploaded from (lets `npm run seed` detect replaced photos)
}, { timestamps: true });
Media.index({ createdAt: -1 });
Media.index({ name: 'text', alt: 'text', publicId: 'text' });

const ENQUIRY_STATUS = ['new', 'contacted', 'quoted', 'booked', 'closed'];
const Enquiry = new Schema({
  name: S({ required: [true, 'Name is required'], maxlength: 120 }),
  phone: S({ required: [true, 'Phone is required'], maxlength: 40 }),
  email: S({ lowercase: true, maxlength: 160 }),
  destination: S({ maxlength: 80 }),
  dates: S({ maxlength: 120 }),
  travellers: S({ maxlength: 20 }),
  style: S({ maxlength: 80 }),
  message: S({ maxlength: 3000 }),
  page: S({ maxlength: 300 }),
  status: { type: String, enum: ENQUIRY_STATUS, default: 'new' },
  notes: S({ maxlength: 5000 }),
  ip: { type: String, select: false },
}, { timestamps: true });
Enquiry.index({ status: 1, createdAt: -1 });
Enquiry.index({ createdAt: -1 });

module.exports = {
  SiteSettings: mongoose.models.SiteSettings || mongoose.model('SiteSettings', SiteSettings),
  Destination: mongoose.models.Destination || mongoose.model('Destination', Destination),
  Package: mongoose.models.Package || mongoose.model('Package', Package),
  Media: mongoose.models.Media || mongoose.model('Media', Media),
  Enquiry: mongoose.models.Enquiry || mongoose.model('Enquiry', Enquiry),
  ENQUIRY_STATUS,
};
