'use strict';
/**
 * Per-page metadata and schema.org JSON-LD for search engines (SEO),
 * answer engines (AEO) and generative search (GEO).
 * Only facts that are visible on the page or entered in the admin are emitted.
 */
const { esc, arr, digits, jsonLd, truncate } = require('./html');
const images = require('./images');

function absolute(siteUrl, path) {
  return siteUrl + (path.startsWith('/') ? path : '/' + path);
}

function brand(site) {
  return site?.seo?.brandName || 'Yaanam Routes';
}

function headTags({ site, siteUrl, title, description, path, image, type = 'website', noindex = false }) {
  const canonical = absolute(siteUrl, path);
  const ogImage = images.socialImage(image || site?.seo?.socialImage, siteUrl);
  const desc = truncate(description, 160);
  const tags = [
    `<title>${esc(title)}</title>`,
    `<meta name="description" content="${esc(desc)}">`,
    `<link rel="canonical" href="${esc(canonical)}">`,
    `<meta name="robots" content="${noindex ? 'noindex,nofollow' : 'index,follow,max-image-preview:large,max-snippet:-1'}">`,
    `<meta property="og:type" content="${esc(type)}">`,
    `<meta property="og:site_name" content="${esc(brand(site))}">`,
    `<meta property="og:locale" content="en_IN">`,
    `<meta property="og:title" content="${esc(title)}">`,
    `<meta property="og:description" content="${esc(desc)}">`,
    `<meta property="og:url" content="${esc(canonical)}">`,
  ];
  if (ogImage) {
    tags.push(`<meta property="og:image" content="${esc(ogImage)}">`);
    if (images.kind(image || site?.seo?.socialImage) === 'cloudinary') tags.push('<meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">');
  }
  tags.push(`<meta name="twitter:card" content="${ogImage ? 'summary_large_image' : 'summary'}">`);
  tags.push(`<meta name="twitter:title" content="${esc(title)}">`, `<meta name="twitter:description" content="${esc(desc)}">`);
  if (ogImage) tags.push(`<meta name="twitter:image" content="${esc(ogImage)}">`);
  return tags.join('');
}

function logoUrl(src, siteUrl) {
  const k = images.kind(src);
  if (k === 'none') return undefined;
  if (k === 'cloudinary') return images.url(src, { width: 512 }) || undefined;
  return images.socialImage(src, siteUrl) || undefined;
}

function organization(site, siteUrl) {
  const c = site?.contact || {};
  const b = site?.business || {};
  const phones = [c.phone1, c.phone2].filter(Boolean);
  const org = {
    '@type': ['TravelAgency', 'LocalBusiness'],
    '@id': siteUrl + '/#organization',
    name: b.legalName || brand(site),
    alternateName: site?.settings?.siteName || undefined,
    slogan: site?.settings?.tagline || undefined,
    description: b.description || site?.seo?.homeDescription || undefined,
    url: siteUrl + '/',
    logo: logoUrl(site?.settings?.logo, siteUrl),
    image: images.socialImage(site?.seo?.socialImage, siteUrl) || undefined,
    email: c.email || undefined,
    telephone: phones[0] ? '+' + digits(phones[0]) : undefined,
    priceRange: b.priceRange || undefined,
    foundingDate: b.foundingYear ? String(b.foundingYear) : undefined,
    areaServed: arr(b.areaServed).filter(Boolean).map((name) => ({ '@type': 'Country', name })),
    sameAs: [...new Set([...arr(b.sameAs), c.instagram].filter(Boolean))],
    contactPoint: phones.map((p) => ({ '@type': 'ContactPoint', telephone: '+' + digits(p), contactType: 'customer service', availableLanguage: ['English'], areaServed: arr(b.areaServed) })),
  };
  if (b.streetAddress || b.locality || b.region || b.postalCode) {
    org.address = {
      '@type': 'PostalAddress',
      streetAddress: b.streetAddress || undefined,
      addressLocality: b.locality || undefined,
      addressRegion: b.region || undefined,
      postalCode: b.postalCode || undefined,
      addressCountry: b.country || 'IN',
    };
  }
  return org;
}

