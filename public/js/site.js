/* Yaanam Routes public site script (replaces legacy script.js + cms-runtime.js).
   Pages are fully rendered on the server; this only adds menu, enquiry form and hero slideshow. */
(function () {
  'use strict';

  // Mobile menu
  var btn = document.querySelector('.menu-btn');
  var nav = document.querySelector('.nav');
  if (btn && nav) {
    btn.addEventListener('click', function () {
      nav.classList.toggle('open');
      btn.setAttribute('aria-expanded', String(nav.classList.contains('open')));
    });
    nav.querySelectorAll('a').forEach(function (a) {
      a.addEventListener('click', function () { nav.classList.remove('open'); btn.setAttribute('aria-expanded', 'false'); });
    });
  }

  // Enquiry form: saved to the admin inbox; WhatsApp is offered as a follow-up (and used as fallback).
  var form = document.getElementById('trip-form');
  if (form) {
    var note = document.getElementById('trip-form-note');
    var submit = form.querySelector('button[type=submit]');
    var waLink = function (d) {
      var v = function (k) { return String(d[k] || '').trim() || '-'; };
      var msg = 'Hello Yaanam Routes,\n\nI am interested in planning a trip.\n' +
        'Name: ' + v('name') + '\nPhone/WhatsApp: ' + v('phone') + '\nEmail: ' + v('email') +
        '\nDestination: ' + v('destination') + '\nTravel dates: ' + v('dates') + '\nTravellers: ' + v('travellers') +
        '\nTravel style: ' + v('style') + '\nMessage: ' + v('message') +
        '\n\nPlease share the itinerary, available dates and quotation.';
      return 'https://wa.me/' + (form.getAttribute('data-whatsapp') || '918606298816') + '?text=' + encodeURIComponent(msg);
    };
    var show = function (text, isError, link) {
      note.textContent = text;
      if (link) { note.appendChild(document.createTextNode(' ')); var a = document.createElement('a'); a.href = link; a.target = '_blank'; a.rel = 'noopener'; a.textContent = 'Send it on WhatsApp too →'; a.style.fontWeight = '700'; note.appendChild(a); }
      note.className = 'form-note' + (isError ? ' error' : '');
      note.hidden = false;
    };
    var markErrors = function (fields) {
      form.querySelectorAll('[aria-invalid]').forEach(function (el) { el.removeAttribute('aria-invalid'); });
      var first = null;
      Object.keys(fields || {}).forEach(function (k) { var el = form.elements[k]; if (el) { el.setAttribute('aria-invalid', 'true'); first = first || el; } });
      if (first) first.focus();
    };
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var fd = new FormData(form);
      var d = {};
      fd.forEach(function (v, k) { d[k] = String(v); });
      d.page = location.pathname;
      var local = {};
      if (!String(d.name || '').trim()) local.name = 1;
      if (String(d.phone || '').replace(/\D/g, '').length < 7) local.phone = 1;
      if (Object.keys(local).length) { markErrors(local); show('Please add your name and a phone or WhatsApp number so we can reach you.', true); return; }
      var first = String(d.name).trim().split(' ')[0];
      var fallback = function () {
        var url = waLink(d);
        var win = window.open(url, '_blank');
        if (win) win.opener = null; else window.location.href = url;
        show('Thank you, ' + first + '. Your enquiry is ready in WhatsApp: just press send and we’ll reply with ideas for your journey.');
      };
      submit.disabled = true;
      var label = submit.textContent;
      submit.textContent = 'Sending…';
      fetch('/api/enquiries', { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify(d), credentials: 'same-origin' })
        .then(function (res) { return res.json().catch(function () { return {}; }).then(function (body) { return { res: res, body: body }; }); })
        .then(function (r) {
          if (r.res.ok) {
            markErrors({});
            form.reset();
            show('Thank you, ' + first + '! Your enquiry has reached our team and a planner will contact you soon.', false, waLink(d));
          } else if (r.res.status === 400) {
            markErrors(r.body.fields);
            show(r.body.error || 'Please check the highlighted fields.', true);
          } else if (r.body && r.body.fallback === 'whatsapp') fallback();
          else show(r.body.error || 'Something went wrong. Please try again or message us on WhatsApp.', true, waLink(d));
        })
        .catch(fallback)
        .then(function () { submit.disabled = false; submit.textContent = label; });
    });
  }

  // Homepage hero slideshow (same 5s rotation as before; next image is preloaded so it never flashes)
  var data = document.getElementById('hero-slides');
  var hero = document.querySelector('.hero-home');
  if (data && hero) {
    var cfg;
    try { cfg = JSON.parse(data.textContent); } catch (err) { cfg = null; }
    if (cfg && cfg.items && cfg.items.length > 1) {
      // Same breakpoints as the server-rendered CSS (server/lib/images.js BG_STEPS).
      var pick = function (s) { var w = window.innerWidth; return w <= 480 ? s.s : w <= 900 ? s.m : s.l; };
      var i = 0;
      var cache = {};
      var preload = function (u) { if (!cache[u]) { var im = new Image(); im.decoding = 'async'; im.src = u; cache[u] = im; } return cache[u]; };
      var start = function () {
        setInterval(function () {
          if (document.hidden) return;
          var next = (i + 1) % cfg.items.length;
          var u = pick(cfg.items[next]);
          var im = preload(u);
          var show = function () { i = next; hero.style.setProperty('--cover', "url('" + u + "')"); hero.dataset.heroIndex = String(i); };
          if (im.complete) show(); else im.onload = show;
          preload(pick(cfg.items[(next + 1) % cfg.items.length]));
        }, Number(cfg.interval) || 5000);
      };
      // Start after the page has loaded so slideshow images never compete with the first paint.
      if (document.readyState === 'complete') start(); else window.addEventListener('load', start);
    }
  }
})();
