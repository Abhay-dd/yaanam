'use strict';
/**
 * End-to-end tests that run without MongoDB/Cloudinary credentials:
 * the real Express app is started with the seed content in memory.
 *   npm test
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const fs = require('fs');

const { loadConfig, EnvError } = require('../server/config/env');
const auth = require('../server/lib/auth');
const images = require('../server/lib/images');
const { staticContentProvider } = require('../server/services/content');
const { createApp } = require('../server/app');

const seed = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'scripts', 'seed-data', 'content.json'), 'utf8'));
const PASSWORD = 'correct horse battery staple';
const SECRET = 'test-session-secret-0123456789-abcdefghijklmnop';

/** Simulate a seeded database: local paths replaced by Cloudinary public IDs. */
function cloudinaryVersion(data) {
  const map = new Map(data.images.map((p) => [p, 'yaanam-routes/' + p.replace(/^images\//, '').replace(/\.[a-z]+$/, '')]));
  const relink = (v) => (typeof v === 'string' ? map.get(v) || v : Array.isArray(v) ? v.map(relink) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, relink(x)])) : v);
  const media = new Map([...map.values()].map((id) => [id, { width: 1600, height: 900 }]));
  return { site: relink(data.site), destinations: relink(data.destinations), packages: relink(data.packages), media };
}

async function startServer(data, overrides = {}) {
  const config = {
    isProd: true, nodeEnv: 'production', siteUrl: 'https://www.example.com', port: 0, trustProxy: false,
    admin: { email: 'owner@example.com', passwordHash: auth.hashPassword(PASSWORD), sessionSecret: SECRET, sessionHours: 1 },
    ...overrides,
  };
  const app = createApp({ config, content: staticContentProvider(data), enquiries: overrides.enquiries || null, log: { error() {}, warn() {}, info() {} } });
  const server = await new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
  const base = `http://127.0.0.1:${server.address().port}`;
  return { base, close: () => new Promise((r) => server.close(r)) };
}

function ldBlocks(html) {
  return [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1]));
}
function types(graph) {
  return graph['@graph'].flatMap((n) => [].concat(n['@type']));
}
const count = (html, needle) => html.split(needle).length - 1;

// ───────────────────────────────────────────────────────────── configuration
test('env: missing values are reported together, without leaking secrets', () => {
  assert.throws(() => loadConfig({ env: {} }), (err) => {
    assert.ok(err instanceof EnvError);
    for (const k of ['MONGODB_URI', 'CLOUDINARY_CLOUD_NAME', 'CLOUDINARY_API_KEY', 'CLOUDINARY_API_SECRET', 'ADMIN_EMAIL', 'ADMIN_PASSWORD_HASH', 'SESSION_SECRET']) {
      assert.match(err.message, new RegExp(k));
    }
    return true;
  });
});

test('env: .env.example placeholders are rejected', () => {
  const example = Object.fromEntries(fs.readFileSync(path.join(__dirname, '..', '.env.example'), 'utf8')
    .split('\n').filter((l) => /^[A-Z_]+=/.test(l)).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)]));
  assert.throws(() => loadConfig({ env: example }), (err) => {
    assert.match(err.message, /MONGODB_URI still contains a placeholder/);
    assert.match(err.message, /CLOUDINARY_API_SECRET still contains a placeholder/);
    assert.match(err.message, /ADMIN_PASSWORD_HASH still contains a placeholder/);
    return true;
  });
});

