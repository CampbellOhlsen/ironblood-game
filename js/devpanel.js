/**
 * @file IRONBLOOD - devpanel.js
 * Lazy F4 developer settings panel. The panel DOM is only created when open()
 * is called by the gated F4 handler, so other player names never build it.
 */
(function () {
  'use strict';
  const IB = (window.IB = window.IB || {});
  const S = IB.Settings;
  let open = false;
  let panel = null;
  let groupsEl = null;
  let jsonEl = null;
  let statusEl = null;
  let valueEls = null;
  let inputs = null;

  function el(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = text;
    return node;
  }

  function setStatus(msg) {
    if (!statusEl) return;
    statusEl.textContent = msg || '';
    if (!msg) return;
    clearTimeout(setStatus._t);
    setStatus._t = setTimeout(function () { if (statusEl) statusEl.textContent = ''; }, 2200);
  }

  function refreshOne(key) {
    if (!S || !valueEls) return;
    const d = S.defs.find(function (x) { return x.key === key; });
    if (!d) return;
    const span = valueEls[key];
    if (span) span.textContent = S.formatValue(d, S.get(key));
    const inp = inputs[key];
    const v = S.get(key);
    if (inp && document.activeElement !== inp) {
      if (d.type === 'toggle') inp.checked = !!v;
      else inp.value = String(v);
    }
    refreshJson();
  }

  function refreshAll() {
    if (!S || !inputs) return;
    for (const d of S.defs) {
      const v = S.get(d.key);
      const inp = inputs[d.key];
      if (d.type === 'toggle') inp.checked = !!v;
      else inp.value = String(v);
      const span = valueEls[d.key];
      if (span) span.textContent = S.formatValue(d, v);
    }
    refreshJson();
  }

  function refreshJson() {
    if (jsonEl && S) jsonEl.value = S.exportJson();
  }

  function stopGamePointer(e) {
    e.stopPropagation();
  }

  function fallbackCopy(text, done) {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.left = '-9999px';
      ta.style.top = '0';
      document.body.appendChild(ta);
      ta.focus();
      ta.select();
      const ok = document.execCommand && document.execCommand('copy');
      document.body.removeChild(ta);
      done(!!ok);
    } catch (err) {
      done(false);
    }
  }

  function copyChanged() {
    const text = S.exportJson();
    const finish = function (ok) { setStatus(ok ? 'Copied changed JSON' : 'Copy failed - select the JSON box'); };
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        navigator.clipboard.writeText(text).then(function () { finish(true); }, function () { fallbackCopy(text, finish); });
        return;
      }
    } catch (err) { /* fall through */ }
    fallbackCopy(text, finish);
  }

  function downloadChanged() {
    try {
      const text = S.exportJson() + '\n';
      const blob = new Blob([text], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'ironblood-dev-settings.json';
      a.style.display = 'none';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(function () { URL.revokeObjectURL(url); }, 1500);
      setStatus('Downloaded JSON');
    } catch (err) {
      setStatus('Download failed');
    }
  }

  function buildControl(d) {
    const row = el('div', 'dev-row dev-row-' + d.type);
    const head = el('div', 'dev-row-head');
    const label = el('label', 'dev-label', d.label);
    const id = 'devSet_' + d.key.replace(/[^a-z0-9]+/gi, '_');
    label.setAttribute('for', id);
    const val = el('span', 'dev-val', S.formatValue(d, S.get(d.key)));
    val.setAttribute('data-val-for', d.key);
    head.appendChild(label);
    head.appendChild(val);
    row.appendChild(head);
    valueEls[d.key] = val;

    let inp;
    if (d.type === 'range') {
      inp = el('input', 'dev-range');
      inp.type = 'range';
      inp.min = String(d.min); inp.max = String(d.max); inp.step = String(d.step);
      inp.value = String(S.get(d.key));
      inp.addEventListener('input', function () {
        const v = S.set(d.key, inp.value);
        if (v !== null) val.textContent = S.formatValue(d, v);
        refreshJson();
      });
    } else if (d.type === 'color') {
      const wrap = el('div', 'dev-color-wrap');
      inp = el('input', 'dev-color');
      inp.type = 'color';
      inp.value = /^#[0-9a-f]{6}$/i.test(String(S.get(d.key))) ? String(S.get(d.key)) : '#ffffff';
      inp.addEventListener('input', function () {
        const v = S.set(d.key, inp.value);
        if (v !== null) val.textContent = S.formatValue(d, v);
        refreshJson();
      });
      wrap.appendChild(inp);
      if (d.auto && d.autoNote) wrap.appendChild(el('span', 'dev-note', d.autoNote));
      inp.id = id;
      inputs[d.key] = inp;
      row.appendChild(wrap);
      attachIsolation(row);
      return row;
    } else {
      inp = el('input', 'dev-toggle');
      inp.type = 'checkbox';
      inp.checked = !!S.get(d.key);
      inp.addEventListener('change', function () {
        const v = S.set(d.key, inp.checked);
        if (v !== null) val.textContent = S.formatValue(d, v);
        refreshJson();
      });
    }
    inp.id = id;
    inputs[d.key] = inp;
    row.appendChild(inp);
    attachIsolation(row);
    return row;
  }

  function attachIsolation(node) {
    node.addEventListener('pointerdown', stopGamePointer);
    node.addEventListener('mousedown', stopGamePointer);
    node.addEventListener('touchstart', stopGamePointer, { passive: true });
    node.addEventListener('click', stopGamePointer);
  }

  function build() {
    if (panel) return;
    valueEls = Object.create(null);
    inputs = Object.create(null);
    panel = el('aside', 'dev-panel');
    panel.id = 'devPanel';
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-label', 'Developer settings');
    panel.hidden = true;
    attachIsolation(panel);
    panel.addEventListener('keydown', function (e) { if (e.code === 'F4' || e.key === 'F4') return; e.stopPropagation(); });

    const head = el('div', 'dev-head');
    const title = el('div', 'dev-title');
    title.appendChild(el('span', 'dev-kicker', 'IRONBLOOD'));
    title.appendChild(el('h2', null, 'DEVELOPER SETTINGS'));
    head.appendChild(title);
    const closeBtn = el('button', 'dev-close', 'CLOSE · F4');
    closeBtn.type = 'button';
    closeBtn.addEventListener('click', function (e) { e.preventDefault(); close(); });
    head.appendChild(closeBtn);
    panel.appendChild(head);

    const intro = el('p', 'dev-intro', 'Changes apply live and reset on page reload. Only settings that differ from defaults are saved and exported.');
    panel.appendChild(intro);

    const actions = el('div', 'dev-actions');
    const resetBtn = el('button', 'dev-btn dev-btn-reset', 'RESET TO DEFAULTS');
    resetBtn.type = 'button';
    resetBtn.addEventListener('click', function (e) { e.preventDefault(); S.reset(); refreshAll(); setStatus('Reset to defaults'); });
    const copyBtn = el('button', 'dev-btn', 'COPY CHANGED JSON');
    copyBtn.type = 'button';
    copyBtn.addEventListener('click', function (e) { e.preventDefault(); copyChanged(); });
    const dlBtn = el('button', 'dev-btn', 'DOWNLOAD JSON');
    dlBtn.type = 'button';
    dlBtn.addEventListener('click', function (e) { e.preventDefault(); downloadChanged(); });
    actions.appendChild(resetBtn); actions.appendChild(copyBtn); actions.appendChild(dlBtn);
    panel.appendChild(actions);
    statusEl = el('div', 'dev-status', '');
    statusEl.setAttribute('aria-live', 'polite');
    panel.appendChild(statusEl);

    const jsonWrap = el('div', 'dev-json-wrap');
    const jsonLabel = el('label', 'dev-json-label', 'CHANGED SETTINGS JSON (READ-ONLY)');
    jsonEl = el('textarea', 'dev-json');
    jsonEl.id = 'devJson';
    jsonEl.readOnly = true;
    jsonEl.rows = 5;
    jsonEl.spellcheck = false;
    jsonEl.setAttribute('aria-label', 'Changed settings JSON');
    jsonLabel.setAttribute('for', 'devJson');
    jsonWrap.appendChild(jsonLabel);
    jsonWrap.appendChild(jsonEl);
    panel.appendChild(jsonWrap);

    groupsEl = el('div', 'dev-groups');
    for (const g of S.groups) {
      const items = S.defs.filter(function (d) { return d.group === g.id; });
      if (!items.length) continue;
      const sec = el('section', 'dev-group');
      const h = el('h3', 'dev-group-title', g.label);
      sec.appendChild(h);
      for (const d of items) sec.appendChild(buildControl(d));
      groupsEl.appendChild(sec);
    }
    panel.appendChild(groupsEl);
    const foot = el('div', 'dev-foot', 'F4 closes this panel without reloading. The fight is paused while it is open.');
    panel.appendChild(foot);

    document.body.appendChild(panel);
    S.onChange(function (key) {
      if (key == null) refreshAll();
      else refreshOne(key);
    });
  }

  function gateAllows() {
    if (!S || typeof S.isDevName !== 'function') return false;
    let name = null;
    if (typeof devGateName === 'function') name = devGateName();
    else if (window && typeof window.devGateName === 'function') name = window.devGateName();
    return S.isDevName(name);
  }

  function openPanel() {
    if (!gateAllows()) return false;
    build();
    open = true;
    panel.hidden = false;
    panel.classList.add('open');
    refreshAll();
    return true;
  }

  function close() {
    open = false;
    if (panel) {
      panel.classList.remove('open');
      panel.hidden = true;
    }
  }

  function toggle() {
    if (open) { close(); return true; }
    return openPanel();
  }

  IB.DevPanel = {
    toggle: toggle,
    open: openPanel,
    close: close,
    isOpen: function () { return open; },
    isBuilt: function () { return !!panel; },
    refresh: refreshAll
  };
})();
