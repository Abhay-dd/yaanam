'use strict';
/**
 * Content references used by click-to-edit text and the shared photo-slot selector.
 *
 *   site:homepage.hero.title
 *   destination:kerala:places.2.text
 *   package:kerala-1:highlights.0
 *   package:kerala-1:gallery.+.image     ("+" appends a new item: hero slides and package galleries only)
 *
 * Only string values that already exist (or appendable slots) can be set, and only under
 * allow-listed top-level fields, so a ref can never touch ids, slugs, flags or structure.
 */

const TOP = {
  site: new Set(['homepage', 'footer', 'contact', 'settings', 'seo']),
  destination: new Set(['name', 'identity', 'description', 'hero', 'card', 'experiences', 'places', 'journeys', 'faqs', 'seo']),
  package: new Set(['name', 'duration', 'price', 'summary', 'overview', 'cardText', 'image', 'cardImage', 'highlights', 'itinerary', 'inclusions', 'exclusions', 'notes', 'gallery', 'faqs', 'seo']),
};
const APPENDABLE = [/^homepage\.hero\.slides\.\+$/, /^gallery\.\+\.image$/];
const SEGMENT = /^([a-zA-Z][a-zA-Z0-9]{0,40}|\d{1,3}|\+)$/;
const MAX_TEXT = 5000;

class RefError extends Error { constructor(msg) { super(msg); this.status = 400; this.expose = true; } }

function parseRef(ref) {
  const s = String(ref || '');
  let m = s.match(/^site:(.+)$/);
  let kind; let slug = null; let path;
  if (m) { kind = 'site'; path = m[1]; } else {
    m = s.match(/^(destination|package):([a-z0-9-]{1,80}):(.+)$/);
    if (!m) throw new RefError(`Invalid content reference: ${s.slice(0, 80)}`);
    [, kind, slug, path] = m;
  }
  const segs = path.split('.');
  if (segs.length > 6 || !segs.every((x) => SEGMENT.test(x)) || !TOP[kind].has(segs[0])) throw new RefError(`This field cannot be edited here: ${s.slice(0, 80)}`);
  if (segs.includes('+') && !APPENDABLE.some((re) => re.test(path))) throw new RefError(`Cannot add items here: ${s.slice(0, 80)}`);
  if (/(^|\.)(_id|__v|slug|published|order|region|destinationSlug|key)(\.|$)/.test(path)) throw new RefError('That field cannot be edited here.');
  return { kind, slug, path, segs };
}

/** Set a string at segs inside a plain object (mutates). Throws if the target is not an existing string slot. */
function setIn(obj, segs, value) {
  if (typeof value !== 'string') throw new RefError('Only text values can be set.');
  if (value.length > MAX_TEXT) throw new RefError(`Text is too long (max ${MAX_TEXT} characters).`);
  let cur = obj;
  for (let i = 0; i < segs.length - 1; i++) {
    const k = segs[i];
    if (k === '+') {
      if (!Array.isArray(cur)) throw new RefError('Cannot add an item here.');
      const item = {};
      cur.push(item);
      cur = item;
      continue;
    }
    let next = Array.isArray(cur) ? cur[Number(k)] : cur[k];
    if (next == null && !Array.isArray(cur) && i < segs.length - 1 && segs[i + 1] !== '+' && !/^\d+$/.test(segs[i + 1])) {
      // Missing nested object (e.g. homepage.about.image on an older document): create it.
      next = {}; cur[k] = next;
    }
    if (next == null || typeof next !== 'object') throw new RefError('That item no longer exists. Reload the page and try again.');
    cur = next;
  }
  const last = segs[segs.length - 1];
  if (last === '+') {
    if (!Array.isArray(cur)) throw new RefError('Cannot add an item here.');
    cur.push(value);
    return obj;
  }
  if (Array.isArray(cur)) {
    const idx = Number(last);
    if (!/^\d+$/.test(last) || idx >= cur.length) throw new RefError('That item no longer exists. Reload the page and try again.');
    if (cur[idx] != null && typeof cur[idx] !== 'string') throw new RefError('Only text values can be set.');
    cur[idx] = value;
  } else {
    if (cur[last] != null && typeof cur[last] !== 'string') throw new RefError('Only text values can be set.');
    cur[last] = value;
  }
  return obj;
}

function getIn(obj, segs) {
  return segs.reduce((o, k) => (o == null ? undefined : Array.isArray(o) ? o[Number(k)] : o[k]), obj);
}

/** Every image slot on the site, for the shared slot selector. */
function imageSlots({ site, destinations, packages }) {
  const out = [];
  const add = (ref, group, label, value) => out.push({ ref, group, label, value: value || '' });
  const h = (site && site.homepage) || {};
  const slides = (h.hero && h.hero.slides) || [];
  slides.forEach((v, i) => add(`site:homepage.hero.slides.${i}`, 'Homepage', `Hero slideshow · slide ${i + 1}`, v));
  add('site:homepage.hero.slides.+', 'Homepage', 'Hero slideshow · add as a new slide', '');
  add('site:homepage.about.image', 'Homepage', 'About section photo', h.about && h.about.image);
  ((h.travellers && h.travellers.items) || []).forEach((x, i) => add(`site:homepage.travellers.items.${i}.image`, 'Homepage', `Traveller card · ${x.title || i + 1}`, x.image));
  ((h.customerJourneys && h.customerJourneys.photos) || []).forEach((x, i) => add(`site:homepage.customerJourneys.photos.${i}.image`, 'Homepage', `Customer journey · ${x.journeyTitle || i + 1}`, x.image));
  ((h.testimonials && h.testimonials.items) || []).forEach((x, i) => add(`site:homepage.testimonials.items.${i}.image`, 'Homepage', `Testimonial · ${x.name || i + 1}`, x.image));
  add('site:settings.logo', 'Site', 'Logo', site && site.settings && site.settings.logo);
  add('site:seo.socialImage', 'Site', 'Default social share image', site && site.seo && site.seo.socialImage);
  for (const d of destinations || []) {
    const g = `Destination · ${d.name}`;
    add(`destination:${d.slug}:hero`, g, 'Page hero', d.hero);
    add(`destination:${d.slug}:card`, g, 'Card (homepage & list)', d.card);
    (d.experiences || []).forEach((x, i) => add(`destination:${d.slug}:experiences.${i}.image`, g, `Experience · ${x.title || i + 1}`, x.image));
    (d.places || []).forEach((x, i) => add(`destination:${d.slug}:places.${i}.image`, g, `Place · ${x.title || i + 1}`, x.image));
    (d.journeys || []).forEach((x, i) => add(`destination:${d.slug}:journeys.${i}.image`, g, `Journey idea · ${x.title || i + 1}`, x.image));
  }
  for (const p of packages || []) {
    const g = `Package · ${p.name}`;
    add(`package:${p.slug}:image`, g, 'Main image', p.image);
    add(`package:${p.slug}:cardImage`, g, 'Card image', p.cardImage);
    (p.gallery || []).forEach((x, i) => add(`package:${p.slug}:gallery.${i}.image`, g, `Gallery · ${x.caption || 'photo ' + (i + 1)}`, x.image));
    add(`package:${p.slug}:gallery.+.image`, g, 'Gallery · add as a new photo', '');
  }
  return out;
}

/** ` data-cms="ref"` in click-to-edit mode, '' otherwise. */
function cms(ctx, ref) {
  return ctx && ctx.editMode ? ` data-cms="${String(ref).replace(/"/g, '&quot;')}"` : '';
}

module.exports = { parseRef, setIn, getIn, imageSlots, cms, RefError, MAX_TEXT };
