#!/usr/bin/env node
/**
 * Fills every photo slot in scripts/seed-data/content.json with a freely licensed photo
 * from Wikimedia Commons, found through the Wikipedia article for that place/topic.
 *
 *   node scripts/fetch-wikimedia-photos.js            fetch all slots
 *   node scripts/fetch-wikimedia-photos.js --dry-run  choose photos, download nothing
 *
 * Rules: Commons-hosted JPEGs only; licence CC0 / Public domain / CC BY / CC BY-SA
 * (no NC/ND, no fair-use files); landscape; at least 1200px wide; never the same photo twice.
 * Saves to public/images/photos/…, updates content.json, and writes credits to
 * scripts/seed-data/credits.json (shown on /credits.html, which CC BY licences require).
 */
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const CONTENT = path.join(__dirname, 'seed-data', 'content.json');
const CREDITS = path.join(__dirname, 'seed-data', 'credits.json');
const UA = 'TravelSiteImageImport/1.0 (Node.js; one-off image import)';
const DRY = process.argv.includes('--dry-run');
const ONLY_FIXES = process.argv.includes('--fixes'); // redo only the slots listed in FIXES
// Slots whose first automatic pick was off-topic: re-chosen from Commons categories (location guaranteed).
const FIXES = {
  'images/photos/delhi/hero.jpg': ['Category:India Gate'],
  'images/photos/maldives/hero.jpg': ['Category:Beaches of the Maldives', 'Category:Resorts in the Maldives'],
  'images/photos/kerala/hero.jpg': ['Category:Kerala backwaters', 'Category:Houseboats in Kerala'],
  'images/photos/goa/place-3.jpg': ['Category:Palolem Beach', 'Category:Agonda Beach'],
  'images/photos/delhi/experience-6.jpg': ['Category:Lotus Temple'],
  'images/photos/maharashtra/experience-5.jpg': ['Category:Tarkarli', 'Category:Beaches in Sindhudurg district', 'Category:Konkan'],
  'images/photos/packages/maharashtra-2.jpg': ['Category:Matheran'],
  'images/photos/packages/delhi-2.jpg': ['Category:Purana Qila'],
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// slot key -> Wikipedia article titles to try, in order (later ones are fallbacks)
const D = {
  agra: {
    fallback: ['Agra', 'Taj Mahal'],
    hero: ['Taj Mahal'], card: ['Agra Fort'],
    places: { 'Taj Mahal': ['Taj Mahal'], 'Agra Fort': ['Agra Fort'], 'Mehtab Bagh': ['Mehtab Bagh'], 'Itmad-ud-Daulah': ["Tomb of I'timād-ud-Daulah"], 'Old Agra': ['Jama Masjid, Agra', 'Agra'], 'Local Craft Workshops': ['Pietra dura'] },
    experiences: [['Mughal architecture'], ['Fatehpur Sikri'], ['Zardozi', 'Pietra dura'], ['Kinari Bazaar', 'Agra'], ['Petha', 'Mughlai cuisine'], ["Akbar's tomb", 'Chini Ka Rauza']],
    journeys: [['Buland Darwaza'], ['Chini Ka Rauza'], ['Ram Bagh', 'Agra']],
  },
  delhi: {
    fallback: ['Delhi', 'New Delhi'],
    hero: ['India Gate'], card: ["Humayun's Tomb"],
    places: { 'Old Delhi': ['Chandni Chowk', 'Old Delhi'], 'Humayun’s Tomb': ["Humayun's Tomb"], 'Qutub Minar': ['Qutb Minar'], 'India Gate & Central Delhi': ['Rashtrapati Bhavan'], 'Dilli Haat & Markets': ['Dilli Haat', 'Sarojini Nagar Market'], 'New Delhi Neighbourhoods': ['Hauz Khas Complex', 'Lodhi Gardens'] },
    experiences: [['Red Fort'], ['Jama Masjid, Delhi'], ['National Museum, New Delhi', 'Crafts Museum, New Delhi'], ['Chaat', 'Paranthe Wali Gali'], ['Khari Baoli'], ['Lotus Temple']],
    journeys: [['Old Delhi'], ['Lodhi Gardens'], ['Akshardham (Delhi)', 'Purana Qila']],
  },
  goa: {
    fallback: ['Goa', 'Tourism in Goa'],
    hero: ['Palolem Beach', 'Palolem'], card: ['Basilica of Bom Jesus'],
    places: { 'Panaji & Fontainhas': ['Fontainhas', 'Panaji'], 'Old Goa': ['Se Cathedral', 'Old Goa'], 'South Goa Beaches': ['Agonda', 'Colva'], 'North Goa Coast': ['Fort Aguada'], 'Goan Villages': ['Chandor', 'Divar'], 'Spice Plantations': ['Black pepper', 'Cardamom'] },
    experiences: [['Anjuna Beach', 'Anjuna'], ['Our Lady of the Immaculate Conception Church, Panaji', 'Panaji'], ['Goan cuisine'], ['Shigmo', 'Goa Carnival'], ['Dudhsagar Falls'], ['Calangute', 'Baga, Goa']],
    journeys: [['Chapora Fort'], ['Divar'], ['Cabo de Rama', 'Cabo de Rama Fort']],
  },
  kashmir: {
    fallback: ['Kashmir Valley', 'Srinagar'],
    hero: ['Dal Lake'], card: ['Gulmarg'],
    places: { 'Srinagar & Dal Lake': ['Srinagar'], Gulmarg: ['Gulmarg'], Pahalgam: ['Pahalgam'], Sonamarg: ['Sonamarg'], 'Gurez Valley': ['Gurez', 'Gurez Valley'], 'Old Srinagar': ['Jamia Masjid, Srinagar', 'Hazratbal Shrine'] },
    experiences: [['Kolahoi Peak', 'Kolahoi Glacier'], ['Wular Lake'], ['Gulmarg Gondola'], ['Kashmir shawl', 'Pashmina'], ['Aru Valley', 'Thajiwas Glacier'], ['Kashmiri cuisine', 'Wazwan']],
    journeys: [['Shalimar Bagh, Srinagar'], ['Nishat Bagh'], ['Betaab Valley']],
  },
  kerala: {
    fallback: ['Kerala', 'Tourism in Kerala'],
    hero: ['Kerala backwaters'], card: ['Munnar'],
    places: { Munnar: ['Munnar'], 'Fort Kochi': ['Chinese fishing nets', 'Fort Kochi'], Wayanad: ['Wayanad district', 'Wayanad Wildlife Sanctuary'], Thekkady: ['Periyar National Park', 'Thekkady'], 'Alappuzha & Kumarakom': ['Alappuzha'], 'Varkala & the Coast': ['Varkala', 'Varkala Beach'] },
    experiences: [['Panchakarma', 'Ayurveda'], ['Kathakali'], ['Eravikulam National Park'], ['Kettuvallam'], ['Kolukkumalai', 'Anamudi'], ['Kovalam']],
    journeys: [['Athirappilly Falls'], ['Kumarakom'], ['Vembanad Lake']],
  },
  maharashtra: {
    fallback: ['Maharashtra', 'Mumbai'],
    hero: ['Gateway of India'], card: ['Ellora Caves'],
    places: { Mumbai: ['Chhatrapati Shivaji Terminus'], 'Lonavala & Khandala': ['Lonavala', 'Khandala'], 'Ajanta & Ellora': ['Ajanta Caves'], Mahabaleshwar: ['Mahabaleshwar'], 'Raigad & Hill Forts': ['Raigad Fort'], 'Konkan Coast': ['Ganpatipule', 'Konkan'] },
    experiences: [['Marine Drive, Mumbai'], ['Sinhagad'], ['Kailasa Temple, Ellora', 'Ellora Caves'], ['Tadoba Andhari Tiger Reserve'], ['Sindhudurg Fort'], ['Vada pav', 'Maharashtrian cuisine']],
    journeys: [['Elephanta Caves'], ['Pratapgad'], ['Tarkarli']],
  },
  maldives: {
    fallback: ['Maldives', 'Tourism in the Maldives'],
    hero: ['Maldives'], card: ['Overwater bungalow'],
    places: { 'Private Island Resorts': ['Tourism in the Maldives', 'Overwater bungalow'], 'Local Islands': ['Maafushi'], 'Coral Reefs & Lagoons': ['Coral reefs of the Maldives', 'Coral reef'], Sandbanks: ['Kaafu Atoll', 'Atoll'], 'Sunset Cruises': ['Dhoni'], 'Island Communities': ['Malé'] },
    experiences: [['North Malé Atoll', 'Kaafu Atoll'], ['Thulusdhoo'], ['Whale shark'], ['Ari Atoll'], ['Hulhumalé'], ['Maldivian cuisine']],
    journeys: [['Baa Atoll'], ['Reef manta ray'], ['Fulhadhoo', 'Dhigurah']],
  },
  rajasthan: {
    fallback: ['Rajasthan', 'Tourism in Rajasthan'],
    hero: ['Amer Fort'], card: ['Hawa Mahal'],
    places: { Jaipur: ['City Palace, Jaipur'], Jodhpur: ['Mehrangarh'], Udaipur: ['Lake Pichola'], Jaisalmer: ['Jaisalmer Fort'], Pushkar: ['Pushkar Lake'], 'Rural Rajasthan': ['Chand Baori'] },
    experiences: [['Umaid Bhawan Palace'], ['Chittor Fort'], ['Thar Desert'], ['Ghoomar', 'Kalbelia'], ['Dal baati churma', 'Rajasthani cuisine'], ['Bishnoi']],
    journeys: [['Kumbhalgarh'], ['Sam Sand Dunes', 'Jaisalmer'], ['Jal Mahal']],
  },
};
const PACKAGES = {
  'agra-1': ['Taj Mahal'], 'agra-2': ['Fatehpur Sikri'],
  'delhi-1': ["Safdarjung's Tomb"], 'delhi-2': ['Purana Qila'],
  'goa-1': ['Vagator'], 'goa-2': ['Mangueshi Temple'],
  'kashmir-1': ['Shikara'], 'kashmir-2': ['Lidder River'], 'kashmir-3': ['Vaishno Devi Temple', 'Katra, Jammu and Kashmir'],
  'kerala-1': ['Mattancherry Palace'], 'kerala-2': ['Vagamon'], 'kerala-3': ['Poovar'],
  'maharashtra-1': ['Bibi Ka Maqbara'], 'maharashtra-2': ['Matheran'],
  'maldives-1': ['Vaadhoo'], 'maldives-2': ['Hanifaru'],
  'rajasthan-1': ['Patwon Ki Haveli'], 'rajasthan-2': ['Pushkar Fair'],
};

const BAD_NAME = /(map|logo|flag|icon|seal|emblem|coat[_ ]of|diagram|plan\b|locator|signature|banner|chart|stamp|coin|banknote|commons-|wiki|svg|baedeker|painting|engraving|drawing|lithograph|illustration|sketch|aquatint|college|university|school|railway|station|airport|road|highway|hospital|office|building plan|\b1[6-8]\d\d\b|\b19[0-6]\d\b|c\.\s?1\d\d\d|portrait|selfie|statue of|bust|metro|train|\bbus\b|traffic|bombardier|locomotive|aircraft|plane\b|cabo verde|santo ant|jersey|cricket|aquarium|codice|protest|march \d|boys and girls|children|\bkids?\b)/i;
// A photo must mention the topic or the destination in its file name (keeps photos on-topic).
const DEST_WORDS = {
  agra: 'agra|taj|sikri|sikandra|itmad|itimad|mehtab|yamuna|akbar|fatehpur|chini|buland|rauza',
  delhi: 'delhi|qutb|qutub|humayun|chandni|lodhi|lodi|hauz|india gate|red fort|lal qila|jama masjid|rashtrapati|purana|safdarjung|akshardham|lotus|haat|khari baoli|connaught|mehrauli',
  goa: 'goa|panaji|panjim|fontainhas|palolem|agonda|colva|calangute|baga|anjuna|aguada|chapora|vagator|bom jesus|mangue|mangesh|divar|chandor|dudhsagar|cabo de rama|margao|mapusa',
  kashmir: 'kashmir|srinagar|dal lake|gulmarg|pahalgam|sonamarg|sonmarg|gurez|lidder|shikara|houseboat|shalimar|nishat|betaab|aru|kolahoi|wular|katra|vaishno|jammu|thajiwas',
  kerala: 'kerala|munnar|kochi|cochin|wayanad|thekkady|periyar|alappuzha|alleppey|kumarakom|varkala|kovalam|vembanad|athirappilly|kathakali|kettuvallam|houseboat|eravikulam|vagamon|poovar|mattancherry|kolukkumalai|anamudi|backwater|trivandrum|thiruvananthapuram',
  maharashtra: 'mumbai|bombay|maharashtra|gateway|ellora|ajanta|lonavala|khandala|mahabaleshwar|raigad|konkan|ganpatipule|marine drive|sinhagad|tadoba|sindhudurg|elephanta|pratapgad|tarkarli|matheran|bibi ka maqbara|aurangabad|pune|shivaji|kailas',
  maldives: 'maldiv|malé|\\bmale,|atoll|maafushi|thulusdhoo|hulhumal|fulhadhoo|dhigurah|vaadhoo|hanifaru|kaafu|\\bbaa\\b|\\bari\\b',
  rajasthan: 'rajasthan|jaipur|jodhpur|udaipur|jaisalmer|pushkar|amer|amber|hawa mahal|mehrangarh|pichola|chand baori|umaid|chittor|thar|kumbhalgarh|jal mahal|patwon|sam sand|bishnoi|ghoomar|kalbelia|abhaneri',
};
const GENERIC = new Set(['temple', 'lake', 'fort', 'national', 'park', 'cuisine', 'beach', 'valley', 'falls', 'palace', 'tomb', 'river', 'india', 'the', 'and', 'tourism', 'district', 'wildlife', 'sanctuary', 'architecture', 'church', 'cathedral', 'reserve', 'tiger', 'island', 'atoll', 'caves', 'market']);
const topicWords = (title) => title.toLowerCase().replace(/\(.*?\)/g, '').split(/[^a-zà-ÿ'ā]+/).filter((w) => w.length >= 4 && !GENERIC.has(w));
const OK_LICENSE = /^(cc0|public domain|pd\b|pd-|cc[ -]by(-sa)?([ -][\d.]+)?)/i;

async function getJson(url, body) {
  for (let attempt = 0; attempt < 6; attempt++) {
    const res = await fetch(url, body
      ? { method: 'POST', headers: { 'User-Agent': UA, Accept: 'application/json', 'Content-Type': 'application/x-www-form-urlencoded' }, body }
      : { headers: { 'User-Agent': UA, Accept: 'application/json' } });
    if (res.ok) {
      const j = await res.json();
      if (!j.error) return j;
      if (!/busy|ratelimit/i.test(j.error.code || '')) throw new Error(j.error.info);
    }
    await sleep(4000 * (attempt + 1));
  }
  throw new Error('Wikimedia API unavailable: ' + url.slice(0, 120));
}

const articleCache = new Map();
/** Candidate Commons files for an article: lead image first, then the article's other JPEGs. */
async function articleCandidates(title) {
  if (articleCache.has(title)) return articleCache.get(title);
  if (title.startsWith('Category:')) {
    const j = await getJson('https://commons.wikimedia.org/w/api.php?action=query&format=json&list=categorymembers&cmtype=file&cmlimit=80&cmtitle=' + encodeURIComponent(title));
    const list = (j.query?.categorymembers || []).map((m) => m.title).filter((t) => /\.jpe?g$/i.test(t) && !BAD_NAME.test(t));
    const info = [];
    for (let i = 0; i < Math.min(list.length, 72); i += 24) { info.push(...await commonsInfo(list.slice(i, i + 24))); await sleep(400); }
    const ordered = list.map((t) => info.find((x) => x.title === t)).filter(Boolean).map((x) => ({ ...x, fromCategory: true }));
    articleCache.set(title, ordered);
    return ordered;
  }
  const u = 'https://en.wikipedia.org/w/api.php?action=query&format=json&redirects=1&prop=pageimages|images&piprop=name&imlimit=60&titles=' + encodeURIComponent(title);
  const j = await getJson(u);
  const page = Object.values(j.query?.pages || {})[0];
  let list = [];
  if (page && !page.missing) {
    if (page.pageimage) list.push('File:' + page.pageimage.replace(/_/g, ' '));
    for (const im of page.images || []) list.push(im.title);
  }
  list = [...new Set(list)].filter((t) => /\.jpe?g$/i.test(t) && !BAD_NAME.test(t));
  const info = [];
  for (let i = 0; i < Math.min(list.length, 48); i += 24) { info.push(...await commonsInfo(list.slice(i, i + 24))); await sleep(400); }
  // keep the article's order (lead image first)
  const ordered = list.map((t) => info.find((x) => x.title === t)).filter(Boolean);
  articleCache.set(title, ordered);
  await sleep(250);
  return ordered;
}

async function commonsInfo(titles) {
  const body = 'action=query&format=json&prop=imageinfo&iiprop=url|size|mime|extmetadata&iiurlwidth=1600&iiextmetadatafilter=LicenseShortName|Artist|LicenseUrl|ObjectName&titles=' + encodeURIComponent(titles.join('|'));
  const j = await getJson('https://commons.wikimedia.org/w/api.php', body);
  const norm = new Map((j.query?.normalized || []).map((n) => [n.to, n.from]));
  return Object.values(j.query?.pages || {}).filter((p) => !p.missing && p.imageinfo).map((p) => {
    const ii = p.imageinfo[0];
    const m = ii.extmetadata || {};
    const strip = (s) => String(s || '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
    return {
      title: norm.get(p.title) || p.title, file: p.title, width: ii.width, height: ii.height, mime: ii.mime,
      thumb: ii.thumburl, page: ii.descriptionurl,
      license: strip(m.LicenseShortName?.value), licenseUrl: strip(m.LicenseUrl?.value),
      artist: strip(m.Artist?.value).slice(0, 200) || 'Unknown', name: strip(m.ObjectName?.value),
    };
  });
}

const used = new Set();
function acceptable(c, { minWidth = 1200, hero = false } = {}, onTopic) {
  const ratio = c.width / c.height;
  return (c.fromCategory || onTopic.test(c.title)) && !BAD_NAME.test(c.title) && c.mime === 'image/jpeg' && !used.has(c.file) && OK_LICENSE.test(c.license) && !/\b(nc|nd)\b/i.test(c.license) &&
    c.width >= (hero ? 1600 : minWidth) && ratio >= (hero ? 1.3 : 1.2) && ratio <= 2.4;
}

async function choose(titles, opts, dest) {
  for (const t of titles) {
    const words = topicWords(t).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    const onTopic = new RegExp([DEST_WORDS[dest] || 'india', ...words].join('|'), 'i');
    const cands = await articleCandidates(t);
    const c = cands.find((x) => acceptable(x, opts, onTopic));
    if (c) { used.add(c.file); return { ...c, article: t }; }
  }
  return null;
}

async function download(c, rel) {
  const dest = path.join(ROOT, 'public', rel);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  for (let attempt = 0; attempt < 4; attempt++) {
    const res = await fetch(c.thumb, { headers: { 'User-Agent': UA } });
    if (res.ok) {
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf[0] !== 0xff || buf[1] !== 0xd8) throw new Error(`${c.file} is not a JPEG`);
      fs.writeFileSync(dest, buf);
      return buf.length;
    }
    await sleep(3000 * (attempt + 1));
  }
  throw new Error(`Download failed: ${c.file}`);
}

(async () => {
  const data = JSON.parse(fs.readFileSync(CONTENT, 'utf8'));
  const credits = {};
  const missing = [];
  const jobs = [];

  for (const d of data.destinations) {
    const m = D[d.slug];
    if (!m) { missing.push(`no mapping for ${d.slug}`); continue; }
    const base = `images/photos/${d.slug}`;
    jobs.push({ rel: `${base}/hero.jpg`, titles: [...m.hero, ...m.fallback], opts: { hero: true }, set: (v) => { d.hero = v; }, label: `${d.name} hero`, dest: d.slug });
    jobs.push({ rel: `${base}/card.jpg`, titles: [...m.card, ...m.fallback], set: (v) => { d.card = v; }, label: `${d.name} card`, dest: d.slug });
    d.places.forEach((p, i) => jobs.push({ rel: `${base}/place-${i + 1}.jpg`, titles: [...(m.places[p.title] || []), ...m.fallback], set: (v) => { p.image = v; }, label: `${d.name} · ${p.title}`, dest: d.slug }));
    d.experiences.forEach((x, i) => jobs.push({ rel: `${base}/experience-${i + 1}.jpg`, titles: [...(m.experiences[i] || []), ...m.fallback], set: (v) => { x.image = v; }, label: `${d.name} · ${x.title}`, dest: d.slug }));
    d.journeys.forEach((x, i) => jobs.push({ rel: `${base}/journey-${i + 1}.jpg`, titles: [...(m.journeys[i] || []), ...m.fallback], set: (v) => { x.image = v; }, label: `${d.name} · ${x.title}`, dest: d.slug }));
  }
  for (const p of data.packages) {
    const fb = D[p.destinationSlug] ? D[p.destinationSlug].fallback : [];
    jobs.push({ rel: `images/photos/packages/${p.slug}.jpg`, titles: [...(PACKAGES[p.slug] || []), ...fb], opts: { hero: true }, set: (v) => { p.image = v; delete p.cardImage; }, label: `Package ${p.name}`, dest: p.destinationSlug });
  }

  let todo = jobs;
  if (ONLY_FIXES) {
    Object.assign(credits, JSON.parse(fs.readFileSync(CREDITS, 'utf8')));
    for (const [rel, c] of Object.entries(credits)) if (!FIXES[rel]) used.add(c.file);
    todo = jobs.filter((j) => FIXES[j.rel]).map((j) => ({ ...j, titles: FIXES[j.rel] }));
    // every other slot keeps its current photo
    for (const j of jobs) if (!FIXES[j.rel] && credits[j.rel]) j.set(j.rel);
  }
  for (const job of todo) {
    const c = await choose(job.titles, job.opts, job.dest);
    if (!c) { missing.push(job.label); console.log(`✗ ${job.label}: no suitable free photo`); continue; }
    if (!DRY) await download(c, job.rel);
    job.set(job.rel);
    credits[job.rel] = { file: c.file, page: c.page, artist: c.artist, license: c.license, licenseUrl: c.licenseUrl, article: c.article, usedFor: job.label };
    console.log(`✓ ${job.label.padEnd(48)} ${c.file.slice(5, 70)}  [${c.license}]`);
    await sleep(150);
  }

  // Homepage slideshow uses the destination heroes (same order as before).
  const heroOf = (slug) => data.destinations.find((x) => x.slug === slug)?.hero;
  data.site.homepage.hero.slides = ['maldives', 'kerala', 'kashmir', 'goa', 'rajasthan'].map(heroOf).filter(Boolean);

  // Image list used by the seed script: every local image still referenced.
  const refs = new Set();
  JSON.stringify([data.site, data.destinations, data.packages], (k, v) => { if (typeof v === 'string' && /^images\/.+\.(jpe?g|png|svg|webp)$/i.test(v)) refs.add(v); return v; });
  refs.add('images/destinations/kerala.svg'); // background fallback used by style.css
  for (const p of data.images) if (/yaanam-routes-logo/.test(p)) refs.add(p);
  data.images = [...refs].sort();

  if (!DRY) {
    fs.writeFileSync(CONTENT, JSON.stringify(data, null, 2) + '\n');
    fs.writeFileSync(CREDITS, JSON.stringify(credits, null, 2) + '\n');
  }
  console.log(`\n${Object.keys(credits).length} photos chosen${DRY ? ' (dry run)' : ' and saved'}; ${missing.length} slot(s) without a match.`);
  if (missing.length) { console.log(' - ' + missing.join('\n - ')); process.exitCode = 1; }
})().catch((e) => { console.error(e.message); process.exit(1); });
