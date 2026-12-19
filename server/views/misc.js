'use strict';
const { esc, truncate } = require('../lib/html');
const images = require('../lib/images');
const { layout } = require('./layout');

function renderError(ctx, { status = 404, heading = 'This route does not exist.', text = 'The page may have moved. Explore our destinations or tell us how you want to travel.' } = {}) {
  const main = `<section class="section"><div class="container"><div class="custom"><span class="eyebrow">${status === 404 ? 'Page not found' : 'Something went wrong'}</span><h1 style="margin:0 0 12px">${esc(heading)}</h1><p>${esc(text)}</p><div class="actions"><a class="btn btn-primary" href="/destinations.html">Explore Destinations</a><a class="btn btn-secondary" href="/#contact">Plan Your Journey</a></div></div></div></section>`;
  return layout(ctx, { title: `${status === 404 ? 'Page not found' : 'Error'} | Yaanam Routes`, description: text, path: '/', main, noindex: true });
}

/** Photo credits (required by CC BY / CC BY-SA licences of the Wikimedia Commons photos). */
function renderCredits(ctx, credits) {
  const rows = Object.entries(credits || {});
  const link = (url, text) => (/^https:\/\//.test(url || '') ? `<a href="${esc(url)}" target="_blank" rel="noopener">${esc(text)}</a>` : esc(text));
  const main = `<section class="section"><div class="container"><div class="section-head"><span class="tag">Credits</span><h1 style="font-size:clamp(32px,3.6vw,44px);line-height:1.12;color:var(--navy);margin:0 0 14px">Photo credits</h1><p>Photos on this website are from Wikimedia Commons, used under the licences shown. Click a photo name to see its original page.</p></div>` +
    (rows.length ? `<div style="overflow-x:auto"><table style="width:100%;border-collapse:collapse;font-size:15px"><thead><tr style="text-align:left;color:var(--navy)"><th style="padding:10px 12px;border-bottom:2px solid var(--line)">Used for</th><th style="padding:10px 12px;border-bottom:2px solid var(--line)">Photo</th><th style="padding:10px 12px;border-bottom:2px solid var(--line)">Author</th><th style="padding:10px 12px;border-bottom:2px solid var(--line)">Licence</th></tr></thead><tbody>${rows.map(([, c]) => `<tr><td style="padding:9px 12px;border-bottom:1px solid var(--line)">${esc(c.usedFor)}</td><td style="padding:9px 12px;border-bottom:1px solid var(--line)">${link(c.page, String(c.file || '').replace(/^File:/, ''))}</td><td style="padding:9px 12px;border-bottom:1px solid var(--line)">${esc(c.artist)}</td><td style="padding:9px 12px;border-bottom:1px solid var(--line)">${link(c.licenseUrl, c.license)}</td></tr>`).join('')}</tbody></table></div>` : '<p>No third-party photos are in use.</p>') +
    `</div></section>`;
  return layout(ctx, { title: 'Photo credits | Yaanam Routes', description: 'Credits and licences for the photos used on the Yaanam Routes website.', path: '/credits.html', main });
}

/** Minimal page used before the database has been seeded. */
function renderSetupNeeded() {
  return '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Setup needed | Yaanam Routes</title><link rel="stylesheet" href="/style.css"></head><body><main><section class="section"><div class="container"><div class="custom"><span class="eyebrow">Setup needed</span><h2>The website content has not been imported yet.</h2><p>Run <code>npm run seed</code> once to load the existing content into MongoDB Atlas and upload images to Cloudinary, then reload this page.</p></div></div></section></main></body></html>';
}

function robotsTxt({ siteUrl, isProd }) {
  if (!isProd) {
    return '# Non-production environment: keep out of search indexes.\nUser-agent: *\nDisallow: /\n';
  }
  // Search engines and AI/answer-engine crawlers are explicitly welcome (GEO/AEO).
  const aiBots = ['Googlebot', 'Bingbot', 'GPTBot', 'OAI-SearchBot', 'ChatGPT-User', 'ClaudeBot', 'Claude-SearchBot', 'PerplexityBot', 'Google-Extended', 'Applebot-Extended'];
  return [
    'User-agent: *',
    'Allow: /',
    'Disallow: /admin',
    'Disallow: /admin/',
    'Disallow: /api/',
    '',
    ...aiBots.flatMap((b) => [`User-agent: ${b}`, 'Allow: /', 'Disallow: /admin', 'Disallow: /api/', '']),
    `Sitemap: ${siteUrl}/sitemap.xml`,
    '',
  ].join('\n');
}

function xmlEsc(s) {
  return String(s ?? '').replace(/[<>&'"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' }[c]));
}