function website(site, siteUrl) {
  return { '@type': 'WebSite', '@id': siteUrl + '/#website', url: siteUrl + '/', name: brand(site), inLanguage: 'en-IN', publisher: { '@id': siteUrl + '/#organization' } };
}

function breadcrumbs(siteUrl, items) {
  return {
    '@type': 'BreadcrumbList',
    itemListElement: items.map((it, i) => ({ '@type': 'ListItem', position: i + 1, name: it.name, item: absolute(siteUrl, it.path) })),
  };
}

function faqPage(faqs, siteUrl, path) {
  const list = arr(faqs).filter((f) => f && f.question && f.answer);
  if (!list.length) return null;
  return {
    '@type': 'FAQPage',
    '@id': absolute(siteUrl, path) + '#faq',
    mainEntity: list.map((f) => ({ '@type': 'Question', name: f.question, acceptedAnswer: { '@type': 'Answer', text: f.answer } })),
  };
}

function webPage(siteUrl, path, name, description, extra = {}) {
  return {
    '@type': 'WebPage',
    '@id': absolute(siteUrl, path) + '#webpage',
    url: absolute(siteUrl, path),
    name,
    description: truncate(description, 300) || undefined,
    isPartOf: { '@id': siteUrl + '/#website' },
    about: { '@id': siteUrl + '/#organization' },
    inLanguage: 'en-IN',
    ...extra,
  };
}

function destinationNode(d, siteUrl, path) {
  return {
    '@type': 'TouristDestination',
    '@id': absolute(siteUrl, path) + '#destination',
    name: d.name,
    description: d.description || d.identity || undefined,
    url: absolute(siteUrl, path),
    image: images.socialImage(d.hero || d.card, siteUrl) || undefined,
    containedInPlace: d.region === 'International' ? { '@type': 'Country', name: d.name } : { '@type': 'Country', name: 'India' },
    includesAttraction: arr(d.places).filter((p) => p.title).map((p) => ({
      '@type': 'TouristAttraction',
      name: p.title,
      description: p.text || undefined,
      image: images.socialImage(p.image, siteUrl) || undefined,
    })),
  };
}

function tripNode(p, dest, siteUrl, path) {
  const node = {
    '@type': 'TouristTrip',
    '@id': absolute(siteUrl, path) + '#trip',
    name: p.name,
    description: p.overview || p.summary || undefined,
    url: absolute(siteUrl, path),
    image: images.socialImage(p.image, siteUrl) || undefined,
    provider: { '@id': siteUrl + '/#organization' },
    touristType: arr(p.touristTypes).length ? p.touristTypes : undefined,
  };
  const days = arr(p.itinerary).filter((d) => d.day || d.text);
  if (days.length) {
    node.itinerary = {
      '@type': 'ItemList',
      numberOfItems: days.length,
      itemListElement: days.map((d, i) => ({ '@type': 'ListItem', position: i + 1, name: d.day || `Day ${i + 1}`, description: d.text || undefined })),
    };
  }
  if (dest) node.subjectOf = { '@id': absolute(siteUrl, `/destinations/${dest.slug}.html`) + '#destination' };
  const price = String(p.price || '').replace(/[,\s]/g, '').match(/^(?:₹|INR|Rs\.?)?(\d+(?:\.\d+)?)$/i);
  if (price) node.offers = { '@type': 'Offer', price: price[1], priceCurrency: 'INR', availability: 'https://schema.org/InStock', url: absolute(siteUrl, path) };
  return node;
}

function graph(nodes) {
  const clean = JSON.parse(JSON.stringify({ '@context': 'https://schema.org', '@graph': nodes.filter(Boolean) }));
  return `<script type="application/ld+json">${jsonLd(clean)}</script>`;
}

module.exports = { headTags, organization, website, breadcrumbs, faqPage, webPage, destinationNode, tripNode, graph, brand, absolute };
