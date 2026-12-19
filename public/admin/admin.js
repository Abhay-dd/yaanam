/* Yaanam Routes admin (no build step, no framework).
   Talks to /api/admin. Content → MongoDB Atlas, images → Cloudinary. */
(function () {
  'use strict';

  // ---------------------------------------------------------------- helpers
  var me = null;
  var lists = { destinations: [], packages: [] };
  var dirtyCheck = null; // function returning true when the open form has unsaved changes

  function h(tag, props) {
    var el = document.createElement(tag);
    if (props) Object.keys(props).forEach(function (k) {
      var v = props[k];
      if (v == null || v === false) return;
      if (k === 'class') el.className = v;
      else if (k === 'text') el.textContent = v;
      else if (k === 'value') el.value = v;
      else if (k === 'checked' || k === 'disabled' || k === 'hidden' || k === 'multiple' || k === 'selected') el[k] = !!v;
      else if (k.slice(0, 2) === 'on' && typeof v === 'function') el.addEventListener(k.slice(2), v);
      else el.setAttribute(k, v === true ? '' : String(v));
    });
    for (var i = 2; i < arguments.length; i++) append(el, arguments[i]);
    return el;
  }
  function append(el, kid) {
    if (kid == null || kid === false) return;
    if (Array.isArray(kid)) { kid.forEach(function (k) { append(el, k); }); return; }
    el.appendChild(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  }
  function $(s, r) { return (r || document).querySelector(s); }
  function clear(el) { while (el.firstChild) el.removeChild(el.firstChild); return el; }
  function slugify(s) { return String(s || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80); }
  function fmtBytes(b) { if (!b && b !== 0) return ''; return b > 1048576 ? (b / 1048576).toFixed(1) + ' MB' : Math.round(b / 1024) + ' KB'; }
  function fmtDate(d) { try { return new Date(d).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }); } catch (e) { return ''; } }
  function changed(el) { el.dispatchEvent(new Event('input', { bubbles: true })); }

  function toast(msg, type) {
    var t = h('div', { class: 'toast' + (type ? ' ' + type : ''), role: type === 'error' ? 'alert' : 'status', text: msg });
    $('#toasts').appendChild(t);
    setTimeout(function () { t.remove(); }, type === 'error' ? 7000 : 3500);
  }

  function api(path, opts) {
    opts = opts || {};
    var init = { method: opts.method || 'GET', credentials: 'same-origin', headers: { 'X-Requested-With': 'yaanam-admin', Accept: 'application/json' } };
    if (opts.form) init.body = opts.form;
    else if (opts.body !== undefined) { init.headers['Content-Type'] = 'application/json'; init.body = JSON.stringify(opts.body); }
    return fetch('/api/admin' + path, init).then(function (res) {
      return res.json().catch(function () { return null; }).then(function (data) {
        if ((res.status === 401 || res.status === 503) && path !== '/login') { showLogin(); if (res.status === 503 && data && data.error) $('#login-error').textContent = data.error; }
        if (!res.ok) {
          var err = new Error((data && data.error) || ('Request failed (' + res.status + ')'));
          err.status = res.status; err.data = data;
          throw err;
        }
        return data;
      });
    }, function () { throw new Error('Cannot reach the server. Check your connection.'); });
  }

  // Images: Cloudinary public ID, local legacy path or URL.
  function isLocal(v) { return /\.(jpe?g|png|gif|webp|avif|svg)$/i.test(v) || /^(\/|images\/|\.\.?\/)/.test(v); }
  function thumbUrl(v, w, ht) {
    if (!v) return '';
    if (/^https?:\/\//i.test(v)) return v;
    if (isLocal(v)) return '/' + v.replace(/^(?:\.\.\/|\.\/)+/, '').replace(/^\/+/, '');
    if (!me || !me.cloudName) return '';
    return 'https://res.cloudinary.com/' + me.cloudName + '/image/upload/c_fill,g_auto,w_' + (w || 240) + ',h_' + (ht || 160) + ',f_auto,q_auto/' + v.split('/').map(encodeURIComponent).join('/');
  }
  function deliveryUrl(id) { return me && me.cloudName ? 'https://res.cloudinary.com/' + me.cloudName + '/image/upload/f_auto,q_auto/' + id.split('/').map(encodeURIComponent).join('/') : ''; }

  /** Drag-and-drop reordering. Items become draggable from their .drag handle; ↑/↓ buttons stay for keyboard users. */
  function sortable(container, itemSel, onEnd) {
    var dragEl = null;
    var own = function (el) { return el && el.parentNode === container ? el : null; };
    container.addEventListener('pointerdown', function (e) {
      var handle = e.target.closest('.drag');
      var it = handle && own(handle.closest(itemSel));
      if (it) it.draggable = true;
    });
    container.addEventListener('dragstart', function (e) {
      var it = own(e.target.closest && e.target.closest(itemSel));
      if (!it || !it.draggable) return;
      e.stopPropagation();
      dragEl = it; it.classList.add('dragging');
      e.dataTransfer.effectAllowed = 'move';
      try { e.dataTransfer.setData('text/plain', ''); } catch (err) { /* IE */ }
    });
    container.addEventListener('dragover', function (e) {
      if (!dragEl) return;
      e.preventDefault(); e.stopPropagation();
      var over = own(e.target.closest(itemSel));
      if (!over || over === dragEl) return;
      var r = over.getBoundingClientRect();
      var horizontal = getComputedStyle(container).display.indexOf('grid') >= 0 && r.width < container.clientWidth * 0.6;
      var after = horizontal ? (e.clientX - r.left) > r.width / 2 : (e.clientY - r.top) > r.height / 2;
      container.insertBefore(dragEl, after ? over.nextSibling : over);
    });
    container.addEventListener('drop', function (e) { if (dragEl) { e.preventDefault(); e.stopPropagation(); } });
    container.addEventListener('dragend', function (e) {
      if (!dragEl) return;
      e.stopPropagation();
      var el = dragEl; dragEl = null;
      el.classList.remove('dragging'); el.draggable = false;
      onEnd(el);
    });
  }
  function dragHandle() { return h('span', { class: 'drag', title: 'Drag to reorder', 'aria-hidden': 'true' }, '⋮⋮'); }

  // ---------------------------------------------------------------- form engine
  // Field definition: { k, label, type, help, max, rows, options, fields, item, from, placeholder, half }
  function fieldWrap(def, path, reg, control, extra) {
    var counter = null;
    var label = def.label ? h(def.type === 'checkbox' ? 'span' : 'label', { class: def.type === 'checkbox' ? 'label sr' : null, for: control && control.id ? control.id : null }, def.label) : null;
    if (def.max && control) {
      counter = h('span', { class: 'counter' });
      var upd = function () { var n = control.value.length; counter.textContent = n + '/' + def.max; counter.classList.toggle('over', n > def.max); };
      control.addEventListener('input', upd); upd();
      if (label) label.appendChild(counter);
    }
    var wrap = h('div', { class: 'field', 'data-path': path },
      def.type === 'checkbox' ? null : label,
      extra || control,
      def.help ? h('div', { class: 'help', text: def.help }) : null,
      h('div', { class: 'err' }));
    reg.set(path, wrap);
    return wrap;
  }

  var uid = 0;
  function renderField(def, value, path, reg) {
    var id = 'f' + (++uid);
    var type = def.type || 'text';
    var input;
    switch (type) {
      case 'group': {
        // Groups without a key are visual only: their fields live on the parent object (same path).
        var inner = buildFields(def.fields, value || {}, path, reg);
        var el = def.card
          ? h('section', { class: 'card' }, h('h2', { text: def.label }), def.help ? h('p', { class: 'card-help', text: def.help }) : null, inner.el)
          : h('fieldset', { class: 'group' }, def.label ? h('legend', { text: def.label }) : null, def.help ? h('p', { class: 'help', text: def.help }) : null, inner.el);
        return { el: el, get: inner.get };
      }
      case 'list': return renderList(def, Array.isArray(value) ? value : [], path, reg);
      case 'sections': return renderSections(def, value || {}, path, reg);
      case 'image': return renderImage(def, value || '', path, reg);
      case 'checkbox': {
        input = h('input', { type: 'checkbox', id: id, checked: value === undefined ? def.default !== false : !!value });
        var lab = h('label', { class: 'check', for: id }, input, def.label);
        return { el: fieldWrap(def, path, reg, input, lab), get: function () { return input.checked; } };
      }
      case 'select': {
        var opts = typeof def.options === 'function' ? def.options() : def.options;
        input = h('select', { id: id });
        if (def.empty !== undefined) input.appendChild(h('option', { value: '', text: def.empty }));
        opts.forEach(function (o) { var ov = typeof o === 'object' ? o.value : o; input.appendChild(h('option', { value: ov, text: typeof o === 'object' ? o.label : o, selected: ov === (value == null ? def.default : value) })); });
        if (value != null && value !== '' && !opts.some(function (o) { return (typeof o === 'object' ? o.value : o) === value; })) input.appendChild(h('option', { value: value, text: value + ' (missing)', selected: true }));
        return { el: fieldWrap(def, path, reg, input), get: function () { return input.value; }, input: input };
      }
      case 'textarea':
      case 'lines': {
        input = h('textarea', { id: id, rows: def.rows || (type === 'lines' ? 5 : 3), placeholder: def.placeholder || (type === 'lines' ? 'One item per line' : null) });
        input.value = type === 'lines' ? (Array.isArray(value) ? value.join('\n') : '') : (value == null ? '' : value);
        return {
          el: fieldWrap(def, path, reg, input), input: input,
          get: function () { return type === 'lines' ? input.value.split('\n').map(function (s) { return s.trim(); }).filter(Boolean) : input.value; },
        };
      }
      case 'number': {
        input = h('input', { type: 'number', id: id, value: value == null ? '' : value, min: def.min, max: def.maxValue, step: def.step || 1 });
        return { el: fieldWrap(def, path, reg, input), get: function () { return input.value === '' ? null : Number(input.value); }, input: input };
      }
      case 'color': {
        input = h('input', { type: 'text', id: id, value: value || '', placeholder: '#0B8F95' });
        var picker = h('input', { type: 'color', value: /^#[0-9a-f]{6}$/i.test(value || '') ? value : '#0b8f95', 'aria-label': (def.label || '') + ' picker' });
        picker.addEventListener('input', function () { input.value = picker.value.toUpperCase(); changed(input); });
        input.addEventListener('input', function () { if (/^#[0-9a-f]{6}$/i.test(input.value)) picker.value = input.value; });
        return { el: fieldWrap(def, path, reg, input, h('div', { class: 'color-row' }, picker, input)), get: function () { return input.value.trim(); }, input: input };
      }
      default: {
        input = h('input', { type: type === 'slug' ? 'text' : type, id: id, value: value == null ? '' : value, placeholder: def.placeholder, autocomplete: 'off', spellcheck: type === 'text' ? null : 'false' });
        return { el: fieldWrap(def, path, reg, input), get: function () { return type === 'slug' ? slugify(input.value) : input.value.trim(); }, input: input };
      }
    }
  }

  function buildFields(defs, data, basePath, reg) {
    data = data || {};
    var parts = defs.map(function (def) {
      var p = def.k ? (basePath ? basePath + '.' + def.k : def.k) : basePath;
      var r = renderField(def, def.k ? data[def.k] : data, p, reg);
      r.def = def;
      return r;
    });
    // Rows of two short fields
    var el = h('div', { class: 'fields' });
    var row = null;
    parts.forEach(function (p) {
      if (p.def.half) { if (!row) { row = h('div', { class: 'grid2' }); el.appendChild(row); } row.appendChild(p.el); if (row.children.length === 2) row = null; }
      else { row = null; el.appendChild(p.el); }
    });
    // Auto-fill slugs from their source field until the slug is edited by hand.
    parts.forEach(function (p) {
      if (p.def.type !== 'slug' || !p.def.from) return;
      var src = parts.find(function (q) { return q.def.k === p.def.from; });
      if (!src || !src.input) return;
      var manual = !!p.input.value && p.input.value !== slugify(src.input.value);
      p.input.addEventListener('input', function () { manual = true; });
      src.input.addEventListener('input', function () { if (!manual || !p.input.value) { p.input.value = slugify(src.input.value); manual = false; } });
    });
    return {
      el: el,
      get: function () {
        var o = {};
        parts.forEach(function (p) {
          if (p.def.k) o[p.def.k] = p.get();
          else if (p.def.type === 'group' || p.def.merge) Object.assign(o, p.get());
        });
        return o;
      },
    };
  }

  // Homepage section order & visibility (ids match server/views/home.js SECTIONS).
  var HOME_SECTIONS = [
    ['valueStrip', 'Value strip', 'Five short points under the hero'],
    ['about', 'About', 'Who you are'],
    ['why', 'Why Yaanam Routes', 'Five reasons'],
    ['destinations', 'Destinations', 'International feature + India cards'],
    ['featured', 'Featured journeys', 'Packages you choose below'],
    ['customerJourneys', 'Customer journeys', 'Shows once photos are added'],
    ['testimonials', 'Traveller stories', 'Shows once stories are added'],
    ['travellers', 'Who is this journey for?', 'Traveller types'],
    ['cta', 'Call-to-action band', 'Shows when enabled below'],
    ['faq', 'FAQ', 'Shows once questions are added'],
    ['contact', 'Plan your journey', 'Enquiry form & contact details'],
  ];
  function renderSections(def, value, path, reg) {
    var ids = HOME_SECTIONS.map(function (x) { return x[0]; });
    var order = (value.sectionOrder || []).filter(function (id) { return ids.indexOf(id) >= 0; });
    ids.forEach(function (id) { if (order.indexOf(id) < 0) order.push(id); });
    var hidden = value.hiddenSections || [];
    var box = h('ol', { class: 'section-order' });
    box.appendChild(h('li', { class: 'fixed' }, h('span', { class: 'drag off' }, '⋮⋮'), h('div', null, h('strong', null, 'Hero'), h('small', null, 'Always first')), h('span', { class: 'muted small' }, 'Fixed')));
    order.forEach(function (id) {
      var meta = HOME_SECTIONS.filter(function (x) { return x[0] === id; })[0];
      var cb = h('input', { type: 'checkbox', checked: hidden.indexOf(id) < 0, 'aria-label': 'Show ' + meta[1] });
      var li = h('li', { 'data-id': id, class: hidden.indexOf(id) < 0 ? '' : 'is-hidden' }, dragHandle(), h('div', null, h('strong', null, meta[1]), h('small', null, meta[2])),
        h('label', { class: 'switch' }, cb, h('span', null, 'Visible')),
        h('span', { class: 'order-btns' },
          h('button', { type: 'button', class: 'btn-icon', 'aria-label': 'Move ' + meta[1] + ' up', onclick: function () { if (li.previousSibling && !li.previousSibling.classList.contains('fixed')) { box.insertBefore(li, li.previousSibling); changed(box); } } }, '↑'),
          h('button', { type: 'button', class: 'btn-icon', 'aria-label': 'Move ' + meta[1] + ' down', onclick: function () { if (li.nextSibling) { box.insertBefore(li.nextSibling, li); changed(box); } } }, '↓')));
      cb.addEventListener('change', function () { li.classList.toggle('is-hidden', !cb.checked); });
      box.appendChild(li);
    });
    sortable(box, 'li', function (el) { if (box.firstChild !== box.querySelector('.fixed')) box.insertBefore(box.querySelector('.fixed'), box.firstChild); changed(box); });
    return {
      el: fieldWrap(def, path, reg, null, box),
      get: function () {
        var lis = Array.prototype.slice.call(box.querySelectorAll('li[data-id]'));
        return { sectionOrder: lis.map(function (li) { return li.getAttribute('data-id'); }), hiddenSections: lis.filter(function (li) { return !li.querySelector('input').checked; }).map(function (li) { return li.getAttribute('data-id'); }) };
      },
    };
  }

  function renderImage(def, value, path, reg) {
    var val = value;
    var img = h('img', { class: 'preview', alt: '' });
    var name = h('div', { class: 'name' });
    var box = h('div', { class: 'imgfield' });
    function refresh() {
      box.classList.toggle('empty', !val);
      if (val) img.src = thumbUrl(val, 264, 176); else img.removeAttribute('src');
      name.className = 'name' + (val && isLocal(val) ? ' local' : '');
      name.textContent = !val ? 'No image selected' : isLocal(val) ? 'Served from this server (run `npm run seed` to move it to Cloudinary): ' + val : val;
      clearBtn.hidden = !val;
    }
    var chooseBtn = h('button', { type: 'button', class: 'btn btn-secondary btn-sm', onclick: function () {
      openMediaPicker().then(function (id) { if (id) { val = id; refresh(); changed(box); } });
    } }, val ? 'Change image' : 'Choose image');
    var clearBtn = h('button', { type: 'button', class: 'btn btn-danger btn-sm', onclick: function () { val = ''; refresh(); changed(box); } }, 'Remove');
    box.appendChild(img);
    box.appendChild(h('div', { class: 'meta' }, name, h('div', { class: 'actions' }, chooseBtn, clearBtn)));
    refresh();
    return { el: fieldWrap(def, path, reg, null, box), get: function () { return val; } };
  }

  function renderList(def, values, path, reg) {
    var container = h('div', { class: 'list' });
    var items = [];
    var addBtn = h('button', { type: 'button', class: 'btn btn-secondary btn-sm list-add', onclick: function () { add(def.fields ? {} : '', true); changed(container); } }, '+ Add ' + (def.itemLabel || 'item'));

    function titleOf(v, i) {
      if (def.fields) {
        var t = v && (v.title || v.name || v.question || v.label || v.day || v.journeyTitle);
        return t || (def.itemLabel || 'Item') + ' ' + (i + 1);
      }
      return '';
    }
    function add(v, open) {
      var box;
      var child;
      var idx = items.length;
      if (def.fields) {
        child = buildFields(def.fields, v || {}, path + '.' + idx, reg);
        var title = h('span', { class: 'li-title', text: titleOf(v, idx) });
        var imgKey = def.fields.find(function (f) { return f.type === 'image'; });
        var thumb = imgKey ? h('img', { alt: '', src: thumbUrl(v && v[imgKey.k], 88, 60) || null }) : null;
        var head = h('div', { class: 'li-head' }, dragHandle(), thumb, title, tools());
        box = h('div', { class: 'list-item' + (open ? '' : ' collapsed') }, head, h('div', { class: 'li-body' }, child.el));
        head.addEventListener('click', function (e) { if (!e.target.closest('button')) box.classList.toggle('collapsed'); });
        box.addEventListener('input', function () {
          var cur = child.get();
          title.textContent = titleOf(cur, items.indexOf(entry));
          if (thumb && imgKey) { var u = thumbUrl(cur[imgKey.k], 88, 60); if (u) thumb.src = u; else thumb.removeAttribute('src'); }
        });
      } else {
        child = renderField(Object.assign({}, def.item, { label: null, help: null }), v, path + '.' + idx, reg);
        box = h('div', { class: 'list-item simple' }, dragHandle(), h('div', { class: 'li-control' }, child.el), tools());
      }
      var entry = { el: box, get: child.get };
      box._entry = entry;
      items.push(entry);
      container.insertBefore(box, addBtn);
      if (open) { var f = box.querySelector('input,textarea,select'); if (f) setTimeout(function () { f.focus(); }, 0); }

      function tools() {
        return h('div', { class: 'li-tools' },
          h('button', { type: 'button', class: 'btn-icon', title: 'Move up', 'aria-label': 'Move up', onclick: function () { move(-1); } }, '↑'),
          h('button', { type: 'button', class: 'btn-icon', title: 'Move down', 'aria-label': 'Move down', onclick: function () { move(1); } }, '↓'),
          h('button', { type: 'button', class: 'btn-icon', title: 'Remove', 'aria-label': 'Remove', onclick: function () {
            if (def.fields && !confirm('Remove this ' + (def.itemLabel || 'item').toLowerCase() + '?')) return;
            items.splice(items.indexOf(entry), 1); box.remove(); changed(container);
          } }, '✕'));
      }
      function move(dir) {
        var i = items.indexOf(entry); var j = i + dir;
        if (j < 0 || j >= items.length) return;
        items.splice(i, 1); items.splice(j, 0, entry);
        var ref = j + 1 < items.length ? items[j + 1].el : addBtn;
        container.insertBefore(box, ref);
        changed(container);
      }
    }
    container.appendChild(addBtn);
    values.forEach(function (v) { add(v, false); });
    sortable(container, '.list-item', function () {
      var order = Array.prototype.filter.call(container.children, function (c) { return c._entry; }).map(function (c) { return c._entry; });
      items.length = 0; Array.prototype.push.apply(items, order);
      changed(container);
    });
    var wrap = fieldWrap(def, path, reg, null, container);
    return { el: wrap, get: function () { return items.map(function (i) { return i.get(); }); } };
  }

  /** Creates a form with save bar, dirty tracking and server-error highlighting. */
  function mountForm(target, defs, data, onSave, opts) {
    opts = opts || {};
    var reg = new Map();
    var form = buildFields(defs, data, '', reg);
    var snapshot = JSON.stringify(form.get());
    var state = h('span', { class: 'state', text: 'All changes saved' });
    var saveBtn = h('button', { type: 'button', class: 'btn btn-primary', onclick: save }, opts.saveLabel || 'Save changes');
    var bar = h('div', { class: 'savebar' }, state, opts.extraButtons || null, saveBtn);
    var node = h('form', { novalidate: true, onsubmit: function (e) { e.preventDefault(); save(); } }, form.el, bar);
    target.appendChild(node);

    function isDirty() { return JSON.stringify(form.get()) !== snapshot; }
    function refreshState() { var d = isDirty(); state.textContent = d ? 'Unsaved changes' : 'All changes saved'; state.classList.toggle('dirty', d); }
    node.addEventListener('input', refreshState);
    node.addEventListener('change', refreshState);
    dirtyCheck = isDirty;

    function save() {
      reg.forEach(function (w) { w.classList.remove('has-error'); });
      saveBtn.disabled = true;
      var old = saveBtn.textContent;
      saveBtn.textContent = 'Saving…';
      return Promise.resolve(onSave(form.get())).then(function (result) {
        snapshot = JSON.stringify(form.get());
        refreshState();
        toast(opts.savedMessage || 'Saved. The website is updated.', 'ok');
        return result;
      }).catch(function (err) {
        var fields = err.data && err.data.fields;
        if (fields) {
          var first = null;
          Object.keys(fields).forEach(function (k) {
            var w = reg.get(k) || reg.get(k.replace(/^(seo|homepage)\./, ''));
            if (w) { w.classList.add('has-error'); $('.err', w).textContent = fields[k]; first = first || w; }
          });
          if (first) { var cl = first.closest('.list-item.collapsed'); if (cl) cl.classList.remove('collapsed'); first.scrollIntoView({ behavior: 'smooth', block: 'center' }); }
        }
        toast(err.message, 'error');
      }).finally(function () { saveBtn.disabled = false; saveBtn.textContent = old; });
    }
    return { get: form.get, save: save, isDirty: isDirty };
  }

  // ---------------------------------------------------------------- schemas
  var IMAGE_ITEM = [
    { k: 'title', label: 'Title' },
    { k: 'text', label: 'Description', type: 'textarea' },
    { k: 'image', label: 'Image', type: 'image' },
  ];
  var FAQ_ITEM = [
    { k: 'question', label: 'Question', max: 300 },
    { k: 'answer', label: 'Answer', type: 'textarea', rows: 4, help: 'Answer in 1–3 clear sentences. Search engines and AI assistants quote these directly.' },
  ];
  var SEO_GROUP = { type: 'group', k: 'seo', label: 'Search & social preview', card: true, help: 'Optional. Leave blank to use sensible defaults generated from the page content.', fields: [
    { k: 'title', label: 'Page title (browser tab & Google)', max: 70, help: 'Aim for 50–60 characters, most important words first.' },
    { k: 'description', label: 'Meta description', type: 'textarea', rows: 2, max: 160, help: 'Aim for 120–155 characters. Shown under the title in search results.' },
    { k: 'image', label: 'Social share image', type: 'image', help: 'Shown when the page is shared on WhatsApp, Facebook, etc. Defaults to the hero image.' },
  ] };

  function destinationOptions() { return lists.destinations.map(function (d) { return { value: d.slug, label: d.name }; }); }
  function packageOptions() { return lists.packages.map(function (p) { return { value: p.slug, label: p.name + ' (' + (destName(p.destinationSlug)) + ')' }; }); }
  function destName(slug) { var d = lists.destinations.find(function (x) { return x.slug === slug; }); return d ? d.name : slug; }

  var DESTINATION_SCHEMA = [
    { type: 'group', label: 'Basics', card: true, fields: [
      { k: 'name', label: 'Destination name', half: true },
      { k: 'slug', label: 'URL slug', type: 'slug', from: 'name', half: true, help: 'Page address: /destinations/<slug>.html. Changing it changes the URL.' },
      { k: 'region', label: 'Region', type: 'select', options: ['India', 'International'], half: true },
      { k: 'published', label: 'Published: visible on the website', type: 'checkbox', half: true },
      { k: 'identity', label: 'Identity line', max: 120, help: 'Short theme shown under the name, e.g. “Nature, Culture & Wellbeing.”' },
      { k: 'description', label: 'Description', type: 'textarea', rows: 5, help: 'Shown on cards and the destination page. Be specific: places, seasons, experiences.' },
    ] },
    { type: 'group', label: 'Images', card: true, fields: [
      { k: 'hero', label: 'Hero image (top of the destination page)', type: 'image' },
      { k: 'card', label: 'Card image (homepage & destinations list)', type: 'image' },
    ] },
    { type: 'group', label: 'Signature experiences', card: true, fields: [{ k: 'experiences', type: 'list', itemLabel: 'Experience', fields: IMAGE_ITEM }] },
    { type: 'group', label: 'Places to explore', card: true, fields: [{ k: 'places', type: 'list', itemLabel: 'Place', fields: IMAGE_ITEM }] },
    { type: 'group', label: 'Journey ideas', card: true, fields: [{ k: 'journeys', type: 'list', itemLabel: 'Journey idea', fields: IMAGE_ITEM }] },
    { type: 'group', label: 'Frequently asked questions', card: true, help: 'Optional. Adds an FAQ section to the page and FAQ schema for Google and AI answer engines.', fields: [{ k: 'faqs', type: 'list', itemLabel: 'Question', fields: FAQ_ITEM }] },
    SEO_GROUP,
  ];

  var PACKAGE_SCHEMA = [
    { type: 'group', label: 'Basics', card: true, fields: [
      { k: 'name', label: 'Package name', half: true },
      { k: 'slug', label: 'URL slug', type: 'slug', from: 'name', half: true, help: 'Page address: /packages/<slug>.html' },
      { k: 'destinationSlug', label: 'Destination', type: 'select', options: destinationOptions, half: true },
      { k: 'published', label: 'Published: visible on the website', type: 'checkbox', half: true },
      { k: 'duration', label: 'Duration', placeholder: 'e.g. 5 Days / 4 Nights', half: true },
      { k: 'price', label: 'Price', placeholder: 'Request a Quote', half: true, help: 'Shown as typed. A plain number (e.g. 45000) is also added to search results as a price in INR.' },
    ] },
    { type: 'group', label: 'Images', card: true, fields: [
      { k: 'image', label: 'Main image (package page hero & featured card)', type: 'image' },
      { k: 'cardImage', label: 'Card image on the destination page (optional)', type: 'image', help: 'Leave empty to use the main image.' },
    ] },
    { type: 'group', label: 'Descriptions', card: true, fields: [
      { k: 'summary', label: 'Summary', type: 'textarea', help: 'One or two sentences used on cards and in the “Planning note”.' },
      { k: 'overview', label: 'Overview', type: 'textarea', rows: 5, help: 'Shown at the top of the package page.' },
      { k: 'cardText', label: 'Card text on the destination page (optional)', type: 'textarea', rows: 2, help: 'Leave empty to use the summary.' },
    ] },
    { type: 'group', label: 'Highlights', card: true, fields: [{ k: 'highlights', label: 'Highlights', type: 'lines', help: 'One highlight per line.' }] },
    { type: 'group', label: 'Day-by-day itinerary', card: true, fields: [{ k: 'itinerary', type: 'list', itemLabel: 'Day', fields: [
      { k: 'day', label: 'Day label', placeholder: 'Day 1' },
      { k: 'text', label: 'What happens', type: 'textarea' },
    ] }] },
    { type: 'group', label: 'Inclusions, exclusions & notes', card: true, fields: [
      { k: 'inclusions', label: 'Included', type: 'lines' },
      { k: 'exclusions', label: 'Not included', type: 'lines' },
      { k: 'notes', label: 'Important notes', type: 'lines' },
    ] },
    { type: 'group', label: 'Photo gallery (optional)', card: true, help: 'Adds a “Moments from this journey” gallery to the package page. Three or six photos fill the rows evenly.', fields: [{ k: 'gallery', type: 'list', itemLabel: 'Photo', fields: [{ k: 'image', label: 'Photo', type: 'image' }, { k: 'caption', label: 'Caption (optional)', max: 200 }] }] },
    { type: 'group', label: 'Frequently asked questions', card: true, help: 'Optional. Adds an FAQ section and FAQ schema to this package page.', fields: [{ k: 'faqs', type: 'list', itemLabel: 'Question', fields: FAQ_ITEM }] },
    SEO_GROUP,
  ];

  var TEXT_ITEM = [{ k: 'title', label: 'Title' }, { k: 'text', label: 'Text' }];
  var HOMEPAGE_SCHEMA = [
    { type: 'group', label: 'Page layout', card: true, help: 'Drag sections to change their order on the homepage. Untick “Visible” to hide a section without losing its content.', fields: [{ type: 'sections', merge: true }] },
    { type: 'group', k: 'hero', label: 'Hero (top of homepage)', card: true, fields: [
      { k: 'eyebrow', label: 'Small heading above the title' },
      { k: 'title', label: 'Main title', type: 'textarea', rows: 2, help: 'Press Enter for a line break.' },
      { k: 'text', label: 'Intro text', type: 'textarea' },
      { k: 'primaryText', label: 'Main button text', half: true }, { k: 'primaryLink', label: 'Main button link', half: true },
      { k: 'secondaryText', label: 'Second button text', half: true }, { k: 'secondaryLink', label: 'Second button link', half: true },
      { k: 'slides', label: 'Background slideshow', type: 'list', itemLabel: 'slide', item: { type: 'image' }, help: 'The first image loads first and is used for sharing. Others rotate automatically.' },
      { k: 'interval', label: 'Seconds between slides (in milliseconds)', type: 'number', min: 2000, maxValue: 30000, step: 500, help: '5000 = 5 seconds.' },
    ] },
    { type: 'group', label: 'Value strip (five short points under the hero)', card: true, fields: [{ k: 'valueStrip', type: 'list', itemLabel: 'Point', fields: TEXT_ITEM }] },
    { type: 'group', k: 'about', label: 'About section', card: true, fields: [
      { k: 'tag', label: 'Tag', half: true }, { k: 'title', label: 'Title', half: true },
      { k: 'quote', label: 'Quote' },
      { k: 'paragraphs', label: 'Paragraphs', type: 'list', itemLabel: 'paragraph', item: { type: 'textarea' } },
      { k: 'image', label: 'Photo (optional)', type: 'image', help: 'Shown above the paragraphs. A warm, real travel moment works best (landscape).' },
      { k: 'imageAlt', label: 'Photo description (alt text)' },
    ] },
    { type: 'group', k: 'destinationsSection', label: 'Destinations section heading', card: true, help: 'The cards themselves come from Destinations: drag them into order there.', fields: [
      { k: 'tag', label: 'Tag', half: true, placeholder: 'Our Destinations' }, { k: 'title', label: 'Title', half: true, placeholder: 'Explore extraordinary destinations.' }, { k: 'text', label: 'Intro' },
    ] },
    { type: 'group', k: 'why', label: 'Why Yaanam Routes', card: true, fields: [
      { k: 'tag', label: 'Tag', half: true }, { k: 'title', label: 'Title', half: true }, { k: 'text', label: 'Intro' },
      { k: 'items', label: 'Reasons', type: 'list', itemLabel: 'Reason', fields: TEXT_ITEM },
    ] },
    { type: 'group', k: 'featuredJourneys', label: 'Featured journeys', card: true, fields: [
      { k: 'tag', label: 'Tag', half: true }, { k: 'title', label: 'Title', half: true }, { k: 'text', label: 'Intro' },
      { k: 'packageSlugs', label: 'Packages to feature (in order, up to 6)', type: 'list', itemLabel: 'package', item: { type: 'select', options: packageOptions } },
    ] },
    { type: 'group', k: 'customerJourneys', label: 'Customer journeys (photo gallery)', card: true, help: 'This section only appears on the website once at least one photo is added.', fields: [
      { k: 'tag', label: 'Tag', half: true }, { k: 'title', label: 'Title', half: true }, { k: 'text', label: 'Intro' },
      { k: 'photos', label: 'Photos', type: 'list', itemLabel: 'Photo', fields: [
        { k: 'image', label: 'Photo', type: 'image' },
        { k: 'journeyTitle', label: 'Journey title', half: true }, { k: 'destination', label: 'Destination', half: true },
        { k: 'story', label: 'Short story', type: 'textarea' },
        { k: 'alt', label: 'Image description (alt text)', help: 'Describe the photo for visually impaired visitors and search engines.' },
      ] },
    ] },
    { type: 'group', k: 'testimonials', label: 'Traveller stories (testimonials)', card: true, help: 'This section only appears once at least one story is added.', fields: [
      { k: 'tag', label: 'Tag', half: true }, { k: 'title', label: 'Title', half: true },
      { k: 'items', label: 'Stories', type: 'list', itemLabel: 'Story', fields: [
        { k: 'name', label: 'Traveller name', half: true }, { k: 'destination', label: 'Destination', half: true },
        { k: 'quote', label: 'What they said', type: 'textarea' },
        { k: 'image', label: 'Photo (optional)', type: 'image' },
        { k: 'featured', label: 'Show on homepage', type: 'checkbox' },
      ] },
    ] },
    { type: 'group', k: 'travellers', label: 'Who is this journey for?', card: true, fields: [
      { k: 'tag', label: 'Tag', half: true }, { k: 'title', label: 'Title', half: true },
      { k: 'items', label: 'Traveller types', type: 'list', itemLabel: 'Traveller type', fields: TEXT_ITEM.concat([{ k: 'image', label: 'Photo (optional)', type: 'image', help: 'Adds a photo to the top of this card. Add one to every card for a consistent row.' }]) },
    ] },
    { type: 'group', k: 'planSection', label: 'Plan your journey (enquiry form)', card: true, fields: [
      { k: 'tag', label: 'Tag', half: true }, { k: 'title', label: 'Title', half: true }, { k: 'text', label: 'Intro', type: 'textarea' },
      { k: 'button', label: 'Form button text', half: true }, { k: 'whatsappButton', label: 'WhatsApp button text', half: true },
      { k: 'steps', label: '“How it works” steps (optional)', type: 'list', itemLabel: 'Step', fields: TEXT_ITEM, help: 'Leave empty to use the three default steps. Phone, email, address and hours come from Contact settings.' },
    ] },
    { type: 'group', k: 'cta', label: 'Call-to-action band (optional)', card: true, fields: [
      { k: 'enabled', label: 'Show this band on the homepage', type: 'checkbox', default: false },
      { k: 'eyebrow', label: 'Small heading', half: true }, { k: 'title', label: 'Title', half: true }, { k: 'text', label: 'Text', type: 'textarea' },
      { k: 'button', label: 'Button text', half: true }, { k: 'link', label: 'Button link', half: true },
    ] },
    { type: 'group', label: 'Homepage FAQ (optional)', card: true, help: 'Common questions about travelling with Yaanam Routes. Helps Google and AI assistants answer questions about you.', fields: [{ k: 'faqs', type: 'list', itemLabel: 'Question', fields: FAQ_ITEM }] },
  ];

  var LINK_ITEM = [{ k: 'label', label: 'Label', half: true }, { k: 'href', label: 'Link', half: true, placeholder: 'destinations.html or index.html#contact' }, { k: 'enabled', label: 'Visible', type: 'checkbox' }];
  var CONTACT_SCHEMA = [
    { type: 'group', k: 'contact', label: 'Contact details', card: true, help: 'Used in the header, footer, enquiry form, WhatsApp buttons and search-engine business data.', fields: [
      { k: 'phone1', label: 'Phone 1', type: 'tel', half: true }, { k: 'phone2', label: 'Phone 2', type: 'tel', half: true },
      { k: 'whatsapp', label: 'WhatsApp number (with country code)', type: 'tel', half: true, help: 'Enquiries open WhatsApp chats with this number.' },
      { k: 'email', label: 'Email', type: 'email', half: true },
      { k: 'instagram', label: 'Instagram URL', type: 'url' },
      { k: 'address', label: 'Office address (shown in the enquiry section and footer)', type: 'textarea', rows: 3, help: 'Leave empty to hide. Press Enter for new lines.' },
      { k: 'mapUrl', label: 'Google Maps link (optional)', type: 'url', half: true },
      { k: 'hours', label: 'Opening hours', half: true, placeholder: 'Mon–Sat, 9:30am–7pm IST' },
      { k: 'responseTime', label: 'Reply promise (optional)', placeholder: 'We usually reply within a few hours', help: 'Only promise what you can keep. Shown under the hours.' },
    ] },
  ];
  var SETTINGS_SCHEMA = [
    { type: 'group', k: 'settings', label: 'Brand', card: true, fields: [
      { k: 'siteName', label: 'Site name (header & footer)', half: true }, { k: 'tagline', label: 'Tagline', half: true },
      { k: 'logo', label: 'Logo', type: 'image' },
    ] },
    { type: 'group', k: 'business', label: 'Business details (for Google & AI search)', card: true, help: 'Used in structured data (schema.org TravelAgency) so search and AI assistants can describe and recommend the business accurately. Only enter facts that are true.', fields: [
      { k: 'legalName', label: 'Business name', half: true }, { k: 'foundingYear', label: 'Year founded', half: true },
      { k: 'description', label: 'Short business description', type: 'textarea', max: 300 },
      { k: 'streetAddress', label: 'Street address' },
      { k: 'locality', label: 'City / town', half: true }, { k: 'region', label: 'State', half: true },
      { k: 'postalCode', label: 'PIN code', half: true }, { k: 'country', label: 'Country code', half: true, placeholder: 'IN' },
      { k: 'priceRange', label: 'Price range (optional)', placeholder: 'e.g. ₹₹–₹₹₹' },
      { k: 'areaServed', label: 'Countries served', type: 'lines', rows: 3 },
      { k: 'sameAs', label: 'Official profiles (one URL per line)', type: 'lines', rows: 3, help: 'Instagram, Facebook, Google Business Profile, TripAdvisor, etc.' },
    ] },
    { type: 'group', k: 'seo', label: 'Search engine & social defaults', card: true, fields: [
      { k: 'brandName', label: 'Brand name used in page titles', placeholder: 'Yaanam Routes' },
      { k: 'homeTitle', label: 'Homepage title', max: 70 },
      { k: 'homeDescription', label: 'Homepage description', type: 'textarea', rows: 2, max: 160 },
      { k: 'destinationsTitle', label: 'Destinations page title', max: 70 },
      { k: 'destinationsDescription', label: 'Destinations page description', type: 'textarea', rows: 2, max: 160 },
      { k: 'socialImage', label: 'Default social share image', type: 'image', help: 'Cropped automatically to 1200×630 for link previews.' },
      { k: 'favicon', label: 'Favicon (browser tab icon)', type: 'image', help: 'A square image works best.' },
    ] },
    { type: 'group', label: 'Header menu', card: true, help: 'The last item is shown as a button when its style is “Primary button”.', fields: [
      { k: 'navigation', type: 'list', itemLabel: 'menu item', fields: LINK_ITEM.concat([{ k: 'style', label: 'Style', type: 'select', options: [{ value: '', label: 'Link' }, { value: 'primary', label: 'Primary button' }] }]) },
    ] },
    { type: 'group', k: 'footer', label: 'Footer', card: true, fields: [
      { k: 'description', label: 'Footer description', type: 'textarea' },
      { k: 'copyright', label: 'Copyright line' },
      { k: 'exploreLinks', label: '“Explore” links', type: 'list', itemLabel: 'link', fields: LINK_ITEM },
      { k: 'popularDestinations', label: '“Popular destinations” links', type: 'list', itemLabel: 'link', fields: LINK_ITEM },
    ] },
    { type: 'group', k: 'appearance', label: 'Appearance (advanced)', card: true, help: 'These values match the current design. Changing them changes the look of the whole site.', fields: [
      { k: 'accent', label: 'Accent colour', type: 'color', half: true },
      { k: 'radius', label: 'Card corner radius (px)', type: 'number', min: 0, maxValue: 40, half: true },
      { k: 'buttonRadius', label: 'Button corner radius (px)', type: 'number', min: 0, maxValue: 50, half: true },
      { k: 'headerBlur', label: 'Header blur (px)', type: 'number', min: 0, maxValue: 24, half: true },
    ] },
  ];

  // ---------------------------------------------------------------- views
  var view;
  function pageHead(title, sub, crumbs, actions) {
    return h('div', { class: 'page-head' },
      h('div', null, crumbs ? h('div', { class: 'crumbs' }, crumbs) : null, h('h1', { text: title }), sub ? h('p', { class: 'muted', text: sub }) : null),
      actions ? h('div', { class: 'actions' }, actions) : null);
  }
  function loading() { clear(view).appendChild(h('div', { class: 'loading' }, 'Loading…')); }
  function failed(err) { clear(view).appendChild(h('div', { class: 'card' }, h('h2', { text: 'Could not load this page' }), h('p', { class: 'muted', text: err.message }))); }

  function refreshLists() {
    return Promise.all([api('/destinations'), api('/packages')]).then(function (r) { lists.destinations = r[0]; lists.packages = r[1]; });
  }

  // Dashboard
  function dashboard() {
    loading();
    return Promise.all([api('/status'), refreshLists()]).then(function (r) {
      var s = r[0];
      clear(view);
      view.appendChild(pageHead('Welcome back', 'Manage your destinations, journeys and photos. Changes go live as soon as you save.'));
      if (s.counts.localImages) view.appendChild(h('div', { class: 'notice' }, s.counts.localImages + ' image reference(s) still point to files on this server instead of Cloudinary. Run ', h('code', null, 'npm run seed'), ' to upload them and re-link automatically.'));
      view.appendChild(h('div', { class: 'stats' },
        stat(s.counts.newEnquiries || 0, 'New enquiries', '#/enquiries'),
        stat(s.counts.destinations, 'Destinations', '#/destinations'),
        stat(s.counts.packages, 'Packages', '#/packages'),
        stat(s.counts.drafts, 'Drafts', '#/packages'),
        stat(s.counts.media, 'Photos', '#/media')));
      setBadge(s.counts.newEnquiries || 0);
      var c = s.cloudinary || {};
      var usage = c.usage ? ' · ' + [c.usage.plan, c.usage.storageBytes != null ? fmtBytes(c.usage.storageBytes) + ' stored' : null, c.usage.creditsUsedPercent != null ? c.usage.creditsUsedPercent + '% of credits used' : null].filter(Boolean).join(' · ') : '';
      view.appendChild(h('section', { class: 'card' }, h('h2', { text: 'Connections' }),
        statusRow(s.database.status === 'connected' ? 'ok' : 'bad', 'MongoDB Atlas', s.database.status === 'connected' ? 'Connected. Content is stored in your Atlas database.' : 'Status: ' + s.database.status),
        statusRow(c.ok ? 'ok' : 'bad', 'Cloudinary', c.ok ? 'Connected to cloud “' + me.cloudName + '”' + usage : (c.error || 'Not reachable'))));
      view.appendChild(h('section', { class: 'card' }, h('h2', { text: 'Quick actions' }), h('div', { class: 'quick' },
        h('a', { class: 'btn btn-primary', href: '/?edit=1', target: '_blank', rel: 'noopener' }, '✎ Edit text on the website ↗'),
        h('a', { class: 'btn btn-secondary', href: '#/packages/new' }, '+ New package'),
        h('a', { class: 'btn btn-secondary', href: '#/destinations/new' }, '+ New destination'),
        h('a', { class: 'btn btn-secondary', href: '#/media' }, 'Upload photos'),
        h('a', { class: 'btn btn-secondary', href: '#/homepage' }, 'Edit homepage'))));
      view.appendChild(h('section', { class: 'card' }, h('h2', { text: 'Search & AI visibility' }),
        h('p', { class: 'card-help', text: 'Generated automatically from your content. Submit the sitemap in Google Search Console and Bing Webmaster Tools.' }),
        h('div', { class: 'quick' },
          h('a', { class: 'btn btn-secondary btn-sm', href: '/sitemap.xml', target: '_blank', rel: 'noopener' }, 'sitemap.xml ↗'),
          h('a', { class: 'btn btn-secondary btn-sm', href: '/robots.txt', target: '_blank', rel: 'noopener' }, 'robots.txt ↗'),
          h('a', { class: 'btn btn-secondary btn-sm', href: '/llms.txt', target: '_blank', rel: 'noopener' }, 'llms.txt ↗'),
          h('a', { class: 'btn btn-secondary btn-sm', href: 'https://search.google.com/test/rich-results?url=' + encodeURIComponent(me.siteUrl + '/'), target: '_blank', rel: 'noopener' }, 'Test rich results ↗'))));
    }).catch(failed);
  }
  function stat(n, label, href) { return h('a', { class: 'stat', href: href, style: 'text-decoration:none' }, h('b', { text: String(n) }), h('span', { text: label })); }
  function statusRow(kind, title, text) { return h('div', { class: 'status-row' }, h('span', { class: 'dot ' + kind }), h('div', null, h('strong', { text: title }), h('div', { class: 'muted small', text: text }))); }

  // Lists
  function listPage(kind) {
    loading();
    var isPkg = kind === 'packages';
    return refreshLists().then(function () {
      clear(view);
      var data = lists[kind];
      view.appendChild(pageHead(isPkg ? 'Packages' : 'Destinations', isPkg ? 'Journeys shown on destination pages and the homepage.' : 'Each destination has its own page with experiences, places and packages.', null,
        h('a', { class: 'btn btn-primary', href: '#/' + kind + '/new' }, isPkg ? '+ New package' : '+ New destination')));
      var search = h('input', { type: 'search', placeholder: 'Search…', 'aria-label': 'Search' });
      var filter = isPkg ? h('select', { 'aria-label': 'Filter by destination' }, h('option', { value: '', text: 'All destinations' }), lists.destinations.map(function (d) { return h('option', { value: d.slug, text: d.name }); })) : null;
      view.appendChild(h('div', { class: 'toolbar' }, search, filter, h('span', { class: 'muted small', text: 'Drag ⋮⋮ (or use ↑ ↓) to change the order on the website.' })));
      var rows = h('div', { class: 'rows' });
      view.appendChild(rows);
      function render() {
        clear(rows);
        var q = search.value.trim().toLowerCase();
        var f = filter ? filter.value : '';
        var shown = data.filter(function (x) { return (!q || (x.name + ' ' + x.slug).toLowerCase().indexOf(q) >= 0) && (!f || x.destinationSlug === f); });
        if (!shown.length) { rows.appendChild(h('div', { class: 'empty', text: 'Nothing here yet.' })); return; }
        shown.forEach(function (x) {
          var img = thumbUrl(isPkg ? x.image : x.card, 144, 100);
          rows.appendChild(h('div', { class: 'row' + (q || f ? '' : ' sortable-row'), 'data-id': x._id },
            q || f ? null : dragHandle(),
            img ? h('img', { src: img, alt: '', loading: 'lazy' }) : h('div', { class: 'ph' }),
            h('div', null,
              h('a', { class: 't', href: '#/' + kind + '/' + x._id, text: x.name }), ' ',
              x.published === false ? h('span', { class: 'pill draft', text: 'Draft' }) : h('span', { class: 'pill' + (x.region === 'International' ? ' intl' : ''), text: isPkg ? 'Live' : x.region }),
              h('div', { class: 'm', text: isPkg ? destName(x.destinationSlug) + ' · ' + (x.duration || 'Custom') : (x.identity || '') })),
            h('div', { class: 'm', text: 'Updated ' + fmtDate(x.updatedAt) }),
            h('div', { class: 'actions tools' },
              q || f ? null : h('span', { class: 'order-btns' },
                h('button', { type: 'button', class: 'btn-icon', 'aria-label': 'Move up', title: 'Move up', onclick: function () { reorder(x, -1); } }, '↑'),
                h('button', { type: 'button', class: 'btn-icon', 'aria-label': 'Move down', title: 'Move down', onclick: function () { reorder(x, 1); } }, '↓')),
              h('a', { class: 'btn btn-secondary btn-sm', href: '#/' + kind + '/' + x._id }, 'Edit'),
              h('a', { class: 'btn btn-secondary btn-sm', href: '/' + kind + '/' + x.slug + '.html' + (x.published === false ? '?preview=1' : ''), target: '_blank', rel: 'noopener' }, 'View ↗'))));
        });
      }
      function reorder(x, dir) {
        var i = data.indexOf(x); var j = i + dir;
        if (j < 0 || j >= data.length) return;
        data.splice(i, 1); data.splice(j, 0, x);
        render();
        api('/' + kind + '/reorder', { method: 'POST', body: { ids: data.map(function (d) { return d._id; }) } })
          .then(function () { toast('Order saved', 'ok'); })
          .catch(function (e) { toast(e.message, 'error'); });
      }
      sortable(rows, '.row', function () {
        var ids = Array.prototype.map.call(rows.querySelectorAll('.row'), function (r) { return r.getAttribute('data-id'); });
        data.sort(function (a, b) { return ids.indexOf(a._id) - ids.indexOf(b._id); });
        api('/' + kind + '/reorder', { method: 'POST', body: { ids: ids } })
          .then(function () { toast('Order saved. The website is updated.', 'ok'); })
          .catch(function (e) { toast(e.message, 'error'); render(); });
      });
      search.addEventListener('input', render);
      if (filter) filter.addEventListener('change', render);
      render();
    }).catch(failed);
  }

  // Editors
  var BLANK = {
    destinations: function () { return { region: 'India', published: false, experiences: [], places: [], journeys: [], faqs: [], seo: {} }; },
    packages: function () { return { published: false, price: 'Request a Quote', destinationSlug: lists.destinations[0] ? lists.destinations[0].slug : '', highlights: [], itinerary: [{ day: 'Day 1', text: '' }], inclusions: [], exclusions: [], notes: [], faqs: [], seo: {} }; },
  };

  function editorPage(kind, id) {
    loading();
    var isNew = id === 'new';
    var isPkg = kind === 'packages';
    return refreshLists().then(function () { return isNew ? BLANK[kind]() : api('/' + kind + '/' + id); }).then(function (doc) {
      clear(view);
      var label = isPkg ? 'package' : 'destination';
      var viewLink = !isNew ? h('a', { class: 'btn btn-secondary', href: '/' + kind + '/' + doc.slug + '.html?preview=1', target: '_blank', rel: 'noopener' }, 'Preview ↗') : null;
      var del = !isNew ? h('button', { type: 'button', class: 'btn btn-danger', onclick: function () {
        if (!confirm('Delete “' + doc.name + '”? This cannot be undone.')) return;
        api('/' + kind + '/' + doc._id, { method: 'DELETE' }).then(function () { dirtyCheck = null; toast('Deleted', 'ok'); location.hash = '#/' + kind; }).catch(function (e) { toast(e.message, 'error'); });
      } }, 'Delete') : null;
      view.appendChild(pageHead(isNew ? 'New ' + label : doc.name, isNew ? 'Fill in the details and save. New items start as drafts. Tick “Published” when ready.' : (doc.published === false ? 'Draft: not visible on the website yet.' : 'Live on the website. Last updated ' + fmtDate(doc.updatedAt) + '.'),
        h('span', null, h('a', { href: '#/' + kind, text: isPkg ? 'Packages' : 'Destinations' }), ' / '), [viewLink, del]));
      mountForm(view, isPkg ? PACKAGE_SCHEMA : DESTINATION_SCHEMA, doc, function (data) {
        if (!data.name) { var e = new Error('Please enter a name.'); e.data = { fields: { name: 'Required' } }; return Promise.reject(e); }
        if (!data.slug) data.slug = slugify(data.name);
        return api(isNew ? '/' + kind : '/' + kind + '/' + doc._id, { method: isNew ? 'POST' : 'PUT', body: data }).then(function (saved) {
          if (isNew) { dirtyCheck = null; setTimeout(function () { location.hash = '#/' + kind + '/' + saved._id; }, 50); }
          else if (saved.slug !== doc.slug && viewLink) { doc.slug = saved.slug; viewLink.href = '/' + kind + '/' + saved.slug + '.html?preview=1'; }
          return saved;
        });
      }, { saveLabel: isNew ? 'Create ' + label : 'Save changes', savedMessage: isNew ? 'Created.' : 'Saved. The website is updated.' });
    }).catch(failed);
  }

  function settingsPage(which) {
    loading();
    var isHome = which === 'homepage';
    var isContact = which === 'contact';
    return refreshLists().then(function () { return api('/settings'); }).then(function (s) {
      clear(view);
      var heads = {
        homepage: ['Homepage', 'Drag sections into order, then edit their content. Tip: “Edit on the page” lets you click text directly on the website.'],
        contact: ['Contact details', 'One place for phone numbers, WhatsApp, email and address. Changes appear everywhere on the site: header buttons, enquiry section, footer, package pages and Google business data.'],
        settings: ['Site & SEO', 'Brand, business information for search engines, menus and footer.'],
      }[which];
      view.appendChild(pageHead(heads[0], heads[1], null, [
        isHome ? h('a', { class: 'btn btn-primary', href: '/?edit=1', target: '_blank', rel: 'noopener' }, '✎ Edit on the page ↗') : null,
        h('a', { class: 'btn btn-secondary', href: '/', target: '_blank', rel: 'noopener' }, 'View website ↗')]));
      var data = isHome ? (s.homepage || {}) : s;
      mountForm(view, isHome ? HOMEPAGE_SCHEMA : isContact ? CONTACT_SCHEMA : SETTINGS_SCHEMA, data, function (values) {
        return api('/settings', { method: 'PUT', body: isHome ? { homepage: values } : values });
      });
    }).catch(failed);
  }

  // Media library
  function mediaBrowser(container, opts) {
    opts = opts || {};
    var state = { page: 1, q: '', items: [], total: 0 };
    var grid = h('div', { class: 'media-grid' });
    var more = h('button', { type: 'button', class: 'btn btn-secondary', hidden: true, onclick: function () { state.page++; load(true); } }, 'Load more');
    var search = h('input', { type: 'search', placeholder: 'Search by name or description…', 'aria-label': 'Search images' });
    var fileInput = h('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp,image/avif,image/gif', multiple: true, hidden: true });
    var uploadBtn = h('button', { type: 'button', class: 'btn btn-primary', onclick: function () { fileInput.click(); } }, 'Upload images');
    var drop = h('div', { class: 'dropzone' }, h('strong', null, 'Drag & drop photos here'), h('div', { class: 'small' }, 'JPEG, PNG, WebP, AVIF or GIF · up to 15 MB each · optimised automatically by Cloudinary'));
    var count = h('span', { class: 'muted small' });
    var selected = {};
    var selectBtn = opts.selectable ? h('button', { type: 'button', class: 'btn btn-secondary', onclick: function () { selecting = !selecting; selected = {}; selectBtn.textContent = selecting ? 'Done' : 'Select'; render(); } }, 'Select') : null;
    var selecting = false;
    var bulk = h('div', { class: 'bulkbar', hidden: true });
    container.appendChild(h('div', { class: 'toolbar' }, search, uploadBtn, selectBtn, count, fileInput));
    container.appendChild(bulk);
    container.appendChild(drop);
    container.appendChild(grid);
    container.appendChild(h('div', { style: 'text-align:center;margin-top:16px' }, more));

    var timer;
    search.addEventListener('input', function () { clearTimeout(timer); timer = setTimeout(function () { state.q = search.value.trim(); state.page = 1; load(false); }, 250); });
    fileInput.addEventListener('change', function () { upload(fileInput.files); fileInput.value = ''; });
    ['dragenter', 'dragover'].forEach(function (ev) { drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.add('over'); }); });
    ['dragleave', 'drop'].forEach(function (ev) { drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.remove('over'); }); });
    drop.addEventListener('drop', function (e) { if (e.dataTransfer && e.dataTransfer.files.length) upload(e.dataTransfer.files); });

    function renderBulk() {
      var ids = Object.keys(selected);
      clear(bulk); bulk.hidden = !selecting;
      if (!selecting) return;
      bulk.appendChild(h('strong', { text: ids.length ? ids.length + ' selected' : 'Click photos to select them' }));
      bulk.appendChild(h('button', { type: 'button', class: 'btn btn-link btn-sm', onclick: function () { state.items.forEach(function (m) { selected[m._id] = 1; }); render(); } }, 'Select all shown'));
      if (ids.length) bulk.appendChild(h('button', { type: 'button', class: 'btn btn-danger btn-sm', onclick: function () { bulkDelete(ids, false); } }, 'Delete ' + ids.length));
    }
    function bulkDelete(ids, force) {
      if (!force && !confirm('Delete ' + ids.length + ' photo(s) from Cloudinary? This cannot be undone.')) return;
      api('/media/bulk-delete', { method: 'POST', body: { ids: ids, force: force } }).then(function (r) {
        toast(r.deleted + ' photo(s) deleted' + (r.failed.length ? ', ' + r.failed.length + ' failed' : ''), r.failed.length ? 'error' : 'ok');
        selected = {}; load(false);
      }).catch(function (e) {
        if (e.status === 409 && e.data && e.data.inUse) {
          var lines = e.data.inUse.slice(0, 8).map(function (x) { return '• ' + (x.name || 'photo') + ': ' + x.usedIn.join(', '); }).join('\n');
          if (confirm(e.message + '\n\n' + lines + '\n\nDelete anyway? Those places will be left without a photo.')) bulkDelete(ids, true);
        } else toast(e.message, 'error');
      });
    }
    function card(m) {
      if (selecting) {
        var on = !!selected[m._id];
        return h('button', { type: 'button', class: 'media-card selectable' + (on ? ' selected' : ''), 'aria-pressed': String(on), title: m.publicId, onclick: function () { if (selected[m._id]) delete selected[m._id]; else selected[m._id] = 1; render(); } },
          h('span', { class: 'tick', 'aria-hidden': 'true', text: on ? '✓' : '' }),
          h('img', { src: m.thumb, alt: m.alt || '', loading: 'lazy' }),
          h('div', { class: 'mc-body' }, h('div', { class: 'mc-name', text: m.name || m.publicId.split('/').pop() })));
      }
      return h('button', { type: 'button', class: 'media-card', title: m.publicId, onclick: function () { opts.onPick(m, refreshCard); } },
        h('img', { src: m.thumb, alt: m.alt || '', loading: 'lazy' }),
        h('div', { class: 'mc-body' }, h('div', { class: 'mc-name', text: m.name || m.publicId.split('/').pop() }),
          h('div', { class: 'mc-meta' }, (m.width ? m.width + '×' + m.height + ' · ' : '') + fmtBytes(m.bytes), m.alt ? null : h('span', { class: 'noalt', text: ' · no alt text' }))));
      function refreshCard() { load(false); }
    }
    function render() {
      clear(grid);
      if (!state.items.length) grid.appendChild(h('div', { class: 'empty', text: state.q ? 'No images match your search.' : 'No images yet. Upload your first photos above.' }));
      state.items.forEach(function (m) { grid.appendChild(card(m)); });
      renderBulk();
      more.hidden = state.items.length >= state.total;
      count.textContent = state.total + ' image' + (state.total === 1 ? '' : 's');
    }
    function load(appendMode) {
      return api('/media?page=' + state.page + '&limit=60&q=' + encodeURIComponent(state.q)).then(function (r) {
        state.total = r.total;
        state.items = appendMode ? state.items.concat(r.items) : r.items;
        render();
      }).catch(function (e) { toast(e.message, 'error'); });
    }
    function upload(files) {
      files = Array.prototype.slice.call(files || []);
      if (!files.length) return;
      var tooBig = files.filter(function (f) { return f.size > 15 * 1024 * 1024; });
      if (tooBig.length) { toast(tooBig.map(function (f) { return f.name; }).join(', ') + ' is larger than 15 MB.', 'error'); return; }
      var fd = new FormData();
      files.forEach(function (f) { fd.append('files', f); });
      uploadBtn.disabled = true;
      clear(uploadBtn).appendChild(h('span', { class: 'spinner' }));
      uploadBtn.appendChild(document.createTextNode(' Uploading ' + files.length + '…'));
      api('/media', { method: 'POST', form: fd }).then(function (r) {
        toast(r.items.length + ' image(s) uploaded to Cloudinary', 'ok');
        state.page = 1; state.q = ''; search.value = '';
        return load(false).then(function () { if (opts.onUploaded) opts.onUploaded(r.items); });
      }).catch(function (e) { toast(e.message, 'error'); })
        .finally(function () { uploadBtn.disabled = false; uploadBtn.textContent = 'Upload images'; });
    }
    load(false);
    return { reload: function () { return load(false); } };
  }

  function mediaPage(tab) {
    clear(view);
    tab = tab === 'slots' ? 'slots' : 'library';
    view.appendChild(pageHead('Photos', 'Drag photos in to upload. Click a photo to place it on the website, or use “Website photo slots” to see every place a photo appears.'));
    view.appendChild(h('div', { class: 'tabs' },
      h('a', { class: 'tab' + (tab === 'library' ? ' active' : ''), href: '#/media' }, 'Library'),
      h('a', { class: 'tab' + (tab === 'slots' ? ' active' : ''), href: '#/media/slots' }, 'Website photo slots')));
    var holder = h('div');
    view.appendChild(holder);
    if (tab === 'slots') { slotsPanel(holder); return; }
    var browser = mediaBrowser(holder, { selectable: true, onPick: function (m) { openMediaDrawer(m, function () { browser.reload(); }); } });
  }

  function openMediaDrawer(m, onChange) {
    var overlay = h('div', { class: 'overlay', onclick: function (e) { if (e.target === overlay) close(); } });
    var name = h('input', { type: 'text', id: 'md-name', value: m.name || '' });
    var alt = h('textarea', { id: 'md-alt', rows: 3 }); alt.value = m.alt || '';
    var used = h('div', { class: 'kv', text: 'Checking where this image is used…' });
    var drawer = h('div', { class: 'drawer', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Image details' },
      h('div', { class: 'modal-head' }, h('h2', { text: 'Image details' }), h('button', { type: 'button', class: 'btn-icon', 'aria-label': 'Close', onclick: close }, '✕')),
      h('div', { class: 'modal-body' },
        h('img', { class: 'big', src: thumbUrl(m.publicId, 800, 533), alt: m.alt || '' }),
        h('p', { class: 'kv' }, h('b', null, (m.width || '?') + '×' + (m.height || '?')), ' · ' + (m.format || '').toUpperCase() + ' · ' + fmtBytes(m.bytes) + ' original · uploaded ' + fmtDate(m.createdAt)),
        h('div', { class: 'field' }, h('label', { for: 'md-name' }, 'Name'), name),
        h('div', { class: 'field' }, h('label', { for: 'md-alt' }, 'Description (alt text)'), alt, h('div', { class: 'help', text: 'Describe what is in the photo. Used by screen readers and image search.' })),
        h('div', { class: 'label', style: 'font-weight:700;font-size:13px;color:#073B4C;margin-bottom:6px' }, 'Image ID (use in content)'),
        copyRow(m.publicId),
        h('div', { class: 'label', style: 'font-weight:700;font-size:13px;color:#073B4C;margin-bottom:6px' }, 'Optimised URL'),
        copyRow(deliveryUrl(m.publicId)),
        h('div', { class: 'label', style: 'font-weight:700;font-size:13px;color:#073B4C;margin-bottom:6px' }, 'Used on'),
        used,
        h('button', { type: 'button', class: 'btn btn-primary btn-block', style: 'margin-top:12px', onclick: function () { openSlotSelector(m.publicId, loadUsage); } }, 'Place this photo on the website…')),
      h('div', { class: 'savebar', style: 'position:static' },
        h('button', { type: 'button', class: 'btn btn-danger', onclick: remove }, 'Delete'),
        h('button', { type: 'button', class: 'btn btn-primary', onclick: save }, 'Save')));
    overlay.appendChild(drawer);
    document.body.appendChild(overlay);
    var esc = function (e) { if (e.key === 'Escape') close(); };
    document.addEventListener('keydown', esc);
    name.focus();
    function loadUsage() {
      api('/media/' + m._id + '/usage').then(function (r) {
        clear(used);
        if (!r.slots.length) { used.textContent = 'Not used on the website yet.'; return; }
        r.slots.forEach(function (x) {
          used.appendChild(h('div', { class: 'used-row' }, h('span', { text: x.group + ' › ' + x.label }),
            h('button', { type: 'button', class: 'btn btn-link btn-sm', onclick: function () {
              api('/slots', { method: 'PUT', body: { remove: [x.ref] } }).then(function () { toast('Removed from ' + x.label, 'ok'); loadUsage(); }).catch(function (e) { toast(e.message, 'error'); });
            } }, 'Remove from here')));
        });
      }).catch(function () { used.textContent = ''; });
    }
    loadUsage();

    function close() { overlay.remove(); document.removeEventListener('keydown', esc); }
    function save() {
      api('/media/' + m._id, { method: 'PATCH', body: { name: name.value, alt: alt.value } })
        .then(function () { toast('Image details saved', 'ok'); close(); onChange(); })
        .catch(function (e) { toast(e.message, 'error'); });
    }
    function remove(force) {
      if (force !== true && !confirm('Delete this image from Cloudinary? This cannot be undone.')) return;
      api('/media/' + m._id + (force === true ? '?force=1' : ''), { method: 'DELETE' })
        .then(function () { toast('Image deleted', 'ok'); close(); onChange(); })
        .catch(function (e) {
          if (e.status === 409 && e.data && e.data.usedIn) {
            if (confirm('This image is used on: ' + e.data.usedIn.join(', ') + '.\n\nDeleting it will leave an empty space there. Delete anyway?')) remove(true);
          } else toast(e.message, 'error');
        });
    }
  }
  function copyRow(text) {
    var input = h('input', { type: 'text', value: text, readonly: true, 'aria-label': 'Copy value' });
    return h('div', { class: 'copy-row' }, input, h('button', { type: 'button', class: 'btn btn-secondary btn-sm', onclick: function () {
      (navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject()).then(function () { toast('Copied', 'ok'); }, function () { input.select(); document.execCommand('copy'); toast('Copied', 'ok'); });
    } }, 'Copy'));
  }

  /** Opens the library as a picker. Resolves with the chosen public ID (or null). */
  function openMediaPicker() {
    return new Promise(function (resolve) {
      var done = false;
      var overlay = h('div', { class: 'overlay', onclick: function (e) { if (e.target === overlay) finish(null); } });
      var body = h('div', { class: 'modal-body' });
      var modal = h('div', { class: 'modal', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Choose an image' },
        h('div', { class: 'modal-head' }, h('h2', { text: 'Choose an image' }), h('button', { type: 'button', class: 'btn-icon', 'aria-label': 'Close', onclick: function () { finish(null); } }, '✕')),
        body);
      overlay.appendChild(modal);
      document.body.appendChild(overlay);
      var esc = function (e) { if (e.key === 'Escape') finish(null); };
      document.addEventListener('keydown', esc);
      mediaBrowser(body, {
        onPick: function (m) { finish(m.publicId); },
        onUploaded: function (items) { if (items.length === 1) finish(items[0].publicId); },
      });
      setTimeout(function () { var s = $('input[type=search]', body); if (s) s.focus(); }, 0);
      function finish(v) { if (done) return; done = true; overlay.remove(); document.removeEventListener('keydown', esc); resolve(v); }
    });
  }

  // ---------------------------------------------------------------- enquiries inbox
  var STATUSES = [['new', 'New'], ['contacted', 'Contacted'], ['quoted', 'Quoted'], ['booked', 'Booked'], ['closed', 'Closed']];
  function setBadge(n) {
    var b = $('#enq-badge');
    if (b) { b.textContent = n > 99 ? '99+' : String(n); b.hidden = !n; }
  }
  function enquiriesPage() {
    clear(view);
    var st = { status: 'new', q: '', page: 1, selected: {} };
    view.appendChild(pageHead('Enquiries', 'Every request sent through the website form. Reply on WhatsApp, call or email, then move it along.', null,
      h('a', { class: 'btn btn-secondary', href: '/api/admin/enquiries.csv' }, 'Export CSV')));
    var tabs = h('div', { class: 'tabs', role: 'tablist' });
    var search = h('input', { type: 'search', placeholder: 'Search name, phone, email, destination…', 'aria-label': 'Search enquiries' });
    var bulk = h('div', { class: 'bulkbar', hidden: true });
    var list = h('div', { class: 'enq-list' });
    var more = h('button', { type: 'button', class: 'btn btn-secondary', hidden: true, onclick: function () { st.page++; load(true); } }, 'Load more');
    view.appendChild(tabs);
    view.appendChild(h('div', { class: 'toolbar' }, search));
    view.appendChild(bulk);
    view.appendChild(list);
    view.appendChild(h('div', { style: 'text-align:center;margin-top:16px' }, more));
    var items = [];
    var timer;
    search.addEventListener('input', function () { clearTimeout(timer); timer = setTimeout(function () { st.q = search.value.trim(); st.page = 1; load(false); }, 250); });

    function renderTabs(counts) {
      clear(tabs);
      var total = Object.keys(counts).reduce(function (n, k) { return n + counts[k]; }, 0);
      [['', 'All', total]].concat(STATUSES.map(function (x) { return [x[0], x[1], counts[x[0]] || 0]; })).forEach(function (t) {
        tabs.appendChild(h('button', { type: 'button', role: 'tab', 'aria-selected': String(st.status === t[0]), class: 'tab' + (st.status === t[0] ? ' active' : ''), onclick: function () { st.status = t[0]; st.page = 1; st.selected = {}; load(false); } },
          t[1], h('span', { class: 'count', text: String(t[2]) })));
      });
      setBadge(counts.new || 0);
    }
    function renderBulk() {
      var ids = Object.keys(st.selected);
      bulk.hidden = !ids.length;
      clear(bulk);
      if (!ids.length) return;
      var sel = h('select', { 'aria-label': 'Move selected to' }, h('option', { value: '', text: 'Move to…' }), STATUSES.map(function (x) { return h('option', { value: x[0], text: x[1] }); }));
      sel.addEventListener('change', function () { if (sel.value) bulkAct(sel.value); });
      bulk.appendChild(h('strong', { text: ids.length + ' selected' }));
      bulk.appendChild(sel);
      bulk.appendChild(h('button', { type: 'button', class: 'btn btn-danger btn-sm', onclick: function () { if (confirm('Delete ' + ids.length + ' enquir' + (ids.length === 1 ? 'y' : 'ies') + '? This cannot be undone.')) bulkAct('delete'); } }, 'Delete'));
      bulk.appendChild(h('button', { type: 'button', class: 'btn btn-link btn-sm', onclick: function () { st.selected = {}; render(); } }, 'Clear'));
    }
    function bulkAct(action) {
      api('/enquiries/bulk', { method: 'POST', body: { ids: Object.keys(st.selected), action: action } })
        .then(function (r) { toast(r.n + ' updated', 'ok'); st.selected = {}; load(false); })
        .catch(function (e) { toast(e.message, 'error'); });
    }
    function waReply(e) {
      var first = String(e.name || '').split(' ')[0];
      var txt = 'Hello ' + first + ', thank you for your enquiry with Yaanam Routes' + (e.destination && e.destination !== 'Not sure yet' ? ' about ' + e.destination : '') + '. ';
      return 'https://wa.me/' + String(e.phone || '').replace(/\D/g, '') + '?text=' + encodeURIComponent(txt);
    }
    function row(e) {
      var cb = h('input', { type: 'checkbox', 'aria-label': 'Select enquiry from ' + e.name, checked: !!st.selected[e._id] });
      cb.addEventListener('change', function () { if (cb.checked) st.selected[e._id] = 1; else delete st.selected[e._id]; renderBulk(); });
      var status = h('select', { class: 'status-select s-' + e.status, 'aria-label': 'Status' }, STATUSES.map(function (x) { return h('option', { value: x[0], text: x[1], selected: x[0] === e.status }); }));
      status.addEventListener('change', function () {
        api('/enquiries/' + e._id, { method: 'PATCH', body: { status: status.value } }).then(function (d) { e.status = d.status; status.className = 'status-select s-' + d.status; toast('Marked as ' + status.options[status.selectedIndex].text.toLowerCase(), 'ok'); refreshCounts(); }).catch(function (err) { toast(err.message, 'error'); });
      });
      var notes = h('textarea', { rows: 3, placeholder: 'Private notes: quote sent, follow-up date…', 'aria-label': 'Notes' }); notes.value = e.notes || '';
      var detail = h('div', { class: 'enq-detail', hidden: true },
        h('dl', null,
          kv('Phone', e.phone), kv('Email', e.email), kv('Destination', e.destination), kv('Dates', e.dates), kv('Travellers', e.travellers), kv('Style', e.style), kv('Sent from', e.page)),
        e.message ? h('blockquote', { text: e.message }) : null,
        h('div', { class: 'field' }, h('label', null, 'Notes'), notes),
        h('div', { class: 'quick' },
          e.phone ? h('a', { class: 'btn btn-wa btn-sm', href: waReply(e), target: '_blank', rel: 'noopener' }, 'Reply on WhatsApp') : null,
          e.phone ? h('a', { class: 'btn btn-secondary btn-sm', href: 'tel:' + String(e.phone).replace(/[^\d+]/g, '') }, 'Call') : null,
          e.email ? h('a', { class: 'btn btn-secondary btn-sm', href: 'mailto:' + e.email + '?subject=' + encodeURIComponent('Your ' + (e.destination || 'travel') + ' enquiry – Yaanam Routes') }, 'Email') : null,
          h('button', { type: 'button', class: 'btn btn-primary btn-sm', onclick: function () { api('/enquiries/' + e._id, { method: 'PATCH', body: { notes: notes.value } }).then(function () { toast('Notes saved', 'ok'); }).catch(function (err) { toast(err.message, 'error'); }); } }, 'Save notes'),
          h('button', { type: 'button', class: 'btn btn-danger btn-sm', onclick: function () { if (!confirm('Delete this enquiry?')) return; api('/enquiries/' + e._id, { method: 'DELETE' }).then(function () { toast('Deleted', 'ok'); load(false); }).catch(function (err) { toast(err.message, 'error'); }); } }, 'Delete')));
      var summary = h('button', { type: 'button', class: 'enq-sum', 'aria-expanded': 'false', onclick: function () { detail.hidden = !detail.hidden; summary.setAttribute('aria-expanded', String(!detail.hidden)); card.classList.toggle('open', !detail.hidden); } },
        h('span', { class: 'enq-who' }, h('strong', { text: e.name }), h('span', { class: 'muted small', text: e.phone })),
        h('span', { class: 'enq-what' }, h('span', { text: [e.destination, e.travellers ? e.travellers + ' travellers' : '', e.dates].filter(Boolean).join(' · ') || '—' }), e.message ? h('span', { class: 'muted small clip', text: e.message }) : null),
        h('span', { class: 'muted small', text: fmtDate(e.createdAt) }));
      var card = h('div', { class: 'enq' + (e.status === 'new' ? ' is-new' : '') }, h('div', { class: 'enq-row' }, cb, summary, status), detail);
      return card;
    }
    function kv(k, v) { return v ? h('div', null, h('dt', { text: k }), h('dd', { text: v })) : null; }
    function render() {
      clear(list);
      if (!items.length) list.appendChild(h('div', { class: 'empty' }, st.q ? 'No enquiries match your search.' : st.status === 'new' ? 'No new enquiries. New requests from the website form appear here.' : 'Nothing here yet.'));
      items.forEach(function (e) { list.appendChild(row(e)); });
      renderBulk();
    }
    function refreshCounts() { api('/enquiries?limit=1').then(function (r) { renderTabs(r.counts); }); }
    function load(appendMode) {
      return api('/enquiries?page=' + st.page + '&status=' + st.status + '&q=' + encodeURIComponent(st.q)).then(function (r) {
        items = appendMode ? items.concat(r.items) : r.items;
        more.hidden = items.length >= r.total;
        renderTabs(r.counts);
        render();
      }).catch(failed);
    }
    load(false);
  }

  // ---------------------------------------------------------------- photo slots
  /** Shows every image slot on the website; replace or clear any of them. */
  function slotsPanel(container) {
    var wrap = h('div');
    container.appendChild(h('p', { class: 'muted', text: 'Every place on the website that shows a photo. Replace or remove any photo here. Removing only empties the slot; the file stays in the library.' }));
    var filter = h('input', { type: 'search', placeholder: 'Filter: e.g. Kerala, hero, gallery…', 'aria-label': 'Filter slots' });
    var emptyOnly = h('input', { type: 'checkbox', id: 'slot-empty' });
    container.appendChild(h('div', { class: 'toolbar' }, filter, h('label', { class: 'check', for: 'slot-empty' }, emptyOnly, 'Only empty slots')));
    container.appendChild(wrap);
    var slots = [];
    function render() {
      clear(wrap);
      var q = filter.value.trim().toLowerCase();
      var groups = {};
      slots.filter(function (x) { return !/\+/.test(x.ref) && (!q || (x.group + ' ' + x.label).toLowerCase().indexOf(q) >= 0) && (!emptyOnly.checked || !x.value); })
        .forEach(function (x) { (groups[x.group] = groups[x.group] || []).push(x); });
      Object.keys(groups).forEach(function (g) {
        wrap.appendChild(h('h3', { class: 'slot-group', text: g }));
        wrap.appendChild(h('div', { class: 'slot-grid' }, groups[g].map(function (x) {
          return h('div', { class: 'slot' + (x.value ? '' : ' empty') },
            x.thumb ? h('img', { src: x.thumb, alt: '', loading: 'lazy' }) : h('div', { class: 'slot-ph', text: 'Empty' }),
            h('div', { class: 'slot-label', text: x.label }),
            h('div', { class: 'slot-tools' },
              h('button', { type: 'button', class: 'btn btn-secondary btn-sm', onclick: function () { openMediaPicker().then(function (id) { if (id) save({ image: id, add: [x.ref] }); }); } }, x.value ? 'Replace' : 'Add photo'),
              x.value ? h('button', { type: 'button', class: 'btn-icon', title: 'Remove photo from this slot', 'aria-label': 'Remove photo from ' + x.label, onclick: function () { if (confirm('Remove the photo from “' + x.label + '”?')) save({ remove: [x.ref] }); } }, '✕') : null));
        })));
      });
      if (!wrap.children.length) wrap.appendChild(h('div', { class: 'empty', text: 'No slots match.' }));
    }
    function save(body) { api('/slots', { method: 'PUT', body: body }).then(function () { toast('Updated. The website is updated.', 'ok'); load(); }).catch(function (e) { toast(e.message, 'error'); }); }
    function load() { return api('/slots').then(function (r) { slots = r.slots; render(); }).catch(failed); }
    filter.addEventListener('input', render);
    emptyOnly.addEventListener('change', render);
    load();
  }

  /** Choose every slot where one image should appear (the same photo in several places). */
  function openSlotSelector(image, onDone) {
    var overlay = h('div', { class: 'overlay', onclick: function (e) { if (e.target === overlay) close(); } });
    var body = h('div', { class: 'modal-body' }, h('div', { class: 'loading' }, 'Loading slots…'));
    var filter = h('input', { type: 'search', placeholder: 'Filter…', 'aria-label': 'Filter slots' });
    var count = h('span', { class: 'muted small' });
    var modal = h('div', { class: 'modal', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Place this photo on the website' },
      h('div', { class: 'modal-head' }, h('h2', { text: 'Place this photo on the website' }), h('button', { type: 'button', class: 'btn-icon', 'aria-label': 'Close', onclick: close }, '✕')),
      h('div', { class: 'toolbar', style: 'padding:0 22px' }, h('img', { src: thumbUrl(image, 96, 64), alt: '', style: 'border-radius:8px' }), filter, count),
      body,
      h('div', { class: 'savebar', style: 'position:static' }, h('span', { class: 'state', text: 'Tick every place this photo should appear. Untick to remove it from a place.' }), h('button', { type: 'button', class: 'btn btn-primary', onclick: apply }, 'Apply')));
    overlay.appendChild(modal);
    document.body.appendChild(overlay);
    var boxes = [];
    api('/slots').then(function (r) {
      clear(body);
      var groups = {};
      r.slots.forEach(function (x) { (groups[x.group] = groups[x.group] || []).push(x); });
      Object.keys(groups).forEach(function (g) {
        var sec = h('fieldset', { class: 'slot-pick' }, h('legend', { text: g }));
        groups[g].forEach(function (x) {
          var cb = h('input', { type: 'checkbox', checked: x.value === image });
          var item = { cb: cb, slot: x, was: x.value === image, text: (g + ' ' + x.label).toLowerCase() };
          boxes.push(item);
          cb.addEventListener('change', updateCount);
          sec.appendChild(h('label', { class: 'slot-opt' }, cb, x.thumb ? h('img', { src: x.thumb, alt: '' }) : h('span', { class: 'slot-ph sm', text: /\+/.test(x.ref) ? '+' : '–' }), h('span', { text: x.label })));
        });
        body.appendChild(sec);
      });
      updateCount();
    }).catch(function (e) { toast(e.message, 'error'); close(); });
    filter.addEventListener('input', function () {
      var q = filter.value.trim().toLowerCase();
      boxes.forEach(function (b) { b.cb.closest('label').hidden = q && b.text.indexOf(q) < 0; });
      body.querySelectorAll('fieldset').forEach(function (fs) { fs.hidden = !fs.querySelector('label:not([hidden])'); });
    });
    function updateCount() { count.textContent = boxes.filter(function (b) { return b.cb.checked; }).length + ' place(s) selected'; }
    function apply() {
      var add = boxes.filter(function (b) { return b.cb.checked && !b.was; }).map(function (b) { return b.slot.ref; });
      var remove = boxes.filter(function (b) { return !b.cb.checked && b.was; }).map(function (b) { return b.slot.ref; });
      if (!add.length && !remove.length) { close(); return; }
      api('/slots', { method: 'PUT', body: { image: image, add: add, remove: remove } }).then(function () { toast('Photo placed in ' + add.length + ' new place(s)' + (remove.length ? ', removed from ' + remove.length : '') + '.', 'ok'); close(); if (onDone) onDone(); }).catch(function (e) { toast(e.message, 'error'); });
    }
    function close() { overlay.remove(); }
  }

  // ---------------------------------------------------------------- router & auth
  function route() {
    var parts = (location.hash.replace(/^#\/?/, '') || 'dashboard').split('/');
    document.querySelectorAll('[data-nav]').forEach(function (a) { a.classList.toggle('active', a.getAttribute('data-nav') === parts[0]); });
    $('#sidebar').classList.remove('open');
    dirtyCheck = null;
    window.scrollTo(0, 0);
    view.focus({ preventScroll: true });
    switch (parts[0]) {
      case 'destinations':
      case 'packages': return parts[1] ? editorPage(parts[0], parts[1]) : listPage(parts[0]);
      case 'homepage': return settingsPage('homepage');
      case 'settings': return settingsPage('settings');
      case 'contact': return settingsPage('contact');
      case 'enquiries': return enquiriesPage();
      case 'media': return mediaPage(parts[1]);
      default: return dashboard();
    }
  }

  var lastHash = location.hash;
  window.addEventListener('hashchange', function () {
    if (dirtyCheck && dirtyCheck() && !confirm('You have unsaved changes. Leave this page without saving?')) {
      history.replaceState(null, '', lastHash);
      return;
    }
    lastHash = location.hash;
    route();
  });
  window.addEventListener('beforeunload', function (e) { if (dirtyCheck && dirtyCheck()) { e.preventDefault(); e.returnValue = ''; } });
  document.addEventListener('keydown', function (e) {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
      var btn = $('.savebar .btn-primary');
      if (btn) { e.preventDefault(); btn.click(); }
    }
  });

  function showLogin() {
    $('#app').hidden = true;
    $('#login').hidden = false;
    setTimeout(function () { $('#login-email').focus(); }, 0);
  }
  function showApp() {
    $('#login').hidden = true;
    $('#app').hidden = false;
    $('#who').textContent = me.email;
    route();
  }

  $('#login-form').addEventListener('submit', function (e) {
    e.preventDefault();
    var err = $('#login-error');
    var btn = $('#login-form button[type=submit]');
    err.textContent = '';
    btn.disabled = true;
    api('/login', { method: 'POST', body: { email: $('#login-email').value, password: $('#login-password').value } })
      .then(function () { return api('/me'); })
      .then(function (m) { me = m; $('#login-password').value = ''; showApp(); })
      .catch(function (e2) { err.textContent = e2.message; })
      .finally(function () { btn.disabled = false; });
  });
  $('#logout').addEventListener('click', function () {
    api('/logout', { method: 'POST' }).finally(function () { me = null; showLogin(); });
  });
  $('#menu-toggle').addEventListener('click', function () {
    var open = $('#sidebar').classList.toggle('open');
    $('#menu-toggle').setAttribute('aria-expanded', String(open));
  });

  view = $('#view');
  api('/me').then(function (m) { me = m; showApp(); }).catch(showLogin);
})();
