'use strict';
/**
 * Image delivery helpers.
 *
 * Content stores an image as a single string, one of:
 *   - a Cloudinary public ID            e.g. "yaanam-routes/heroes/kerala"
 *   - a local path (fallback / legacy)  e.g. "images/photos/kerala/hero.jpg"
 *   - an absolute https:// URL
 *
 * Cloudinary images are delivered with f_auto (WebP/AVIF where supported), q_auto
 * compression and c_limit resizing (never upscaled, never cropped), so the CSS keeps
 * doing exactly the cropping it did before and the look is unchanged.
 */
const { esc } = require('./html');

let cloudName = '';
const WIDTHS = [320, 480, 640, 800, 1024, 1280, 1600, 1920];

function setCloudName(name) { cloudName = name || ''; }
function getCloudName() { return cloudName; }

function kind(src) {
  const s = String(src || '').trim();
  if (!s) return 'none';
  if (/^(https?:)?\/\//i.test(s) || /^data:/i.test(s)) return 'remote';
  if (/\.(jpe?g|png|gif|webp|avif|svg)$/i.test(s) || s.startsWith('/') || s.startsWith('images/') || s.startsWith('../') || s.startsWith('./')) return 'local';
  return 'cloudinary';
}

function localPath(src) {
  return '/' + String(src).trim().replace(/^(?:\.\.\/|\.\/)+/, '').replace(/^\/+/, '');
}

function encodePublicId(id) {
  return String(id).split('/').map(encodeURIComponent).join('/');
}

/** Delivery URL for any stored image value. `t` is a Cloudinary transformation string. */
function url(src, { width, transform } = {}) {
  const k = kind(src);
  if (k === 'none') return '';
  if (k === 'remote') return String(src).trim();
  if (k === 'local') return localPath(src);
  if (!cloudName) return '';
  const t = transform || ['f_auto', 'q_auto', 'c_limit', width ? 'w_' + Math.round(width) : null].filter(Boolean).join(',');
  return `https://res.cloudinary.com/${cloudName}/image/upload/${t}/${encodePublicId(String(src).trim())}`;
}

function widthsFor(meta, widths = WIDTHS) {
  const max = meta && meta.width ? meta.width : Infinity;
  const list = widths.filter((w) => w < max);
  if (Number.isFinite(max) && (!list.length || list[list.length - 1] < max)) list.push(max);
  return list.length ? list : widths;
}

/**
 * Build an <img> tag. Attributes not supplied are omitted, keeping markup identical
 * to the legacy renderer apart from the performance attributes.
 * @param {string} src stored image value
 * @param {object} o
 * @param {Map} [o.media] publicId -> {width,height}
 */
function img(src, o = {}) {
  const k = kind(src);
  const meta = k === 'cloudinary' && o.media ? o.media.get(String(src).trim()) : null;
  const attrs = [];
  if (o.className) attrs.push(`class="${esc(o.className)}"`);
  if (k === 'cloudinary' && cloudName) {
    const ws = widthsFor(meta, o.widths);
    const fallback = ws.find((w) => w >= (o.fallbackWidth || 800)) || ws[ws.length - 1];
    attrs.push(`src="${esc(url(src, { width: fallback }))}"`);
    attrs.push(`srcset="${esc(ws.map((w) => `${url(src, { width: w })} ${w}w`).join(', '))}"`);
    attrs.push(`sizes="${esc(o.sizes || '100vw')}"`);
  } else {
    attrs.push(`src="${esc(url(src))}"`);
  }
  if (meta && meta.width && meta.height) attrs.push(`width="${meta.width}" height="${meta.height}"`);
  attrs.push(`alt="${esc(o.alt || '')}"`);
  if (o.priority) attrs.push('loading="eager" fetchpriority="high"');
  else if (o.eager) attrs.push('loading="eager"');
  else attrs.push('loading="lazy"');
  attrs.push('decoding="async"');
  if (o.style) attrs.push(`style="${esc(o.style)}"`);
  return `<img ${attrs.join(' ')}>`;
}

/** Breakpoints used for CSS background heroes (.hero-home, .directory-hero). Mirrored in public/js/site.js. */
const BG_STEPS = [
  { media: '(max-width: 480px)', width: 800 },
  { media: '(min-width: 481px) and (max-width: 900px)', width: 1200 },
  { media: '(min-width: 901px)', width: 1600 },
];

/**
 * Responsive CSS-variable background (the legacy pages set --cover inline).
 * Returns CSS for a <style> block plus matching <link rel=preload> tags so the
 * LCP image is discovered immediately and only one size is downloaded.
 */
function backgroundCover(selector, src) {
  if (kind(src) !== 'cloudinary' || !cloudName) {
    const u = url(src);
    return { css: u ? `${selector}{--cover:url('${u}')}` : '', preload: u ? `<link rel="preload" as="image" href="${esc(u)}" fetchpriority="high">` : '' };
  }
  const css = BG_STEPS.map((s) => `@media ${s.media}{${selector}{--cover:url('${url(src, { width: s.width })}')}}`).join('');
  const preload = BG_STEPS.map((s) => `<link rel="preload" as="image" href="${esc(url(src, { width: s.width }))}" media="${esc(s.media)}" fetchpriority="high">`).join('');
  return { css, preload };
}

/** Variant URLs for the client-side hero slideshow. */
function slideSet(src) {
  if (kind(src) !== 'cloudinary' || !cloudName) { const u = url(src); return { s: u, m: u, l: u }; }
  return { s: url(src, { width: 800 }), m: url(src, { width: 1200 }), l: url(src, { width: 1600 }) };
}

/** 1200x630 social card (Open Graph / Twitter / schema.org). Absolute URL. */
function socialImage(src, siteUrl) {
  const k = kind(src);
  if (k === 'none') return '';
  if (k === 'cloudinary' && cloudName) return url(src, { transform: 'c_fill,g_auto,w_1200,h_630,f_jpg,q_auto' });
  if (k === 'local') return siteUrl + localPath(src);
  return url(src);
}

/** Small square thumbnail for the admin. */
function thumb(src, size = 240) {
  if (kind(src) === 'cloudinary' && cloudName) return url(src, { transform: `c_fill,g_auto,w_${size},h_${size},f_auto,q_auto` });
  return url(src);
}

module.exports = { setCloudName, getCloudName, kind, url, img, backgroundCover, slideSet, socialImage, thumb, BG_STEPS, WIDTHS };
