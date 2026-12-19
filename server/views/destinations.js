'use strict';
const { esc, arr, truncate } = require('../lib/html');
const images = require('../lib/images');
const seo = require('../lib/seo');
const { layout, faqSection } = require('./layout');
const { cms } = require('../lib/refs');

const SIZES_GRID3 = '(max-width: 760px) calc(100vw - 36px), 400px';
const SIZES_GRID2 = '(max-width: 760px) calc(100vw - 36px), 600px';
const SIZES_PLACES = '(max-width: 760px) calc(100vw - 36px), (max-width: 1000px) calc(50vw - 35px), 400px';
const SIZES_FEATURE = '(max-width: 1000px) calc(100vw - 48px), 640px';

function renderDirectory(ctx) {
  const { site, destinations, media, siteUrl } = ctx;
  const intl = destinations.filter((x) => x.region === 'International');
  const india = destinations.filter((x) => x.region !== 'International');
  const heroSrc = arr(site.homepage?.hero?.slides)[0] || 'images/photos/maldives/hero.jpg';
  const bg = images.backgroundCover('.directory-hero', heroSrc);

  const card = (x) => `<article class="card dest-card">${images.img(x.card || x.hero, { alt: `${x.name} travel destination`, sizes: SIZES_GRID2, media })}<div class="card-body"><span class="tag">${esc(x.region || 'India')}</span><h3>${esc(x.name)}</h3><h4 class="dest-identity">${esc(x.identity || 'Experiential Travel')}</h4><p>${esc(x.description || '')}</p><a class="btn btn-secondary" href="/destinations/${esc(x.slug)}.html">Explore ${esc(x.name)} →</a></div></article>`;
  const international = intl.map((x) => `<article class="destination-feature large"><a href="/destinations/${esc(x.slug)}.html">${images.img(x.card || x.hero, { alt: `${x.name} travel destination`, sizes: SIZES_FEATURE, media })}<div><span class="tag">International · Honeymoon · Experiential</span><h3>${esc(x.name)}</h3><h4 class="dest-identity">${esc(x.identity || 'Experiential Travel')}</h4><p>${esc(x.description || '')}</p><strong>Explore ${esc(x.name)} →</strong></div></a></article>`).join('');

  const main = `<section class="directory-hero"><div class="container"><span class="eyebrow">${esc(seo.brand(site))}</span><h1>Destinations</h1><p>Extraordinary places. Meaningful experiences.</p></div></section>` +
    (intl.length ? `<section class="section section-mint" id="international"><div class="container"><div class="section-head"><span class="tag">International</span><h2>Maldives &amp; Beyond</h2><p>Experiential journeys shaped around the places you want to feel.</p></div>${international}</div></section>` : '') +
    `<section class="section" id="india"><div class="container"><div class="section-head"><span class="tag">India</span><h2>India, experienced differently.</h2><p>Choose a destination by the feeling, story or experience you want to take home.</p></div><div class="grid grid-2 directory-grid">${india.map(card).join('')}</div></div></section>` +
    `<section class="section section-sand"><div class="container custom"><span class="eyebrow">Design Your Journey</span><h2>Not sure where to go?</h2><p>Tell us your travel style and we’ll help you find the route that fits.</p><a class="btn btn-primary" href="/#contact">Plan Your Journey →</a></div></section>`;

  const title = site.seo?.destinationsTitle || `Destinations | ${seo.brand(site)}`;
  const description = site.seo?.destinationsDescription || 'Explore experiential destinations across the Maldives and India.';
  const schema = seo.graph([
    seo.organization(site, siteUrl),
    seo.website(site, siteUrl),
    seo.webPage(siteUrl, '/destinations.html', title, description, {
      '@type': ['WebPage', 'CollectionPage'],
      breadcrumb: seo.breadcrumbs(siteUrl, [{ name: 'Home', path: '/' }, { name: 'Destinations', path: '/destinations.html' }]),
      mainEntity: { '@type': 'ItemList', itemListElement: destinations.map((d, i) => ({ '@type': 'ListItem', position: i + 1, item: seo.destinationNode(d, siteUrl, `/destinations/${d.slug}.html`) })) },
    }),
  ]);

  return layout(ctx, { title, description, path: '/destinations.html', image: heroSrc, main, css: bg.css, preload: bg.preload, schema });
}

