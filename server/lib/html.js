'use strict';

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
/** HTML-escape text and attribute values (fixes the legacy esc() that never escaped single quotes). */
function esc(v) {
  return String(v ?? '').replace(/[&<>"']/g, (m) => ESC[m]);
}

const arr = (v) => (Array.isArray(v) ? v : []);
const digits = (v) => String(v || '').replace(/[^0-9]/g, '');

function waUrl(number, text) {
  const n = digits(number);
  return n ? 'https://wa.me/' + n + (text ? '?text=' + encodeURIComponent(text) : '') : '';
}

/** Root-relative link for legacy-style hrefs ("index.html#about", "destinations/kerala.html"). */
function href(raw) {
  const v = String(raw || '').trim();
  if (!v) return '#';
  if (/^(https?:|mailto:|tel:)/i.test(v)) return v;
  if (/^javascript:/i.test(v)) return '#';
  if (v.startsWith('#')) return v;
  const clean = v.replace(/^(?:\.\.\/|\.\/)+/, '').replace(/^\/+/, '');
  if (clean === 'index.html' || clean === '') return '/';
  if (clean.startsWith('index.html#')) return '/' + clean.slice('index.html'.length);
  return '/' + clean;
}

function truncate(text, max = 158) {
  const s = String(text || '').replace(/\s+/g, ' ').trim();
  if (s.length <= max) return s;
  const cut = s.slice(0, max - 1);
  const atSentence = cut.lastIndexOf('. ');
  if (atSentence > max * 0.6) return cut.slice(0, atSentence + 1);
  return cut.slice(0, cut.lastIndexOf(' ')).replace(/[,;:\-–—]$/, '') + '…';
}

/** JSON for <script type="application/ld+json">, safe against </script> injection. */
function jsonLd(obj) {
  return JSON.stringify(obj).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026');
}

/** First whole sentence(s) up to `max` characters, for evenly sized cards. */
function excerpt(text, max = 170) {
  const s = String(text || '').replace(/\s+/g, ' ').trim();
  if (s.length <= max) return s;
  const sentences = s.match(/[^.!?]+[.!?]+(\s|$)/g) || [s];
  let out = '';
  for (const sentence of sentences) {
    if ((out + sentence).trim().length > max) break;
    out += sentence;
  }
  // A single very short first sentence reads as cut off; fall back to a word-boundary cut.
  return out.trim().length >= max * 0.5 ? out.trim() : truncate(s, max);
}

module.exports = { esc, arr, digits, waUrl, href, truncate, excerpt, jsonLd };
