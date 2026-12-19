'use strict';
/**
 * Page shell: <head>, header, footer. Markup and class names match the legacy site
 * exactly so public/style.css (unchanged) renders it identically.
 */
const { esc, arr, digits, waUrl, href } = require('../lib/html');
const images = require('../lib/images');
const seo = require('../lib/seo');

function appearanceCss(a = {}) {
  const out = [];
  const root = [];
  if (a.accent && /^#[0-9a-fA-F]{6}$/.test(a.accent)) root.push(`--teal:${a.accent}`);
  if (Number.isFinite(Number(a.radius)) && a.radius !== '' && a.radius != null) root.push(`--radius:${Math.max(0, Math.min(40, Number(a.radius)))}px`);
  if (root.length) out.push(`:root{${root.join(';')}}`);
  if (a.buttonRadius !== '' && a.buttonRadius != null && Number.isFinite(Number(a.buttonRadius))) out.push(`.btn{border-radius:${Math.max(0, Math.min(50, Number(a.buttonRadius)))}px}`);
  if (a.headerBlur !== '' && a.headerBlur != null && Number.isFinite(Number(a.headerBlur))) out.push(`.site-header{backdrop-filter:blur(${Math.max(0, Math.min(24, Number(a.headerBlur)))}px)}`);
  return out.join('');
}

function logo(ctx, sizes) {
  const src = ctx.site?.settings?.logo || 'images/yaanam-routes-logo.png';
  return images.img(src, { alt: `${seo.brand(ctx.site)} logo`, sizes, widths: [96, 144, 192], fallbackWidth: 144, eager: true, media: ctx.media });
}

function header(ctx) {
  const s = ctx.site?.settings || {};
  const nav = arr(ctx.site?.navigation).filter((x) => x && x.enabled !== false && x.label);
  const links = nav.map((x, i) => `<a ${i === nav.length - 1 && x.style === 'primary' ? 'class="btn btn-primary" ' : ''}href="${esc(href(x.href))}">${esc(x.label)}</a>`).join('');
  return `<header class="site-header"><div class="container nav-wrap"><a class="brand" href="/" aria-label="${esc(seo.brand(ctx.site))} home">${logo(ctx, '58px')}<span class="brand-copy"><strong>${esc(s.siteName || 'YAANAM ROUTES')}</strong><small>${esc(s.tagline || 'A Route to Remember')}</small></span></a><button class="menu-btn" aria-label="Open menu" aria-expanded="false" aria-controls="site-nav">☰</button><nav class="nav" id="site-nav" aria-label="Primary navigation">${links}</nav></div></header>`;
}

function contactLinks(c) {
  const parts = [];
  if (c.phone1) parts.push(`<a href="tel:+${digits(c.phone1)}">${esc(c.phone1)}</a>`);
  if (c.phone2) parts.push(`<a href="tel:+${digits(c.phone2)}">${esc(c.phone2)}</a>`);
  if (c.email) parts.push(`<a href="mailto:${esc(c.email)}">${esc(c.email)}</a>`);
  if (c.instagram) parts.push(`<a href="${esc(c.instagram)}" target="_blank" rel="noopener">Instagram</a>`);
  const out = parts.join('<br>');
  return c.address ? `${out}</p><address>${esc(c.address).replace(/\n/g, '<br>')}</address><p>` : out;
}

function footer(ctx) {
  const f = ctx.site?.footer || {};
  const s = ctx.site?.settings || {};
  const c = ctx.site?.contact || {};
  const link = (x) => `<a href="${esc(href(x.href))}">${esc(x.label)}</a>`;
  const enabled = (list) => arr(list).filter((x) => x && x.enabled !== false && x.label);
  return `<footer class="footer"><div class="container footer-grid"><div><div class="footer-brand">${logo(ctx, '68px')}<div><strong>${esc(s.siteName || 'YAANAM ROUTES')}</strong><small>${esc(s.tagline || 'A Route to Remember')}</small></div></div><p>${esc(f.description || '')}</p></div><div><h4>Explore</h4><p>${enabled(f.exploreLinks).map(link).join('<br>')}</p></div><div><h4>Popular Destinations</h4><p>${enabled(f.popularDestinations).map(link).join('<br>')}</p></div><div><h4>Contact</h4><p>${contactLinks(c)}</p></div></div><div class="container copyright">${esc(f.copyright || '© Yaanam Routes. All rights reserved.')} · <a href="/credits.html">Photo credits</a></div></footer>`;
}

/**
 * @param {object} ctx  { site, media, siteUrl, isProd, favicon }
 * @param {object} page { title, description, path, image, type, noindex, main, bodyAttrs, css, preload, schema, slides }
 */
function layout(ctx, page) {
  const favicon = ctx.site?.seo?.favicon ? images.url(ctx.site.seo.favicon, { width: 64 }) : '';
  const css = appearanceCss(ctx.site?.appearance) + (page.css || '') +
    // Lets width/height attributes reserve space (CLS) without overriding any existing rule.
    ':where(img[width][height]){height:auto}' +
    // Bug fix: .journey-card .card-body>a set teal text on teal "Request a Quote" buttons (invisible label).
    '.journey-card .card-body>a.btn-primary{color:#fff}' +
    // Optional photo slots (only rendered when a photo is set in the admin), styled like existing cards.
    '.traveller.has-photo{padding:0;overflow:hidden}.traveller.has-photo .traveller-body{padding:20px 24px 24px}.traveller-photo{width:100%;aspect-ratio:4/3;object-fit:cover}' +
    '.about-photo{width:100%;aspect-ratio:16/10;object-fit:cover;border-radius:var(--radius);box-shadow:var(--shadow);margin-bottom:24px}' +
    '.place-card figcaption{padding:14px 20px;color:var(--muted);font-size:14px}' +
    // Enquiry form: optional markers and confirmation message.
    '.optional{font-weight:400;color:var(--muted)}.form-note{margin:14px 0 0;padding:12px 14px;border-radius:12px;background:var(--mint);color:var(--navy);font-size:14px}' +
    '.skip-link{position:absolute;left:-9999px;top:0;z-index:100;background:#fff;color:#073B4C;padding:10px 14px;border-radius:8px}.skip-link:focus{left:12px;top:12px}';
  const slides = page.slides ? `<script type="application/json" id="hero-slides">${JSON.stringify(page.slides).replace(/</g, '\\u003c')}</script>` : '';
  const cloud = images.getCloudName();
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">` +
    seo.headTags({ site: ctx.site, siteUrl: ctx.siteUrl, title: page.title, description: page.description, path: page.path, image: page.image, type: page.type, noindex: page.noindex || !ctx.isProd || ctx.editMode }) +
    `<meta name="theme-color" content="#073B4C">` +
    (favicon ? `<link rel="icon" href="${esc(favicon)}">` : '') +
    (cloud ? '<link rel="preconnect" href="https://res.cloudinary.com"><link rel="dns-prefetch" href="https://res.cloudinary.com">' : '') +
    (page.preload || '') +
    `<link rel="stylesheet" href="/style.css"><link rel="stylesheet" href="/css/refresh.css">` +
    `<style>${css}</style>` +
    (page.schema || '') +
    `</head><body${page.bodyAttrs ? ' ' + page.bodyAttrs : ''}><a class="skip-link" href="#main">Skip to content</a>` +
    header(ctx) +
    `<main id="main">${page.main}</main>` +
    footer(ctx) +
    slides +
    `<script src="/js/site.js" defer></script>` +
    (ctx.editMode ? '<link rel="stylesheet" href="/admin/inline-edit.css"><script src="/admin/inline-edit.js" defer></script>' : '') +
    `</body></html>`;
}

/** Shared FAQ block (new; only rendered when FAQs are entered in the admin). Uses existing card styles. */
function faqSection(faqs, { className = 'section', title = 'Frequently asked questions' } = {}) {
  const list = arr(faqs).filter((f) => f && f.question && f.answer);
  if (!list.length) return '';
  return `<section class="${className}" id="faq"><div class="container"><div class="section-head"><span class="tag">FAQ</span><h2>${esc(title)}</h2></div><div class="grid grid-2">${list.map((f) => `<article class="card icon-card"><h3>${esc(f.question)}</h3><p>${esc(f.answer)}</p></article>`).join('')}</div></div></section>`;
}

module.exports = { layout, faqSection, contactLinks, waUrl };