function renderDestination(ctx, d) {
  const { site, packages, media, siteUrl } = ctx;
  const path = `/destinations/${d.slug}.html`;
  const heroSrc = d.hero || `images/photos/${d.slug}/hero.jpg`;
  const pkgs = packages.filter((p) => p.destinationSlug === d.slug);
  const e = (ref) => cms(ctx, `destination:${d.slug}:${ref}`);

  const main = `<section class="dest-hero">${images.img(heroSrc, { className: 'dest-hero-bg', alt: d.name, sizes: '100vw', priority: true, media, fallbackWidth: 1280 })}<div class="container"><div class="crumb">${esc(d.region)} · Experiential Travel</div><h1>${esc(d.name)}</h1><p${e('identity')}>${esc(d.identity || 'Experiential Travel')}</p><div class="actions"><a class="btn btn-primary" href="#journeys">Explore Journeys</a><a class="btn btn-secondary" href="/#contact">Plan My Journey</a></div></div></section>` +
    `<section class="section"><div class="container split"><div><span class="tag">${esc(d.identity || 'Experiential Travel')}</span><h2>Don’t just visit ${esc(d.name)}.</h2><p class="quote">Experience it.</p></div><div><p${e('description')}>${esc(d.description || '')}</p></div></div></section>` +
    `<section class="section section-sand"><div class="container"><div class="section-head"><span class="tag">Signature Experiences</span><h2>Experience ${esc(d.name)} your way.</h2><p>Choose the moments that make the destination meaningful to you.</p></div><div class="grid grid-3">${arr(d.experiences).map((x, i) => `<article class="card experience-card">${images.img(x.image, { alt: `${x.title} in ${d.name}`, sizes: SIZES_GRID3, media })}<div class="card-body"><h3${e(`experiences.${i}.title`)}>${esc(x.title)}</h3><p${e(`experiences.${i}.text`)}>${esc(x.text)}</p></div></article>`).join('')}</div></div></section>` +
    `<section class="section"><div class="container"><div class="section-head"><span class="tag">Places to Explore</span><h2>Build your route around what interests you.</h2><p>These are starting points, not a checklist.</p></div><div class="place-grid">${arr(d.places).map((x, i) => `<article class="place-card">${images.img(x.image, { alt: `${x.title}, ${d.name}`, sizes: SIZES_PLACES, media })}<div><h3${e(`places.${i}.title`)}>${esc(x.title)}</h3><p${e(`places.${i}.text`)}>${esc(x.text)}</p></div></article>`).join('')}</div></div></section>` +
    `<section class="section section-mint" id="journeys"><div class="container"><div class="section-head"><span class="tag">Featured Journeys</span><h2>Start with a route. Shape it your way.</h2><p>Journey ideas are starting points; final itineraries and pricing are available on request.</p></div><div class="grid grid-3">${arr(d.journeys).map((x, i) => `<article class="card journey-card">${images.img(x.image, { alt: x.title, sizes: SIZES_GRID3, media })}<div class="card-body"><span class="tag">Journey Idea</span><h3${e(`journeys.${i}.title`)}>${esc(x.title)}</h3><p${e(`journeys.${i}.text`)}>${esc(x.text)}</p><a class="btn btn-primary" href="/#contact">Request a Quote</a></div></article>`).join('')}</div></div></section>` +
    `<section class="section"><div class="container"><div class="section-head"><span class="tag">Available Packages</span><h2>Curated journeys for ${esc(d.name)}.</h2><p>No unconfirmed selling prices are advertised. Request a quote based on your dates and preferences.</p></div><div class="grid grid-3">${pkgs.map((x) => `<article class="card package-card">${images.img(x.cardImage || x.image, { className: 'package-image', alt: x.name, sizes: SIZES_GRID3, media })}<span class="duration">${esc(x.duration || 'Custom Journey')}</span><h3>${esc(x.name || x.slug)}</h3><p>${esc(x.cardText || x.summary || 'Experience-led planning with room to tailor the journey to your interests.')}</p><ul>${(arr(x.highlights).length ? arr(x.highlights).slice(0, 3) : ['Curated experiences', 'Flexible planning', 'Request a Quote']).map((h) => `<li>${esc(h)}</li>`).join('')}</ul><a class="btn btn-primary" href="/packages/${esc(x.slug)}.html">View Journey</a></article>`).join('')}</div></div></section>` +
    faqSection(d.faqs, { className: 'section', title: `Planning a trip to ${d.name}` }) +
    `<section class="section section-sand"><div class="container custom"><span class="eyebrow">Plan Your ${esc(d.name)} Journey</span><h2>Make this destination yours.</h2><p>Tell us what you want to experience, and we’ll build the route around you.</p><a class="btn btn-primary" href="/#contact">Request My Journey</a></div></section>`;

  const title = d.seo?.title || `${d.name} Experiential Travel | ${seo.brand(site)}`;
  const description = d.seo?.description || truncate(`${d.name}: ${String(d.identity || '').replace(/\.$/, '')}. ${d.description || ''}`, 160);
  const destNode = seo.destinationNode(d, siteUrl, path);
  destNode.subjectOf = pkgs.map((p) => ({ '@id': seo.absolute(siteUrl, `/packages/${p.slug}.html`) + '#trip' }));
  const schema = seo.graph([
    seo.organization(site, siteUrl),
    seo.website(site, siteUrl),
    seo.webPage(siteUrl, path, title, description, {
      breadcrumb: seo.breadcrumbs(siteUrl, [{ name: 'Home', path: '/' }, { name: 'Destinations', path: '/destinations.html' }, { name: d.name, path }]),
      mainEntity: { '@id': destNode['@id'] },
      primaryImageOfPage: images.socialImage(heroSrc, siteUrl) || undefined,
    }),
    destNode,
    ...pkgs.map((p) => seo.tripNode(p, d, siteUrl, `/packages/${p.slug}.html`)),
    seo.faqPage(d.faqs, siteUrl, path),
  ]);

  return layout(ctx, {
    title, description, path, image: d.seo?.image || heroSrc, main, schema,
    bodyAttrs: `data-destination="${esc(d.slug)}"`,
    preload: '',
  });
}

module.exports = { renderDirectory, renderDestination };