test('env: valid values load; secrets never appear in errors', () => {
  const env = {
    NODE_ENV: 'production', SITE_URL: 'https://www.yaanamroutes.com/',
    MONGODB_URI: 'mongodb+srv://u:s3cret@c0.abcd.mongodb.net/?retryWrites=true', MONGODB_DB_NAME: 'yr',
    CLOUDINARY_CLOUD_NAME: 'demo', CLOUDINARY_API_KEY: '123456789012345', CLOUDINARY_API_SECRET: 'abcDEF_123',
    ADMIN_EMAIL: 'Owner@Example.com', ADMIN_PASSWORD_HASH: auth.hashPassword(PASSWORD), SESSION_SECRET: SECRET,
  };
  const c = loadConfig({ env });
  assert.equal(c.siteUrl, 'https://www.yaanamroutes.com');
  assert.equal(c.admin.email, 'owner@example.com');
  assert.equal(c.cloudinary.folder, 'yaanam-routes');
  assert.equal(c.isProd, true);
  assert.throws(() => loadConfig({ env: { ...env, CLOUDINARY_API_KEY: 'abc', SESSION_SECRET: 'short' } }), (err) => {
    assert.doesNotMatch(err.message, /s3cret|abcDEF_123/);
    return /CLOUDINARY_API_KEY/.test(err.message) && /SESSION_SECRET/.test(err.message);
  });
});

test('auth: scrypt hashes verify, signed sessions expire and resist tampering', () => {
  const hash = auth.hashPassword(PASSWORD);
  assert.ok(auth.verifyPassword(PASSWORD, hash));
  assert.ok(!auth.verifyPassword('wrong', hash));
  const token = auth.sign({ sub: 'a', exp: Date.now() + 1000 }, SECRET);
  assert.equal(auth.unsign(token, SECRET).sub, 'a');
  assert.equal(auth.unsign(token, 'other-session-secret-0123456789-abcdefghijklmnop'), null);
  assert.equal(auth.unsign(token.replace(/^./, 'A'), SECRET), null);
  assert.equal(auth.unsign(auth.sign({ sub: 'a', exp: Date.now() - 1 }, SECRET), SECRET), null);
});

// ───────────────────────────────────────────────────────────── images
test('images: Cloudinary delivery uses f_auto,q_auto, responsive srcset and lazy loading', () => {
  images.setCloudName('demo');
  const media = new Map([['yaanam-routes/heroes/kerala', { width: 1600, height: 900 }]]);
  const tag = images.img('yaanam-routes/heroes/kerala', { alt: 'Kerala', sizes: '50vw', media });
  assert.match(tag, /src="https:\/\/res\.cloudinary\.com\/demo\/image\/upload\/f_auto,q_auto,c_limit,w_800\/yaanam-routes\/heroes\/kerala"/);
  assert.match(tag, /srcset="[^"]*w_320[^"]* 320w,[^"]*w_1600[^"]* 1600w"/);
  assert.doesNotMatch(tag, /w_1920/); // never upscaled past the original
  assert.match(tag, /width="1600" height="900"/);
  assert.match(tag, /loading="lazy"/);
  const hero = images.img('yaanam-routes/heroes/kerala', { priority: true, media });
  assert.match(hero, /fetchpriority="high"/);
  assert.match(images.img('images/x.jpg', {}), /src="\/images\/x\.jpg"/);
  images.setCloudName('');
});