function sitemapXml({ siteUrl, site, destinations, packages }) {
  const iso = (d) => (d ? new Date(d).toISOString().slice(0, 10) : undefined);
  const latest = [site, ...destinations, ...packages].map((x) => x && x.updatedAt).filter(Boolean).sort().pop();
  const imageTag = (src, title) => {
    const u = images.socialImage(src, siteUrl) && (images.kind(src) === 'cloudinary' ? images.url(src, { width: 1600 }) : images.socialImage(src, siteUrl));
    return u ? `<image:image><image:loc>${xmlEsc(u)}</image:loc>${title ? `<image:title>${xmlEsc(title)}</image:title>` : ''}</image:image>` : '';
  };
  const urls = [
    { loc: '/', lastmod: iso(latest), priority: '1.0', img: imageTag(site.homepage?.hero?.slides?.[0], 'Yaanam Routes') },
    { loc: '/destinations.html', lastmod: iso(latest), priority: '0.9' },
    ...destinations.map((d) => ({ loc: `/destinations/${d.slug}.html`, lastmod: iso(d.updatedAt), priority: '0.8', img: imageTag(d.hero, d.name) })),
    ...packages.map((p) => ({ loc: `/packages/${p.slug}.html`, lastmod: iso(p.updatedAt), priority: '0.7', img: imageTag(p.image, p.name) })),
  ];
  return '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">\n' +
    urls.map((u) => `<url><loc>${xmlEsc(siteUrl + u.loc)}</loc>${u.lastmod ? `<lastmod>${u.lastmod}</lastmod>` : ''}<priority>${u.priority}</priority>${u.img || ''}</url>`).join('\n') +
    '\n</urlset>\n';
}

/** llms.txt: a plain-language map of the site for LLM-based answer engines (GEO). */
function llmsTxt({ siteUrl, site, destinations, packages }) {
  const c = site.contact || {};
  const b = site.business || {};
  const lines = [
    `# ${site.seo?.brandName || 'Yaanam Routes'}`,
    '',
    `> ${b.description || site.seo?.homeDescription || ''}`,
    '',
    `${site.seo?.homeDescription || ''} Prices are not published; every journey is quoted on request.`,
    '',
    '## Contact',
    c.phone1 ? `- Phone / WhatsApp: ${c.phone1}${c.phone2 ? `, ${c.phone2}` : ''}` : '',
    c.email ? `- Email: ${c.email}` : '',
    c.instagram ? `- Instagram: ${c.instagram}` : '',
    `- Enquiry form: ${siteUrl}/#contact`,
    '',
    '## Destinations',
    ...destinations.map((d) => `- [${d.name}](${siteUrl}/destinations/${d.slug}.html): ${String(d.identity || '').replace(/\.$/, '')}. ${truncate(d.description, 220)}`),
    '',
    '## Journeys (packages)',
    ...packages.map((p) => `- [${p.name}](${siteUrl}/packages/${p.slug}.html): ${p.duration}, ${(destinations.find((d) => d.slug === p.destinationSlug) || {}).name || p.destinationSlug}. ${truncate(p.summary || p.overview, 180)}`),
    '',
  ];
  return lines.filter((l, i, a) => !(l === '' && a[i - 1] === '')).join('\n');
}

module.exports = { renderError, renderSetupNeeded, renderCredits, robotsTxt, sitemapXml, llmsTxt };
