'use strict';
const { esc, arr, digits, waUrl, href, excerpt } = require('../lib/html');
const images = require('../lib/images');
const seo = require('../lib/seo');
const { layout, faqSection } = require('./layout');
const { cms } = require('../lib/refs');

/** Homepage sections that can be reordered / hidden in the admin (the hero always stays first). */
const SECTIONS = [
  { id: 'valueStrip', label: 'Value strip (five points under the hero)' },
  { id: 'about', label: 'About' },
  { id: 'why', label: 'Why Yaanam Routes' },
  { id: 'destinations', label: 'Destinations (International & India)' },
  { id: 'featured', label: 'Featured journeys' },
  { id: 'customerJourneys', label: 'Customer journeys (photo gallery)' },
  { id: 'testimonials', label: 'Traveller stories' },
  { id: 'travellers', label: 'Who is this journey for?' },
  { id: 'cta', label: 'Call-to-action band' },
  { id: 'faq', label: 'FAQ' },
  { id: 'contact', label: 'Plan your journey (enquiry form)' },
];

function sectionOrder(h) {
  const ids = SECTIONS.map((x) => x.id);
  const chosen = arr(h.sectionOrder).filter((id) => ids.includes(id));
  const order = [...new Set([...chosen, ...ids])];
  const hidden = new Set(arr(h.hiddenSections));
  return order.filter((id) => !hidden.has(id));
}

const SIZES_GRID4 = '(max-width: 760px) calc(100vw - 36px), (max-width: 1000px) calc(50vw - 36px), 290px';
const SIZES_FEATURE = '(max-width: 1000px) calc(100vw - 48px), 640px';
const SIZES_GRID3 = '(max-width: 760px) calc(100vw - 36px), 400px';

