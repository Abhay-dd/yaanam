# Yaanam Routes: design, development and marketing audit

Scope: the public website (home, destinations, 8 destination pages, 18 package pages) and the admin panel.
Constraint kept: **same colour palette** (`--navy #073B4C`, `--teal #0B8F95`, `--mint #E9F8F6`, `--sand #FBF7EF`, `--ink`, `--muted`, WhatsApp green) and **same section placement**.
Scores are out of 10. “Before” is the site as originally delivered; “After” is this version.

| Area | Before | After | What changed |
|---|---:|---:|---|
| Visual hierarchy & typography | 6 | 8 | One type scale, tighter heading tracking, balanced headings, 62-character text measure, consistent card padding |
| Enquiry experience | 4 | 8.5 | Redesigned form: two-column grid, “how it works” steps, contact card, trust lines, inline errors, saved to an inbox |
| Content quality | 3 | 7 | Unique package copy, itineraries match durations, real place descriptions (review before publishing) |
| Contact clarity | 5 | 8 | One contact card: phone, WhatsApp, email, address, hours, reply promise. Same data in footer and schema |
| Image management | 3 | 8 | Cloudinary library, drag-and-drop upload, bulk delete, “photo slots” view, one photo → many places |
| Admin usability | 5 | 8.5 | Seven clear menu items, click-to-edit on the live page, drag-and-drop ordering everywhere, enquiries inbox |
| SEO / AEO / GEO | 7 | 8 | Unchanged foundations (JSON-LD, sitemap, llms.txt) plus more specific copy and address data |
| Accessibility | 6 | 8 | Labels, optional markers, focus rings, aria-invalid errors, status messages, keyboard fallbacks for drag-and-drop |
| **Overall** | **5** | **8** | Remaining gap is mostly photography (see below) |

---

## 1. Senior designer

**Weak points found**
- **Enquiry UI was cluttered:** nine stacked full-width fields, no heading, no sense of effort or what happens next, and contact details as loose text.
- **Unstructured text:** paragraphs ran to about 110 characters per line, card descriptions varied from 1 to 5 lines (uneven rows), and lists were default bullets.
- **Hierarchy:** section tags, headings and intros had no consistent spacing; the value strip read as five grey lines.
- **Bug:** “Request a Quote” buttons on journey cards were teal text on teal (invisible).
- **Photography:** 27 files are screenshots or graphics with baked-in text (see `PHOTO-LIST.md`), 14 referenced files are missing, and several photos are duplicates. This now does more damage than any layout issue.

**Fixes applied** (`public/css/refresh.css`, loaded after the original `style.css`; remove one `<link>` to revert)
- Type scale: 17px body, 1.65 line height, `text-wrap: balance/pretty`, a 62ch measure for paragraphs.
- Cards: hairline border plus soft shadow, flex layout so buttons align at the bottom, excerpts cut at sentence ends.
- Lists: teal tick marks instead of bullets, so points scan line by line.
- Value strip: a short teal rule above each point for a clear scan line.
- Enquiry: two-column form grid, a “Request your journey” title with an effort hint, a three-step “how it works” list, an icon contact card, trust lines and teal focus rings.

## 2. Senior developer

**Weak points found:** the form only opened WhatsApp (no record if the visitor didn't press send), there was no spam protection, admin lists reordered one step at a time, there was no way to see where a photo is used, and photos couldn't be deleted in bulk.

**Fixes applied**
- `POST /api/enquiries`: same-origin check, honeypot, 6 per 10 minutes per IP rate limit, length limits and validation. Stored in MongoDB (`enquiries` collection). Falls back to WhatsApp if the database is unavailable.
- Content references (`server/lib/refs.js`): one allow-listed addressing system shared by click-to-edit and photo slots. It can only change existing text or image fields, never slugs, ids, flags or structure (covered by tests).
- Click-to-edit: `/?edit=1` (or any page with `?edit=1`) for signed-in admins only. Requires the CSRF header, is `no-store` and `noindex`, and validates every change before saving any.
- Drag and drop: lists in every form, destination and package order, and homepage section order. ↑/↓ buttons remain for keyboard users.
- Tests: 22 end-to-end and unit tests (`npm test`).

## 3. Digital marketing specialist

**Weak points found:** templated copy (identical summaries on all 18 packages), itineraries that contradicted durations (a 2-day trip listed 3 days), no address or hours (both trust and local-SEO signals), no proof of what happens after enquiring, and enquiries not tracked.

**Fixes applied**
- Unique, specific copy for packages and places (search engines and AI assistants quote specifics).
- Enquiry steps plus trust lines (“No payment needed to enquire”) to lower the friction of a first contact.
- Enquiries inbox with statuses (New → Contacted → Quoted → Booked → Closed) and CSV export, so conversion can be measured.
- Address, hours and reply promise in Contact settings feed the enquiry card and footer.

**Recommended next steps (not done, need your input)**
1. Replace the 27 screenshot photos and the 14 missing ones (`PHOTO-LIST.md`). This is the single biggest improvement left.
2. Add 3–6 real testimonials with first names and trip names. The section appears automatically once you add them.
3. Fill in Business details (address, founding year) in *Site & SEO* for Google's local results.
4. Add homepage FAQs (visa, best season, payment terms) for answer-engine visibility.
5. Set a realistic “reply promise” and keep it.
