'use strict';
const { esc, arr, waUrl, truncate } = require('../lib/html');
const images = require('../lib/images');
const seo = require('../lib/seo');
const { layout, faqSection } = require('./layout');
const { cms } = require('../lib/refs');

function renderPackage(ctx, p) {
  const { site, destinations, media, siteUrl } = ctx;
  const d = destinations.find((x) => x.slug === p.destinationSlug);
  const destName = d ? d.name : p.destinationSlug;
  const path = `/packages/${p.slug}.html`;
  const heroSrc = p.image || `images/photos/${p.destinationSlug}/hero.jpg`;
  const wa = waUrl(site.contact?.whatsapp, `Hello Yaanam Routes, I am interested in the ${p.name} package. Please share the itinerary, available dates and quotation.`);
  const e = (ref) => cms(ctx, `package:${p.slug}:${ref}`);
  const list = (items, key) => arr(items).map((x, i) => `<li${key ? e(`${key}.${i}`) : ''}>${esc(x)}</li>`).join('');
  // Without exclusions, notes take the empty second column instead of leaving a blank "Not included".
  const notesBlock = arr(p.notes).length ? `<div><span class="tag">Important Notes</span><h2>Before you book</h2><ul>${list(p.notes, 'notes')}</ul></div>` : '';

  const main = `<section class="dest-hero">${images.img(heroSrc, { className: 'dest-hero-bg', alt: p.name, sizes: '100vw', priority: true, media, fallbackWidth: 1280 })}<div class="container"><div class="crumb">${d ? `<a href="/destinations/${esc(d.slug)}.html">${esc(destName)}</a>` : esc(destName)} · ${esc(seo.brand(site))}</div><h1${e('name')}>${esc(p.name)}</h1><p${e('duration')}>${esc(p.duration)}</p><div class="actions"><a class="btn btn-primary" href="#quote">Request a Quote</a>${wa ? `<a class="btn btn-secondary" target="_blank" rel="noopener" href="${esc(wa)}">WhatsApp Enquiry</a>` : ''}</div></div></section>` +
    `<section class="section"><div class="container"><div class="section-head"><span class="tag">Package Overview</span><h2>${esc(p.name)}</h2><p${p.overview ? e('overview') : ''}>${esc(p.overview || p.summary || 'A thoughtfully designed starting route for discovering the destination through experiences and local life.')}</p></div><div class="grid grid-3"><div class="card icon-card"><div class="icon">01</div><h3>Duration</h3><p>${esc(p.duration)}</p></div><div class="card icon-card"><div class="icon">02</div><h3>Price</h3><p>${esc(p.price || 'Request a Quote')}</p></div><div class="card icon-card"><div class="icon">03</div><h3>Style</h3><p>Experiential &amp; personalised</p></div></div></div></section>` +
    `<section class="section section-sand"><div class="container split"><div><span class="tag">Highlights</span><h2>What the route can include.</h2><ul class="list">${list(p.highlights, 'highlights')}</ul></div><div><span class="tag">Planning note</span><h2>Built around you.</h2><p${p.summary ? e('summary') : ''}>${esc(p.summary || 'Accommodation, meals, transfers and activities are arranged according to the selected plan and final quotation.')}</p></div></div></section>` +
    (arr(p.gallery).filter((g) => g && g.image).length ? `<section class="section"><div class="container"><div class="section-head"><span class="tag">Gallery</span><h2>Moments from this journey</h2></div><div class="place-grid">${arr(p.gallery).filter((g) => g && g.image).map((g) => `<figure class="place-card" style="margin:0">${images.img(g.image, { alt: g.caption || p.name, sizes: '(max-width: 760px) calc(100vw - 36px), (max-width: 1000px) calc(50vw - 35px), 400px', media })}${g.caption ? `<figcaption>${esc(g.caption)}</figcaption>` : ''}</figure>`).join('')}</div></div></section>` : '') +
    `<section class="section"><div class="container"><div class="section-head"><span class="tag">Day-by-Day Itinerary</span><h2>A sample flow</h2></div><div class="itinerary">${arr(p.itinerary).map((x, i) => `<div class="day"><strong${e(`itinerary.${i}.day`)}>${esc(x.day)}</strong><div${e(`itinerary.${i}.text`)}>${esc(x.text)}</div></div>`).join('')}</div></div></section>` +
    `<section class="section section-mint"><div class="container"><div class="grid grid-2"><div><span class="tag">Inclusions</span><h2>Included</h2><ul>${list(p.inclusions, 'inclusions')}</ul></div>${arr(p.exclusions).length ? `<div><span class="tag">Exclusions</span><h2>Not included</h2><ul>${list(p.exclusions, 'exclusions')}</ul></div>` : ''}${arr(p.exclusions).length ? '' : notesBlock}</div>${arr(p.exclusions).length && arr(p.notes).length ? `<div class="grid grid-2" style="margin-top:28px">${notesBlock}</div>` : ''}</div></section>` +
    faqSection(p.faqs, { className: 'section', title: `${p.name}: common questions` }) +
    `<section class="section" id="quote"><div class="container"><div class="custom"><span class="eyebrow">Plan This Journey</span><h2>Ready to shape ${esc(p.name)} around you?</h2><p>Send us your dates, traveller count and preferences. We'll share the current itinerary options and quotation.</p><a class="btn btn-primary" href="/#contact">Plan This Journey</a></div></div></section>`;

  const title = p.seo?.title || `${p.name} | ${seo.brand(site)}`;
  const description = p.seo?.description || truncate(`${p.name} (${p.duration}), ${destName}. ${p.summary || p.overview || ''}`, 160);
  const schema = seo.graph([
    seo.organization(site, siteUrl),
    seo.website(site, siteUrl),
    seo.webPage(siteUrl, path, title, description, {
      breadcrumb: seo.breadcrumbs(siteUrl, [
        { name: 'Home', path: '/' },
        { name: 'Destinations', path: '/destinations.html' },
        ...(d ? [{ name: d.name, path: `/destinations/${d.slug}.html` }] : []),
        { name: p.name, path },
      ]),
      mainEntity: { '@id': seo.absolute(siteUrl, path) + '#trip' },
      primaryImageOfPage: images.socialImage(heroSrc, siteUrl) || undefined,
    }),
    seo.tripNode(p, d, siteUrl, path),
    seo.faqPage(p.faqs, siteUrl, path),
  ]);

  return layout(ctx, { title, description, path, image: p.seo?.image || heroSrc, main, schema, bodyAttrs: `data-package="${esc(p.slug)}"` });
}

module.exports = { renderPackage };
