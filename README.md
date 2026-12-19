# Yaanam Routes website (v2)

Server-rendered travel website with:

- **MongoDB Atlas** for all content (destinations, packages, homepage, contact, SEO)
- **Cloudinary** for every image: automatic WebP/AVIF, compression, responsive sizes
- **Admin dashboard** at `/admin/` to edit content and upload photos
- **SEO / AEO / GEO**: per-page metadata, canonical URLs, Open Graph, schema.org JSON-LD,
  `sitemap.xml`, `robots.txt`, `llms.txt`

The public design is unchanged: `public/style.css` is the original stylesheet byte-for-byte, and the
pages output the same markup the old `cms-runtime.js` built in the browser.

---

## 1. Setup (about 15 minutes)

Requires **Node.js 20.19 or newer** (`node -v`).

```bash
npm install
cp .env.example .env
```

### MongoDB Atlas
1. Atlas → **Database Access** → add a database user (read/write).
2. Atlas → **Network Access** → add your current IP (and later your server's IP).
3. Atlas → your cluster → **Connect → Drivers** → copy the connection string into `MONGODB_URI`.
   Replace `<username>`/`<password>`; URL-encode special characters in the password (`@` → `%40`).

### Cloudinary
Cloudinary console → **Settings → API Keys** → copy into
`CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`.

### Admin login
```bash
npm run hash-password
```
Type a password (12+ characters). Paste the two printed lines (`ADMIN_PASSWORD_HASH=…`,
`SESSION_SECRET=…`) into `.env`, and set `ADMIN_EMAIL`.
Your plain-text password is never stored anywhere.

### Verify, import, run
```bash
npm run check   # validates .env, connects to Atlas and Cloudinary (prints no secrets)
npm run seed    # imports the current content into Atlas, uploads the 70 images in use to Cloudinary
npm start       # http://localhost:3000   ·   admin: http://localhost:3000/admin/
```

`npm run seed` is safe to re-run: images already uploaded are skipped, and content you have
edited in the admin is **never overwritten** unless you pass `--force`.

---

## 2. How to test once your `.env` is filled in

| Check | How | Expected |
|---|---|---|
| Credentials | `npm run check` | three ✓ lines |
| Automated tests (no credentials needed) | `npm test` | 16 passing |
| Site looks the same | open `http://localhost:3000` next to `_legacy/index.html` | identical layout & colours |
| Images come from Cloudinary | DevTools → Network → Img | `res.cloudinary.com/.../f_auto,q_auto,c_limit,w_…`, served as WebP/AVIF |
| Lazy loading | DevTools → Network, scroll down | card images load only as you scroll |
| Admin | `/admin/` → sign in | dashboard shows Atlas ✓ and Cloudinary ✓ |
| Edit → live | edit a package, **Save**, reload its page | change visible immediately |
| Upload | Media library → drag in a photo | appears in Cloudinary under `CLOUDINARY_FOLDER/uploads` |
| Drafts | untick **Published** → Preview | visible to you with `?preview=1`, 404 for visitors |
| SEO files | `/sitemap.xml`, `/robots.txt`, `/llms.txt` | generated from your content |
| Schema | view source → `application/ld+json`, or Google's Rich Results Test on the live URL | TravelAgency, TouristDestination, TouristTrip, BreadcrumbList (+FAQPage when FAQs exist) |
| Speed | Chrome Lighthouse (mobile) on the deployed site | LCP and CLS in the green |

> While `NODE_ENV` is not `production`, every page sends `noindex` and `robots.txt` blocks
> crawlers, so a test/staging copy never gets indexed. Set `NODE_ENV=production` and
> `SITE_URL=https://your-domain` on the live server.

---

## 2b. Using the admin panel

Sign in at `/admin/`. The menu has seven items:

| Menu | What you do there |
|---|---|
| **Enquiries** | Every request from the website form. Filter by status (New, Contacted, Quoted, Booked, Closed), open one to see the details, reply on WhatsApp, call or email in one click, add private notes, bulk-update or delete, and export to CSV. The badge shows new enquiries. |
| **Edit on the page ↗** | Opens the website in editing mode. Click any outlined heading, paragraph or bullet point and type; **Save changes** (or Ctrl/⌘+S) publishes. Works on the homepage, destination and package pages (add `?edit=1` to any page address). |
| **Homepage** | **Page layout:** drag sections into a new order or hide them. Below that, every section's text, photos and lists. |
| **Destinations / Packages** | Drag ⋮⋮ to change the order shown on the website. Inside an item, every list (experiences, places, itinerary days, highlights, FAQs) can be dragged too. |
| **Photos** | **Library:** drag photos in to upload; **Select** for bulk delete; click a photo, then **Place this photo on the website…** to tick every place it should appear, or **Remove from here** to clear one place. **Website photo slots:** every photo position on the site, with Replace / Add photo / ✕ (remove) on each. |
| **Contact details** | Phones, WhatsApp, email, Instagram, address, map link, hours and reply promise, shown everywhere on the site. |
| **Site & SEO** | Brand, business data for Google, menus, footer, appearance. |

The design refresh lives in `public/css/refresh.css` (loaded after the original `style.css`, same colours). See `AUDIT.md` for the scored review.

## 3. Deploying

Any Node host works (Render, Railway, Fly.io, a VPS…). The site needs a running Node server, so plain
GitHub Pages (static only) is no longer enough.

1. Set the same variables as in `.env` in the host's **Environment** settings (never upload `.env`).
2. Build command: `npm install`. Start command: `npm start`.
3. Add the host's outbound IP (or `0.0.0.0/0` if it has no fixed IP) in Atlas → Network Access.
4. Point your domain at the host, then submit `https://your-domain/sitemap.xml` in
   Google Search Console and Bing Webmaster Tools.
5. Health check URL: `/healthz`.

---

## 4. What's where

```
server/
  index.js              startup: validate env → connect Atlas → verify Cloudinary → listen
  app.js                Express app: security headers (CSP, HSTS), compression, static files, routes
  config/env.js         the ONLY place .env is read; validates every value, clear error messages
  config/db.js          Atlas connection + human-readable connection errors
  config/cloudinary.js  Cloudinary SDK setup, ping, uploads
  models/index.js       Mongo schemas: SiteSettings, Destination, Package, Media
  services/content.js   loads page data (60 s cache, cleared on every admin save)
  routes/public.js      /, /destinations.html, /destinations/:slug.html, /packages/:slug.html,
                        robots.txt, sitemap.xml, llms.txt, 404
  routes/admin.js       /api/admin/*: login, CRUD, media upload/delete (session + CSRF protected)
  views/*.js            HTML templates (same markup/classes as the original pages)
  lib/images.js         Cloudinary URLs, srcset/sizes, width/height, lazy loading, hero preloads
  lib/seo.js            meta tags, Open Graph, JSON-LD builders
  lib/auth.js           scrypt password hashing, signed session cookies, login rate limit
public/
  style.css             original stylesheet (unchanged)
  js/site.js            menu, enquiry form → WhatsApp, hero slideshow (replaces script.js + cms-runtime.js)
  images/               only the 73 images actually used (local fallback + seed source)
  admin/                admin dashboard (index.html, admin.css, admin.js)
scripts/
  seed.js               import content to Atlas + images to Cloudinary
  check-connections.js  `npm run check`
  hash-password.js      `npm run hash-password`
  import-legacy.js      one-time converter from the old cms-data.js (already run)
  seed-data/content.json  the current site content, cleaned
tests/site.test.js      end-to-end tests (no credentials needed)
_legacy/                the previous offline version, untouched (git-ignored)
```

### URLs
All existing URLs keep working (`/destinations/kerala.html`, `/packages/kerala-1.html`, …).
`/index.html` redirects to `/`, and extensionless URLs redirect to the `.html` version.

### Security notes
- Credentials live only in `.env` / host environment variables; `.env` is git-ignored and never served.
- Admin sessions: HttpOnly, SameSite=Strict, Secure (in production) signed cookies; 8 login attempts per 15 min per IP.
- All admin write requests require a custom header (CSRF protection); uploads are limited to images ≤ 15 MB.
- All content is HTML-escaped when rendered; a strict Content-Security-Policy is sent on every page.

## Deploying on Vercel

`vercel.json` and `api/index.js` are already set up: files in `public/` are served by Vercel's CDN and every other path runs the Express app as a serverless function.

1. Import the GitHub repo in Vercel (Framework preset: **Other**; leave the build command and output settings as they are).
2. In **Settings → Environment Variables**, add every variable from your `.env`:
   `MONGODB_URI`, `MONGODB_DB_NAME`, `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`, `CLOUDINARY_FOLDER`, `ADMIN_EMAIL`, `ADMIN_PASSWORD_HASH`, `SESSION_SECRET`, plus
   `NODE_ENV=production`, `TRUST_PROXY=1` and `SITE_URL=https://<your-domain>`.
3. In MongoDB Atlas → **Network Access**, allow `0.0.0.0/0`: Vercel has no fixed IP address.
4. Redeploy (Deployments → ⋯ → Redeploy). Changes to environment variables only apply after a redeploy.