function renderHome(ctx) {
  const { site, destinations, packages, media, siteUrl } = ctx;
  const h = site.homepage || {};
  const c = site.contact || {};
  const hero = h.hero || {};
  const slides = arr(hero.slides).filter(Boolean);
  const bg = images.backgroundCover('.hero-home', slides[0] || 'images/photos/maldives/hero.jpg');

  const intl = destinations.filter((x) => x.region === 'International');
  const india = destinations.filter((x) => x.region !== 'International');

  const e = (ref) => cms(ctx, 'site:homepage.' + ref);
  const heroHtml = `<section class="hero hero-home"><div class="container"><div class="hero-copy"><div class="eyebrow"${e('hero.eyebrow')}>${esc(hero.eyebrow)}</div><h1${e('hero.title')}>${esc(hero.title).replace(/\n/g, '<br>')}</h1><p${e('hero.text')}>${esc(hero.text)}</p><div class="actions"><a class="btn btn-primary" href="${esc(href(hero.primaryLink || 'destinations.html'))}"${e('hero.primaryText')}>${esc(hero.primaryText || 'Explore Destinations')}</a><a class="btn btn-secondary" href="${esc(href(hero.secondaryLink || '#contact'))}"${e('hero.secondaryText')}>${esc(hero.secondaryText || 'Plan Your Journey')}</a></div></div></div></section>`;

  const strip = `<section class="value-strip"><div class="container value-grid">${arr(h.valueStrip).map((x, i) => `<div><strong${e(`valueStrip.${i}.title`)}>${esc(x.title)}</strong><span${e(`valueStrip.${i}.text`)}>${esc(x.text)}</span></div>`).join('')}</div></section>`;

  const a = h.about || {};
  const about = `<section class="section" id="about"><div class="container split"><div><span class="tag"${e('about.tag')}>${esc(a.tag)}</span><h2${e('about.title')}>${esc(a.title)}</h2><p class="quote"${e('about.quote')}>${esc(a.quote)}</p></div><div>${a.image ? images.img(a.image, { className: 'about-photo', alt: a.imageAlt || a.title || 'Travelling with Yaanam Routes', sizes: '(max-width: 760px) calc(100vw - 36px), 580px', media }) : ''}${arr(a.paragraphs).map((p, i) => `<p${e(`about.paragraphs.${i}`)}>${esc(p)}</p>`).join('')}</div></div></section>`;

  const w = h.why || {};
  const why = `<section class="section section-sand" id="experiences"><div class="container"><div class="section-head"><span class="tag"${e('why.tag')}>${esc(w.tag)}</span><h2${e('why.title')}>${esc(w.title)}</h2><p${e('why.text')}>${esc(w.text)}</p></div><div class="grid grid-5">${arr(w.items).map((x, i) => `<div class="card icon-card"><div class="icon">${String(i + 1).padStart(2, '0')}</div><h3${e(`why.items.${i}.title`)}>${esc(x.title)}</h3><p${e(`why.items.${i}.text`)}>${esc(x.text)}</p></div>`).join('')}</div></div></section>`;

  const ds = h.destinationsSection || {};
  const dest = `<section class="section" id="destinations"><div class="container"><div class="section-head"><span class="tag"${e('destinationsSection.tag')}>${esc(ds.tag || 'Our Destinations')}</span><h2${e('destinationsSection.title')}>${esc(ds.title || 'Explore extraordinary destinations.')}</h2><p${e('destinationsSection.text')}>${esc(ds.text || 'From tropical islands to snow-capped mountains, royal heritage to serene backwaters.')}</p></div>${intl.map((x) => `<div class="destination-feature"><a href="/destinations/${esc(x.slug)}.html">${images.img(x.card || x.hero, { alt: `${x.name} travel destination`, sizes: SIZES_FEATURE, media })}<div><span class="tag">International · Honeymoon</span><h3>${esc(x.name)}</h3><p>${esc(x.identity || 'Experiential travel')}</p><strong>Explore ${esc(x.name)} →</strong></div></a></div>`).join('')}<h3 class="subhead" id="india">India</h3><div class="grid grid-4 small-dest-grid">${india.map((x) => `<article class="card dest-card">${images.img(x.card || x.hero, { alt: `${x.name} travel destination`, sizes: SIZES_GRID4, media })}<div class="card-body"><span class="tag">India</span><h3${cms(ctx, `destination:${x.slug}:name`)}>${esc(x.name)}</h3><h4 class="dest-identity"${cms(ctx, `destination:${x.slug}:identity`)}>${esc(x.identity || 'Experiential Travel')}</h4><p>${esc(excerpt(x.description))}</p><a class="btn btn-secondary" href="/destinations/${esc(x.slug)}.html">Explore ${esc(x.name)}</a></div></article>`).join('')}</div></div></section>`;

  const fj = h.featuredJourneys || {};
  const bySlug = new Map(packages.map((p) => [p.slug, p]));
  const chosen = arr(fj.packageSlugs).map((s) => bySlug.get(s)).filter(Boolean).slice(0, 6);
  const list = chosen.length ? chosen : packages.slice(0, 4);
  const destName = (p) => destinations.find((d) => d.slug === p.destinationSlug)?.name || p.destinationSlug;
  const waMsg = (p) => `Hello Yaanam Routes, I am interested in the ${p.name} package. Please share the itinerary, available dates and quotation.`;
  const mailto = (p) => `mailto:${c.email}?subject=${encodeURIComponent('Enquiry – ' + p.name)}&body=${encodeURIComponent(`Hello Yaanam Routes,\n\nI am interested in the ${p.name} package. Please share the itinerary, available dates and quotation.\n\nThank you.`)}`;
  const featured = `<section class="section section-mint" id="featured"><div class="container"><div class="section-head"><span class="tag"${e('featuredJourneys.tag')}>${esc(fj.tag || 'Featured Journeys')}</span><h2${e('featuredJourneys.title')}>${esc(fj.title || 'Handpicked ways to experience a place.')}</h2><p${e('featuredJourneys.text')}>${esc(fj.text || 'Starting points for journeys that can be personalised around you.')}</p></div><div class="grid grid-4 featured-grid">${list.map((p) => `<article class="card journey-card">${images.img(p.image || `images/photos/${p.destinationSlug}/hero.jpg`, { alt: p.name, sizes: SIZES_GRID4, media })}<div class="card-body"><span class="tag">${esc(destName(p))}</span><h3${cms(ctx, `package:${p.slug}:name`)}>${esc(p.name)}</h3><p${cms(ctx, `package:${p.slug}:summary`)}>${esc(p.summary || p.overview || 'A personalised journey shaped around you.')}</p><div class="featured-actions"><a class="btn btn-secondary" href="/packages/${esc(p.slug)}.html">View Package</a><a class="btn btn-primary" target="_blank" rel="noopener" href="${esc(c.whatsapp ? waUrl(c.whatsapp, waMsg(p)) : '#contact')}">WhatsApp Enquiry</a><a class="btn btn-secondary" href="${esc(c.email ? mailto(p) : '#contact')}">Email Enquiry</a></div></div></article>`).join('')}</div></div></section>`;

  // Customer journeys & testimonials: rendered only when content exists
  // (the legacy page showed "No customer journeys have been selected yet." placeholders publicly).
  const cj = h.customerJourneys || {};
  const photos = arr(cj.photos).filter((x) => x && x.image);
  const customer = photos.length ? `<section id="customer-journeys" class="section section-sand"><div class="container"><div class="section-head"><span class="tag">${esc(cj.tag)}</span><h2>${esc(cj.title)}</h2><p>${esc(cj.text)}</p></div><div class="grid grid-4 customer-gallery">${photos.map((x) => `<article class="card">${images.img(x.image, { alt: x.alt || x.journeyTitle || x.destination || 'Yaanam Routes customer journey', sizes: SIZES_GRID4, media, style: 'width:100%;aspect-ratio:4/3;object-fit:cover' })}<div class="card-body"><span class="tag">${esc(x.destination || 'Customer Journey')}</span>${x.journeyTitle ? `<h3>${esc(x.journeyTitle)}</h3>` : ''}${x.story ? `<p>${esc(x.story)}</p>` : ''}</div></article>`).join('')}</div></div></section>` : '';

  const t = h.testimonials || {};
  const items = arr(t.items).filter((x) => x && x.quote && x.featured !== false);
  const testimonials = items.length ? `<section id="testimonials" class="section"><div class="container"><div class="section-head"><span class="tag">${esc(t.tag || 'Traveller Stories')}</span><h2>${esc(t.title || 'What our travellers remember.')}</h2></div><div class="grid grid-3">${items.map((x) => `<article class="card">${x.image ? images.img(x.image, { alt: `${x.name || 'Traveller'} testimonial`, sizes: SIZES_GRID3, media, style: 'width:100%;aspect-ratio:4/3;object-fit:cover' }) : ''}<div class="card-body"><p class="quote">“${esc(x.quote)}”</p><h3>${esc(x.name || 'Traveller')}</h3><span class="tag">${esc(x.destination || 'Yaanam Routes')}</span></div></article>`).join('')}</div></div></section>` : '';

  const tr = h.travellers || {};
  const travellers = `<section class="section" id="travellers"><div class="container"><div class="section-head"><span class="tag"${e('travellers.tag')}>${esc(tr.tag || 'Who Is This Journey For?')}</span><h2${e('travellers.title')}>${esc(tr.title || 'Journeys for every kind of traveller.')}</h2></div><div class="grid grid-5 traveller-grid">${arr(tr.items).map((x, i) => (x.image
    ? `<div class="traveller has-photo">${images.img(x.image, { className: 'traveller-photo', alt: `${x.title} travelling with Yaanam Routes`, sizes: '(max-width: 760px) calc(100vw - 36px), (max-width: 1000px) calc(50vw - 36px), 230px', media })}<div class="traveller-body"><h3${e(`travellers.items.${i}.title`)}>${esc(x.title)}</h3><p${e(`travellers.items.${i}.text`)}>${esc(x.text)}</p></div></div>`
    : `<div class="traveller"><h3${e(`travellers.items.${i}.title`)}>${esc(x.title)}</h3><p${e(`travellers.items.${i}.text`)}>${esc(x.text)}</p></div>`)).join('')}</div></div></section>`;

  const cta = h.cta || {};
  const ctaHtml = cta.enabled && cta.title ? `<section class="section" id="home-cta"><div class="container custom"><span class="eyebrow"${e('cta.eyebrow')}>${esc(cta.eyebrow)}</span><h2${e('cta.title')}>${esc(cta.title)}</h2><p${e('cta.text')}>${esc(cta.text)}</p><a class="btn btn-primary" href="${esc(href(cta.link || '#contact'))}">${esc(cta.button || 'Plan My Journey')}</a></div></section>` : '';

  const faq = faqSection(h.faqs, { className: 'section' });

  const ps = h.planSection || {};
  const destOptions = [...intl, ...india].map((d) => `<option>${esc(d.name)}</option>`).join('') + '<option>Not sure yet</option>';
  const styles = ['Experiential', 'Honeymoon / Romance', 'Wellness', 'Culture & Heritage', 'Nature & Wildlife', 'Adventure', 'Luxury', 'Relaxed / Slow Travel'];
  const steps = arr(ps.steps).filter((x) => x && x.title).length ? arr(ps.steps).filter((x) => x && x.title) : [
    { title: 'Tell us your idea', text: 'Dates, travellers and the experiences you care about. Rough plans are fine.' },
    { title: 'Get a tailored route', text: 'A planner replies with a suggested itinerary and options to adjust.' },
    { title: 'Refine and confirm', text: 'Change anything until it feels right. Pricing is confirmed before you book.' },
  ];
  const usingDefaultSteps = !arr(ps.steps).filter((x) => x && x.title).length;
  const phones = [c.phone1, c.phone2].filter(Boolean).map((p, i) => `<a href="tel:+${digits(p)}"${cms(ctx, `site:contact.phone${i + 1}`)}>${esc(p)}</a>`).join('<br>');
  const wa = waUrl(c.whatsapp, 'Hello Yaanam Routes, I would like to plan a journey.');
  const contactCard = `<div class="contact-card">` +
    (wa ? `<div class="row"><span class="ic" aria-hidden="true">✆</span><div><span class="lbl">WhatsApp &amp; phone</span>${phones || `<a href="${esc(wa)}" target="_blank" rel="noopener">${esc(c.whatsapp)}</a>`}</div></div>` : (phones ? `<div class="row"><span class="ic" aria-hidden="true">✆</span><div><span class="lbl">Phone</span>${phones}</div></div>` : '')) +
    (c.email ? `<div class="row"><span class="ic" aria-hidden="true">✉</span><div><span class="lbl">Email</span><a href="mailto:${esc(c.email)}"${cms(ctx, 'site:contact.email')}>${esc(c.email)}</a></div></div>` : '') +
    (c.address ? `<div class="row"><span class="ic" aria-hidden="true">⌖</span><div><span class="lbl">Office</span><address${cms(ctx, 'site:contact.address')}>${esc(c.address).replace(/\n/g, '<br>')}</address>${c.mapUrl ? `<a href="${esc(c.mapUrl)}" target="_blank" rel="noopener" style="font-weight:600;font-size:14px">Open in Maps →</a>` : ''}</div></div>` : '') +
    (c.hours || c.responseTime ? `<div class="row"><span class="ic" aria-hidden="true">◷</span><div><span class="lbl">Hours</span>${c.hours ? `<span style="display:block;color:var(--navy);font-weight:700"${cms(ctx, 'site:contact.hours')}>${esc(c.hours)}</span>` : ''}${c.responseTime ? `<span style="display:block;color:var(--muted);font-size:14.5px"${cms(ctx, 'site:contact.responseTime')}>${esc(c.responseTime)}</span>` : ''}</div></div>` : '') +
    `</div>`;
  const f = (id, label, input, { optional = false, full = false } = {}) => `<div class="${full ? 'full' : ''}"><label for="tf-${id}">${label}${optional ? ' <span class="optional">(optional)</span>' : ''}</label>${input}</div>`;
  const contact = `<section class="section section-sand" id="contact"><div class="container contact"><div class="contact-intro"><span class="tag"${e('planSection.tag')}>${esc(ps.tag || 'Plan Your Journey')}</span><h2${e('planSection.title')}>${esc(ps.title || 'Tell us how you want to travel.')}</h2><p${e('planSection.text')}>${esc(ps.text || '')}</p>` +
    `<ol class="enquiry-steps">${steps.map((x, i) => `<li><div><strong${usingDefaultSteps ? '' : e(`planSection.steps.${i}.title`)}>${esc(x.title)}</strong><span${usingDefaultSteps ? '' : e(`planSection.steps.${i}.text`)}>${esc(x.text)}</span></div></li>`).join('')}</ol>` +
    contactCard + `</div>` +
    `<form class="form" id="trip-form" data-whatsapp="${esc(digits(c.whatsapp))}" action="/api/enquiries" method="post" novalidate>` +
    `<h3 class="form-title">Request your journey</h3><p class="form-sub">Takes about a minute. Fields marked optional can be left blank.</p>` +
    `<div class="form-grid">` +
    f('name', 'Name', '<input id="tf-name" name="name" autocomplete="name" required maxlength="120">') +
    f('phone', 'Phone / WhatsApp', '<input id="tf-phone" name="phone" type="tel" autocomplete="tel" placeholder="+91" required maxlength="40">') +
    f('email', 'Email', '<input id="tf-email" name="email" type="email" autocomplete="email" maxlength="160">', { optional: true }) +
    f('destination', 'Destination', `<select id="tf-destination" name="destination">${destOptions}</select>`) +
    f('dates', 'Travel dates', '<input id="tf-dates" name="dates" placeholder="e.g. 12–18 December" maxlength="120">', { optional: true }) +
    f('travellers', 'Travellers', '<input id="tf-travellers" name="travellers" type="number" min="1" max="500" inputmode="numeric" placeholder="2">', { optional: true }) +
    f('style', 'Travel style', `<select id="tf-style" name="style">${styles.map((x) => `<option>${esc(x)}</option>`).join('')}</select>`, { full: true }) +
    f('message', 'Anything special you’d like to experience?', '<textarea id="tf-message" name="message" maxlength="3000" placeholder="Tell us what would make the journey memorable..."></textarea>', { optional: true, full: true }) +
    `</div><div class="hp" aria-hidden="true"><label for="tf-website">Leave this empty</label><input id="tf-website" name="website" tabindex="-1" autocomplete="off"></div>` +
    `<button class="btn btn-primary" type="submit"${e('planSection.button')}>${esc(ps.button || 'Request My Journey')}</button>` +
    (wa ? `<a class="btn btn-whatsapp" href="${esc(wa)}" target="_blank" rel="noopener"${e('planSection.whatsappButton')}>${esc(ps.whatsappButton || 'WhatsApp Us')}</a>` : '') +
    `<ul class="form-trust"><li>No payment needed to enquire</li><li>Your details are only used to plan your trip</li>${c.responseTime ? '' : '<li>A real planner replies, not a bot</li>'}</ul>` +
    `<p class="form-note" id="trip-form-note" role="status" hidden></p></form></div></section>`;

  const blocks = { valueStrip: strip, about, why, destinations: dest, featured, customerJourneys: customer, testimonials, travellers, cta: ctaHtml, faq, contact };
  const main = heroHtml + sectionOrder(h).map((id) => blocks[id] || '').join('');

  const title = site.seo?.homeTitle || `${seo.brand(site)} | ${site.settings?.tagline || ''}`;
  const description = site.seo?.homeDescription || site.business?.description || '';
  const schema = seo.graph([
    seo.organization(site, siteUrl),
    seo.website(site, siteUrl),
    seo.webPage(siteUrl, '/', title, description, {
      '@type': ['WebPage', 'CollectionPage'],
      mainEntity: {
        '@type': 'ItemList',
        name: 'Destinations',
        itemListElement: destinations.map((d, i) => ({ '@type': 'ListItem', position: i + 1, name: d.name, url: seo.absolute(siteUrl, `/destinations/${d.slug}.html`) })),
      },
    }),
    seo.faqPage(h.faqs, siteUrl, '/'),
  ]);

  return layout(ctx, {
    title,
    description,
    path: '/',
    image: site.seo?.socialImage || slides[0],
    main,
    css: bg.css,
    preload: bg.preload,
    schema,
    slides: slides.length > 1 ? { interval: Number(hero.interval) || 5000, items: slides.map(images.slideSet) } : null,
  });
}

module.exports = { renderHome, SECTIONS, sectionOrder, SIZES_GRID4, SIZES_GRID3 };