// ───────────────────────────────────────────────────────────── pages (Cloudinary-linked content)
test('public site renders every page with preserved markup, SEO and schema', async (t) => {
  images.setCloudName('demo');
  const srv = await startServer(cloudinaryVersion(seed));
  t.after(async () => { await srv.close(); images.setCloudName(''); });

  await t.test('homepage', async () => {
    const res = await fetch(srv.base + '/');
    assert.equal(res.status, 200);
    const html = await res.text();
    // Same structure/classes as the legacy runtime renderer
    for (const id of ['about', 'experiences', 'destinations', 'featured', 'travellers', 'contact']) assert.match(html, new RegExp(`id="${id}"`));
    assert.match(html, /<h1>Travel beyond places\.<br>Experience the journey\.<\/h1>/);
    assert.equal(count(html, 'class="card dest-card"'), 7);
    assert.equal(count(html, 'class="destination-feature"'), 1);
    assert.equal(count(html, 'class="card journey-card"'), 4);
    assert.equal(count(html, 'class="card icon-card"'), 5);
    assert.ok(!html.includes('</article>">'), 'legacy stray "> markup is gone');
    assert.ok(!html.includes('No customer journeys have been selected yet'), 'empty placeholder sections are hidden');
    // No render-blocking scripts; only the deferred site script
    assert.ok(!/cms-data\.js|cms-runtime\.js/.test(html));
    assert.match(html, /<script src="\/js\/site\.js" defer><\/script>/);
    // Performance
    assert.match(html, /<link rel="preload" as="image" href="https:\/\/res\.cloudinary\.com\/demo\/image\/upload\/f_auto,q_auto,c_limit,w_800\/yaanam-routes\/photos\/maldives\/hero" media="\(max-width: 480px\)" fetchpriority="high">/);
    const imgs = html.match(/<img [^>]+>/g);
    const lazy = imgs.filter((i) => i.includes('loading="lazy"'));
    assert.ok(lazy.length >= imgs.length - 2, 'all content images are lazy (logos are eager)');
    assert.ok(imgs.every((i) => /width="\d+" height="\d+"/.test(i)), 'every image reserves its space (CLS)');
    // Accessible form labels
    for (const f of ['name', 'phone', 'email', 'destination', 'dates', 'travellers', 'style', 'message']) assert.match(html, new RegExp(`<label for="tf-${f}">`));
    // SEO
    assert.match(html, /<link rel="canonical" href="https:\/\/www\.example\.com\/">/);
    assert.match(html, /<meta property="og:image" content="https:\/\/res\.cloudinary\.com\/demo\/image\/upload\/c_fill,g_auto,w_1200,h_630,f_jpg,q_auto\//);
    assert.match(html, /<meta name="robots" content="index,follow/);
    const ld = ldBlocks(html);
    assert.equal(ld.length, 1);
    assert.deepEqual(types(ld[0]).filter((x) => ['TravelAgency', 'WebSite', 'CollectionPage'].includes(x)).sort(), ['CollectionPage', 'TravelAgency', 'WebSite']);
    const org = ld[0]['@graph'][0];
    assert.equal(org.telephone, '+918606298816');
    assert.deepEqual(org.sameAs, ['https://www.instagram.com/yaanam.routes/']);
  });

  await t.test('destinations directory', async () => {
    const html = await (await fetch(srv.base + '/destinations.html')).text();
    assert.match(html, /class="directory-hero"/);
    assert.equal(count(html, 'class="destination-feature large"'), 1);
    assert.equal(count(html, 'class="card dest-card"'), 7);
    assert.match(JSON.stringify(ldBlocks(html)), /"BreadcrumbList"/);
    assert.match(JSON.stringify(ldBlocks(html)), /"TouristDestination"/);
  });

  await t.test('destination page', async () => {
    const res = await fetch(srv.base + '/destinations/kerala.html');
    assert.equal(res.status, 200);
    const html = await res.text();
    assert.match(html, /<body data-destination="kerala">/);
    assert.match(html, /<img class="dest-hero-bg" src="[^"]+" srcset="[^"]+" sizes="100vw" width="1600" height="900" alt="Kerala" loading="eager" fetchpriority="high"/);
    assert.equal(count(html, 'class="card experience-card"'), 6);
    assert.equal(count(html, 'class="place-card"'), 6);
    assert.equal(count(html, 'class="card package-card"'), 3);
    assert.match(html, /<title>Kerala Experiential Travel \| Yaanam Routes<\/title>/);
    const t2 = types(ldBlocks(html)[0]);
    for (const x of ['TouristDestination', 'TouristAttraction', 'TouristTrip', 'BreadcrumbList']) assert.ok(t2.includes(x) || JSON.stringify(ldBlocks(html)).includes(`"${x}"`), x);
  });

  await t.test('package page', async () => {
    const html = await (await fetch(srv.base + '/packages/kerala-1.html')).text();
    assert.match(html, /<body data-package="kerala-1">/);
    assert.match(html, /<h1>Kerala Immersive Journey<\/h1>/);
    assert.match(html, /class="itinerary"/);
    const graph = ldBlocks(html)[0]['@graph'];
    const trip = graph.find((n) => n['@type'] === 'TouristTrip');
    assert.ok(trip.itinerary.itemListElement.length >= 3);
    assert.equal(trip.offers, undefined, 'no invented price for "Request a Quote"');
    const crumbs = graph.find((n) => n['@type'] === 'WebPage').breadcrumb.itemListElement.map((i) => i.name);
    assert.deepEqual(crumbs, ['Home', 'Destinations', 'Kerala', 'Kerala Immersive Journey']);
  });

  await t.test('redirects, 404, robots, sitemap, llms.txt', async () => {
    let r = await fetch(srv.base + '/index.html', { redirect: 'manual' });
    assert.equal(r.status, 301); assert.equal(r.headers.get('location'), '/');
    r = await fetch(srv.base + '/destinations/goa', { redirect: 'manual' });
    assert.equal(r.headers.get('location'), '/destinations/goa.html');
    r = await fetch(srv.base + '/destinations/atlantis.html');
    assert.equal(r.status, 404);
    assert.match(await r.text(), /noindex/);
    const robots = await (await fetch(srv.base + '/robots.txt')).text();
    assert.match(robots, /Sitemap: https:\/\/www\.example\.com\/sitemap\.xml/);
    assert.match(robots, /User-agent: GPTBot/);
    assert.match(robots, /Disallow: \/admin/);
    const sitemap = await (await fetch(srv.base + '/sitemap.xml')).text();
    assert.equal(count(sitemap, '<url>'), 2 + seed.destinations.length + seed.packages.length);
    assert.match(sitemap, /<image:image>/);
    const llms = await (await fetch(srv.base + '/llms.txt')).text();
    assert.match(llms, /^# Yaanam Routes/);
    assert.match(llms, /\[Kerala\]\(https:\/\/www\.example\.com\/destinations\/kerala\.html\)/);
  });

  await t.test('security headers', async () => {
    const r = await fetch(srv.base + '/');
    assert.match(r.headers.get('content-security-policy'), /img-src 'self' data: blob: https:\/\/res\.cloudinary\.com/);
    assert.equal(r.headers.get('x-powered-by'), null);
  });
});

test('local-image fallback (before seeding) still renders valid pages', async (t) => {
  const srv = await startServer({ site: seed.site, destinations: seed.destinations, packages: seed.packages });
  t.after(() => srv.close());
  const html = await (await fetch(srv.base + '/')).text();
  assert.match(html, /src="\/images\/photos\/kerala\/card\.jpg"/);
  const css = await fetch(srv.base + '/style.css');
  assert.equal(css.status, 200);
  const img = await fetch(srv.base + '/images/photos/kerala/hero.jpg');
  assert.equal(img.status, 200);
  assert.equal((await fetch(srv.base + '/.env')).status, 404, '.env is never served');
  assert.equal((await fetch(srv.base + '/package.json')).status, 404);
});

test('non-production keeps the site out of search indexes', async (t) => {
  const srv = await startServer({ site: seed.site, destinations: seed.destinations, packages: seed.packages }, { isProd: false });
  t.after(() => srv.close());
  const robots = await (await fetch(srv.base + '/robots.txt')).text();
  assert.match(robots, /Disallow: \/\n/);
  const r = await fetch(srv.base + '/');
  assert.equal(r.headers.get('x-robots-tag'), 'noindex');
});

test('user content is HTML-escaped', async (t) => {
  const evil = JSON.parse(JSON.stringify(seed));
  evil.destinations[0].name = '<script>alert(1)</script>';
  evil.destinations[0].description = '"><img src=x onerror=alert(1)>';
  const srv = await startServer({ site: evil.site, destinations: evil.destinations, packages: evil.packages });
  t.after(() => srv.close());
  const html = await (await fetch(srv.base + '/')).text();
  assert.ok(!html.includes('<script>alert(1)</script>'));
  assert.ok(!html.includes('<img src=x onerror'));
  assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
});

// ───────────────────────────────────────────────────────────── admin API auth
test('admin API: login, session cookie, CSRF header, rate limiting', async (t) => {
  const srv = await startServer({ site: seed.site, destinations: seed.destinations, packages: seed.packages });
  t.after(() => srv.close());
  const json = { 'Content-Type': 'application/json' };

  assert.equal((await fetch(srv.base + '/api/admin/me')).status, 401);
  const bad = await fetch(srv.base + '/api/admin/login', { method: 'POST', headers: json, body: JSON.stringify({ email: 'owner@example.com', password: 'nope' }) });
  assert.equal(bad.status, 401);

  const ok = await fetch(srv.base + '/api/admin/login', { method: 'POST', headers: json, body: JSON.stringify({ email: 'OWNER@example.com', password: PASSWORD }) });
  assert.equal(ok.status, 200);
  const cookie = ok.headers.get('set-cookie');
  assert.match(cookie, /yr_admin=.+; Path=\/; HttpOnly; SameSite=Strict; Max-Age=3600; Secure/);
  const session = cookie.split(';')[0];

  const me = await fetch(srv.base + '/api/admin/me', { headers: { cookie: session } });
  assert.equal(me.status, 200);
  assert.equal((await me.json()).email, 'owner@example.com');

  const noHeader = await fetch(srv.base + '/api/admin/settings', { method: 'PUT', headers: { ...json, cookie: session }, body: '{}' });
  assert.equal(noHeader.status, 403, 'state-changing requests need X-Requested-With');

  let last;
  for (let i = 0; i < 9; i++) last = await fetch(srv.base + '/api/admin/login', { method: 'POST', headers: json, body: JSON.stringify({ email: 'x@y.z', password: 'x' }) });
  assert.equal(last.status, 429);

  const adminPage = await fetch(srv.base + '/admin/');
  assert.equal(adminPage.status, 200);
  assert.equal(adminPage.headers.get('x-robots-tag'), 'noindex, nofollow');
});

// ───────────────────────────────────────────────────────────── design & content polish
test('content quality: unique copy, itineraries match durations, no template text', () => {
  const summaries = new Set(seed.packages.map((p) => p.summary));
  assert.equal(summaries.size, seed.packages.length, 'every package has its own summary');
  for (const p of seed.packages) {
    const n = Number(p.duration.match(/(\d+)\s*Day/i)[1]);
    assert.equal(p.itinerary.length, n, `${p.slug}: ${p.duration} vs ${p.itinerary.length} itinerary days`);
    assert.notDeepEqual(p.highlights, p.inclusions, `${p.slug}: highlights must not repeat inclusions`);
  }
  for (const d of seed.destinations) {
    assert.ok(!/\.$/.test(d.identity), `${d.slug}: identity label has no trailing full stop`);
    for (const pl of d.places) assert.ok(!/^One of the starting points/.test(pl.text), `${d.slug}/${pl.title} has real copy`);
  }
});

test('design polish renders without changing existing structure', async (t) => {
  const data = JSON.parse(JSON.stringify(seed));
  data.site.homepage.travellers.items.forEach((x) => { x.image = 'images/photos/kerala/experience-1.jpg'; });
  data.site.homepage.about.image = 'images/photos/goa/hero.jpg';
  data.packages[0].gallery = [{ image: 'images/photos/agra/hero.jpg', caption: 'Sunrise at the Taj' }];
  const srv = await startServer({ site: data.site, destinations: data.destinations, packages: data.packages });
  t.after(() => srv.close());

  const home = await (await fetch(srv.base + '/')).text();
  assert.match(home, /\.journey-card \.card-body>a\.btn-primary\{color:#fff\}/, 'invisible button label fixed');
  assert.equal(count(home, 'class="traveller has-photo"'), 5);
  assert.match(home, /class="about-photo"/);
  assert.match(home, /<p class="form-note" id="trip-form-note" role="status" hidden><\/p>/);
  assert.match(home, /<label for="tf-email">Email <span class="optional">\(optional\)<\/span><\/label>/);
  const cards = [...home.matchAll(/<article class="card dest-card">[\s\S]*?<p>([^<]*)<\/p>/g)].map((m) => m[1]);
  assert.ok(cards.every((c) => c.length <= 170), 'homepage card text is an even-length excerpt');

  const pkg = await (await fetch(srv.base + '/packages/' + data.packages[0].slug + '.html')).text();
  assert.ok(!pkg.includes('Not included'), 'empty exclusions block is hidden');
  assert.match(pkg, /Before you book/);
  assert.match(pkg, /Moments from this journey/);
  assert.match(pkg, /<figcaption>Sunrise at the Taj<\/figcaption>/);

  const dest = await (await fetch(srv.base + '/destinations/kerala.html')).text();
  assert.ok(!dest.includes('<li>Curated experiences</li>'), 'package cards show real highlights');
  assert.match(dest, /<li>Munnar tea estates<\/li>/);
  // Without photos set, nothing new appears
  const plain = await startServer({ site: seed.site, destinations: seed.destinations, packages: seed.packages });
  const plainHome = await (await fetch(plain.base + '/')).text();
  await plain.close();
  assert.ok(!plainHome.includes('class="traveller has-photo"') && !plainHome.includes('class="about-photo"'));
});


// ───────────────────────────────────────────────────────────── redesign & CMS
const refs = require('../server/lib/refs');
const { sectionOrder } = require('../server/views/home');

async function login(base) {
  const res = await fetch(base + '/api/admin/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'owner@example.com', password: PASSWORD }) });
  return res.headers.get('set-cookie').split(';')[0];
}

test('enquiry form: saved to inbox, validated, spam- and cross-site-protected', async (t) => {
  const saved = [];
  const srv = await startServer({ site: seed.site, destinations: seed.destinations, packages: seed.packages }, { enquiries: { create: async (d) => { saved.push(d); return d; } } });
  t.after(() => srv.close());
  const post = (body, headers = {}) => fetch(srv.base + '/api/enquiries', { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) });

  const ok = await post({ name: '  Asha Menon ', phone: '+91 98765 43210', destination: 'Kerala', travellers: '2', message: 'Houseboat please', extra: 'ignored' });
  assert.equal(ok.status, 201);
  assert.equal(saved.length, 1);
  assert.equal(saved[0].name, 'Asha Menon');
  assert.equal(saved[0].extra, undefined, 'unknown fields are dropped');

  const bad = await post({ name: '', phone: '12', email: 'nope' });
  assert.equal(bad.status, 400);
  assert.deepEqual(Object.keys((await bad.json()).fields).sort(), ['email', 'name', 'phone']);

  assert.equal((await post({ name: 'Bot', phone: '1234567', website: 'http://spam' })).status, 201);
  assert.equal(saved.length, 1, 'honeypot submissions are not saved');

  assert.equal((await post({ name: 'X', phone: '1234567' }, { Origin: 'https://evil.example' })).status, 403);

  let last;
  for (let i = 0; i < 7; i++) last = await post({ name: 'Flood', phone: '1234567' });
  assert.equal(last.status, 429, 'rate limited');

  // Without a store (preview mode) the client is told to fall back to WhatsApp.
  const preview = await startServer({ site: seed.site, destinations: seed.destinations, packages: seed.packages });
  const r = await fetch(preview.base + '/api/enquiries', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"name":"A","phone":"1234567"}' });
  await preview.close();
  assert.equal(r.status, 503);
  assert.equal((await r.json()).fallback, 'whatsapp');
});

test('content refs: only existing text fields under allow-listed keys can be edited', () => {
  const doc = { homepage: { hero: { title: 'Old', slides: ['a', 'b'] }, about: {} }, places: [{ title: 'T', text: 'x' }], highlights: ['h1'] };
  refs.setIn(doc, refs.parseRef('site:homepage.hero.title').segs, 'New');
  assert.equal(doc.homepage.hero.title, 'New');
  refs.setIn(doc, refs.parseRef('site:homepage.hero.slides.+').segs, 'c');
  assert.deepEqual(doc.homepage.hero.slides, ['a', 'b', 'c']);
  refs.setIn(doc, refs.parseRef('site:homepage.about.image').segs, 'img');
  assert.equal(doc.homepage.about.image, 'img');
  refs.setIn(doc, refs.parseRef('destination:kerala:places.0.text').segs, 'Real copy');
  assert.equal(doc.places[0].text, 'Real copy');
  for (const bad of ['site:homepage.hero', 'destination:kerala:slug', 'package:x:published', 'destination:kerala:_id', 'site:__proto__.x', 'site:constructor.prototype', 'package:x:highlights.+', 'destination:../x:name', 'site:admin.password']) {
    assert.throws(() => { const p = refs.parseRef(bad); refs.setIn(doc, p.segs, 'v'); }, refs.RefError, bad);
  }
  assert.throws(() => refs.setIn(doc, refs.parseRef('destination:kerala:places.9.text').segs, 'v'), /no longer exists/);
  assert.throws(() => refs.setIn(doc, refs.parseRef('site:homepage.hero.slides').segs, 'v'), /Only text/);
  assert.equal(({}).x, undefined, 'no prototype pollution');
  const slots = refs.imageSlots({ site: seed.site, destinations: seed.destinations, packages: seed.packages });
  assert.ok(slots.length > 150);
  assert.ok(slots.every((x) => refs.parseRef(x.ref)), 'every slot ref is valid');
});

test('homepage: section order, hidden sections, redesigned enquiry, contact details', async (t) => {
  const data = JSON.parse(JSON.stringify(seed));
  Object.assign(data.site.homepage, { sectionOrder: ['contact', 'about'], hiddenSections: ['why'] });
  Object.assign(data.site.contact, { address: 'MG Road\nKochi, Kerala', hours: 'Mon–Sat, 9:30am–7pm IST' });
  assert.deepEqual(sectionOrder(data.site.homepage).slice(0, 3), ['contact', 'about', 'valueStrip']);
  const srv = await startServer({ site: data.site, destinations: data.destinations, packages: data.packages });
  t.after(() => srv.close());
  const html = await (await fetch(srv.base + '/')).text();
  assert.ok(html.indexOf('id="contact"') < html.indexOf('id="about"'), 'contact moved above about');
  assert.ok(!html.includes('id="experiences"'), 'hidden section not rendered');
  assert.match(html, /href="\/css\/refresh\.css"/);
  assert.match(html, /<ol class="enquiry-steps">/);
  assert.match(html, /<address>MG Road<br>Kochi, Kerala<\/address>/);
  assert.match(html, /Mon–Sat, 9:30am–7pm IST/);
  assert.match(html, /name="website"/, 'honeypot present');
  assert.ok(!html.includes('data-cms='), 'no edit markers for visitors');
  // ?edit=1 without a session does nothing
  assert.ok(!(await (await fetch(srv.base + '/?edit=1')).text()).includes('data-cms='));
});

test('click-to-edit mode: only for signed-in admins, marks editable text, noindex', async (t) => {
  const srv = await startServer({ site: seed.site, destinations: seed.destinations, packages: seed.packages });
  t.after(() => srv.close());
  const cookie = await login(srv.base);
  const res = await fetch(srv.base + '/?edit=1', { headers: { cookie } });
  const html = await res.text();
  assert.equal(res.headers.get('cache-control'), 'private, no-store');
  assert.match(html, /<h1 data-cms="site:homepage\.hero\.title">/);
  assert.match(html, /<script src="\/admin\/inline-edit\.js" defer><\/script>/);
  assert.match(html, /noindex/);
  const refsOnPage = [...html.matchAll(/data-cms="([^"]+)"/g)].map((m) => m[1]);
  assert.ok(refsOnPage.length > 40);
  refsOnPage.forEach((r) => refs.parseRef(r));
  const pkg = await (await fetch(srv.base + '/packages/kerala-1.html?edit=1', { headers: { cookie } })).text();
  assert.match(pkg, /data-cms="package:kerala-1:itinerary\.0\.text"/);
  const dest = await (await fetch(srv.base + '/destinations/kerala.html?edit=1', { headers: { cookie } })).text();
  assert.match(dest, /data-cms="destination:kerala:places\.0\.text"/);
  // inline save requires the CSRF header
  const noHeader = await fetch(srv.base + '/api/admin/inline', { method: 'PATCH', headers: { 'Content-Type': 'application/json', cookie }, body: '{"changes":[]}' });
  assert.equal(noHeader.status, 403);
});

test('photo credits page lists licensed photos and is linked from every page', async (t) => {
  const srv = await startServer({ site: seed.site, destinations: seed.destinations, packages: seed.packages });
  t.after(() => srv.close());
  const res = await fetch(srv.base + '/credits.html');
  assert.equal(res.status, 200);
  const html = await res.text();
  assert.match(html, /<h1[^>]*>Photo credits<\/h1>/);
  const credits = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'scripts', 'seed-data', 'credits.json'), 'utf8'));
  for (const c of Object.values(credits)) {
    assert.match(c.license, /^(CC0|Public domain|PD|CC BY(-SA)?( [\d.]+)?)/i, `${c.file}: licence must allow commercial use`);
    assert.ok(!/\b(NC|ND)\b/.test(c.license), `${c.file}: no NC/ND licences`);
  }
  assert.equal(new Set(Object.values(credits).map((c) => c.file)).size, Object.keys(credits).length, 'no photo used twice');
  assert.match(await (await fetch(srv.base + '/')).text(), /<a href="\/credits\.html">Photo credits<\/a>/);
});

test('cloudinary clean-up: deletes everything except kept images, in batches, dry run by default', async () => {
  const { deleteAllImagesExcept } = require('../scripts/cleanup-cloudinary');
  const ids = Array.from({ length: 650 }, (_, i) => `yaanam-routes/old/${i}`).concat(['yaanam-routes/yaanam-routes-logo', 'yaanam-routes/photos/kerala/hero']);
  const calls = [];
  const api = {
    async resources(o) { const start = o.next_cursor ? Number(o.next_cursor) : 0; return { resources: ids.slice(start, start + 500).map((public_id) => ({ public_id })), next_cursor: start + 500 < ids.length ? String(start + 500) : undefined }; },
    async delete_resources(batch) { calls.push(batch.length); return { deleted: Object.fromEntries(batch.map((id) => [id, 'deleted'])) }; },
  };
  const keep = new Set(['yaanam-routes/yaanam-routes-logo', 'yaanam-routes/photos/kerala/hero']);
  const dry = await deleteAllImagesExcept(api, { prefix: 'yaanam-routes/', keep });
  assert.equal(dry.found, 652);
  assert.equal(dry.deleted.length, 650);
  assert.equal(calls.length, 0, 'dry run deletes nothing');
  const real = await deleteAllImagesExcept(api, { prefix: 'yaanam-routes/', keep, dryRun: false });
  assert.deepEqual(calls, [100, 100, 100, 100, 100, 100, 50]);
  assert.ok(!real.deleted.includes('yaanam-routes/yaanam-routes-logo'), 'logo is never deleted');
  assert.ok(!real.deleted.includes('yaanam-routes/photos/kerala/hero'), 'in-use photos are never deleted');
  await assert.rejects(deleteAllImagesExcept(api, { keep: new Set() }), /Refusing/);
});
