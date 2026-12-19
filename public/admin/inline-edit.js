/* Click-to-edit mode for the live website (loaded only for signed-in admins at ?edit=1).
   Click any outlined text, type, then Save. Saves through /api/admin/inline. */
(function () {
  'use strict';
  var nodes = Array.prototype.slice.call(document.querySelectorAll('[data-cms]'));
  var original = new Map();
  var supportsPlain = (function () { var d = document.createElement('div'); try { d.contentEditable = 'plaintext-only'; } catch (e) { return false; } return d.contentEditable === 'plaintext-only'; })();
  var textOf = function (el) { return el.innerText.replace(/ /g, ' ').replace(/\n{3,}/g, '\n\n').trim(); };

  nodes.forEach(function (el) {
    original.set(el, textOf(el));
    el.contentEditable = supportsPlain ? 'plaintext-only' : 'true';
    el.spellcheck = true;
    el.classList.add('cms-editable');
    el.setAttribute('title', 'Click to edit');
    if (!supportsPlain) el.addEventListener('paste', function (e) { e.preventDefault(); document.execCommand('insertText', false, (e.clipboardData || window.clipboardData).getData('text')); });
    el.addEventListener('input', update);
    el.addEventListener('keydown', function (e) {
      // Single-line fields: Enter finishes editing. Multi-line (paragraphs, hero title) allow Shift+Enter.
      if (e.key === 'Enter' && !e.shiftKey && !/^(P|DIV|ADDRESS)$/.test(el.tagName)) { e.preventDefault(); el.blur(); }
      if (e.key === 'Escape') { el.innerText = original.get(el); update(); el.blur(); }
    });
  });

  // Don't follow links or submit forms while editing.
  document.addEventListener('click', function (e) {
    var a = e.target.closest('a, button[type=submit]');
    if (a && !a.closest('.cms-bar')) { e.preventDefault(); }
  }, true);
  document.addEventListener('submit', function (e) { e.preventDefault(); }, true);

  var bar = document.createElement('div');
  bar.className = 'cms-bar';
  bar.setAttribute('role', 'region');
  bar.setAttribute('aria-label', 'Editing toolbar');
  bar.innerHTML = '<span class="cms-dot"></span><strong>Editing mode</strong><span class="cms-state">Click any outlined text to edit it.</span>' +
    '<button type="button" class="cms-btn ghost" data-act="undo" disabled>Undo all</button>' +
    '<button type="button" class="cms-btn primary" data-act="save" disabled>Save changes</button>' +
    '<a class="cms-btn ghost" data-act="exit" href="#">Exit</a>';
  document.body.appendChild(bar);
  var state = bar.querySelector('.cms-state');
  var saveBtn = bar.querySelector('[data-act=save]');
  var undoBtn = bar.querySelector('[data-act=undo]');

  function changes() {
    return nodes.filter(function (el) { return textOf(el) !== original.get(el); })
      .map(function (el) { return { ref: el.getAttribute('data-cms'), value: textOf(el), el: el }; });
  }
  function update() {
    var c = changes();
    nodes.forEach(function (el) { el.classList.toggle('cms-changed', textOf(el) !== original.get(el)); });
    state.textContent = c.length ? c.length + ' unsaved change' + (c.length === 1 ? '' : 's') : 'Click any outlined text to edit it.';
    saveBtn.disabled = undoBtn.disabled = !c.length;
  }
  undoBtn.addEventListener('click', function () { nodes.forEach(function (el) { if (textOf(el) !== original.get(el)) el.innerText = original.get(el); }); update(); });
  bar.querySelector('[data-act=exit]').addEventListener('click', function (e) {
    e.preventDefault();
    if (changes().length && !confirm('Leave editing mode without saving your changes?')) return;
    var u = new URL(location.href); u.searchParams.delete('edit'); location.href = u.pathname + u.search + u.hash;
  });
  saveBtn.addEventListener('click', function () {
    var c = changes();
    var empty = c.filter(function (x) { return !x.value; });
    if (empty.length && !confirm(empty.length + ' field(s) are now empty and will disappear from the page. Save anyway?')) return;
    saveBtn.disabled = true; saveBtn.textContent = 'Saving…';
    fetch('/api/admin/inline', {
      method: 'PATCH', credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'yaanam-admin', Accept: 'application/json' },
      body: JSON.stringify({ changes: c.map(function (x) { return { ref: x.ref, value: x.value }; }) }),
    }).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (b) { if (!res.ok) throw new Error(b.error || ('Save failed (' + res.status + ')')); return b; });
    }).then(function () {
      c.forEach(function (x) { original.set(x.el, x.value); });
      update();
      state.textContent = 'Saved. The website is updated.';
      bar.classList.add('cms-ok'); setTimeout(function () { bar.classList.remove('cms-ok'); }, 2500);
    }).catch(function (err) {
      state.textContent = err.message;
      bar.classList.add('cms-err'); setTimeout(function () { bar.classList.remove('cms-err'); }, 5000);
      saveBtn.disabled = false;
    }).then(function () { saveBtn.textContent = 'Save changes'; });
  });
  window.addEventListener('beforeunload', function (e) { if (changes().length) { e.preventDefault(); e.returnValue = ''; } });
  document.addEventListener('keydown', function (e) { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') { e.preventDefault(); if (!saveBtn.disabled) saveBtn.click(); } });
})();
