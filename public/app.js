/* LinkDash – Oberfläche (Vanilla JS, keine Abhängigkeiten) */
(function () {
  'use strict';

  // ================================================================ Hilfen
  // Läuft im Popout der Windows-Begleit-App (WebView2)? Links gehen dann an den Browser des Systems.
  const COMPANION = (() => {
    const host = window.chrome && window.chrome.webview;
    if (!host) return false;
    try {
      if (new URLSearchParams(location.search).get('companion') === '1') sessionStorage.setItem('ld-companion', '1');
      return sessionStorage.getItem('ld-companion') === '1';
    } catch { return new URLSearchParams(location.search).get('companion') === '1'; }
  })();
  const toHost = (msg) => { try { window.chrome.webview.postMessage(msg); } catch { /* kein Host */ } };
  if (COMPANION) document.documentElement.classList.add('companion');

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  function h(tag, props, ...kids) {
    const el = document.createElement(tag);
    if (props) {
      for (const [k, v] of Object.entries(props)) {
        if (v === null || v === undefined || v === false) continue;
        if (k === 'class') el.className = v;
        else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
        else if (k === 'dataset') Object.assign(el.dataset, v);
        else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
        else if (k === 'html') el.innerHTML = v; // nur für statische, eigene Inhalte (Icons)
        else if (k in el && typeof v !== 'string') el[k] = v;
        else if (k === 'value') el.value = v;
        else el.setAttribute(k, v === true ? '' : v);
      }
    }
    append(el, kids);
    return el;
  }
  function append(el, kids) {
    for (const k of kids.flat(Infinity)) {
      if (k === null || k === undefined || k === false) continue;
      el.append(k instanceof Node ? k : document.createTextNode(String(k)));
    }
    return el;
  }
  const clear = (el) => { while (el.firstChild) el.removeChild(el.firstChild); return el; };

  const ICONS = {
    search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
    edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="m13.5 6.5 4 4"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
    logout: '<path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3"/><path d="M10 17l-5-5 5-5M5 12h11"/>',
    panel: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16"/>',
    trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
    tab: '<path d="M14 4h6v6M20 4l-9 9"/><path d="M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>',
    popup: '<rect x="3" y="5" width="13" height="11" rx="1.5"/><rect x="9" y="9" width="12" height="10" rx="1.5"/>',
    overlay: '<rect x="3" y="3" width="18" height="18" rx="2"/><rect x="7" y="7" width="10" height="10" rx="1"/>',
    same: '<path d="M5 12h14M13 6l6 6-6 6"/>',
    copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/>',
    x: '<path d="M6 6l12 12M18 6 6 18"/>',
    chevron: '<path d="m6 9 6 6 6-6"/>',
    dots: '<circle cx="5" cy="12" r="1.4"/><circle cx="12" cy="12" r="1.4"/><circle cx="19" cy="12" r="1.4"/>',
    shield: '<path d="M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6z"/><path d="m9 12 2 2 4-4"/>',
    image: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="m21 16-5-5-9 9"/>',
    refresh: '<path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4v7h-7"/>',
    check: '<path d="m5 12 5 5 9-10"/>',
    grid: '<rect x="4" y="4" width="7" height="7" rx="1.5"/><rect x="13" y="4" width="7" height="7" rx="1.5"/><rect x="4" y="13" width="7" height="7" rx="1.5"/><rect x="13" y="13" width="7" height="7" rx="1.5"/>',
    wand: '<path d="m4 20 11-11M14 4l1 2 2 1-2 1-1 2-1-2-2-1 2-1zM19 11l.6 1.4L21 13l-1.4.6L19 15l-.6-1.4L17 13l1.4-.6z"/>',
    up: '<path d="m6 15 6-6 6 6"/>',
    down: '<path d="m6 9 6 6 6-6"/>',
    left: '<path d="m15 6-6 6 6 6"/>',
    right: '<path d="m9 6 6 6-6 6"/>',
    sort: '<path d="M7 4v16M3 16l4 4 4-4M14 5h7M14 10h5M14 15h3"/>',
    archive: '<rect x="3" y="4" width="18" height="4" rx="1"/><path d="M5 8v11a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8M10 12h4"/>',
    inbox: '<path d="M3 13h5l1.5 3h5L16 13h5"/><path d="M5 5h14l2 8v6a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-6z"/>',
    key: '<circle cx="8" cy="15" r="4"/><path d="m11 12 9-9M17 6l3 3M15 8l2 2"/>',
    puzzle: '<path d="M9 3h4v2a2 2 0 1 0 4 0V3h4v6h-2a2 2 0 1 0 0 4h2v8h-6v-2a2 2 0 1 0-4 0v2H3v-6h2a2 2 0 1 0 0-4H3V3z"/>',
    tag: '<path d="M3 12V4a1 1 0 0 1 1-1h8l9 9-9 9z"/><circle cx="8" cy="8" r="1.5"/>',
    folder: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
    move: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="M9 13h6m-2.5-2.5L15 13l-2.5 2.5"/>',
    rename: '<path d="M4 7V5h10v2M9 5v14M7 19h4"/><path d="M18 8v10M16 8h4M16 18h4"/>',
  };
  function ic(name) {
    const span = document.createElement('span');
    span.style.display = 'contents';
    span.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ''}</svg>`;
    return span.firstChild;
  }

  async function api(method, url, body) {
    const opt = { method, headers: { 'X-LinkDash': '1' }, credentials: 'same-origin' };
    if (body !== undefined) { opt.headers['Content-Type'] = 'application/json'; opt.body = JSON.stringify(body); }
    const r = await fetch(url, opt);
    let data = null;
    try { data = await r.json(); } catch { /* leer */ }
    if (!r.ok) {
      const e = new Error((data && data.error) || `Fehler ${r.status}`);
      e.status = r.status; e.data = data;
      if (r.status === 401 && S.user && !/\/api\/(login|me\/)/.test(url)) { location.reload(); }
      if (r.status === 403 && data && data.code === 'need2fa') { location.reload(); }
      throw e;
    }
    return data;
  }

  function toastUndo(msg, onUndo, ms = 7000) {
    let done = false;
    const t = h('div', { class: 'toast undo' }, h('span', null, msg), h('button', {
      onclick: () => { if (done) return; done = true; t.remove(); onUndo(); },
    }, 'Rückgängig'));
    $('#toasts').append(t);
    setTimeout(() => { done = true; t.remove(); }, ms);
  }
  function toast(msg, isError) {
    const t = h('div', { class: 'toast' + (isError ? ' error' : '') }, msg);
    $('#toasts').append(t);
    setTimeout(() => t.remove(), isError ? 5000 : 2600);
  }
  const debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
  const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

  // ================================================================ Zustand
  const S = {
    status: null, user: null, config: null, boards: [], cur: null, edit: false, need2fa: false, reach: {}, archives: {}, frame: {}, ip: '', ipNote: '', ipMode: '',
  };
  const collator = new Intl.Collator('de', { sensitivity: 'base', numeric: true });
  const copyText = (t) => navigator.clipboard.writeText(t).then(() => toast('Kopiert'), () => toast('Kopieren nicht möglich', true));
  function displayLinks(g) {
    if (!g.sort || g.sort === 'manual') return g.links;
    if (g.sort === 'new') return [...g.links].sort((a, b) => (b.added || 0) - (a.added || 0));
    const dir = g.sort === 'za' ? -1 : 1;
    return [...g.links].sort((a, b) => collator.compare(a.title, b.title) * dir);
  }
  const settings = () => S.user.settings;
  const curBoard = () => S.boards.find((b) => b.id === S.cur) || null;

  // ================================================================ Theme
  const media = matchMedia('(prefers-color-scheme: light)');
  function applyTheme() {
    const st = settings();
    let t = st.theme;
    if (t === 'system') t = media.matches ? 'light' : (st.systemDark === 'amoled' ? 'amoled' : 'dark');
    document.documentElement.dataset.theme = t;
    document.documentElement.style.setProperty('--accent', st.accent);
    applyLook();
    applyManifest();
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.content = t === 'amoled' ? '#000000' : t === 'light' ? '#f2efe8' : '#101215';
    try { localStorage.setItem('ld-theme', st.theme); localStorage.setItem('ld-dark', st.systemDark || 'dark'); localStorage.setItem('ld-accent', st.accent); } catch { /* egal */ }
    document.title = S.config ? S.config.appTitle : 'LinkDash';
  }
  media.addEventListener('change', () => { if (S.user && settings().theme === 'system') applyTheme(); });

  // Änderungen sammeln und gebündelt speichern (schnelle Klicks nacheinander gehen nicht verloren)
  let pendingSettings = {};
  const saveSettings = debounce(async () => {
    const patch = pendingSettings;
    pendingSettings = {};
    if (!Object.keys(patch).length) return;
    try {
      const r = await api('PUT', '/api/me/settings', patch);
      const local = {};
      for (const k of Object.keys(pendingSettings)) local[k] = S.user.settings[k]; // inzwischen erneut geändert
      S.user.settings = { ...r.user.settings, ...local };
    } catch (e) { toast(e.message, true); }
  }, 400);
  function setSetting(patch) {
    Object.assign(S.user.settings, patch);
    Object.assign(pendingSettings, patch, { boardOrder: settings().boardOrder });
    saveSettings();
  }
  // Beim Verlassen/Neuladen noch Offenes sichern
  window.addEventListener('pagehide', () => {
    if (!Object.keys(pendingSettings).length) return;
    try {
      fetch('/api/me/settings', { method: 'PUT', keepalive: true, headers: { 'Content-Type': 'application/json', 'X-LinkDash': '1' }, body: JSON.stringify(pendingSettings) });
      pendingSettings = {};
    } catch { /* egal */ }
  });

  // ================================================================ Modale / Menüs
  const stack = [];
  function openModal({ title, body, foot, wide, onClose }) {
    const close = () => {
      const i = stack.indexOf(entry);
      if (i >= 0) stack.splice(i, 1);
      back.remove();
      if (onClose) onClose();
    };
    const modal = h('div', { class: 'modal' + (wide ? ' wide' : ''), role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
      h('div', { class: 'modal-head' }, h('h2', null, title), h('button', { class: 'iconbtn', title: 'Schließen', onclick: () => close() }, ic('x'))),
      h('div', { class: 'modal-body' }, body),
      foot ? h('div', { class: 'modal-foot' }, foot) : null);
    const back = h('div', { class: 'backdrop' }, modal);
    let downOnBack = false;
    back.addEventListener('mousedown', (e) => { downOnBack = e.target === back; });
    back.addEventListener('click', (e) => { if (e.target === back && downOnBack) close(); });
    const entry = { close, el: modal };
    stack.push(entry);
    document.body.append(back);
    setTimeout(() => { const f = modal.querySelector('[autofocus], input, select, textarea'); if (f) f.focus(); }, 30);
    return entry;
  }
  function confirmDlg(text, { ok = 'OK', danger = false, title = 'Bitte bestätigen' } = {}) {
    return new Promise((resolve) => {
      let done = false;
      const m = openModal({
        title, body: h('p', { style: { margin: 0 } }, text),
        foot: [
          h('button', { class: 'btn', onclick: () => { done = true; m.close(); resolve(false); } }, 'Abbrechen'),
          h('button', { class: 'btn primary' + (danger ? ' danger' : ''), style: danger ? { background: 'var(--danger)', borderColor: 'var(--danger)', color: '#fff' } : null, onclick: () => { done = true; m.close(); resolve(true); } }, ok),
        ],
        onClose: () => { if (!done) resolve(false); },
      });
    });
  }
  let ctxEl = null;
  function closeCtx() { if (ctxEl) { ctxEl.remove(); ctxEl = null; } }
  function showCtx(x, y, items) {
    closeCtx();
    ctxEl = h('div', { class: 'ctx', role: 'menu' }, items.map((it) => {
      if (it === '-') return h('hr');
      if (it.note) return h('div', { class: 'note' }, it.note);
      const btn = h('button', { role: 'menuitem', class: [it.danger ? 'danger' : '', it.active ? 'on' : '', it.cls || ''].join(' ').trim() || null, onclick: () => { closeCtx(); it.run(); } },
        it.lead || (it.icon ? ic(it.icon) : null), it.label);
      if (it.init) it.init(btn);
      return btn;
    }));
    document.body.append(ctxEl);
    const r = ctxEl.getBoundingClientRect();
    ctxEl.style.left = Math.min(x, innerWidth - r.width - 8) + 'px';
    ctxEl.style.top = Math.min(y, innerHeight - r.height - 8) + 'px';
  }
  document.addEventListener('mousedown', (e) => { if (ctxEl && !ctxEl.contains(e.target)) closeCtx(); });
  window.addEventListener('blur', closeCtx);
  window.addEventListener('resize', closeCtx);

  function seg(options, value, onChange) {
    const el = h('div', { class: 'seg', role: 'radiogroup' });
    const draw = (v) => {
      clear(el);
      options.forEach(([val, label, title]) => el.append(h('button', {
        type: 'button', class: v === val ? 'on' : '', role: 'radio', 'aria-checked': String(v === val), title: title || null,
        onclick: () => { draw(val); onChange(val); },
      }, label)));
    };
    draw(value);
    el.set = draw;
    return el;
  }
  const field = (label, input, hint) => h('label', { class: 'field' }, h('span', null, label), input, hint ? h('div', { class: 'hint' }, hint) : null);

  // ================================================================ Bildverarbeitung (Icons)
  function loadImage(src) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('Bild konnte nicht geladen werden'));
      img.src = src;
    });
  }
  const proxied = (url) => (url.startsWith('data:') || url.startsWith('blob:') || url.startsWith('/') ? url : '/api/img?url=' + encodeURIComponent(url));

  /** Skaliert ein Bild auf max. `size` px (seitenverhältnistreu, transparent) und ermittelt die Akzentfarbe. */
  async function processImage(src, size = 192) {
    const img = await loadImage(src);
    let w = img.naturalWidth, hgt = img.naturalHeight;
    if (!w || !hgt) { w = size; hgt = size; } // SVG ohne Größenangabe
    const scale = Math.min(size / w, size / hgt);
    const tw = Math.max(1, Math.round(w * scale)), th = Math.max(1, Math.round(hgt * scale));
    // stufenweises Verkleinern für bessere Qualität
    let source = img, sw = w, sh = hgt;
    while (sw / 2 > tw && sh / 2 > th) {
      const c = document.createElement('canvas');
      c.width = Math.round(sw / 2); c.height = Math.round(sh / 2);
      const cx = c.getContext('2d');
      cx.imageSmoothingQuality = 'high';
      cx.drawImage(source, 0, 0, c.width, c.height);
      source = c; sw = c.width; sh = c.height;
    }
    const canvas = document.createElement('canvas');
    canvas.width = size; canvas.height = size;
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(source, Math.round((size - tw) / 2), Math.round((size - th) / 2), tw, th);
    const tint = computeTint(ctx, size);
    return { dataUrl: canvas.toDataURL('image/png'), tint, natural: Math.max(img.naturalWidth, img.naturalHeight) };
  }
  function computeTint(ctx, size) {
    let d;
    try { d = ctx.getImageData(0, 0, size, size).data; } catch { return ''; }
    let r = 0, g = 0, b = 0, wsum = 0, gr = 0, gg = 0, gb = 0, gn = 0;
    for (let i = 0; i < d.length; i += 16) {
      if (d[i + 3] < 140) continue;
      const R = d[i], G = d[i + 1], B = d[i + 2];
      const mx = Math.max(R, G, B), mn = Math.min(R, G, B);
      const sat = mx === 0 ? 0 : (mx - mn) / mx;
      gr += R; gg += G; gb += B; gn++;
      if (sat < 0.22 || mx < 40) continue;
      const wgt = sat * sat;
      r += R * wgt; g += G * wgt; b += B * wgt; wsum += wgt;
    }
    let R, G, B;
    if (wsum > 0.5) { R = r / wsum; G = g / wsum; B = b / wsum; }
    else if (gn) { R = gr / gn; G = gg / gn; B = gb / gn; }
    else return '';
    const hx = (v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0');
    return '#' + hx(R) + hx(G) + hx(B);
  }
  function letterIcon(text, bg) {
    const size = 192;
    const c = document.createElement('canvas');
    c.width = size; c.height = size;
    const x = c.getContext('2d');
    const isEmoji = /\p{Extended_Pictographic}/u.test(text);
    if (!isEmoji) {
      x.fillStyle = bg;
      const r = 48;
      x.beginPath();
      x.moveTo(r, 0); x.arcTo(size, 0, size, size, r); x.arcTo(size, size, 0, size, r); x.arcTo(0, size, 0, 0, r); x.arcTo(0, 0, size, 0, r);
      x.fill();
      const lum = luminance(bg);
      x.fillStyle = lum > 0.6 ? '#1b1d21' : '#ffffff';
      x.font = `600 ${text.length > 1 ? 84 : 104}px "Segoe UI", system-ui, sans-serif`;
    } else {
      x.font = '132px "Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", sans-serif';
    }
    x.textAlign = 'center'; x.textBaseline = 'middle';
    x.fillText(text, size / 2, size / 2 + (isEmoji ? 8 : 6));
    return { dataUrl: c.toDataURL('image/png'), tint: isEmoji ? computeTint(x, size) : bg, plate: isEmoji ? 'auto' : 'none' };
  }
  function luminance(hex) {
    const n = parseInt(hex.slice(1), 16);
    return (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
  }
  async function uploadIcon(dataUrl, keep = false) {
    const r = await api('POST', '/api/icons', { dataUrl, keep });
    return r.id;
  }
  /** Probiert Kandidaten der Reihe nach; liefert das erste brauchbare Icon. */
  function serviceNames(url, title) {
    const names = [];
    if (title) names.push(title);
    try {
      const host = new URL(normUrl(url)).hostname.replace(/^www\./, '');
      if (!/^[\d.]+$/.test(host) && !host.includes(':')) {
        const parts = host.split('.');
        if (parts.length > 2 || /\.(lan|local|home|internal|box|arpa)$/.test(host)) names.push(parts[0]);
        if (parts.length >= 2) names.push(parts[parts.length - 2]);
        else names.push(parts[0]);
      }
    } catch { /* egal */ }
    return [...new Set(names.filter(Boolean))].slice(0, 4);
  }
  /** Sucht ein Icon in den freien Sammlungen (Dashboard Icons, selfh.st, Simple Icons). */
  async function libraryIconFor(url, title) {
    const names = serviceNames(url, title);
    if (!names.length) return null;
    try {
      const r = await api('GET', '/api/iconmatch?' + names.map((n) => 'q=' + encodeURIComponent(n)).join('&'));
      if (!r.found) return null;
      const p = await processImage(proxied(r.url));
      return { ...p, source: r.label };
    } catch { return null; }
  }
  async function autoIconFor(url, title) {
    const lib = await libraryIconFor(url, title);
    if (lib) return lib;
    let info;
    try { info = await api('GET', '/api/siteinfo?url=' + encodeURIComponent(url)); } catch { return null; }
    for (const c of info.candidates) {
      try {
        const p = await processImage(proxied(c.url));
        if (p.natural >= 16) return { ...p, title: info.title };
      } catch { /* nächster */ }
    }
    return info.title ? { title: info.title } : null;
  }

  // ================================================================ Start
  async function init() {
    try {
      S.status = await api('GET', '/api/status');
    } catch (e) {
      clear($('#app')).append(h('div', { class: 'auth' }, h('div', { class: 'auth-card' }, h('h1', null, 'Server nicht erreichbar'), h('p', { class: 'lead' }, e.message))));
      return;
    }
    document.title = S.status.appTitle;
    const q = new URLSearchParams(location.search);
    if (q.has('login_error') || q.has('oidc') || q.has('mfa')) {
      const msg = {
        not_linked: 'Dieses Konto ist mit keinem LinkDash-Konto verknüpft. Melde dich mit Passwort an und verknüpfe es unter Einstellungen → Sicherheit.',
        in_use: 'Dieses Konto ist bereits mit einem anderen LinkDash-Konto verknüpft.',
        state: 'Die Anmeldung ist abgelaufen oder ungültig. Bitte erneut versuchen.',
        link_expired: 'Der Verknüpfungslink ist abgelaufen. Bitte erneut auf „Verknüpfen“ klicken.',
        provider: 'Die Anmeldung beim Anbieter ist fehlgeschlagen. Details stehen im Server-Log.',
        cancelled: 'Die Anmeldung wurde abgebrochen.',
        disabled: 'Dieses Konto ist deaktiviert.',
        rate: 'Zu viele Versuche. Bitte später erneut versuchen.',
      }[q.get('login_error')];
      if (msg) setTimeout(() => toast(msg, true), 300);
      if (q.get('oidc') === 'linked') setTimeout(() => toast('Konto verknüpft – du kannst dich jetzt darüber anmelden.'), 300);
      history.replaceState(null, '', location.pathname + (COMPANION ? '?companion=1' : '') + location.hash);
    }
    if (S.status.setupRequired) return renderSetup();
    if (S.status.loggedIn) return loadApp();
    return renderLogin(S.status.mfaPending);
  }

  function brand(title) {
    return h('div', { class: 'brand' }, h('div', { class: 'brand-mark' }, h('i'), h('i'), h('i'), h('i')), h('b', null, title || (S.config && S.config.appTitle) || (S.status && S.status.appTitle) || 'LinkDash'));
  }

  function renderSetup() {
    const err = h('div', { class: 'err' });
    const user = h('input', { type: 'text', autocomplete: 'username', required: true, value: 'admin' });
    const name = h('input', { type: 'text', placeholder: 'optional' });
    const code = h('input', { type: 'text', required: true, autocomplete: 'off', spellcheck: 'false', placeholder: 'XXXX-XXXX-XXXX', class: 'code-input', style: { fontSize: '17px' } });
    const pw = h('input', { type: 'password', autocomplete: 'new-password', required: true, minlength: 10 });
    const pw2 = h('input', { type: 'password', autocomplete: 'new-password', required: true });
    const form = h('form', {
      onsubmit: async (e) => {
        e.preventDefault();
        err.textContent = '';
        if (pw.value !== pw2.value) { err.textContent = 'Die Passwörter stimmen nicht überein.'; return; }
        try {
          await api('POST', '/api/setup', { setupToken: code.value.trim(), username: user.value.trim(), password: pw.value, displayName: name.value.trim() });
          loadApp();
        } catch (ex) { err.textContent = ex.message; }
      },
    },
    field('Einrichtungscode', code, 'Steht im Server-Log, z. B. „docker compose logs linkdash“.'),
    field('Benutzername', user), field('Anzeigename', name), field('Passwort (mind. 10 Zeichen)', pw), field('Passwort wiederholen', pw2),
    err, h('button', { class: 'btn primary', style: { width: '100%', justifyContent: 'center' } }, 'Administrator anlegen'));
    clear($('#app')).append(h('div', { class: 'auth' }, h('div', { class: 'auth-card' },
      brand(), h('h1', null, 'Willkommen'), h('p', { class: 'lead' }, 'Lege das erste Konto an. Es erhält Administratorrechte.'), form)));
  }

  function renderLogin(mfaStep) {
    const card = h('div', { class: 'auth-card' });
    clear($('#app')).append(h('div', { class: 'auth' }, card));
    const err = h('div', { class: 'err' });
    if (!mfaStep) {
      const user = h('input', { type: 'text', autocomplete: 'username', required: true, autofocus: true });
      const pw = h('input', { type: 'password', autocomplete: 'current-password', required: true });
      const rem = h('input', { type: 'checkbox' });
      const btn = h('button', { class: 'btn primary', style: { width: '100%', justifyContent: 'center' } }, 'Anmelden');
      append(card, [brand(), h('h1', null, 'Anmelden'), h('p', { class: 'lead' }, 'Mit deinem Konto fortfahren.'),
        h('form', {
          onsubmit: async (e) => {
            e.preventDefault(); err.textContent = ''; btn.disabled = true;
            try {
              const r = await api('POST', '/api/login', { username: user.value.trim(), password: pw.value, remember: rem.checked });
              if (r.mfa) renderLogin(true); else loadApp();
            } catch (ex) { err.textContent = ex.message; btn.disabled = false; pw.select(); }
          },
        }, field('Benutzername', user), field('Passwort', pw),
        h('label', { class: 'check' }, rem, 'Angemeldet bleiben (30 Tage)'), err, btn),
        providerButtons()]);
    } else {
      const code = h('input', { type: 'text', class: 'code-input', inputmode: 'numeric', autocomplete: 'one-time-code', required: true, autofocus: true, maxlength: 12, placeholder: '••••••' });
      const btn = h('button', { class: 'btn primary', style: { width: '100%', justifyContent: 'center' } }, 'Bestätigen');
      const submit = async () => {
        err.textContent = ''; btn.disabled = true;
        try {
          const r = await api('POST', '/api/login/2fa', { code: code.value });
          if (r.recoveryLeft !== undefined && r.recoveryLeft <= 2) setTimeout(() => toast(`Nur noch ${r.recoveryLeft} Wiederherstellungscodes übrig – bitte neu erzeugen.`, true), 800);
          loadApp();
        } catch (ex) {
          err.textContent = ex.message; btn.disabled = false; code.select();
          if (ex.status === 429 || ex.status === 401 && /anmelden/i.test(ex.message)) setTimeout(() => renderLogin(false), 1500);
        }
      };
      code.addEventListener('input', () => { if (/^\d{6}$/.test(code.value.trim())) submit(); });
      append(card, [brand(), h('h1', null, 'Zwei-Faktor-Code'), h('p', { class: 'lead' }, 'Gib den 6-stelligen Code aus deiner Authenticator-App ein – oder einen Wiederherstellungscode.'),
        h('form', { onsubmit: (e) => { e.preventDefault(); submit(); } }, code, h('div', { style: { height: '12px' } }), err, btn),
        h('div', { style: { marginTop: '14px', textAlign: 'center' } }, h('button', { class: 'btn ghost small', onclick: async () => { await api('POST', '/api/logout'); renderLogin(false); } }, 'Zurück'))]);
    }
  }

  const PROVIDER_MARK = { google: 'G', microsoft: '⊞', authelia: 'A' };
  function providerButtons() {
    const list = (S.status && S.status.oidc) || [];
    if (!list.length) return null;
    return h('div', { class: 'oidc' }, h('div', { class: 'oidc-or' }, h('span', null, 'oder')),
      list.map((p) => h('a', { class: 'btn oidc-btn', href: `/auth/oidc/${p.id}/start` },
        h('span', { class: 'oidc-mark ' + p.id }, PROVIDER_MARK[p.id] || p.name.slice(0, 1)), `Mit ${p.name} anmelden`)));
  }

  async function loadApp() {
    let d;
    try { d = await api('GET', '/api/bootstrap'); } catch (e) { return renderLogin(false); }
    S.user = d.user; S.config = d.config; S.boards = d.boards; S.need2fa = d.need2fa; S.archives = d.archives || {};
    applyTheme();
    if (S.need2fa) return renderForce2fa();
    settings().boardOrder = S.boards.map((b) => b.id);
    const fromHash = decodeURIComponent((location.hash.match(/^#\/([\w-]+)/) || [])[1] || '');
    // Reihenfolge: Adresse (#/seite, z. B. nach Neuladen) → feste Startseite → zuletzt geöffnete Seite → erste Seite
    S.cur = [fromHash, settings().startBoard, settings().lastBoard].find((id) => id && S.boards.some((b) => b.id === id)) || (S.boards[0] && S.boards[0].id) || null;
    renderShell();
  }

  function renderForce2fa() {
    const card = h('div', { class: 'auth-card', style: { width: 'min(560px,100%)' } });
    clear($('#app')).append(h('div', { class: 'auth' }, card));
    append(card, [brand(), h('h1', null, 'Zwei-Faktor-Anmeldung einrichten'),
      h('p', { class: 'lead' }, 'Der Administrator verlangt für alle Konten eine Anmeldung mit TOTP (z. B. Aegis, 2FAS, Google oder Microsoft Authenticator, Bitwarden).'),
      twoFaSetup(() => loadApp()),
      h('div', { class: 'row end', style: { marginTop: '10px' } }, h('button', { class: 'btn ghost small', onclick: logout }, ic('logout'), 'Abmelden'))]);
  }

  async function logout() {
    try { await api('POST', '/api/logout'); } catch { /* egal */ }
    S.user = null;
    location.hash = '';
    renderLogin(false);
  }

  // ================================================================ Shell
  let els = {};
  function renderShell() {
    const app = clear($('#app'));
    els = {};
    els.rail = h('nav', { 'aria-label': 'Seiten' });
    els.main = h('main', { class: 'main', dataset: { tile: settings().tileSize } });
    app.append(els.shell = h('div', { class: 'shell' }, els.rail, els.main));
    applyRailLayout();
    // Kopfbereich
    els.greet = h('h1', { class: 'greet' });
    els.sub = h('div', { class: 'sub' });
    els.search = h('input', { type: 'search', placeholder: 'Links durchsuchen oder im Web suchen …', 'aria-label': 'Suche', autocomplete: 'off', spellcheck: 'false' });
    const narrow = matchMedia('(max-width: 600px)');
    const setPh = () => { els.search.placeholder = narrow.matches ? 'Links oder Web suchen …' : 'Links durchsuchen oder im Web suchen …'; };
    setPh();
    narrow.addEventListener('change', setPh);
    els.results = h('div', { class: 'results', hidden: true });
    els.editBtn = h('button', { class: 'iconbtn', title: 'Bearbeiten (E)', onclick: toggleEdit }, ic('edit'));
    els.main.append(
      h('header', { class: 'top' },
        h('div', { class: 'hello' }, els.greet, els.sub),
        els.searchSlot = h('div', { class: 'search-slot' }, h('div', { class: 'searchbox' }, ic('search'), els.search, h('span', { class: 'kbd' }, '/'), els.results)),
        h('div', { class: 'top-actions' }, els.editBtn,
          h('button', { class: 'iconbtn', title: 'Einstellungen', onclick: () => openSettings() }, ic('gear')),
          h('button', { class: 'iconbtn', title: 'Abmelden', onclick: logout }, ic('logout')))),
      els.board = h('section', { class: 'board-area' }));
    setupSearch();
    applySearchPos();
    tickClock();
    refreshIp();
    renderRail();
    renderBoard();
  }

  function tickClock() {
    if (!els.greet || !S.user) return;
    const st = settings();
    const d = new Date();
    const hr = d.getHours();
    const g = hr < 5 ? 'Gute Nacht' : hr < 11 ? 'Guten Morgen' : hr < 17 ? 'Guten Tag' : hr < 22 ? 'Guten Abend' : 'Gute Nacht';
    els.greet.textContent = st.showGreeting ? `${g}, ${S.user.displayName}` : (S.config.appTitle || 'LinkDash');
    clear(els.sub);
    if (st.showClock) {
      append(els.sub, [h('b', null, d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })), ' · ',
        d.toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })]);
    }
    if (st.showIp && st.showIp !== 'off' && S.ip) {
      if (els.sub.childNodes.length) els.sub.append(' · ');
      els.sub.append(h('span', { class: 'ip', title: S.ipNote + ' – klicken zum Kopieren', onclick: () => copyText(S.ip) }, 'IP ', h('b', null, S.ip)));
    }
  }
  function applySearchPos() {
    if (els.searchSlot) els.searchSlot.style.setProperty('--sp', String((settings().searchPos ?? 100) / 100));
  }

  // Öffentliche IP des Browsers (WAN). „external“: ipify.org liefert immer die öffentliche IPv4;
  // „server“: so, wie LinkDash bzw. der Reverse-Proxy den Browser sieht (im Heimnetz die lokale Adresse).
  let ipAt = 0;
  async function refreshIp(force) {
    const mode = settings().showIp || 'off';
    if (mode === 'off') { S.ip = ''; tickClock(); return; }
    if (!force && Date.now() - ipAt < 5 * 60e3 && S.ipMode === mode) return;
    ipAt = Date.now();
    S.ipMode = mode;
    try {
      if (mode === 'external') {
        const r = await fetch('https://api.ipify.org?format=json', { cache: 'no-store', referrerPolicy: 'no-referrer', credentials: 'omit' });
        S.ip = String((await r.json()).ip || '').slice(0, 45);
        S.ipNote = 'Öffentliche IPv4 (ermittelt über ipify.org)';
      } else {
        S.ip = (await api('GET', '/api/me/ip')).ip;
        S.ipNote = 'Adresse, wie der LinkDash-Server den Browser sieht';
      }
    } catch { S.ip = '–'; S.ipNote = 'IP konnte nicht ermittelt werden'; }
    tickClock();
  }
  window.addEventListener('focus', () => refreshIp());
  window.addEventListener('online', () => refreshIp(true));
  setInterval(tickClock, 10000);

  // ---------------------------------------------------------------- Seitenleiste
  let drag = null;
  let springTimer = null;
  // Aufräumen, auch wenn das gezogene Element inzwischen neu gezeichnet wurde
  document.addEventListener('dragend', () => endDrag(), true);
  document.addEventListener('drop', () => setTimeout(() => { if (drag && (drag.type === 'link' || drag.type === 'group')) endDrag(); }, 0));
  // App-Installation (Chrome/Edge bieten einen Dialog an, Firefox über das Menü)
  let installPrompt = null;
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installPrompt = e; });
  window.addEventListener('appinstalled', () => { installPrompt = null; toast('LinkDash wurde als App installiert.'); });
  function installBox() {
    if (isStandalone()) return h('p', { class: 'hint' }, '✓ LinkDash läuft gerade als installierte App.');
    if (installPrompt) {
      return h('button', { class: 'btn', onclick: async () => { const p = installPrompt; installPrompt = null; p.prompt(); try { await p.userChoice; } catch { /* egal */ } } }, ic('plus'), 'LinkDash als App installieren');
    }
    const ff = /Firefox\//.test(navigator.userAgent);
    return h('p', { class: 'hint' }, isAndroid
      ? (ff ? 'Firefox: Menü ⋮ → „Zum Startbildschirm hinzufügen“ bzw. „Installieren“.' : 'Browser-Menü ⋮ → „App installieren“ bzw. „Zum Startbildschirm hinzufügen“.')
      : /iPhone|iPad/i.test(navigator.userAgent) ? 'Safari: Teilen → „Zum Home-Bildschirm“.'
        : ff ? 'Firefox (Windows): Adressleiste → Symbol „Als Web-App hinzufügen“, sofern verfügbar.' : 'Chrome/Edge: Symbol „App installieren“ rechts in der Adressleiste.');
  }

  // Leiste links (ein-/ausklappbar) oder oben wie eine Taskleiste (mit oder ohne Seitennamen)
  function applyRailLayout() {
    if (!els.rail) return;
    const st = settings();
    const top = st.railPos === 'top';
    els.rail.className = 'rail' + (top ? ' horiz' + (st.railLabels === false ? ' icons-only' : '') : (st.railCollapsed ? ' collapsed' : ''))
      + (st.railNumbers === false ? ' no-numbers' : '');
    els.shell.classList.toggle('rail-top', top);
  }
  function renderRail() {
    const rail = clear(els.rail);
    const inbox = S.boards.find((b) => b.kind === 'inbox' && b.own);
    const own = topBoards().filter((b) => b.own && b !== inbox);
    const shared = topBoards().filter((b) => !b.own);
    const fold = new Set(settings().railFold || []);
    const menuMode = railHorizontal() && settings().subNav !== 'inline'; // Unterseiten als Auswahlmenü unter der Hauptseite
    rail.append(brand());
    const item = (b, i, sub) => {
      const kids = sub ? [] : childBoards(b);
      const kidActive = kids.find((k) => k.id === S.cur);
      const asMenu = menuMode && kids.length > 0;
      const el = h('a', {
        class: 'board-item' + (b.id === S.cur || (asMenu && kidActive) ? ' active' : '') + (sub ? ' sub' : '') + (kids.length ? ' has-kids' : '') + (asMenu ? ' menu' : ''),
        href: '#/' + b.id, title: b.name, draggable: 'true',
        onclick: (e) => {
          e.preventDefault();
          // Seite mit Unterseiten: je nach Einstellung nur das Menü öffnen (aktuelle Seite bleibt offen)
          // oder zuerst die Hauptseite öffnen und erst beim erneuten Klick das Menü zeigen
          if (asMenu && (settings().subClick !== 'open' || b.id === S.cur || kidActive)) subMenu(b, el); else selectBoard(b.id);
        },
      },
      boardSymbol(b),
      h('span', { class: 'board-name' }, b.name, asMenu && kidActive ? h('small', { class: 'board-subname' }, kidActive.name) : null),
      asMenu ? h('span', { class: 'board-caret', role: 'button', title: 'Unterseiten', onclick: (e) => { e.preventDefault(); e.stopPropagation(); subMenu(b, el); } }, ic('down')) : null,
      b.kind === 'inbox' ? (countLinks(b) ? h('span', { class: 'board-count' }, String(countLinks(b))) : null)
        : sub ? null : !b.own ? h('span', { class: 'board-meta' }, b.ownerName) : (i < 9 ? h('span', { class: 'board-key' }, String(i + 1)) : null),
      kids.length ? h('button', {
        class: 'board-fold' + (fold.has(b.id) ? ' closed' : ''), type: 'button', title: 'Unterseiten ein-/ausklappen',
        onclick: (e) => {
          e.preventDefault(); e.stopPropagation();
          const f = new Set(settings().railFold || []);
          if (f.has(b.id)) f.delete(b.id); else f.add(b.id);
          setSetting({ railFold: [...f] });
          renderRail();
        },
      }, ic('down')) : null);
      el.addEventListener('dragstart', (e) => { drag = { type: 'board', id: b.id }; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', b.name); });
      el.addEventListener('dragend', () => { drag = null; $$('.board-item').forEach((x) => x.classList.remove('drop-target', 'drag-over-top')); });
      el.addEventListener('dragover', (e) => {
        if (drag && drag.type === 'board' && drag.id !== b.id) { e.preventDefault(); el.classList.add('drag-over-top'); }
      });
      el.addEventListener('dragleave', () => el.classList.remove('drag-over-top'));
      el.addEventListener('drop', (e) => {
        if (!drag || drag.type !== 'board') return;
        e.preventDefault();
        el.classList.remove('drag-over-top');
        const ids = S.boards.map((x) => x.id).filter((x) => x !== drag.id);
        ids.splice(ids.indexOf(b.id), 0, drag.id);
        S.boards.sort((x, y) => ids.indexOf(x.id) - ids.indexOf(y.id));
        setSetting({ boardOrder: ids });
        renderRail();
      });
      // Links und Gruppen auf eine Seite ziehen; kurz darüber halten öffnet die Seite
      // (Leiste oben: bei Seiten mit Unterseiten öffnet sich stattdessen deren Auswahlmenü)
      boardDropZone(el, b, asMenu ? () => subMenu(b, el, true) : null);
      return el;
    };
    // Hauptseite mit ihren Unterseiten. Unterseiten sind sichtbar, solange nicht eingeklappt (links)
    // bzw. wenn die Hauptseite oder eine ihrer Unterseiten gerade offen ist (Leiste oben / Handy).
    const withKids = (b, i) => {
      rail.append(item(b, i));
      const kids = childBoards(b);
      if (!kids.length || menuMode) return;
      const current = b.id === S.cur || kids.some((k) => k.id === S.cur);
      rail.append(h('div', { class: 'board-children' + (fold.has(b.id) && !current ? ' folded' : '') + (current ? ' current' : '') }, kids.map((k) => item(k, 0, true))));
    };
    if (inbox) { rail.append(h('div', { class: 'rail-label' }, 'Eingang')); rail.append(item(inbox, 99)); }
    if (own.length) rail.append(h('div', { class: 'rail-label' }, 'Meine Seiten'));
    own.forEach((b, i) => withKids(b, i));
    if (shared.length) rail.append(h('div', { class: 'rail-label' }, 'Geteilt'));
    shared.forEach((b, i) => withKids(b, own.length + i));
    rail.append(h('div', { class: 'rail-bottom' },
      h('button', { class: 'iconbtn', title: 'Neue Seite', onclick: () => editBoardMeta(null) }, ic('plus')),
      h('button', { class: 'iconbtn rail-collapse', title: 'Leiste ein-/ausklappen', onclick: () => { setSetting({ railCollapsed: !settings().railCollapsed }); applyRailLayout(); } }, ic('panel'))));
  }

  const countLinks = (b) => b.groups.reduce((n, g) => n + g.links.length, 0);
  const boardSymbol = (b) => h('span', { class: 'board-emoji' + (b.icon ? ' has-img' : '') },
    b.icon ? h('img', { src: `/icons/${b.icon}.png`, alt: '' }) : b.emoji || (b.name || '?').slice(0, 1).toUpperCase());
  const narrowRail = matchMedia('(max-width: 860px)');
  const railHorizontal = () => settings().railPos === 'top' || narrowRail.matches;
  narrowRail.addEventListener('change', () => { if (S.user && els.rail) renderRail(); });
  // Auswahlmenü mit Hauptseite und Unterseiten direkt unter dem Eintrag in der Leiste
  // ---------------------------------------------------------------- Auf Seiten ziehen (Leiste, Unterseiten-Menü)
  let sprung = null; // Seite, deren Unterseiten-Menü beim Ziehen schon aufgeklappt wurde
  const canDropOn = (t) => !!drag && (drag.type === 'link' || drag.type === 'group') && t.canEdit && t.id !== drag.boardId;
  function boardDropZone(el, t, spring) {
    el.addEventListener('dragover', (e) => {
      const ok = canDropOn(t);
      // Seite mit Unterseiten-Menü: auch wenn sie selbst kein Ziel ist (z. B. Quelle), öffnet Halten das Menü
      if (!ok && !(spring && drag && (drag.type === 'link' || drag.type === 'group'))) return;
      e.preventDefault();
      if (ok) { e.dataTransfer.dropEffect = 'move'; el.classList.add('drop-target'); }
      if (springTimer || sprung === t.id || (t.id === S.cur && !spring)) return;
      el.classList.add('spring');
      springTimer = setTimeout(() => {
        springTimer = null;
        el.classList.remove('spring');
        if (spring) { sprung = t.id; spring(); } else { closeCtx(); selectBoard(t.id); }
      }, 650);
    });
    el.addEventListener('dragleave', (e) => {
      if (e.relatedTarget && el.contains(e.relatedTarget)) return;
      el.classList.remove('drop-target', 'spring');
      clearTimeout(springTimer); springTimer = null;
    });
    el.addEventListener('drop', (e) => {
      if (!canDropOn(t)) { if (spring) e.preventDefault(); return; }
      e.preventDefault();
      e.stopPropagation();
      el.classList.remove('drop-target', 'spring');
      const d = drag;
      endDrag();
      closeCtx();
      dropOnBoard(d, t);
    });
  }
  /** Gezogenen Link bzw. gezogene Gruppe auf Seite t ablegen (Link → erste Gruppe, Gruppe → ans Ende). */
  async function dropOnBoard(d, t) {
    if (d.type === 'group') return moveGroupAcross(d, t);
    await flushNow(d.boardId);
    await flushNow(t.id);
    try {
      const r = await api('POST', '/api/move-link', { fromBoard: d.boardId, toBoard: t.id, linkId: d.linkId, toGroup: t.groups[0] && t.groups[0].id });
      replaceBoard(r.from); replaceBoard(r.to);
      renderRail(); renderBoard();
      toast(`Nach „${boardLabel(t)}“${r.to.groups[0] ? ' › ' + (r.to.groups[0].title || 'Ohne Titel') : ''} verschoben`);
    } catch (ex) { toast(ex.message, true); }
  }
  /** Gruppe samt Links auf eine andere Seite verschieben (serverseitig in einem Schritt). idx = Position, sonst ans Ende. */
  async function moveGroupAcross(d, t, idx) {
    const from = S.boards.find((x) => x.id === d.boardId);
    const g = from && from.groups.find((x) => x.id === d.groupId);
    if (!g) return;
    await flushNow(d.boardId);
    await flushNow(t.id);
    try {
      const r = await api('POST', '/api/move-group', { fromBoard: d.boardId, toBoard: t.id, groupId: d.groupId, toIndex: Number.isInteger(idx) ? idx : undefined });
      replaceBoard(r.from); replaceBoard(r.to);
      renderRail(); renderBoard();
      toast(`Gruppe „${g.title || 'Ohne Titel'}“ nach „${boardLabel(t)}“ verschoben`);
    } catch (ex) { toast(ex.message, true); }
  }

  function subMenu(b, anchor, forDrop) {
    const r = anchor.getBoundingClientRect();
    const st = settings();
    const icons = !!st.subIcons;
    const cls = 'sub' + (st.subIndent !== false ? ' indent' : '') + (icons ? ' with-icon' : '');
    const entry = (x, sub) => ({
      lead: !sub || icons ? boardSymbol(x) : null, label: x.name, active: x.id === S.cur, cls: sub ? cls : '', run: () => selectBoard(x.id),
      init: forDrop ? (el) => boardDropZone(el, x) : null, // beim Ziehen: Einträge nehmen Links/Gruppen an
    });
    showCtx(r.left, r.bottom + 6, [entry(b, false), '-', ...childBoards(b).map((k) => entry(k, true))]);
  }
  // Unterseiten: eine Ebene; ist die Hauptseite nicht sichtbar, erscheint die Unterseite als Hauptseite
  const parentOf = (b) => {
    const p = b && b.parent ? S.boards.find((x) => x.id === b.parent) : null;
    return p && p.kind !== 'inbox' && !p.parent ? p : null;
  };
  const topBoards = () => S.boards.filter((b) => !parentOf(b));
  const childBoards = (p) => S.boards.filter((b) => b.kind !== 'inbox' && b.parent === p.id && parentOf(b) === p);
  const boardLabel = (b) => {
    const p = parentOf(b);
    return `${p ? p.name + ' › ' : ''}${b.emoji && !b.icon ? b.emoji + ' ' : ''}${b.name}`;
  };
  const orderedBoards = () => [...topBoards().filter((x) => x.own && x.kind !== 'inbox'), ...topBoards().filter((x) => !x.own)];

  // Änderungen von außen (z. B. Browser-Erweiterung) beim Zurückkehren übernehmen
  async function syncBoards() {
    if (!S.user || S.edit || stack.length || document.hidden) return;
    if (Object.values(saveState).some((st) => st.t || st.p)) return;
    try {
      const d = await api('GET', '/api/bootstrap');
      const list = d.boards;
      const changed = list.length !== S.boards.length || list.some((nb) => { const ob = S.boards.find((x) => x.id === nb.id); return !ob || ob.version !== nb.version; });
      S.archives = d.archives || S.archives;
      if (!changed) return;
      S.boards = list;
      if (!S.boards.some((b) => b.id === S.cur)) S.cur = S.boards[0] && S.boards[0].id;
      renderRail(); renderBoard();
    } catch { /* still */ }
  }
  window.addEventListener('focus', syncBoards);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) syncBoards(); });
  setInterval(syncBoards, 90000);

  // Reihenfolge wie in der Leiste: Eingang, dann Seiten mit ihren Unterseiten
  function navOrder(withSubs = true) {
    const inbox = S.boards.find((b) => b.kind === 'inbox' && b.own);
    const out = inbox ? [inbox] : [];
    for (const b of [...topBoards().filter((x) => x.own && x !== inbox), ...topBoards().filter((x) => !x.own)]) out.push(b, ...(withSubs ? childBoards(b) : []));
    return out;
  }
  // Handy/Tablet: waagerecht wischen wechselt zur vorigen/nächsten Seite
  (function setupSwipe() {
    let t0 = null;
    const skip = (el) => el.closest('input, textarea, select, .rail, .modal, .frame-wrap, .ctx, .results, [contenteditable]');
    document.addEventListener('touchstart', (e) => {
      t0 = null;
      if (!S.user || S.edit || e.touches.length !== 1 || stack.length || settings().swipe === false || skip(e.target)) return;
      const t = e.touches[0];
      if (t.clientX < 24 || t.clientX > innerWidth - 24) return; // Systemgesten am Rand nicht stören
      t0 = { x: t.clientX, y: t.clientY, at: Date.now() };
    }, { passive: true });
    document.addEventListener('touchend', (e) => {
      if (!t0) return;
      const t = e.changedTouches[0];
      const dx = t.clientX - t0.x, dy = t.clientY - t0.y;
      const quick = Date.now() - t0.at < 700;
      t0 = null;
      if (!quick || Math.abs(dx) < 70 || Math.abs(dy) > Math.abs(dx) * 0.5) return;
      const subs = settings().swipeSubs !== false;
      const list = navOrder(subs);
      const here = subs ? curBoard() : (parentOf(curBoard()) || curBoard()); // auf einer Unterseite: von der Hauptseite aus weiter
      const i = list.findIndex((b) => b.id === (here && here.id));
      const next = list[i + (dx < 0 ? 1 : -1)];
      if (!next) return;
      selectBoard(next.id);
      if (els.board && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
        els.board.animate([{ transform: `translateX(${dx < 0 ? 40 : -40}px)`, opacity: 0.3 }, { transform: 'none', opacity: 1 }], { duration: 180, easing: 'ease-out' });
      }
      const active = els.rail && els.rail.querySelector('.board-item.active');
      if (active) active.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' });
    }, { passive: true });
  })();

  function selectBoard(id) {
    if (!S.boards.some((b) => b.id === id)) return;
    S.cur = id;
    history.replaceState(null, '', '#/' + id);
    const b = curBoard();
    if (S.edit && !b.canEdit) S.edit = false;
    setSetting({ lastBoard: id });
    renderRail();
    renderBoard();
  }
  window.addEventListener('hashchange', () => {
    const id = decodeURIComponent((location.hash.match(/^#\/([\w-]+)/) || [])[1] || '');
    if (S.user && id && id !== S.cur) selectBoard(id);
  });

  function replaceBoard(nb) {
    const i = S.boards.findIndex((b) => b.id === nb.id);
    if (i >= 0) S.boards[i] = nb; else S.boards.push(nb);
  }

  // ---------------------------------------------------------------- Speichern
  const saveState = {};
  function saveBoard(b) {
    const st = saveState[b.id] || (saveState[b.id] = {});
    clearTimeout(st.t);
    st.t = setTimeout(() => flushBoard(b.id), 300);
  }
  async function flushNow(id) {
    const st = saveState[id];
    if (st && st.t) { clearTimeout(st.t); st.t = null; await flushBoard(id); }
    if (st && st.p) await st.p;
  }
  async function flushBoard(id) {
    const st = saveState[id] || (saveState[id] = {});
    st.t = null;
    if (st.p) { st.again = true; return st.p; }
    const b = S.boards.find((x) => x.id === id);
    if (!b) return;
    const payload = { name: b.name, emoji: b.emoji, icon: b.icon || '', parent: b.parent || '', columns: b.columns, visibility: b.visibility, groups: b.groups, version: b.version };
    st.p = (async () => {
      try {
        const r = await api('PUT', '/api/boards/' + id, payload);
        const cur = S.boards.find((x) => x.id === id);
        if (cur) cur.version = r.version;
      } catch (e) {
        if (e.status === 409 && e.data && e.data.board) {
          replaceBoard(e.data.board);
          toast('Die Seite wurde inzwischen geändert (z. B. über die Browser-Erweiterung) – neu geladen. Bitte die letzte Änderung wiederholen.', true);
          renderBoard();
        } else toast('Speichern fehlgeschlagen: ' + e.message, true);
      }
    })();
    await st.p;
    st.p = null;
    if (st.again) { st.again = false; await flushBoard(id); }
  }
  window.addEventListener('beforeunload', () => {
    for (const [id, st] of Object.entries(saveState)) {
      if (st.t) {
        clearTimeout(st.t);
        const b = S.boards.find((x) => x.id === id);
        if (b) fetch('/api/boards/' + id, { method: 'PUT', keepalive: true, headers: { 'Content-Type': 'application/json', 'X-LinkDash': '1' }, body: JSON.stringify({ name: b.name, emoji: b.emoji, icon: b.icon || '', parent: b.parent || '', columns: b.columns, visibility: b.visibility, groups: b.groups, version: b.version }) });
      }
    }
  });

  // ---------------------------------------------------------------- Board
  function toggleEdit() {
    const b = curBoard();
    if (!b || !b.canEdit) { toast('Diese Seite ist schreibgeschützt.'); return; }
    S.edit = !S.edit;
    renderBoard();
  }

  function effMode(l) { return l.open === 'default' ? settings().openMode : l.open; }
  const MODE_LABEL = { tab: 'Neuer Tab', same: 'Gleicher Tab', popup: 'Popup-Fenster', overlay: 'Overlay' };
  const MODE_ICON = { tab: 'tab', same: 'same', popup: 'popup', overlay: 'overlay' };

  const isStandalone = () => matchMedia('(display-mode: standalone)').matches || matchMedia('(display-mode: minimal-ui)').matches || navigator.standalone === true;
  const isAndroid = /Android/i.test(navigator.userAgent);
  // Welche Art der Installation angeboten wird: eigenes App-Fenster oder Verknüpfung als normaler Browser-Tab
  // Aussehen der Gruppen (Widgets) und Minimal-Ansicht über Attribute an <html> – reines CSS, kein Neuzeichnen
  function applyLook() {
    const st = settings();
    const d = document.documentElement.dataset;
    d.gfill = st.groupFill || 'glass';
    d.galign = st.groupAlign || 'left';
    d.gdiv = st.groupDivider ? '1' : '0';
    d.hover = st.linkHover === false ? '0' : '1';
    d.minimal = st.minimalUi ? '1' : '0';
    if (st.groupFillColor) document.documentElement.style.setProperty('--gfill', st.groupFillColor);
    else document.documentElement.style.removeProperty('--gfill');
  }
  function applyManifest() {
    const mode = settings().pwaMode === 'browser' ? 'browser' : 'app';
    try { localStorage.setItem('ld-pwa', mode); } catch { /* egal */ } // wirkt ab dem nächsten Laden (theme-init.js)
    let link = document.querySelector('link[rel="manifest"]');
    if (!link) { link = h('link', { rel: 'manifest' }); document.head.append(link); }
    const href = mode === 'browser' ? '/manifest.webmanifest?mode=browser' : '/manifest.webmanifest';
    if (link.getAttribute('href') !== href) link.setAttribute('href', href);
  }

  function openLink(l, mode) {
    if (COMPANION && /^https?:/i.test(l.url)) { toHost({ type: 'open', url: l.url }); return; }
    mode = mode || effMode(l);
    if (mode === 'same') { location.href = l.url; return; }
    if (mode === 'popup') {
      const w = Math.min(l.popupW || 1200, screen.availWidth), hh = Math.min(l.popupH || 800, screen.availHeight);
      const left = Math.max(0, Math.round(screenX + (outerWidth - w) / 2)), top = Math.max(0, Math.round(screenY + (outerHeight - hh) / 2));
      const win = window.open(l.url, 'ld_' + l.id, `popup=yes,width=${w},height=${hh},left=${left},top=${top}`);
      if (win) { try { win.opener = null; } catch { /* egal */ } win.focus(); } else toast('Popup wurde vom Browser blockiert.', true);
      return;
    }
    if (mode === 'overlay') {
      const fr = S.frame[l.url];
      if (fr && fr.ok === false) {
        const fb = settings().overlayFallback || 'tab';
        toast(`${hostOf(l.url)} erlaubt keine Einbettung – ${fb === 'popup' ? 'als Popup' : 'im neuen Tab'} geöffnet`);
        openLink(l, fb);
        return;
      }
      showFrame(l);
      return;
    }
    window.open(l.url, '_blank', 'noopener,noreferrer');
  }
  const hostOf = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return u; } };
  /** Prüft vorab, ob Overlay-Links eingebettet werden dürfen (X-Frame-Options / CSP). */
  async function prefetchFrameChecks(b) {
    const urls = [];
    for (const g of b.groups) for (const l of g.links) if (effMode(l) === 'overlay' && /^https?:/i.test(l.url) && !(l.url in S.frame)) urls.push(l.url);
    if (!urls.length) return;
    urls.forEach((u) => { S.frame[u] = { ok: null }; });
    try {
      const r = await api('GET', '/api/frame-check?' + urls.slice(0, 60).map((u) => 'url=' + encodeURIComponent(u)).join('&'));
      Object.assign(S.frame, r);
    } catch { /* ohne Prüfung weiter */ }
  }

  function showFrame(l) {
    const close = () => { wrap.remove(); const i = stack.indexOf(entry); if (i >= 0) stack.splice(i, 1); };
    const wrap = h('div', { class: 'frame-wrap', role: 'dialog', 'aria-label': l.title },
      h('div', { class: 'frame-bar' },
        h('div', { class: 'ft' }, h('b', null, l.title), ' ', h('small', null, l.url)),
        l.archiveView ? h('small', { class: 'hint' }, 'Archivkopie') : h('small', { class: 'hint' }, 'Leer? Die Seite erlaubt keine Einbettung.'),
        l.archiveView ? l.archiveView : null,
        h('button', { class: 'btn small', onclick: () => { window.open(l.archiveSrc || l.url, '_blank', 'noopener,noreferrer'); close(); } }, ic('tab'), l.archiveSrc ? 'Archiv im Tab' : 'Im Tab öffnen'),
        l.archiveSrc ? h('button', { class: 'btn small', onclick: () => { window.open(l.url, '_blank', 'noopener,noreferrer'); } }, 'Original') : null,
        h('button', { class: 'iconbtn', title: 'Schließen (Esc)', onclick: close }, ic('x'))),
      l.archiveSrc
        ? h('iframe', { src: l.archiveSrc, sandbox: 'allow-popups allow-popups-to-escape-sandbox' })
        : h('iframe', { src: l.url, referrerpolicy: 'no-referrer', allow: 'clipboard-read; clipboard-write; fullscreen' }));
    const entry = { close, el: wrap };
    stack.push(entry);
    document.body.append(wrap);
  }

  function iconNode(l, extraClass = '') {
    const plate = h('div', { class: 'plate p-' + (l.plate || 'auto') + ' ' + extraClass });
    if (l._preview || l.icon) {
      plate.append(h('img', { src: l._preview || `/icons/${l.icon}.png`, alt: '', loading: 'lazy', draggable: 'false' }));
    } else {
      plate.append(h('span', { class: 'letter' }, (l.title || '?').trim().slice(0, 1).toUpperCase()));
    }
    return plate;
  }

  function renderBoard() {
    const area = clear(els.board);
    const b = curBoard();
    els.editBtn.classList.toggle('on', S.edit);
    els.editBtn.hidden = !(b && b.canEdit);
    els.main.classList.toggle('edit', S.edit);
    document.documentElement.classList.toggle('editing', S.edit);
    els.main.dataset.tile = settings().tileSize;
    if (!b) {
      area.append(h('div', { class: 'empty-board' }, h('h3', null, 'Noch keine Seite'), h('p', null, 'Lege eine Seite (Rubrik) an, um Links zu sammeln.'),
        h('button', { class: 'btn primary', onclick: () => editBoardMeta(null) }, ic('plus'), 'Seite anlegen')));
      return;
    }
    area.append(h('div', { class: 'board-head' },
      h('h2', null,
        parentOf(b) ? h('a', { class: 'crumb', href: '#/' + parentOf(b).id, onclick: (e) => { e.preventDefault(); selectBoard(parentOf(b).id); } }, parentOf(b).name, ' › ') : null,
        b.icon ? h('img', { class: 'gicon', src: `/icons/${b.icon}.png`, alt: '' }) : b.emoji ? b.emoji + '  ' : null, b.name),
      !b.own ? h('span', { class: 'badge' }, `von ${b.ownerName}`) : null,
      b.visibility !== 'private' ? h('span', { class: 'badge acc' }, b.visibility === 'shared' ? 'geteilt · lesen' : 'geteilt · bearbeiten') : null,
      h('div', { class: 'line' }),
      b.canEdit && !S.edit ? h('button', { class: 'btn ghost small', onclick: toggleEdit }, ic('edit'), 'Bearbeiten') : null));

    if (S.edit) {
      area.append(h('div', { class: 'editbar' },
        h('span', { class: 'title' }, 'Bearbeiten'),
        h('span', { class: 'hint' }, 'Links und Gruppen (am Titel) auf eine Seite in der Leiste ziehen = verschieben · kurz darüber halten = Seite öffnen · rechten Gruppenrand ziehen = Breite'),
        h('button', { class: 'btn small', onclick: () => editGroup(b, null) }, ic('plus'), 'Gruppe'),
        h('button', { class: 'btn small', onclick: () => autoIcons(b) }, ic('wand'), 'Fehlende Icons'),
        b.kind !== 'inbox' && !parentOf(b) ? h('button', { class: 'btn small', title: 'Unterseite dieser Seite anlegen', onclick: () => editBoardMeta(null, { parent: b.id }) }, ic('plus'), 'Unterseite') : null,
        h('button', { class: 'btn small', onclick: () => editBoardMeta(b) }, ic('gear'), 'Seite'),
        h('button', { class: 'btn small primary', onclick: toggleEdit }, ic('check'), 'Fertig')));
    }

    const grid = h('div', { class: 'groups' });
    if (b.columns) { grid.dataset.cols = b.columns; grid.style.setProperty('--cols', b.columns); }
    b.groups.forEach((g) => grid.append(renderGroup(b, g)));
    if (S.edit) {
      const add = h('button', { class: 'add-group', onclick: () => editGroup(b, null) }, h('span', { class: 'row' }, ic('plus'), 'Gruppe hinzufügen'));
      grid.append(add);
      // Gruppe auf freie Fläche bzw. „Gruppe hinzufügen“ ziehen = ans Ende (auch von einer anderen Seite)
      grid.addEventListener('dragover', (e) => {
        if (!drag || drag.type !== 'group' || !b.canEdit || e.target.closest('.group')) return;
        e.preventDefault();
        add.classList.add('drop-into');
      });
      grid.addEventListener('dragleave', (e) => { if (!grid.contains(e.relatedTarget)) add.classList.remove('drop-into'); });
      grid.addEventListener('drop', (e) => {
        if (!drag || drag.type !== 'group' || e.target.closest('.group')) return;
        e.preventDefault();
        const d = drag;
        endDrag();
        if (d.boardId !== b.id) { moveGroupAcross(d, b); return; }
        const from = b.groups.findIndex((x) => x.id === d.groupId);
        if (from < 0) return;
        b.groups.push(...b.groups.splice(from, 1));
        saveBoard(b); renderBoard();
      });
    }
    if (!b.groups.length && !S.edit) {
      area.append(h('div', { class: 'empty-board' }, h('h3', null, 'Diese Seite ist leer'),
        b.canEdit ? [h('p', null, 'Füge eine Gruppe hinzu und sammle darin deine Links.'), h('button', { class: 'btn primary', onclick: () => { S.edit = true; renderBoard(); editGroup(b, null); } }, ic('plus'), 'Erste Gruppe anlegen')]
          : h('p', null, 'Noch keine Inhalte.')));
      return;
    }
    area.append(grid);
    applySpans();
    applyReach();
    prefetchFrameChecks(b);
    processAutoIcons(b);
    Object.keys(S.archives).forEach((id) => { if (pendingArchive(id)) pollArchive(id); });
    if (b.id !== lastReachBoard) { lastReachBoard = b.id; setTimeout(refreshReach, 50); }
  }
  let lastReachBoard = null;

  function renderGroup(b, g) {
    const sec = h('section', { class: `group w${g.width || 1}` + (g.collapsed ? ' collapsed' : ''), dataset: { id: g.id } });
    if (g.color) sec.style.setProperty('--gc', g.color);
    const head = h('div', { class: 'group-head' },
      g.color ? h('span', { class: 'dot' }) : null, // ohne Farbe kein (grauer) Punkt
      g.icon ? h('img', { class: 'gicon', src: `/icons/${g.icon}.png`, alt: '' }) : g.emoji ? h('span', { class: 'gemoji' }, g.emoji) : null,
      h('h3', null, g.title || 'Ohne Titel'),
      g.sort && g.sort !== 'manual' ? h('span', { class: 'badge', title: 'Automatisch sortiert' }, ({ az: 'A–Z', za: 'Z–A', new: 'Neueste' })[g.sort]) : null,
      h('span', { class: 'count' }, g.links.length || ''),
      g.desc && settings().groupDesc !== false ? h('p', { class: 'group-desc' }, g.desc) : null,
      S.edit ? h('button', { class: 'iconbtn', title: 'Gruppe bearbeiten', onclick: () => editGroup(b, g) }, ic('gear')) : null,
      h('button', { class: 'iconbtn', title: g.collapsed ? 'Aufklappen' : 'Zuklappen', style: g.collapsed ? null : { transform: 'rotate(180deg)' },
        onclick: () => { g.collapsed = !g.collapsed; if (b.canEdit) saveBoard(b); renderBoard(); } }, ic('chevron')));
    sec.append(head);

    const links = h('div', { class: 'links ' + (g.layout || 'tiles') });
    const per = autoPer(g); // automatische Breite: bei vielen Links zwei Spalten, sonst eine
    if (per) { links.dataset.per = per; links.style.setProperty('--per', per); }
    const shown = displayLinks(g);
    shown.forEach((l, i) => links.append(renderTile(b, g, l, i, shown.length)));
    if (S.edit) {
      links.append(h('button', { class: 'tile add-tile', title: 'Link hinzufügen', onclick: () => editLink(b, g, null) }, ic('plus'), g.layout === 'compact' ? null : h('span', { class: 't' }, 'Link')));
    } else if (!g.links.length) {
      links.append(h('div', { class: 'empty-group' }, 'Keine Links'));
    }
    sec.append(links);

    // Breite per Ziehen am rechten Rand (Bearbeiten-Modus)
    if (S.edit) {
      const label = h('span', { class: 'resize-label' });
      const handle = h('div', { class: 'resize', title: 'Breite ziehen · Doppelklick = 1 Spalte' }, h('span', { class: 'grip' }), label);
      handle.addEventListener('dblclick', () => { g.width = 0; saveBoard(b); renderBoard(); toast('Breite: automatisch'); });
      handle.addEventListener('pointerdown', (e) => {
        e.preventDefault(); e.stopPropagation();
        const grid = sec.parentElement;
        const m = gridMetrics(grid);
        const startW = sec.getBoundingClientRect().width;
        const x0 = e.clientX;
        let w = Math.max(1, Math.round((sec.getBoundingClientRect().width + m.gap) / (m.colW + m.gap)));
        handle.setPointerCapture(e.pointerId);
        sec.classList.add('resizing');
        const show = () => { label.textContent = `${w} / ${m.cols} Spalte${m.cols > 1 ? 'n' : ''} · Doppelklick = automatisch`; };
        show();
        let moved = false;
        const move = (ev) => {
          if (Math.abs(ev.clientX - x0) > 3) moved = true;
          const px = startW + (ev.clientX - x0);
          w = Math.max(1, Math.min(m.cols, Math.round((px + m.gap) / (m.colW + m.gap))));
          sec.style.width = spanPx(m, w) + 'px';
          sec.style.setProperty('--ghost', Math.max(120, px) + 'px');
          show();
        };
        const up = () => {
          handle.removeEventListener('pointermove', move);
          handle.removeEventListener('pointerup', up);
          handle.removeEventListener('pointercancel', up);
          sec.classList.remove('resizing');
          if (moved) { g.width = w; saveBoard(b); }
          renderBoard();
        };
        handle.addEventListener('pointermove', move);
        handle.addEventListener('pointerup', up);
        handle.addEventListener('pointercancel', up);
      });
      sec.append(handle);
    }

    // Drag & Drop: Gruppen sortieren
    if (S.edit) {
      head.draggable = true;
      head.addEventListener('dragstart', (e) => { drag = { type: 'group', boardId: b.id, groupId: g.id }; sec.classList.add('dragging'); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', g.title); });
      head.addEventListener('dragend', endDrag);
    }
    sec.addEventListener('dragover', (e) => {
      if (drag && drag.type === 'group' && (drag.groupId !== g.id || drag.boardId !== b.id) && b.canEdit) { e.preventDefault(); e.stopPropagation(); sec.classList.add('drop-before'); }
      else if (drag && drag.type === 'link' && b.canEdit) { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; sec.classList.add('drop-into'); }
      else if (!drag && b.canEdit && hasUrl(e)) { e.preventDefault(); sec.classList.add('drop-into'); }
    });
    sec.addEventListener('dragleave', (e) => { if (!sec.contains(e.relatedTarget)) sec.classList.remove('drop-before', 'drop-into'); });
    sec.addEventListener('drop', (e) => {
      sec.classList.remove('drop-before', 'drop-into');
      if (drag && drag.type === 'group' && drag.boardId !== b.id) {
        // Gruppe von einer anderen Seite (über die Leiste hierher gewechselt) vor dieser Gruppe einfügen
        e.preventDefault();
        e.stopPropagation();
        const d = drag;
        endDrag();
        moveGroupAcross(d, b, b.groups.indexOf(g));
      } else if (drag && drag.type === 'group') {
        e.preventDefault();
        e.stopPropagation();
        const from = b.groups.findIndex((x) => x.id === drag.groupId);
        if (from < 0) return;
        const [moved] = b.groups.splice(from, 1);
        b.groups.splice(b.groups.indexOf(g), 0, moved);
        saveBoard(b); renderBoard();
      } else if (drag && drag.type === 'link') {
        e.preventDefault();
        const t = e.target.closest('.tile:not(.add-tile)');
        let idx = g.links.length;
        if (t && t.dataset.id) {
          idx = g.links.findIndex((x) => x.id === t.dataset.id);
          if (t.classList.contains('drop-after')) idx++;
        }
        if (drag.boardId === b.id) moveLink(b, drag.groupId, drag.linkId, g, idx);
        else moveLinkAcross({ ...drag }, b, g, idx);
        endDrag();
      } else if (!drag && b.canEdit && hasUrl(e)) {
        e.preventDefault();
        const url = (e.dataTransfer.getData('text/uri-list') || e.dataTransfer.getData('text/plain') || '').split('\n').find((x) => x && !x.startsWith('#'));
        if (url) editLink(b, g, null, { url: url.trim() });
      }
    });
    return sec;
  }
  const hasUrl = (e) => Array.from(e.dataTransfer.types || []).includes('text/uri-list');
  function endDrag() {
    drag = null;
    sprung = null;
    clearTimeout(springTimer); springTimer = null;
    document.body.classList.remove('dragging-link');
    $$('.spring').forEach((x) => x.classList.remove('spring'));
    $$('.dragging,.drop-before,.drop-after,.drop-into,.drop-target,.drag-over-top').forEach((x) => x.classList.remove('dragging', 'drop-before', 'drop-after', 'drop-into', 'drop-target', 'drag-over-top'));
  }

  /** Link von einer anderen Seite in eine Gruppe dieser Seite verschieben (serverseitig atomar). */
  async function moveLinkAcross(d, b, g, idx) {
    const from = S.boards.find((x) => x.id === d.boardId);
    if (!from) return;
    await flushNow(d.boardId);
    await flushNow(b.id);
    try {
      const r = await api('POST', '/api/move-link', { fromBoard: d.boardId, toBoard: b.id, linkId: d.linkId, toGroup: g.id, toIndex: idx });
      replaceBoard(r.from); replaceBoard(r.to);
      renderRail(); renderBoard();
      toast(`Von „${from.name}“ nach „${g.title || 'Ohne Titel'}“ verschoben`);
    } catch (ex) { toast(ex.message, true); }
  }

  /** Spaltenanzahl/-breite des Gruppen-Rasters ermitteln. */
  // Gruppen liegen in einem umbrechenden Fluss: feste Breiten in „Spalten“ eines gedachten Rasters,
  // automatische Breiten exakt nach Inhalt (kein Aufrunden auf ganze Spalten → kein verschenkter Platz).
  const MIN_COL = 280;
  function gridMetrics(grid) {
    const gap = parseFloat(getComputedStyle(grid).columnGap) || 18;
    const W = grid.clientWidth;
    const b = curBoard();
    const cols = W < 600 ? 1 : Math.max(1, (b && b.columns) || Math.floor((W + gap) / (MIN_COL + gap)));
    const colW = (W - gap * (cols - 1)) / cols;
    return { cols, gap, colW, W };
  }
  const spanPx = (m, n) => Math.min(m.W, n * m.colW + (n - 1) * m.gap);
  /** Gruppenbreiten auf die tatsächlich vorhandenen Spalten begrenzen (sonst bricht das Raster). */
  /** Benötigte Breite einer Gruppe aus ihrem Inhalt bestimmen (für „automatisch“). */
  function neededWidth(sec, g) {
    const links = sec.querySelector('.links');
    if (!links) return 0;
    const pad = sec.getBoundingClientRect().width - links.getBoundingClientRect().width;
    const gap = parseFloat(getComputedStyle(links).columnGap) || 0;
    const tiles = $$('.tile', links);
    const n = tiles.length;
    if (!n) return 0;
    const layout = g.layout || 'tiles';
    if (layout === 'tiles' || layout === 'compact') {
      const tw = layout === 'compact' ? 48 : parseFloat(getComputedStyle(links).getPropertyValue('--tile')) || 92;
      const per = g.perRow || Math.min(n, 6);
      return pad + per * tw + (per - 1) * gap + 4;
    }
    // Listen: Breite nach den meisten Einträgen (einzelne sehr lange Titel werden gekürzt, voller Titel im Tooltip)
    const widths = [];
    for (const t of tiles) {
      if (t.classList.contains('add-tile')) continue;
      let need = t.getBoundingClientRect().width;
      for (const sel of ['.tt', '.d']) {
        const el = t.querySelector(sel);
        if (el && el.offsetParent !== null) need = Math.max(need, t.getBoundingClientRect().width - el.clientWidth + el.scrollWidth);
      }
      widths.push(Math.min(need, 560));
    }
    widths.sort((x, y) => x - y);
    const item = widths.length ? Math.max(140, widths[widths.length <= 4 ? widths.length - 1 : Math.floor((widths.length - 1) * 0.8)]) : 120;
    const per = autoPer(g) || 1;
    return pad + per * (item + 6) + (per - 1) * gap;
  }
  /** Links pro Zeile: fest eingestellt, sonst bei automatischer Breite ab 10 Links zwei Spalten (Listen). */
  function autoPer(g) {
    if (g.perRow) return g.perRow;
    if (g.width || !(g.layout === 'rows' || g.layout === 'list')) return 0;
    return g.links.length >= 10 ? 2 : 1;
  }
  const widthCache = new Map(); // im Bearbeiten-Modus dieselbe Breite wie in der Ansicht verwenden
  /** Gruppenbreiten setzen: feste Spalten oder automatisch exakt nach Inhalt. */
  function applySpans() {
    const grid = $('.groups');
    if (!grid) return;
    const m = gridMetrics(grid);
    const b = curBoard();
    const narrow = m.cols === 1;
    $$('.group', grid).forEach((sec) => {
      const g = b && b.groups.find((x) => x.id === sec.dataset.id);
      if (!g) return;
      sec.classList.toggle('auto-w', !g.width);
      if (narrow) { sec.style.width = '100%'; return; }
      if (g.width) { sec.style.width = spanPx(m, Math.min(g.width, m.cols)) + 'px'; return; }
      const key = g.id + ':' + Math.round(m.W);
      let w = S.edit ? widthCache.get(key) : 0;
      if (!w) {
        sec.style.width = '200px'; // schmal messen: gekürzte Titel verraten über scrollWidth ihre volle Länge
        w = Math.min(m.W, Math.max(200, Math.ceil(neededWidth(sec, g)) + 2));
        if (!S.edit) widthCache.set(key, w);
      }
      sec.style.width = w + 'px';
    });
    const add = $('.add-group', grid);
    if (add) add.style.width = narrow ? '100%' : Math.min(m.colW, 320) + 'px';
  }
  window.addEventListener('resize', debounce(applySpans, 100));

  function moveLink(b, fromGroupId, linkId, toGroup, idx) {
    const fg = b.groups.find((x) => x.id === fromGroupId);
    if (!fg) return;
    const fi = fg.links.findIndex((x) => x.id === linkId);
    if (fi < 0) return;
    const [l] = fg.links.splice(fi, 1);
    if (fg === toGroup && fi < idx) idx--;
    toGroup.links.splice(Math.max(0, Math.min(idx, toGroup.links.length)), 0, l);
    saveBoard(b); renderBoard();
  }

  // ---------------------------------------------------------------- Archiv
  const fmtDate = (t) => new Date(t).toLocaleString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  const fmtSize = (n) => (n > 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB');
  const latestArchive = (id) => (S.archives[id] || []).find((a) => a.status === 'ok') || null;
  const pendingArchive = (id) => (S.archives[id] || []).some((a) => a.status === 'pending');

  function showArchive(l, a) {
    a = a || latestArchive(l.id);
    if (!a) { toast('Noch keine fertige Archivkopie.'); return; }
    const list = (S.archives[l.id] || []).filter((x) => x.status === 'ok');
    const ctl = h('span', { class: 'row', style: { gap: '6px' } },
      list.length > 1
        ? h('select', { style: { width: 'auto', padding: '4px 8px' }, onchange: (e) => { e.target.closest('.frame-wrap').querySelector('iframe').src = '/archive/' + e.target.value; } },
          list.map((x) => h('option', { value: x.id, selected: x.id === a.id }, fmtDate(x.at))))
        : h('small', { class: 'hint' }, fmtDate(a.at)),
      a.shot ? h('button', { class: 'btn small', onclick: () => window.open(`/archive/${a.id}/shot`, '_blank', 'noopener') }, ic('image'), 'Screenshot') : null,
      h('a', { class: 'btn small', href: `/archive/${a.id}?download=1` }, 'Herunterladen'));
    showFrame({ ...l, archiveSrc: '/archive/' + a.id, archiveView: ctl });
  }
  async function archiveNow(b, l, quiet) {
    try {
      await flushNow(b.id);
      const r = await api('POST', '/api/archive', { linkId: l.id });
      S.archives[l.id] = [r, ...(S.archives[l.id] || [])];
      if (!quiet) toast('Archivierung gestartet …');
      renderBoard();
      pollArchive(l.id);
    } catch (e) { toast(e.message, true); }
  }
  const polling = new Set();
  async function pollArchive(linkId) {
    if (polling.has(linkId)) return;
    polling.add(linkId);
    try {
      for (let i = 0; i < 90; i++) {
        await new Promise((r) => setTimeout(r, 2000));
        const list = await api('GET', '/api/archives?link=' + encodeURIComponent(linkId));
        S.archives[linkId] = list;
        if (!list.some((a) => a.status === 'pending')) {
          const a = list[0];
          if (a && a.status === 'ok') toast(`Archiviert: ${a.title || 'Seite'} (${fmtSize(a.size)})`);
          else if (a) toast('Archivierung fehlgeschlagen: ' + a.error, true);
          renderBoard();
          break;
        }
      }
    } catch { /* still */ } finally { polling.delete(linkId); }
  }

  // Icons für neu gespeicherte Links (z. B. aus der Erweiterung) automatisch ergänzen
  const autoIconBusy = new Set();
  async function processAutoIcons(b) {
    if (!b.canEdit) return;
    const todo = [];
    b.groups.forEach((g) => g.links.forEach((l) => { if (l.autoIcon && !l.icon && !autoIconBusy.has(l.id)) todo.push(l.id); }));
    for (const id of todo) {
      autoIconBusy.add(id);
      const find = () => { for (const bb of S.boards) for (const gg of bb.groups) for (const ll of gg.links) if (ll.id === id) return [bb, ll]; return [null, null]; };
      let [, l] = find();
      if (!l) continue;
      let r = await libraryIconFor(l.url, l.title);
      if (!r && l.iconHint) { try { const p = await processImage(proxied(l.iconHint)); if (p.natural >= 16) r = p; } catch { /* weiter */ } }
      if (!r) { const x = await autoIconFor(l.url, l.title); if (x && x.dataUrl) r = x; }
      let icon = '';
      try { if (r) icon = await uploadIcon(r.dataUrl); } catch { /* ohne Icon */ }
      const [bb, cur] = find();
      if (!cur) continue;
      cur.autoIcon = false;
      if (icon) { cur.icon = icon; cur.tint = r.tint; }
      saveBoard(bb);
      if (bb.id === S.cur && !S.edit) renderBoard();
    }
  }

  function deleteLink(b, g, l) {
    const idx = g.links.findIndex((x) => x.id === l.id);
    if (idx < 0) return;
    g.links.splice(idx, 1);
    saveBoard(b); renderRail(); renderBoard();
    toastUndo(`„${l.title}“ gelöscht`, () => {
      const cb = S.boards.find((x) => x.id === b.id);
      const cg = cb && cb.groups.find((x) => x.id === g.id);
      if (!cg) { toast('Wiederherstellen nicht möglich – Gruppe fehlt.', true); return; }
      if (!cg.links.some((x) => x.id === l.id)) cg.links.splice(Math.min(idx, cg.links.length), 0, l);
      saveBoard(cb); renderRail(); renderBoard();
    });
  }

  function renameLink(b, l) {
    const inp = h('input', { type: 'text', value: l.title, maxlength: 120 });
    const save = () => {
      const v = inp.value.trim();
      m.close();
      if (!v || v === l.title) return;
      l.title = v;
      saveBoard(b); renderBoard();
    };
    const m = openModal({
      title: 'Umbenennen',
      body: h('form', { onsubmit: (e) => { e.preventDefault(); save(); } }, field('Name', inp)),
      foot: [h('button', { class: 'btn', onclick: () => m.close() }, 'Abbrechen'), h('button', { class: 'btn primary', onclick: save }, 'Speichern')],
    });
    setTimeout(() => inp.select(), 40);
  }

  /** Gruppe auf eine andere Seite/Unterseite verschieben – Alternative zum Ziehen (z. B. am Handy). */
  function moveGroupDlg(b, g) {
    const targets = navOrder(true).filter((x) => x.canEdit && x.id !== b.id);
    if (!targets.length) return;
    const sel = h('select', null, targets.map((x) => h('option', { value: x.id }, `${boardLabel(x)}${x.kind === 'inbox' ? ' (Eingang)' : ''}`)));
    const go = () => {
      const t = targets.find((x) => x.id === sel.value);
      m.close();
      if (t) moveGroupAcross({ type: 'group', boardId: b.id, groupId: g.id }, t);
    };
    sel.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); go(); } });
    const m = openModal({
      title: `Gruppe „${g.title || 'Ohne Titel'}“ verschieben`,
      body: [field('Auf Seite', sel, 'Die Gruppe wird mit allen Links ans Ende der Seite verschoben.')],
      foot: [h('button', { class: 'btn', onclick: () => m.close() }, 'Abbrechen'), h('button', { class: 'btn primary', onclick: go }, ic('move'), 'Verschieben')],
    });
    sel.focus();
  }

  function moveLinkDlg(b, g, l) {
    const targets = S.boards.filter((x) => x.canEdit);
    const label = (x) => `${boardLabel(x)}${x.kind === 'inbox' ? ' (Eingang)' : ''}`;
    const others = (x) => x.groups.filter((xg) => xg.id !== g.id);
    const boardSel = h('select', null, targets.map((x) => h('option', { value: x.id }, label(x))));
    const groupSel = h('select');
    const btn = h('button', { class: 'btn primary', onclick: () => go() }, ic('move'), 'Verschieben');
    const fillGroups = () => {
      const x = targets.find((t) => t.id === boardSel.value);
      clear(groupSel);
      x.groups.forEach((xg) => groupSel.append(h('option', { value: xg.id, disabled: xg.id === g.id }, (xg.title || 'Ohne Titel') + (xg.id === g.id ? ' – aktuell' : ''))));
      if (!x.groups.length) groupSel.append(h('option', { value: '' }, '➕ Neue Gruppe „Links“'));
      const first = [...groupSel.options].find((o) => !o.disabled);
      if (first) groupSel.value = first.value;
      btn.disabled = !first;
    };
    // Vorauswahl: andere Gruppe auf derselben Seite, sonst die nächste Seite
    boardSel.value = others(b).length ? b.id : ((targets.find((x) => x.id !== b.id) || b).id);
    boardSel.addEventListener('change', fillGroups);
    for (const el of [boardSel, groupSel]) el.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); go(); } });
    fillGroups();
    const go = async () => {
      if (btn.disabled) return;
      const toBoard = boardSel.value;
      const toGroup = groupSel.value;
      m.close();
      await flushNow(b.id);
      try {
        const r = await api('POST', '/api/move-link', { fromBoard: b.id, toBoard, linkId: l.id, toGroup: toGroup || undefined });
        replaceBoard(r.from); replaceBoard(r.to);
        renderRail(); renderBoard();
        const tg = r.to.groups.find((x) => x.links.some((y) => y.id === l.id));
        toast(`Nach „${r.to.name}“${tg ? ' › ' + (tg.title || 'Ohne Titel') : ''} verschoben`);
      } catch (err) { toast(err.message, true); }
    };
    const m = openModal({
      title: `„${l.title}“ verschieben`,
      body: h('form', { onsubmit: (ev) => { ev.preventDefault(); go(); } }, field('Seite', boardSel), field('Gruppe', groupSel)),
      foot: [h('button', { class: 'btn', onclick: () => m.close() }, 'Abbrechen'), btn],
    });
  }

  function renderTile(b, g, l, pos = 0, total = 1) {
    const mode = effMode(l);
    const a = h('a', {
      class: 'tile', href: l.url, dataset: { id: l.id }, title: l.desc ? `${l.title}\n${l.desc}\n${l.url}` : `${l.title}\n${l.url}`,
      rel: 'noopener noreferrer', target: mode === 'tab' ? '_blank' : null, draggable: b.canEdit && (S.edit || settings().dragLinks !== false) ? 'true' : 'false',
    });
    if (l.tint) a.style.setProperty('--tint', l.tint);
    const checkable = l.check !== false && /^https?:\/\//i.test(l.checkUrl || l.url) && settings().showStatus;
    const dot = checkable ? h('span', { class: 'st' + (g.layout === 'compact' ? ' corner' : ''), dataset: { lid: l.id } }) : null;
    const arch = latestArchive(l.id);
    const archEl = g.layout === 'compact' ? null
      : pendingArchive(l.id) ? h('span', { class: 'ar pending', title: 'Archivierung läuft …' }, ic('archive'))
        : arch ? h('span', { class: 'ar', title: `Archivkopie vom ${fmtDate(arch.at)} ansehen`, onclick: (e) => { e.preventDefault(); e.stopPropagation(); showArchive(l); } }, ic('archive')) : null;
    const tags = (l.tags || []).length && g.layout === 'list'
      ? h('div', { class: 'tags' }, l.tags.map((t) => h('span', { class: 'tagchip', onclick: (e) => { e.preventDefault(); e.stopPropagation(); els.search.value = '#' + t; els.search.dispatchEvent(new Event('input')); els.search.focus(); } }, '#' + t)))
      : null;
    a.append(iconNode(l), h('div', { class: 'txt' },
      h('div', { class: 't' }, h('span', { class: 'tt' }, l.title), g.layout === 'compact' ? null : dot, archEl),
      h('div', { class: 'd' }, l.desc || l.url.replace(/^[a-z]+:\/\//i, '')), tags));
    if (dot && g.layout === 'compact') a.append(dot);
    if (S.edit && b.canEdit) {
      const canMove = (!g.sort || g.sort === 'manual') && total > 1;
      const vertical = g.layout === 'list' || g.layout === 'rows';
      const mv = (delta) => (e) => {
        e.preventDefault(); e.stopPropagation();
        const i = g.links.indexOf(l), j = i + delta;
        if (j < 0 || j >= g.links.length) return;
        [g.links[i], g.links[j]] = [g.links[j], g.links[i]];
        saveBoard(b); renderBoard();
        const again = $(`.tile[data-id="${l.id}"]`);
        if (again) again.classList.add('moved');
      };
      a.append(h('span', { class: 'mv' + (vertical ? ' v' : '') },
        canMove && pos > 0 ? h('span', { role: 'button', title: vertical ? 'Nach oben' : 'Nach links', onclick: mv(-1) }, ic(vertical ? 'up' : 'left')) : null,
        canMove && pos < total - 1 ? h('span', { role: 'button', title: vertical ? 'Nach unten' : 'Nach rechts', onclick: mv(1) }, ic(vertical ? 'down' : 'right')) : null,
        h('span', { role: 'button', class: 'del', title: 'Löschen', onclick: (e) => { e.preventDefault(); e.stopPropagation(); deleteLink(b, g, l); } }, ic('trash'))));
    }
    if (mode !== 'tab' && !S.edit) a.append(h('span', { class: 'mode', title: MODE_LABEL[mode] }, ic(MODE_ICON[mode])));
    a.addEventListener('click', (e) => {
      if (S.edit) { e.preventDefault(); if (!e.target.closest('.mv')) editLink(b, g, l); return; }
      if (COMPANION) { e.preventDefault(); openLink(l); return; } // Begleit-App: immer im Browser des Systems
      if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return; // Browser-Standard (Hintergrund-Tab etc.)
      if (mode === 'popup' || mode === 'overlay') { e.preventDefault(); openLink(l, mode); }
    });
    a.addEventListener('contextmenu', (e) => {
      if (e.shiftKey) return; // Shift+Rechtsklick = Browser-Menü
      e.preventDefault();
      const items = [
        { icon: 'tab', label: 'In neuem Tab öffnen', run: () => openLink(l, 'tab') },
        { icon: 'same', label: 'Im gleichen Tab öffnen', run: () => openLink(l, 'same') },
        { icon: 'popup', label: 'Als Popup-Fenster öffnen', run: () => openLink(l, 'popup') },
        { icon: 'overlay', label: 'Im Overlay öffnen', run: () => openLink(l, 'overlay') },
        '-',
        { icon: 'copy', label: 'Adresse kopieren', run: () => navigator.clipboard.writeText(l.url).then(() => toast('Kopiert'), () => toast('Kopieren nicht möglich', true)) },
      ];
      if (arch) items.push({ icon: 'archive', label: `Archivkopie ansehen (${fmtDate(arch.at)})`, run: () => showArchive(l) });
      if (/^https?:/i.test(l.url)) items.push({ icon: 'archive', label: arch ? 'Erneut archivieren' : 'Jetzt archivieren', run: () => archiveNow(b, l) });
      if (b.canEdit) {
        items.push('-',
          { icon: 'edit', label: 'Bearbeiten', run: () => editLink(b, g, l) },
          { icon: 'rename', label: 'Umbenennen', run: () => renameLink(b, l) },
          { icon: 'move', label: 'Verschieben …', run: () => moveLinkDlg(b, g, l) },
          { icon: 'trash', label: 'Löschen', danger: true, run: () => deleteLink(b, g, l) });
      }
      items.push('-', { note: 'Hintergrund-Tab: Strg+Klick oder Mittelklick · Browser-Menü: Shift+Rechtsklick' });
      showCtx(e.clientX, e.clientY, items);
    });
    if (b.canEdit) {
      a.addEventListener('dragstart', (e) => {
        closeCtx();
        drag = { type: 'link', boardId: b.id, groupId: g.id, linkId: l.id };
        a.classList.add('dragging');
        document.body.classList.add('dragging-link');
        e.dataTransfer.effectAllowed = 'copyMove';
        e.dataTransfer.setData('text/uri-list', l.url); // auch in andere Programme/Tabs ziehbar
        e.dataTransfer.setData('text/plain', l.url);
      });
      a.addEventListener('dragend', endDrag);
      a.addEventListener('dragover', (e) => {
        if (!drag || drag.type !== 'link' || drag.linkId === l.id) return;
        if (g.sort && g.sort !== 'manual') return; // sortierte Gruppe: nur Gruppe als Ziel
        e.preventDefault();
        const r = a.getBoundingClientRect();
        const vertical = g.layout === 'list' || g.layout === 'rows';
        const after = vertical ? e.clientY > r.top + r.height / 2 : e.clientX > r.left + r.width / 2;
        $$('.tile.drop-before,.tile.drop-after').forEach((x) => { if (x !== a) x.classList.remove('drop-before', 'drop-after'); });
        a.classList.toggle('drop-after', after);
        a.classList.toggle('drop-before', !after);
      });
      a.addEventListener('dragleave', () => a.classList.remove('drop-before', 'drop-after'));
    }
    return a;
  }

  // ---------------------------------------------------------------- Erreichbarkeit
  function applyReach() {
    $$('.st[data-lid]').forEach((dot) => {
      const r = S.reach[dot.dataset.lid];
      dot.classList.remove('up', 'warn', 'down');
      if (!r) { dot.title = 'Wird geprüft …'; return; }
      dot.classList.add(r.state);
      dot.title = r.state === 'up' ? `Erreichbar · HTTP ${r.code} · ${r.ms} ms`
        : r.state === 'warn' ? `Antwortet mit Serverfehler (HTTP ${r.code})`
          : `Nicht erreichbar (${r.error || 'Fehler'})`;
    });
  }
  let reachBusy = false;
  async function refreshReach() {
    const b = curBoard();
    if (!b || !S.user || !settings().showStatus || reachBusy || document.hidden) return;
    if (!$('.st[data-lid]')) return;
    reachBusy = true;
    try {
      Object.assign(S.reach, await api('GET', '/api/reach?board=' + encodeURIComponent(b.id)));
      applyReach();
    } catch { /* still */ } finally { reachBusy = false; }
  }
  setInterval(refreshReach, 60000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) refreshReach(); });

  // ---------------------------------------------------------------- Suche
  function setupSearch() {
    let sel = 0, items = [];
    const input = els.search, box = els.results;
    const render = () => {
      const q = input.value.trim().toLowerCase();
      clear(box);
      if (!q) { box.hidden = true; return; }
      items = [];
      for (const b of S.boards) for (const g of b.groups) for (const l of g.links) {
        const hay = `${l.title} ${l.url} ${l.desc} ${g.title} ${(l.tags || []).map((t) => '#' + t).join(' ')}`.toLowerCase();
        if (q.split(/\s+/).every((w) => hay.includes(w))) {
          const score = (l.title.toLowerCase().startsWith(q) ? 3 : 0) + (l.title.toLowerCase().includes(q) ? 2 : 0) + (b.id === S.cur ? 1 : 0);
          items.push({ l, b, g, score });
        }
      }
      items.sort((x, y) => y.score - x.score);
      items = items.slice(0, 12);
      items.push({ web: true });
      sel = Math.min(sel, items.length - 1);
      items.forEach((it, i) => {
        if (it.web) {
          box.append(h('div', { class: 'result' + (i === sel ? ' sel' : ''), onmousedown: (e) => { e.preventDefault(); go(i); } },
            h('div', { class: 'ri', style: { display: 'grid', placeItems: 'center', color: 'var(--ink-3)' } }, ic('search')),
            h('div', { class: 'rt' }, h('div', null, `Im Web suchen: „${input.value.trim()}“`), h('small', null, new URL(settings().searchEngine.replace('%s', 'x')).hostname))));
          return;
        }
        const node = iconNode(it.l);
        node.classList.add('ri');
        node.style.width = node.style.height = '28px';
        node.style.borderRadius = '8px';
        const row = h('div', { class: 'result' + (i === sel ? ' sel' : ''), onmousedown: (e) => { e.preventDefault(); go(i, e.ctrlKey || e.metaKey || e.button === 1); } },
          node, h('div', { class: 'rt' }, h('div', null, it.l.title), h('small', null, `${it.b.name} › ${it.g.title || '—'} · ${it.l.url.replace(/^[a-z]+:\/\//i, '')}`)));
        if (it.l.tint) row.style.setProperty('--tint', it.l.tint);
        box.append(row);
      });
      box.hidden = false;
    };
    const go = (i, forceTab) => {
      const it = items[i];
      if (!it) return;
      if (it.web) window.open(settings().searchEngine.replace('%s', encodeURIComponent(input.value.trim())), '_blank', 'noopener,noreferrer');
      else openLink(it.l, forceTab ? 'tab' : undefined);
      input.value = ''; render(); input.blur();
    };
    input.addEventListener('input', () => { sel = 0; render(); });
    input.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown') { e.preventDefault(); sel = Math.min(sel + 1, items.length - 1); render(); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); sel = Math.max(sel - 1, 0); render(); }
      else if (e.key === 'Enter') { e.preventDefault(); go(sel, e.ctrlKey || e.metaKey); }
      else if (e.key === 'Escape') { if (input.value) e.stopPropagation(); input.value = ''; render(); input.blur(); }
    });
    input.addEventListener('blur', () => setTimeout(() => { box.hidden = true; }, 120));
    input.addEventListener('focus', render);
  }

  // Begleit-App: beim Einblenden des Popouts direkt tippen können
  window.ldCompanionShown = () => { if (els.search) { els.search.focus(); els.search.select(); } };

  // ---------------------------------------------------------------- Tastatur
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (ctxEl) { closeCtx(); return; }
      if (stack.length) { stack[stack.length - 1].close(); return; }
      if (S.edit) { S.edit = false; renderBoard(); return; }
      if (COMPANION) toHost({ type: 'hide' }); // Popout der Begleit-App schließen
      return;
    }
    if (!S.user || !els.search || stack.length) return;
    const t = e.target;
    if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === '/') { e.preventDefault(); els.search.focus(); }
    else if (e.key === 'e' || e.key === 'E') { e.preventDefault(); toggleEdit(); }
    else if (/^[1-9]$/.test(e.key)) {
      const b = orderedBoards()[parseInt(e.key, 10) - 1];
      if (b) selectBoard(b.id);
    } else if (e.key.length === 1 && /\S/.test(e.key) && !S.edit) {
      // Tippen startet die Suche
      els.search.focus();
    }
  });

  // ================================================================ Editoren
  const GROUP_COLORS = ['', '#e0a43a', '#e86a5a', '#d667a5', '#9a7cf0', '#5b8def', '#3db5c9', '#4cbf86', '#9bbf45', '#8a8f98'];
  const EMOJIS = [
    '🏠', '⭐', '📌', '📥', '🗂️', '📁', '📚', '📝', '📅', '📊', '📈', '💼', '🏢', '🧾', '💶', '🛒', '🛍️', '📦',
    '🖥️', '💻', '⌨️', '🖱️', '🖨️', '📱', '📡', '🛰️', '🌐', '🔗', '☁️', '🗄️', '💾', '🧮', '🔌', '🔋', '⚙️', '🔧',
    '🛠️', '🧰', '🔩', '🛡️', '🔒', '🔑', '🚨', '🧪', '🔬', '🤖', '🧠', '💡', '🎮', '🕹️', '👾', '🎲', '♟️', '🏆',
    '🎬', '📺', '🎥', '📷', '🎵', '🎧', '🎙️', '📻', '📰', '📖', '✈️', '🚗', '🚲', '🗺️', '🏖️', '⛰️', '🍳', '☕',
    '🍕', '🏋️', '⚽', '❤️', '👪', '🐶', '🌱', '🌙', '☀️', '🔥', '💬', '✉️', '📞', '🎓', '🏥', '🏦',
  ];

  function editBoardMeta(b, preset = {}) {
    const isNew = !b;
    const data = isNew ? { name: '', emoji: '', icon: '', visibility: 'private', columns: 0, parent: preset.parent || '' }
      : { name: b.name, emoji: b.emoji, icon: b.icon || '', visibility: b.visibility, columns: b.columns || 0, parent: (parentOf(b) && b.parent) || '' };
    const name = h('input', { type: 'text', value: data.name, placeholder: 'z. B. Server, Medien, Arbeit', maxlength: 60, autofocus: true });
    const iconPick = iconPicker(data);
    const cols = h('select', null, [['0', 'Automatisch'], ['1', '1'], ['2', '2'], ['3', '3'], ['4', '4'], ['5', '5'], ['6', '6']].map(([v, t]) => h('option', { value: v, selected: String(data.columns) === v }, t)));
    let vis = data.visibility;
    const canManage = isNew || b.canManage;
    // Unterseite von … (eine Ebene: Hauptseiten ohne eigene Oberseite; Seiten mit Unterseiten bleiben Hauptseiten)
    let parentSel = null;
    let parentField = null;
    if (canManage && !(b && b.kind === 'inbox')) {
      const hasKids = b && childBoards(b).length > 0;
      parentSel = h('select', { disabled: hasKids },
        h('option', { value: '' }, '– keine (Hauptseite) –'),
        topBoards().filter((x) => x.kind !== 'inbox' && (!b || x.id !== b.id)).map((x) => h('option', { value: x.id, selected: data.parent === x.id }, `${x.emoji && !x.icon ? x.emoji + ' ' : ''}${x.name}${x.own ? '' : ` (von ${x.ownerName})`}`)));
      parentField = field('Unterseite von', parentSel, hasKids ? 'Diese Seite hat selbst Unterseiten und bleibt deshalb eine Hauptseite.' : 'Unterseiten erscheinen in der Leiste eingerückt unter ihrer Hauptseite.');
    }
    const body = h('div', null,
      field('Name', name),
      field('Symbol', iconPick.el, 'Erscheint in der Seitenleiste und über der Seite. Ohne Symbol wird der Anfangsbuchstabe gezeigt.'),
      field('Spalten', cols, 'Automatisch passt sich der Fensterbreite an.'),
      parentField,
      canManage ? field('Sichtbarkeit', seg([['private', 'Privat'], ['shared', 'Geteilt · lesen'], ['shared-edit', 'Geteilt · bearbeiten']], vis, (v) => { vis = v; }),
        'Geteilte Seiten sehen alle Benutzer. „bearbeiten“ erlaubt allen, Links zu ändern.') : null);
    const m = openModal({
      title: isNew ? 'Neue Seite' : 'Seite bearbeiten', body,
      foot: [
        !isNew && b.canManage ? h('button', {
          class: 'btn danger left', onclick: async () => {
            if (!(await confirmDlg(`Seite „${b.name}“ mit allen Links löschen?`, { ok: 'Löschen', danger: true }))) return;
            try {
              await api('DELETE', '/api/boards/' + b.id);
              S.boards = S.boards.filter((x) => x.id !== b.id);
              S.boards.forEach((x) => { if (x.parent === b.id) x.parent = ''; });
              m.close();
              S.edit = false;
              S.cur = S.boards[0] ? S.boards[0].id : null;
              renderRail(); renderBoard();
            } catch (e) { toast(e.message, true); }
          },
        }, ic('trash'), 'Löschen') : null,
        h('button', { class: 'btn', onclick: () => m.close() }, 'Abbrechen'),
        h('button', {
          class: 'btn primary', onclick: async () => {
            try { await iconPick.commit(); } catch (e) { toast('Symbol konnte nicht gespeichert werden: ' + e.message, true); }
            const patch = { name: name.value.trim() || 'Neue Seite', emoji: data.emoji || '', icon: data.icon || '', columns: parseInt(cols.value, 10) };
            if (canManage) patch.visibility = vis;
            if (parentSel && !parentSel.disabled) patch.parent = parentSel.value;
            try {
              if (isNew) {
                const nb = await api('POST', '/api/boards', patch);
                S.boards.push(nb);
                settings().boardOrder = S.boards.map((x) => x.id);
                m.close();
                S.edit = true;
                selectBoard(nb.id);
              } else {
                Object.assign(b, patch);
                await flushBoard(b.id);
                m.close(); renderRail(); renderBoard();
              }
            } catch (e) { toast(e.message, true); }
          },
        }, isNew ? 'Anlegen' : 'Speichern'),
      ],
    });
    name.addEventListener('keydown', (e) => { if (e.key === 'Enter') m.el.querySelector('.btn.primary').click(); });
  }

  function editGroup(b, g) {
    const isNew = !g;
    const d = isNew ? { title: '', color: '', width: 0, layout: 'tiles', sort: 'manual' } : { sort: 'manual', ...g };
    const title = h('input', { type: 'text', value: d.title, maxlength: 80, placeholder: 'z. B. Infrastruktur', autofocus: true });
    const desc = h('input', { type: 'text', value: d.desc || '', maxlength: 200, placeholder: 'optional, z. B. Router, Switches und Monitoring' });
    const sw = h('div', { class: 'swatches' });
    const drawSw = () => {
      clear(sw);
      GROUP_COLORS.forEach((c) => sw.append(h('button', { type: 'button', class: 'swatch' + (c ? '' : ' none') + (d.color === c ? ' on' : ''), style: c ? { background: c } : null, title: c || 'Keine', onclick: () => { d.color = c; drawSw(); } })));
      const custom = h('input', { type: 'color', value: d.color || '#888888', title: 'Eigene Farbe', oninput: () => { d.color = custom.value; } });
      sw.append(custom);
    };
    drawSw();
    const iconPick = iconPicker(d);
    const body = h('div', null,
      field('Titel', title),
      field('Beschreibung', desc, 'Erscheint unter dem Titel (abschaltbar unter Einstellungen → Darstellung).'),
      field('Farbe', sw),
      field('Icon', iconPick.el, 'Erscheint vor dem Gruppentitel. Der Farbpunkt erscheint nur, wenn eine Farbe gewählt ist.'),
      field('Breite (Spalten)', seg([[0, 'Automatisch'], [1, '1'], [2, '2'], [3, '3'], [4, '4'], [5, '5'], [6, '6']], d.width || 0, (v) => { d.width = v; }),
        '„Automatisch“ passt die Breite an den längsten Linknamen bzw. die Anzahl Kacheln an. Feste Breite auch direkt im Bearbeiten-Modus: rechten Rand ziehen (Doppelklick = automatisch).'),
      field('Links pro Zeile', seg([[0, 'Automatisch'], [1, '1'], [2, '2'], [3, '3'], [4, '4']], d.perRow || 0, (v) => { d.perRow = v; }),
        'Weniger Links pro Zeile = mehr Platz für lange Namen. „1“ zeigt bei Listen den vollen Titel über die ganze Gruppenbreite.'),
      field('Darstellung', seg([['tiles', 'Kacheln'], ['rows', 'Liste kompakt'], ['list', 'Liste mit Beschreibung'], ['compact', 'Nur Icons']], d.layout, (v) => { d.layout = v; })),
      field('Sortierung', h('div', { class: 'row' },
        seg([['manual', 'Manuell'], ['az', 'A → Z'], ['za', 'Z → A'], ['new', 'Neueste zuerst']], d.sort, (v) => { d.sort = v; }),
        !isNew && g.links.length > 1 ? h('button', {
          type: 'button', class: 'btn small', onclick: () => {
            g.links.sort((a, b) => collator.compare(a.title, b.title));
            saveBoard(b); renderBoard(); toast('Einmalig alphabetisch angeordnet – danach frei verschiebbar');
          },
        }, ic('sort'), 'Jetzt einmalig A–Z anordnen') : null),
      'A → Z / Z → A sortiert automatisch, auch neue Links. „Manuell“ = eigene Reihenfolge per Drag & Drop oder Pfeiltasten.'));
    const m = openModal({
      title: isNew ? 'Neue Gruppe' : 'Gruppe bearbeiten', body,
      foot: [
        !isNew ? h('button', {
          class: 'btn danger left', onclick: async () => {
            if (g.links.length && !(await confirmDlg(`Gruppe „${g.title || 'Ohne Titel'}“ mit ${g.links.length} Links löschen?`, { ok: 'Löschen', danger: true }))) return;
            b.groups = b.groups.filter((x) => x !== g);
            saveBoard(b); m.close(); renderBoard();
          },
        }, ic('trash'), 'Löschen') : null,
        !isNew && S.boards.some((x) => x.canEdit && x.id !== b.id) ? h('button', { class: 'btn', title: 'Gruppe samt Links auf eine andere Seite verschieben', onclick: () => { m.close(); moveGroupDlg(b, g); } }, ic('move'), 'Verschieben …') : null,
        h('button', { class: 'btn', onclick: () => m.close() }, 'Abbrechen'),
        h('button', {
          class: 'btn primary', onclick: async (ev) => {
            ev.currentTarget.disabled = true;
            try { await iconPick.commit(); } catch (e) { toast('Icon konnte nicht gespeichert werden: ' + e.message, true); }
            const vals = { title: title.value.trim(), desc: desc.value.trim(), color: d.color, icon: d.icon || '', emoji: d.emoji || '', width: d.width, layout: d.layout, sort: d.sort, perRow: d.perRow || 0 };
            if (isNew) b.groups.push({ id: uid(), collapsed: false, links: [], ...vals });
            else Object.assign(g, vals);
            saveBoard(b); m.close(); renderBoard();
          },
        }, isNew ? 'Anlegen' : 'Speichern'),
      ],
    });
    title.addEventListener('keydown', (e) => { if (e.key === 'Enter') m.el.querySelector('.btn.primary').click(); });
  }

  /** Raster der eigenen (hochgeladenen/eingefügten) Icons. onPick(id), isOn() → aktuell gewählte id */
  function ownIconGrid(onPick, isOn) {
    const out = h('div', null, h('p', { class: 'hint' }, 'Lade …'));
    (async () => {
      let list = [];
      try { list = (await api('GET', '/api/me/icons')).icons; } catch (e) { clear(out).append(h('p', { class: 'err' }, e.message)); return; }
      const draw = () => {
        clear(out);
        if (!list.length) { out.append(h('p', { class: 'hint' }, 'Noch keine eigenen Icons. Bilder aus „Datei / URL“ oder per Strg+V landen automatisch hier.')); return; }
        const grid = h('div', { class: 'icon-grid own' });
        list.forEach((id) => {
          const b = h('button', { type: 'button', class: 'icon-cand' + (isOn() === id ? ' on' : ''), title: 'Verwenden', onclick: () => { onPick(id); draw(); } },
            h('img', { src: `/icons/${id}.png`, alt: '' }),
            h('span', { class: 'own-del', title: 'Aus „Eigene“ entfernen', onclick: async (e) => {
              e.stopPropagation();
              try { await api('DELETE', '/api/me/icons/' + id); list = list.filter((x) => x !== id); draw(); } catch (ex) { toast(ex.message, true); }
            } }, '×'));
          grid.append(b);
        });
        out.append(grid, h('p', { class: 'hint' }, 'Bilder aus „Datei / URL“ oder per Strg+V landen automatisch hier. × entfernt nur den Eintrag in dieser Liste.'));
      };
      draw();
    })();
    return out;
  }

  /** Icon-Auswahl für Seiten und Gruppen: Emoji, Icon-Bibliothek, Datei/Bild-URL oder Einfügen (Strg+V). Schreibt d.icon / d.emoji. */
  function iconPicker(d) {
    let pending = null; // data-URL eines neu gewählten Bildes
    let pendingOwn = false; // aus Datei/Zwischenablage → unter „Eigene“ merken
    let ownId = null; // aus „Eigene“ gewählt
    let mode = d.icon ? 'lib' : d.emoji ? 'emoji' : 'none';
    const preview = h('span', { class: 'gicon-preview' });
    const drawPreview = () => {
      clear(preview);
      if (mode === 'none') preview.append(h('span', { class: 'hint' }, 'kein Icon'));
      else if (mode === 'emoji') preview.append(d.emoji ? h('span', { class: 'gemoji' }, d.emoji) : h('span', { class: 'hint' }, '–'));
      else if (mode === 'own' && ownId) preview.append(h('img', { class: 'gicon', src: `/icons/${ownId}.png`, alt: '' }));
      else if (pending || d.icon) preview.append(h('img', { class: 'gicon', src: pending || `/icons/${d.icon}.png`, alt: '' }));
      else preview.append(h('span', { class: 'hint' }, 'noch nichts gewählt'));
    };
    const choose = async (src, own = false) => {
      try { pending = (await processImage(src, 64)).dataUrl; pendingOwn = own; drawPreview(); } catch (e) { toast(e.message, true); }
    };
    const body = h('div', { class: 'gicon-body' });
    const draw = () => {
      clear(body);
      if (mode === 'emoji') {
        const inp = h('input', { type: 'text', maxlength: 8, value: d.emoji || '', placeholder: 'z. B. 🎮', style: { width: '110px', textAlign: 'center', fontSize: '18px' } });
        inp.addEventListener('input', () => { d.emoji = inp.value.trim(); drawPreview(); });
        const grid = h('div', { class: 'emoji-grid' }, EMOJIS.map((em) => h('button', { type: 'button', onclick: () => { d.emoji = em; inp.value = em; drawPreview(); } }, em)));
        body.append(h('div', { class: 'row' }, inp, h('span', { class: 'hint' }, 'Auswählen oder eigenes Emoji eintippen (Windows: Win + .)')), grid);
      } else if (mode === 'lib') {
        let source = 'dashboard';
        const q = h('input', { type: 'search', placeholder: 'Suchen, z. B. diablo, steam, proxmox …' });
        const out = h('div');
        const run = debounce(async () => {
          const term = q.value.trim();
          clear(out);
          if (!term) return;
          try {
            const r = await api('GET', `/api/iconlib?source=${source}&q=${encodeURIComponent(term)}`);
            if (!r.available) { out.append(h('p', { class: 'err' }, 'Icon-Liste nicht erreichbar.')); return; }
            if (!r.results.length) { out.append(h('p', { class: 'hint' }, 'Nichts gefunden.')); return; }
            const grid = h('div', { class: 'icon-grid' });
            r.results.forEach((c) => {
              const img = h('img', { src: proxied(c.url), alt: '', loading: 'lazy' });
              const b = h('button', { type: 'button', class: 'icon-cand', title: c.name, onclick: () => { $$('.icon-cand', grid).forEach((x) => x.classList.remove('on')); b.classList.add('on'); choose(proxied(c.url)); } }, img, h('small', null, c.name));
              img.addEventListener('error', () => b.classList.add('broken'));
              grid.append(b);
            });
            out.append(grid);
          } catch (e) { out.append(h('p', { class: 'err' }, e.message)); }
        }, 250);
        q.addEventListener('input', run);
        body.append(h('div', { class: 'row', style: { marginBottom: '8px' } },
          seg([['dashboard', 'Dashboard Icons'], ['selfhst', 'selfh.st'], ['simpleicons', 'Simple Icons']], source, (v) => { source = v; run(); }), h('div', { class: 'grow' }, q)), out);
        setTimeout(() => q.focus(), 30);
      } else if (mode === 'own') {
        body.append(ownIconGrid((id) => { ownId = id; drawPreview(); }, () => ownId));
      } else if (mode === 'file') {
        const fi = h('input', { type: 'file', accept: 'image/*,.ico,.svg', hidden: true });
        const iu = h('input', { type: 'text', placeholder: 'oder Bild-URL: https://…/logo.png' });
        fi.addEventListener('change', () => {
          const f = fi.files[0];
          if (!f) return;
          if (f.size > 10 * 1024 * 1024) { toast('Datei ist zu groß (max. 10 MB).', true); return; }
          const u = URL.createObjectURL(f);
          choose(u, true).finally(() => setTimeout(() => URL.revokeObjectURL(u), 1000));
        });
        body.append(h('div', { class: 'row' },
          h('button', { type: 'button', class: 'btn', onclick: () => fi.click() }, ic('image'), 'Datei wählen'), fi,
          h('div', { class: 'grow' }, iu), h('button', { type: 'button', class: 'btn', onclick: () => { if (iu.value.trim()) choose(proxied(iu.value.trim()), true); } }, 'Übernehmen')),
          h('p', { class: 'hint', style: { margin: '6px 0 0' } }, 'Tipp: Ein kopiertes Bild lässt sich jederzeit mit Strg+V einfügen.'));
      }
    };
    // Bild aus der Zwischenablage (Strg+V), solange der Dialog offen ist
    const onPaste = (e) => {
      if (!document.body.contains(picker)) { document.removeEventListener('paste', onPaste); return; }
      const item = Array.from((e.clipboardData && e.clipboardData.items) || []).find((x) => x.type.startsWith('image/'));
      if (!item) return;
      e.preventDefault();
      const u = URL.createObjectURL(item.getAsFile());
      if (mode !== 'file') { mode = 'file'; drawModes(); draw(); }
      choose(u, true).finally(() => setTimeout(() => URL.revokeObjectURL(u), 1000));
    };
    document.addEventListener('paste', onPaste);
    const modesWrap = h('span');
    const drawModes = () => {
      clear(modesWrap).append(seg([['none', 'Keins'], ['emoji', 'Emoji'], ['lib', 'Bibliothek'], ...(settings().iconLib !== false ? [['own', 'Eigene']] : []), ['file', 'Datei / URL']], mode, (v) => { mode = v; draw(); drawPreview(); }));
    };
    drawModes(); draw(); drawPreview();
    const picker = h('div', { class: 'gicon-picker' }, h('div', { class: 'row' }, modesWrap, preview), body);
    return {
      el: picker,
      async commit() {
        if (mode === 'none') { d.icon = ''; d.emoji = ''; return; }
        if (mode === 'emoji') { d.icon = ''; return; }
        d.emoji = '';
        if (mode === 'own' && ownId) { d.icon = ownId; return; }
        if (pending) d.icon = await uploadIcon(pending, pendingOwn);
      },
    };
  }

  // ---------------------------------------------------------------- Link-Editor
  function editLink(b, g, l, prefill) {
    const isNew = !l;
    const d = isNew
      ? { id: uid(), title: '', url: '', desc: '', icon: '', tint: '', plate: 'auto', open: 'default', popupW: 1200, popupH: 800, check: true, checkUrl: '', ...(prefill || {}) }
      : { ...l };
    let pending = null; // { dataUrl, tint }
    let iconTouched = !isNew || false;
    let titleTouched = !isNew && !!d.title;

    const url = h('input', { type: 'text', value: d.url, placeholder: 'https://… oder 192.168.1.10:8006', autofocus: true, spellcheck: 'false' });
    const title = h('input', { type: 'text', value: d.title, maxlength: 120 });
    const desc = h('input', { type: 'text', value: d.desc, maxlength: 300, placeholder: 'optional – sichtbar in der Listenansicht und beim Überfahren' });

    // Ziel-Gruppe (auch auf anderen Seiten)
    const target = h('select');
    S.boards.filter((x) => x.canEdit).forEach((bb) => {
      const og = h('optgroup', { label: bb.name });
      bb.groups.forEach((gg) => og.append(h('option', { value: bb.id + '|' + gg.id, selected: bb.id === b.id && gg.id === g.id }, gg.title || 'Ohne Titel')));
      if (bb.groups.length) target.append(og);
    });

    const popW = h('input', { type: 'number', value: d.popupW, min: 200, max: 4000, style: { width: '100px' } });
    const popH = h('input', { type: 'number', value: d.popupH, min: 200, max: 4000, style: { width: '100px' } });
    const popRow = h('div', { class: 'row', hidden: d.open !== 'popup' && !(d.open === 'default' && settings().openMode === 'popup') }, h('span', { class: 'hint' }, 'Popup-Größe'), popW, '×', popH, h('span', { class: 'hint' }, 'px'));
    const frameHint = h('div', { class: 'hint', hidden: true });
    const checkFrame = async () => {
      const isOv = d.open === 'overlay' || (d.open === 'default' && settings().openMode === 'overlay');
      const u = normUrl(url.value);
      frameHint.hidden = true;
      if (!isOv || !/^https?:/i.test(u)) return;
      try {
        if (!(u in S.frame) || S.frame[u].ok === null) Object.assign(S.frame, await api('GET', '/api/frame-check?url=' + encodeURIComponent(u)));
        const v = S.frame[u];
        if (v && v.ok === false) {
          frameHint.textContent = `⚠ ${v.reason} Beim Klick wird stattdessen ${settings().overlayFallback === 'popup' ? 'ein Popup' : 'ein neuer Tab'} geöffnet (änderbar unter Einstellungen → Verhalten).`;
          frameHint.style.color = 'var(--accent)';
          frameHint.hidden = false;
        }
      } catch { /* egal */ }
    };
    const modeSeg = seg([['default', `Standard (${MODE_LABEL[settings().openMode]})`], ['tab', 'Neuer Tab'], ['same', 'Gleicher Tab'], ['popup', 'Popup'], ['overlay', 'Overlay']], d.open, (v) => {
      d.open = v; popRow.hidden = !(v === 'popup' || (v === 'default' && settings().openMode === 'popup'));
      checkFrame();
    });
    url.addEventListener('change', checkFrame);
    setTimeout(checkFrame, 50);

    // Schlagwörter
    const allTags = new Set();
    S.boards.forEach((bb) => bb.groups.forEach((gg) => gg.links.forEach((ll) => (ll.tags || []).forEach((t) => allTags.add(t)))));
    const tagList = h('datalist', { id: 'ld-tags' }, [...allTags].sort().map((t) => h('option', { value: t })));
    const tagsIn = h('input', { type: 'text', value: (d.tags || []).join(', '), placeholder: 'z. B. lesen, rezept, arbeit – durch Komma getrennt', list: 'ld-tags' });
    const parseTags = () => tagsIn.value.split(/[,;]+/).map((t) => t.trim().replace(/^#/, '').toLowerCase()).filter(Boolean);

    // Archiv
    const doArchive = h('input', { type: 'checkbox', checked: isNew && !!settings().archiveDefault });
    const archList = h('div', { style: { display: 'grid', gap: '6px' } });
    const drawArch = () => {
      clear(archList);
      (isNew ? [] : (S.archives[d.id] || [])).forEach((a) => archList.append(h('div', { class: 'row', style: { gap: '8px' } },
        ic('archive'),
        h('span', { class: 'grow' }, fmtDate(a.at), ' ',
          h('small', { class: 'hint' }, a.status === 'ok' ? `· ${fmtSize(a.size)} · ${a.source === 'browser' ? 'Browser' : 'Server'}${a.failed ? ` · ${a.failed} Ressourcen fehlten` : ''}` : a.status === 'pending' ? '· läuft …' : `· Fehler: ${a.error}`)),
        a.status === 'ok' ? h('button', { type: 'button', class: 'btn small', onclick: () => showArchive({ ...d, url: normUrl(url.value) || d.url }, a) }, 'Ansehen') : null,
        h('button', {
          type: 'button', class: 'btn small ghost danger', title: 'Schnappschuss löschen', onclick: async () => {
            try { await api('DELETE', '/api/archives/' + a.id); S.archives[d.id] = (S.archives[d.id] || []).filter((x) => x.id !== a.id); drawArch(); renderBoard(); } catch (e) { toast(e.message, true); }
          },
        }, ic('trash')))));
    };
    drawArch();
    const archBox = h('div', { style: { display: 'grid', gap: '8px' } },
      h('label', { class: 'check', style: { marginBottom: 0 } }, doArchive, isNew ? 'Seite archivieren – eine Kopie wird auf dem Server gespeichert' : 'Beim Speichern neu archivieren'),
      archList);

    // Vorschau
    const preview = h('div', { class: 'icon-preview' });
    const drawPreview = () => {
      clear(preview);
      const fake = { ...d, title: title.value || 'Titel', _preview: pending ? pending.dataUrl : (d.icon ? `/icons/${d.icon}.png` : '') };
      const t = h('div', { class: 'tile' }, iconNode(fake), h('div', { class: 't' }, fake.title));
      const tint = pending ? pending.tint : d.tint;
      if (tint) t.style.setProperty('--tint', tint);
      preview.append(t,
        seg([['auto', 'Auto'], ['none', 'Ohne'], ['light', 'Hell'], ['dark', 'Dunkel']], d.plate, (v) => { d.plate = v; drawPreview(); }),
        (pending || d.icon) ? h('button', { class: 'btn ghost small', onclick: () => { pending = null; d.icon = ''; d.tint = ''; iconTouched = true; drawPreview(); } }, 'Icon entfernen') : null);
      preview.lastChild && preview.querySelector('.seg') && (preview.querySelector('.seg').title = 'Hintergrund-Plakette');
    };
    async function pick(src, opts = {}) {
      try {
        const p = opts.ready || await processImage(src);
        pending = { dataUrl: p.dataUrl, tint: p.tint, own: !!opts.own, ownId: opts.ownId || null };
        if (p.plate) d.plate = p.plate;
        iconTouched = true;
        drawPreview();
      } catch (e) { toast(e.message, true); }
    }

    // Icon-Quellen
    const tabBody = h('div');
    const tabs = h('div', { class: 'tabs', style: { margin: '0 0 12px', padding: 0 } });
    const sources = {
      site: { label: 'Website', render: renderSiteTab },
      lib: { label: 'Bibliothek', render: renderLibTab },
      url: { label: 'Bild-URL', render: renderUrlTab },
      file: { label: 'Datei', render: renderFileTab },
      letter: { label: 'Buchstabe/Emoji', render: renderLetterTab },
      ...(settings().iconLib !== false ? { own: { label: 'Eigene', render: (el) => el.append(ownIconGrid((id) => pick(`/icons/${id}.png`, { ownId: id }), () => pending && pending.ownId)) } } : {}),
    };
    let curTab = 'site';
    const drawTabs = () => {
      clear(tabs);
      Object.entries(sources).forEach(([k, s]) => tabs.append(h('button', { type: 'button', class: k === curTab ? 'on' : '', onclick: () => { curTab = k; drawTabs(); } }, s.label)));
      clear(tabBody);
      sources[curTab].render(tabBody);
    };

    let siteCache = { url: null, data: null };
    function candGrid(list, labelOf) {
      const grid = h('div', { class: 'icon-grid' });
      list.forEach((c) => {
        const img = h('img', { src: proxied(c.url), alt: '', loading: 'lazy' });
        const btn = h('button', { type: 'button', class: 'icon-cand', title: c.url, onclick: () => { $$('.icon-cand', grid).forEach((x) => x.classList.remove('on')); btn.classList.add('on'); pick(proxied(c.url)); } }, img, h('small', null, labelOf(c)));
        img.addEventListener('error', () => btn.classList.add('broken'));
        img.addEventListener('load', () => { if (img.naturalWidth < 2) btn.classList.add('broken'); });
        grid.append(btn);
      });
      return grid;
    }
    async function renderSiteTab(el) {
      const u = normUrl(url.value);
      if (!/^https?:/i.test(u)) { el.append(h('p', { class: 'hint' }, 'Gib oben eine http(s)-Adresse ein – dann werden hier die Icons der Website angezeigt.')); return; }
      el.append(h('p', { class: 'hint' }, 'Lade Icons …'));
      try {
        if (siteCache.url !== u) siteCache = { url: u, data: await api('GET', '/api/siteinfo?url=' + encodeURIComponent(u)) };
        if (curTab !== 'site') return;
        clear(el);
        if (!siteCache.data.candidates.length) { el.append(h('p', { class: 'hint' }, 'Keine Icons gefunden.')); return; }
        el.append(candGrid(siteCache.data.candidates, (c) => c.label),
          h('div', { class: 'row', style: { marginTop: '8px' } }, h('span', { class: 'hint grow' }, 'Nicht ladbare Kandidaten werden ausgeblendet. Interne Dienste mit eigenem Zertifikat funktionieren auch.'),
            h('button', { class: 'btn small ghost', onclick: () => { siteCache.url = null; drawTabs(); } }, ic('refresh'), 'Neu laden')));
      } catch (e) { clear(el); el.append(h('p', { class: 'err' }, e.message)); }
    }
    function renderLibTab(el) {
      let source = 'dashboard';
      const q = h('input', { type: 'search', placeholder: 'Dienst suchen, z. B. proxmox, plex, nextcloud …', value: (title.value || hostWord(url.value) || '').toLowerCase() });
      const out = h('div');
      const run = debounce(async () => {
        const term = q.value.trim();
        clear(out);
        if (!term) { out.append(h('p', { class: 'hint' }, 'Suchbegriff eingeben.')); return; }
        out.append(h('p', { class: 'hint' }, 'Suche …'));
        try {
          const r = await api('GET', `/api/iconlib?source=${source}&q=${encodeURIComponent(term)}`);
          clear(out);
          if (!r.available) { out.append(h('p', { class: 'err' }, 'Icon-Liste nicht erreichbar (Internetzugang des Servers prüfen).')); return; }
          if (!r.results.length) { out.append(h('p', { class: 'hint' }, 'Nichts gefunden.')); return; }
          out.append(candGrid(r.results, (c) => c.name));
        } catch (e) { clear(out); out.append(h('p', { class: 'err' }, e.message)); }
      }, 250);
      q.addEventListener('input', run);
      el.append(h('div', { class: 'row', style: { marginBottom: '10px' } },
        seg([['dashboard', 'Dashboard Icons'], ['selfhst', 'selfh.st'], ['simpleicons', 'Simple Icons']], source, (v) => { source = v; run(); }), h('div', { class: 'grow' }, q)), out,
        h('p', { class: 'hint' }, 'Kostenlose Sammlungen über das jsDelivr-CDN (dieselben Quellen wie bei Homarr). Beim Anlegen eines Links wird automatisch nach dem Namen gesucht.'));
      run();
    }
    function renderUrlTab(el) {
      const iu = h('input', { type: 'text', placeholder: 'https://…/logo.png (PNG, JPG, SVG, ICO, WebP)' });
      el.append(h('div', { class: 'row' }, h('div', { class: 'grow' }, iu), h('button', { class: 'btn', onclick: () => { if (iu.value.trim()) pick(proxied(iu.value.trim()), { own: true }); } }, 'Übernehmen')),
        h('p', { class: 'hint' }, 'Das Bild wird über den Server geladen, verkleinert und lokal gespeichert – es hängt danach nicht mehr von der Quelle ab.'));
    }
    function renderFileTab(el) {
      const fi = h('input', { type: 'file', accept: 'image/*,.ico,.svg', hidden: true });
      const dz = h('div', { class: 'dropzone', tabindex: '0', onclick: () => fi.click() }, ic('image'), h('div', null, 'Datei hierher ziehen, klicken oder Strg+V zum Einfügen'), h('div', { class: 'hint' }, 'PNG, JPG, SVG, ICO, WebP – wird automatisch auf 192 px verkleinert'));
      const useFile = (file) => {
        if (!file) return;
        if (file.size > 10 * 1024 * 1024) { toast('Datei ist zu groß (max. 10 MB).', true); return; }
        const u = URL.createObjectURL(file);
        pick(u, { own: true }).finally(() => setTimeout(() => URL.revokeObjectURL(u), 1000));
      };
      fi.addEventListener('change', () => useFile(fi.files[0]));
      dz.addEventListener('dragover', (e) => { e.preventDefault(); e.stopPropagation(); dz.classList.add('over'); });
      dz.addEventListener('dragleave', () => dz.classList.remove('over'));
      dz.addEventListener('drop', (e) => { e.preventDefault(); e.stopPropagation(); dz.classList.remove('over'); useFile(e.dataTransfer.files[0]); });
      el.append(dz, fi);
    }
    function renderLetterTab(el) {
      const t = h('input', { type: 'text', maxlength: 4, value: (title.value || 'A').trim().slice(0, 2), style: { width: '90px', textAlign: 'center', fontSize: '18px' } });
      let color = GROUP_COLORS[5];
      const sw = h('div', { class: 'swatches' });
      const draw = () => {
        clear(sw);
        GROUP_COLORS.filter(Boolean).forEach((c) => sw.append(h('button', { type: 'button', class: 'swatch' + (c === color ? ' on' : ''), style: { background: c }, onclick: () => { color = c; draw(); gen(); } })));
      };
      const gen = () => { if (t.value.trim()) pick(null, { ready: letterIcon(t.value.trim(), color) }); };
      t.addEventListener('input', gen);
      draw();
      el.append(h('div', { class: 'row' }, t, sw), h('p', { class: 'hint' }, 'Ein oder zwei Buchstaben auf Farbfläche – oder ein Emoji.'));
    }
    document.addEventListener('paste', onPaste);
    function onPaste(e) {
      const item = Array.from((e.clipboardData && e.clipboardData.items) || []).find((x) => x.type.startsWith('image/'));
      if (!item) return;
      e.preventDefault();
      const u = URL.createObjectURL(item.getAsFile());
      pick(u, { own: true }).finally(() => setTimeout(() => URL.revokeObjectURL(u), 1000));
    }

    // Automatik bei URL-Eingabe
    const onUrl = debounce(async () => {
      const u = normUrl(url.value);
      if (!/^https?:\/\/[^/]+/i.test(u)) return;
      if (curTab === 'site') drawTabs();
      if (iconTouched && titleTouched) return;
      const r = await autoIconFor(u, title.value.trim());
      if (!r) return;
      if (!titleTouched && r.title && !title.value.trim()) { title.value = cleanTitle(r.title); drawPreview(); }
      if (!iconTouched && r.dataUrl) { pending = { dataUrl: r.dataUrl, tint: r.tint }; drawPreview(); }
    }, 600);
    url.addEventListener('input', onUrl);
    title.addEventListener('input', () => { titleTouched = true; drawPreview(); });

    const chk = h('input', { type: 'checkbox', checked: d.check !== false });
    const chkUrl = h('input', { type: 'text', value: d.checkUrl || '', placeholder: 'optional: andere Adresse prüfen, z. B. http://192.168.1.20:8096/health', spellcheck: 'false' });
    const reachRow = h('div', { style: { display: 'grid', gap: '6px' } },
      h('label', { class: 'check', style: { marginBottom: 0 } }, chk, 'Erreichbarkeit prüfen (Punkt hinter dem Namen)'), chkUrl);
    chk.addEventListener('change', () => { chkUrl.disabled = !chk.checked; });
    chkUrl.disabled = !chk.checked;
    const body = h('div', null,
      field('Adresse', url),
      h('div', { class: 'row', style: { alignItems: 'start' } }, h('div', { class: 'grow' }, field('Titel', title)), h('div', { style: { minWidth: '200px' } }, field('Gruppe', target))),
      field('Beschreibung', desc),
      field('Schlagwörter', h('div', null, tagsIn, tagList)),
      field('Öffnen', h('div', { style: { display: 'grid', gap: '8px' } }, modeSeg, popRow, frameHint), 'Strg+Klick oder Mittelklick öffnet immer im Hintergrund-Tab.'),
      field('Archiv', archBox, 'Wie bei archive.org: Text, Bilder und Layout werden eingebettet gespeichert – die Kopie bleibt erhalten, auch wenn die Seite verschwindet.'),
      field('Status', reachRow, 'Der Server prüft die Adresse alle ~60 s: grün = antwortet, gelb = Serverfehler (5xx), rot = nicht erreichbar.'),
      h('label', { class: 'field' }, h('span', null, 'Icon'),
        h('div', { class: 'icon-editor' }, preview, h('div', null, tabs, tabBody))));

    const m = openModal({
      title: isNew ? 'Link hinzufügen' : 'Link bearbeiten', body, wide: true,
      onClose: () => document.removeEventListener('paste', onPaste),
      foot: [
        !isNew ? h('button', {
          class: 'btn danger left', onclick: async () => {
            if (!(await confirmDlg(`Link „${l.title}“ löschen?`, { ok: 'Löschen', danger: true }))) return;
            g.links = g.links.filter((x) => x.id !== l.id);
            saveBoard(b); m.close(); renderBoard();
          },
        }, ic('trash'), 'Löschen') : null,
        h('button', { class: 'btn', onclick: () => m.close() }, 'Abbrechen'),
        h('button', {
          class: 'btn primary', onclick: async (e) => {
            const btn = e.currentTarget;
            const u = normUrl(url.value);
            if (!u) { url.focus(); toast('Bitte eine Adresse eingeben.', true); return; }
            if (/^(javascript|data|vbscript):/i.test(u)) { toast('Diese Adresse ist nicht erlaubt.', true); return; }
            btn.disabled = true;
            try {
              if (pending) { d.icon = pending.ownId || await uploadIcon(pending.dataUrl, pending.own); d.tint = pending.tint; }
              const vals = {
                ...d, url: u, title: title.value.trim() || hostWord(u) || u, desc: desc.value.trim(),
                popupW: parseInt(popW.value, 10) || 1200, popupH: parseInt(popH.value, 10) || 800,
                check: chk.checked, checkUrl: normUrl(chkUrl.value) || '',
                tags: parseTags(), added: d.added || Date.now(),
              };
              delete vals._preview;
              const [tb, tg] = target.value ? target.value.split('|') : [b.id, g.id];
              const destBoard = S.boards.find((x) => x.id === tb) || b;
              const destGroup = destBoard.groups.find((x) => x.id === tg) || g;
              if (isNew) {
                destGroup.links.push(vals);
              } else {
                const idx = g.links.findIndex((x) => x.id === l.id);
                if (destGroup === g) g.links[idx] = vals;
                else { g.links.splice(idx, 1); destGroup.links.push(vals); }
              }
              saveBoard(b);
              if (destBoard !== b) saveBoard(destBoard);
              m.close(); renderBoard();
              setTimeout(refreshReach, 800);
              if (doArchive.checked && /^https?:/i.test(u)) archiveNow(destBoard, vals);
            } catch (ex) { toast(ex.message, true); btn.disabled = false; }
          },
        }, isNew ? 'Hinzufügen' : 'Speichern'),
      ],
    });
    drawPreview();
    drawTabs();
    if (isNew && d.url) onUrl();
  }

  function normUrl(v) {
    let u = String(v || '').trim();
    if (!u) return '';
    if (!/^[a-z][a-z0-9+.-]*:/i.test(u) || /^[\w.-]+:\d+/.test(u) && !/^[a-z][a-z0-9+.-]*:\/\//i.test(u)) {
      u = (/^(localhost|[\d.]+|[\w-]+\.(lan|local|home|internal|fritz\.box))(:\d+)?(\/|$)/i.test(u) ? 'http://' : 'https://') + u;
    }
    return u;
  }
  function hostWord(u) {
    try {
      const host = new URL(normUrl(u)).hostname.replace(/^www\./, '');
      if (/^[\d.]+$/.test(host)) return host;
      const parts = host.split('.');
      return parts.length > 1 ? parts[parts.length - 2] : parts[0];
    } catch { return ''; }
  }
  function cleanTitle(t) {
    const parts = t.split(/\s[|–—·:-]\s/).map((x) => x.trim()).filter(Boolean);
    const best = parts.length > 1 ? parts.reduce((a, c) => (c.length < a.length ? c : a)) : t;
    return best.slice(0, 60);
  }

  async function autoIcons(b) {
    const todo = [];
    b.groups.forEach((g) => g.links.forEach((l) => { if (!l.icon && /^https?:/i.test(l.url)) todo.push(l); }));
    if (!todo.length) { toast('Alle Links haben bereits ein Icon.'); return; }
    if (!(await confirmDlg(`Für ${todo.length} Links ohne Icon automatisch eines suchen? Das kann einen Moment dauern.`, { ok: 'Los geht’s' }))) return;
    let ok = 0, i = 0;
    const worker = async () => {
      while (i < todo.length) {
        const l = todo[i++];
        try {
          const r = await autoIconFor(l.url, l.title);
          if (r && r.dataUrl) { l.icon = await uploadIcon(r.dataUrl); l.tint = r.tint; ok++; renderBoard(); }
        } catch { /* weiter */ }
      }
    };
    toast('Suche Icons …');
    await Promise.all([worker(), worker(), worker(), worker()]);
    saveBoard(b);
    toast(`${ok} von ${todo.length} Icons gefunden`);
  }

  // ================================================================ Einstellungen
  function openSettings(startTab) {
    const tabsDef = [
      ['look', 'Darstellung'], ['behave', 'Verhalten'], ['account', 'Konto'], ['security', 'Sicherheit'], ['ext', 'Erweiterung & Apps'], ['data', 'Daten'],
    ];
    if (S.user.role === 'admin') tabsDef.push(['admin', 'Verwaltung']);
    let cur = startTab || 'look';
    const tabs = h('div', { class: 'tabs' });
    const content = h('div');
    const draw = () => {
      clear(tabs);
      tabsDef.forEach(([k, label]) => tabs.append(h('button', { class: k === cur ? 'on' : '', onclick: () => { cur = k; draw(); } }, label)));
      clear(content);
      ({ look: tabLook, behave: tabBehave, account: tabAccount, security: tabSecurity, ext: tabExt, data: tabData, admin: tabAdmin })[cur](content);
    };
    openModal({ title: 'Einstellungen', body: h('div', null, tabs, content), wide: true });
    draw();
  }

  function tabLook(el) {
    const st = settings();
    const accents = ['#e0a43a', '#e86a5a', '#d667a5', '#9a7cf0', '#5b8def', '#3db5c9', '#4cbf86', '#9bbf45'];
    const sw = h('div', { class: 'swatches' });
    const drawSw = () => {
      clear(sw);
      accents.forEach((c) => sw.append(h('button', { class: 'swatch' + (st.accent === c ? ' on' : ''), style: { background: c }, onclick: () => { setSetting({ accent: c }); applyTheme(); drawSw(); } })));
      const custom = h('input', { type: 'color', value: st.accent, oninput: () => { setSetting({ accent: custom.value }); applyTheme(); } });
      sw.append(custom);
    };
    drawSw();
    const chk = (key, label) => {
      const c = h('input', { type: 'checkbox', checked: !!st[key], onchange: () => { setSetting({ [key]: c.checked }); tickClock(); } });
      return h('label', { class: 'check' }, c, label);
    };
    const sysDark = field('Bei dunklem System', seg([['dark', 'Dunkel'], ['amoled', 'AMOLED (Schwarz)']], st.systemDark || 'dark', (v) => { setSetting({ systemDark: v }); applyTheme(); }),
      'Folgt dem Hell/Dunkel-Modus des Geräts und nutzt im Dunkelmodus diese Variante.');
    const syncSysDark = () => { sysDark.hidden = settings().theme !== 'system'; };
    syncSysDark();
    const spVal = h('span', { class: 'hint' });
    const spRange = h('input', { type: 'range', min: 0, max: 100, step: 1, value: st.searchPos ?? 100, style: { flex: 1 } });
    const setSp = (v) => { spRange.value = v; spVal.textContent = v + ' %'; setSetting({ searchPos: Number(v) }); applySearchPos(); };
    spRange.addEventListener('input', () => setSp(spRange.value));
    spVal.textContent = (st.searchPos ?? 100) + ' %';
    const searchPosField = field('Position des Suchfelds', h('div', { class: 'row' },
      h('button', { type: 'button', class: 'btn small', onclick: () => setSp(0) }, 'Links'),
      h('button', { type: 'button', class: 'btn small', onclick: () => setSp(50) }, 'Mitte'),
      h('button', { type: 'button', class: 'btn small', onclick: () => setSp(100) }, 'Rechts'),
      spRange, spVal), 'Frei verschiebbar zwischen Begrüßung und den Symbolen. Auf dem Handy nimmt das Suchfeld die ganze Breite ein.');
    const ipField = field('Eigene IP-Adresse anzeigen', seg([['off', 'Aus'], ['external', 'Öffentliche IPv4'], ['server', 'Wie vom Server gesehen']], st.showIp || 'off', (v) => { setSetting({ showIp: v }); refreshIp(true); }),
      '„Öffentliche IPv4“ fragt ipify.org nach der WAN-Adresse dieses Geräts (Anfrage direkt vom Browser). „Wie vom Server gesehen“ kommt ohne Drittanbieter aus, zeigt im Heimnetz aber die lokale Adresse und je nach Anschluss eine IPv6.');
    const subOpts = h('div', { class: 'subopts' },
      field('Klick auf eine Seite mit Unterseiten', seg([['menu', 'Nur Menü öffnen'], ['open', 'Hauptseite öffnen']], st.subClick || 'menu', (v) => setSetting({ subClick: v })),
        '„Nur Menü öffnen“: die aktuelle Seite bleibt offen, bis du im Menü wählst. „Hauptseite öffnen“: erst die Hauptseite, ein weiterer Klick zeigt das Menü.'),
      h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: !!st.subIcons, onchange: (e) => setSetting({ subIcons: e.target.checked }) }), 'Symbole der Unterseiten im Menü anzeigen'),
      h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: st.subIndent !== false, onchange: (e) => setSetting({ subIndent: e.target.checked }) }), 'Unterseiten im Menü einrücken'));
    const syncSub = () => { subOpts.hidden = settings().subNav === 'inline'; };
    syncSub();
    const look = (patch) => { setSetting(patch); applyLook(); };
    const fillColor = h('input', { type: 'color', value: st.groupFillColor || '#1e1e1e', title: 'Füllfarbe', oninput: (e) => look({ groupFillColor: e.target.value }) });
    const syncFill = () => { fillColor.hidden = settings().groupFill !== 'custom'; };
    const groupLook = h('div', { class: 'section' }, h('h4', null, 'Gruppen (Widgets)'),
      field('Hintergrund', h('div', { class: 'row' }, seg([['glass', 'Standard'], ['solid', 'Gefüllt'], ['color', 'Gruppenfarbe'], ['custom', 'Eigene Farbe'], ['none', 'Ohne']], st.groupFill || 'glass',
        (v) => { look({ groupFill: v, ...(v === 'custom' && !settings().groupFillColor ? { groupFillColor: fillColor.value } : {}) }); syncFill(); }), fillColor),
      '„Gefüllt“ hebt die Gruppen deutlich vom Hintergrund ab, „Gruppenfarbe“ tönt sie in ihrer Farbe.'),
      field('Gruppentitel', seg([['left', 'Links'], ['center', 'Mittig']], st.groupAlign || 'left', (v) => look({ groupAlign: v }))),
      h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: !!st.groupDivider, onchange: (e) => look({ groupDivider: e.target.checked }) }), 'Trennlinie zwischen Titel und Links'),
      h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: st.groupDesc !== false, onchange: (e) => { look({ groupDesc: e.target.checked }); renderBoard(); } }), 'Beschreibung der Gruppen unter dem Titel anzeigen'),
      h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: st.linkHover !== false, onchange: (e) => look({ linkHover: e.target.checked }) }), 'Links beim Überfahren mit der Maus hervorheben'),
      h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: st.iconLib !== false, onchange: (e) => setSetting({ iconLib: e.target.checked }) }),
        'Eigene Icons (aus Datei, Bild-URL oder Strg+V) unter „Eigene“ zur Wiederverwendung sammeln'),
      h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: !!st.minimalUi, onchange: (e) => { look({ minimalUi: e.target.checked }); renderBoard(); } }),
        'Minimal-Ansicht: Bearbeiten-Knöpfe, Einklapp-Pfeile und Anzahl ausblenden'),
      h('div', { class: 'hint' }, 'In der Minimal-Ansicht startet Taste E (oder Rechtsklick auf einen Link → Bearbeiten) das Bearbeiten; dann ist alles wieder sichtbar.'));
    syncFill();
    const labelsBox = h('input', { type: 'checkbox', checked: st.railLabels !== false, onchange: (e) => { setSetting({ railLabels: e.target.checked }); applyRailLayout(); } });
    const railLabels = h('label', { class: 'check' }, labelsBox, 'Seitennamen in der oberen Leiste anzeigen');
    const syncLabels = () => { const top = settings().railPos === 'top'; labelsBox.disabled = !top; railLabels.classList.toggle('disabled', !top); };
    const railPos = seg([['left', 'Links'], ['top', 'Oben (Taskleiste)']], st.railPos || 'left', (v) => { setSetting({ railPos: v }); applyRailLayout(); renderRail(); syncLabels(); });
    syncLabels();
    append(el, [
      field('Farbschema', seg([['dark', 'Dunkel'], ['amoled', 'AMOLED (Schwarz)'], ['light', 'Hell'], ['system', 'System']], st.theme, (v) => { setSetting({ theme: v }); applyTheme(); syncSysDark(); })),
      sysDark,
      field('Akzentfarbe', sw),
      field('Kachelgröße', seg([['s', 'Klein'], ['m', 'Mittel'], ['l', 'Groß']], st.tileSize, (v) => { setSetting({ tileSize: v }); renderBoard(); })),
      searchPosField,
      ipField,
      groupLook,
      field('Seitenleiste', railPos, 'Oben erscheint die Leiste wie eine Taskleiste über dem Dashboard.'),
      field('Unterseiten in der oberen Leiste und am Handy', seg([['popup', 'Als Auswahlmenü'], ['inline', 'Neben der Hauptseite']], st.subNav || 'popup', (v) => { setSetting({ subNav: v }); renderRail(); syncSub(); }),
        'In der Leiste links stehen Unterseiten immer eingerückt unter ihrer Hauptseite.'),
      subOpts,
      railLabels,
      h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: st.railNumbers !== false, onchange: (e) => { setSetting({ railNumbers: e.target.checked }); applyRailLayout(); } }),
        'Zahlen in der Leiste anzeigen (Tastenkürzel 1–9 und Anzahl im Eingang)'),
      chk('showGreeting', 'Begrüßung anzeigen'),
      chk('showClock', 'Uhrzeit und Datum anzeigen'),
      h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: st.showStatus !== false, onchange: (e) => { setSetting({ showStatus: e.target.checked }); renderBoard(); if (e.target.checked) refreshReach(); } }), 'Erreichbarkeit anzeigen (Punkt hinter dem Namen)'),
    ]);
  }

  function tabBehave(el) {
    const st = settings();
    const se = h('input', { type: 'text', value: st.searchEngine });
    const presets = [['DuckDuckGo', 'https://duckduckgo.com/?q=%s'], ['Google', 'https://www.google.com/search?q=%s'], ['Startpage', 'https://www.startpage.com/do/search?q=%s'], ['Bing', 'https://www.bing.com/search?q=%s']];
    se.addEventListener('change', () => {
      if (!/^https?:\/\/.+%s/.test(se.value.trim())) { toast('Die Adresse muss %s als Platzhalter enthalten.', true); return; }
      setSetting({ searchEngine: se.value.trim() });
    });
    const start = h('select', { onchange: () => setSetting({ startBoard: start.value }) },
      h('option', { value: '' }, 'Zuletzt geöffnete Seite'),
      S.boards.map((b) => h('option', { value: b.id, selected: st.startBoard === b.id }, `${boardLabel(b)}${b.own ? '' : ` (von ${b.ownerName})`}`)));
    append(el, [
      field('Startseite', start, 'Diese Seite erscheint beim Öffnen von LinkDash. Beim Neuladen bleibt die gerade angezeigte Seite offen.'),
      field('Wenn eine Seite kein Overlay erlaubt', seg([['tab', 'Neuer Tab'], ['popup', 'Popup-Fenster']], st.overlayFallback || 'tab', (v) => setSetting({ overlayFallback: v })),
        'Viele Seiten (z. B. eBay, Google, Banken) verbieten das Einbetten. LinkDash prüft das vorab und öffnet sie dann automatisch so.'),
      h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: !!st.archiveDefault, onchange: (e) => setSetting({ archiveDefault: e.target.checked }) }),
        '„Archivieren“ beim Anlegen von Links und in der Browser-Erweiterung vorauswählen'),
      h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: st.dragLinks !== false, onchange: (e) => { setSetting({ dragLinks: e.target.checked }); renderBoard(); } }),
        'Links auch außerhalb des Bearbeiten-Modus per Drag & Drop verschieben'),
      field('Standard beim Öffnen von Links', seg([['tab', 'Neuer Tab'], ['same', 'Gleicher Tab'], ['popup', 'Popup-Fenster'], ['overlay', 'Overlay']], st.openMode, (v) => { setSetting({ openMode: v }); renderBoard(); }),
        'Gilt für alle Links mit „Standard“. Jeder Link kann das einzeln überschreiben. Strg+Klick/Mittelklick öffnet immer im Hintergrund-Tab; Rechtsklick bietet alle Varianten.'),
      field('Websuche', se, h('span', null, 'Vorlagen: ', presets.map(([n, u], i) => [i ? ' · ' : '', h('a', { href: '#', onclick: (e) => { e.preventDefault(); se.value = u; setSetting({ searchEngine: u }); } }, n)]))),
      h('div', { class: 'section' }, h('h4', null, 'Als App (Handy/PC)'),
        field('Installieren als', seg([['app', 'Eigenes App-Fenster'], ['browser', 'Verknüpfung (Browser-Tab)']], st.pwaMode || 'app', (v) => { setSetting({ pwaMode: v }); applyManifest(); }),
          '„Eigenes App-Fenster“: ohne Adressleiste; Firefox öffnet Links darin in einem eingebetteten Fenster (dort ⋮ → „In Firefox öffnen“). '
          + '„Verknüpfung“: das Symbol auf dem Startbildschirm öffnet LinkDash als normalen Tab, Links öffnen als neue Tabs. Nach dem Umstellen: alte App/Verknüpfung entfernen, diese Seite neu laden, dann neu hinzufügen.'),
        installBox(),
        h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: st.swipe !== false, onchange: (e) => setSetting({ swipe: e.target.checked }) }),
          'Handy/Tablet: nach links/rechts wischen wechselt die Seite'),
        h('label', { class: 'check sub' }, h('input', { type: 'checkbox', checked: st.swipeSubs === false, onchange: (e) => setSetting({ swipeSubs: !e.target.checked }) }),
          'Beim Wischen Unterseiten überspringen (nur zwischen Hauptseiten wechseln)')),
      h('div', { class: 'section' }, h('h4', null, 'Tastenkürzel'),
        h('table', { class: 'list' }, [
          ['/', 'Suche fokussieren (oder einfach lostippen)'], ['1 – 9', 'Seite wechseln'], ['E', 'Bearbeiten ein/aus'], ['Esc', 'Schließen / Bearbeiten beenden'],
          ['Strg + Klick', 'Link im Hintergrund-Tab'], ['Rechtsklick', 'Öffnen-Varianten, kopieren, bearbeiten'],
        ].map(([k, t]) => h('tr', null, h('td', { style: { width: '140px' } }, h('span', { class: 'kbd' }, k)), h('td', null, t))))),
    ]);
  }

  function tabAccount(el) {
    const u = S.user;
    const dn = h('input', { type: 'text', value: u.displayName, maxlength: 60 });
    dn.addEventListener('change', async () => {
      try { const r = await api('PUT', '/api/me/settings', { displayName: dn.value }); S.user = r.user; tickClock(); toast('Gespeichert'); } catch (e) { toast(e.message, true); }
    });
    const cur = h('input', { type: 'password', autocomplete: 'current-password' });
    const n1 = h('input', { type: 'password', autocomplete: 'new-password' });
    const n2 = h('input', { type: 'password', autocomplete: 'new-password' });
    const err = h('div', { class: 'err' });
    const sess = h('div', null, h('p', { class: 'hint' }, 'Lade …'));
    const loadSess = async () => {
      try {
        const list = await api('GET', '/api/me/sessions');
        clear(sess).append(h('table', { class: 'list' }, h('tr', null, h('th', null, 'Gerät'), h('th', null, 'IP'), h('th', null, 'Zuletzt aktiv')),
          list.map((s) => h('tr', null, h('td', null, shortUa(s.ua), s.current ? [' ', h('span', { class: 'badge ok' }, 'diese Sitzung')] : null), h('td', null, s.ip), h('td', null, new Date(s.seen).toLocaleString('de-DE'))))));
      } catch (e) { clear(sess).append(h('p', { class: 'err' }, e.message)); }
    };
    loadSess();
    append(el, [
      h('div', { class: 'section' }, h('h4', null, 'Profil'),
        h('p', { class: 'hint', style: { marginTop: 0 } }, `Benutzername: ${u.username} · Rolle: ${u.role === 'admin' ? 'Administrator' : 'Benutzer'}`),
        field('Anzeigename', dn)),
      h('div', { class: 'section' }, h('h4', null, 'Passwort ändern'),
        u.noPassword ? h('p', { class: 'hint', style: { marginTop: 0 } }, 'Dein Konto wurde über OAuth angelegt und hat noch kein Passwort. Hier kannst du eines festlegen.') : field('Aktuelles Passwort', cur), h('div', { class: 'row' }, h('div', { class: 'grow' }, field('Neues Passwort', n1)), h('div', { class: 'grow' }, field('Wiederholen', n2))),
        err, h('div', { class: 'row end' }, h('button', {
          class: 'btn primary', onclick: async () => {
            err.textContent = '';
            if (n1.value !== n2.value) { err.textContent = 'Die neuen Passwörter stimmen nicht überein.'; return; }
            try { await api('POST', '/api/me/password', { current: cur.value, password: n1.value }); cur.value = n1.value = n2.value = ''; toast('Passwort geändert – andere Sitzungen wurden abgemeldet.'); loadSess(); } catch (e) { err.textContent = e.message; }
          },
        }, 'Passwort ändern'))),
      h('div', { class: 'section' }, h('div', { class: 'row' }, h('h4', { class: 'grow', style: { margin: 0 } }, 'Aktive Sitzungen'),
        h('button', { class: 'btn small', onclick: async () => { await api('POST', '/api/me/sessions/logout-others'); toast('Andere Sitzungen beendet'); loadSess(); } }, 'Alle anderen abmelden')),
      h('div', { style: { height: '8px' } }), sess),
    ]);
  }
  function shortUa(ua) {
    if (!ua) return 'Unbekannt';
    const b = /Edg\//.test(ua) ? 'Edge' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : 'Browser';
    const os = /Windows/.test(ua) ? 'Windows' : /Android/.test(ua) ? 'Android' : /iPhone|iPad/.test(ua) ? 'iOS' : /Mac OS/.test(ua) ? 'macOS' : /Linux/.test(ua) ? 'Linux' : '';
    return `${b}${os ? ' · ' + os : ''}`;
  }

  let qrLoading = null;
  const loadQr = () => (qrLoading ||= window.QR ? Promise.resolve() : new Promise((resolve, reject) => {
    const sc = document.createElement('script');
    sc.src = '/qr.js';
    sc.onload = resolve;
    sc.onerror = () => { qrLoading = null; reject(new Error('QR-Code konnte nicht geladen werden')); };
    document.head.append(sc);
  }));

  /** 2FA-Einrichtung (wird auch im Zwangsmodus verwendet). */
  function twoFaSetup(onDone) {
    const box = h('div');
    const start = async () => {
      clear(box);
      let r;
      try { [r] = await Promise.all([api('POST', '/api/me/2fa/begin'), loadQr()]); } catch (e) { box.append(h('p', { class: 'err' }, e.message)); return; }
      const qr = h('div', { class: 'qr' });
      qr.innerHTML = window.QR.toSvg(r.uri); // eigener, statisch erzeugter SVG-Code
      const code = h('input', { type: 'text', class: 'code-input', inputmode: 'numeric', autocomplete: 'one-time-code', maxlength: 6, placeholder: '123456' });
      const err = h('div', { class: 'err' });
      const confirm = async () => {
        err.textContent = '';
        try {
          const res = await api('POST', '/api/me/2fa/enable', { code: code.value });
          S.user.totpEnabled = true;
          showCodes(box, res.recoveryCodes, onDone);
        } catch (e) { err.textContent = e.message; code.select(); }
      };
      code.addEventListener('input', () => { if (/^\d{6}$/.test(code.value)) confirm(); });
      box.append(
        h('div', { class: 'row', style: { alignItems: 'start', gap: '20px' } }, qr,
          h('div', { class: 'grow', style: { minWidth: '220px' } },
            h('p', { style: { marginTop: 0 } }, '1. QR-Code mit der Authenticator-App scannen.'),
            h('p', { class: 'hint' }, 'Oder den Schlüssel manuell eingeben:'),
            h('div', { class: 'secret' }, r.secret.replace(/(.{4})/g, '$1 ').trim()),
            h('p', null, '2. Den angezeigten 6-stelligen Code eingeben:'),
            code, h('div', { style: { height: '8px' } }), err,
            h('button', { class: 'btn primary', onclick: confirm }, 'Aktivieren'))));
      setTimeout(() => code.focus(), 50);
    };
    box.append(h('button', { class: 'btn primary', onclick: start }, ic('shield'), '2FA jetzt einrichten'));
    return box;
  }
  function showCodes(box, codes, onDone) {
    clear(box);
    const text = codes.join('\n');
    box.append(
      h('p', { style: { marginTop: 0 } }, h('b', null, 'Wiederherstellungscodes'), ' – jeder Code funktioniert genau einmal, falls das Handy verloren geht. Jetzt sicher aufbewahren, sie werden nicht wieder angezeigt.'),
      h('div', { class: 'codes' }, codes.map((c) => h('div', null, c))),
      h('div', { class: 'row', style: { marginTop: '12px' } },
        h('button', { class: 'btn', onclick: () => navigator.clipboard.writeText(text).then(() => toast('Kopiert')) }, ic('copy'), 'Kopieren'),
        h('button', { class: 'btn', onclick: () => downloadText(`linkdash-recovery-${S.user.username}.txt`, `LinkDash Wiederherstellungscodes (${S.user.username})\n\n${text}\n`) }, 'Als Datei speichern'),
        h('div', { class: 'grow' }),
        onDone ? h('button', { class: 'btn primary', onclick: onDone }, 'Fertig') : null));
  }
  function downloadText(name, text) {
    const a = h('a', { href: URL.createObjectURL(new Blob([text], { type: 'text/plain' })), download: name });
    document.body.append(a); a.click(); a.remove();
  }

  function tabSecurity(el) {
    const u = S.user;
    const sec = h('div', { class: 'section' });
    const draw = () => {
      clear(sec);
      sec.append(h('div', { class: 'row', style: { marginBottom: '10px' } }, h('h4', { class: 'grow', style: { margin: 0 } }, 'Zwei-Faktor-Anmeldung (TOTP)'),
        u.totpEnabled ? h('span', { class: 'badge ok' }, 'aktiv') : h('span', { class: 'badge' }, 'inaktiv')));
      if (!u.totpEnabled) {
        sec.append(h('p', { class: 'hint', style: { marginTop: 0 } }, 'Nach dem Passwort wird zusätzlich ein Code aus einer Authenticator-App abgefragt.'),
          twoFaSetup(() => { draw(); }));
        return;
      }
      const pw = h('input', { type: 'password', autocomplete: 'current-password', placeholder: 'Passwort' });
      const code = h('input', { type: 'text', inputmode: 'numeric', placeholder: 'Code oder Wiederherstellungscode' });
      const err = h('div', { class: 'err' });
      const out = h('div');
      sec.append(
        h('p', { class: 'hint', style: { marginTop: 0 } }, `Verbleibende Wiederherstellungscodes: ${u.recoveryLeft ?? '–'} · Für beide Aktionen Passwort und aktuellen Code eingeben.`),
        h('div', { class: 'row' }, h('div', { class: 'grow' }, pw), h('div', { class: 'grow' }, code)),
        h('div', { style: { height: '8px' } }), err,
        h('div', { class: 'row' },
          h('button', {
            class: 'btn', onclick: async () => {
              err.textContent = '';
              try { const r = await api('POST', '/api/me/2fa/recovery', { password: pw.value, code: code.value }); u.recoveryLeft = r.recoveryCodes.length; pw.value = code.value = ''; showCodes(out, r.recoveryCodes); } catch (e) { err.textContent = e.message; }
            },
          }, 'Neue Wiederherstellungscodes'),
          S.config.enforce2fa ? h('span', { class: 'hint' }, 'Deaktivieren nicht möglich – 2FA ist vorgeschrieben.') : h('button', {
            class: 'btn danger', onclick: async () => {
              err.textContent = '';
              try { await api('POST', '/api/me/2fa/disable', { password: pw.value, code: code.value }); u.totpEnabled = false; toast('2FA deaktiviert'); draw(); } catch (e) { err.textContent = e.message; }
            },
          }, '2FA deaktivieren')),
        h('div', { style: { height: '10px' } }), out);
    };
    draw();
    el.append(sec);
    const providers = (S.status && S.status.oidc) || [];
    if (!providers.length) {
      el.append(h('div', { class: 'section' }, h('h4', null, 'Anmeldung über andere Konten (OAuth)'),
        h('p', { class: 'hint', style: { margin: 0 } }, S.user.role === 'admin'
          ? 'Noch kein Anbieter eingerichtet. Google, Microsoft oder Authelia richtest du unter Einstellungen → Verwaltung ein; danach kannst du dein Konto hier verknüpfen.'
          : 'Noch kein Anbieter eingerichtet – das übernimmt ein Administrator.')));
    }
    if (providers.length) {
      const box = h('div', { class: 'section' });
      const drawOidc = () => {
        clear(box).append(h('h4', null, 'Anmeldung über andere Konten (OAuth)'),
          h('p', { class: 'hint', style: { marginTop: 0 } }, 'Verknüpfte Konten ersetzen das Passwort bei der Anmeldung. Ist 2FA aktiv, wird der Code zusätzlich abgefragt (sofern der Administrator nichts anderes eingestellt hat).'),
          h('table', { class: 'list' }, providers.map((p) => {
            const link = (u.oidc || []).find((x) => x.provider === p.id);
            return h('tr', null,
              h('td', null, h('span', { class: 'oidc-mark ' + p.id }, PROVIDER_MARK[p.id] || p.name.slice(0, 1)), ' ', p.name),
              h('td', { class: 'hint' }, link ? `${link.email || 'verknüpft'} · seit ${new Date(link.linkedAt).toLocaleDateString('de-DE')}` : 'nicht verknüpft'),
              h('td', { style: { textAlign: 'right' } }, link
                ? h('button', { class: 'btn small', onclick: async () => {
                  if (!(await confirmDlg(`Verknüpfung mit ${p.name} trennen?`, { ok: 'Trennen' }))) return;
                  try { S.user = (await api('DELETE', '/api/me/oidc/' + p.id)).user; Object.assign(u, S.user); drawOidc(); } catch (e) { toast(e.message, true); }
                } }, 'Trennen')
                : h('button', { class: 'btn small primary', onclick: async () => {
                  try { location.href = (await api('POST', '/api/me/oidc/link', { provider: p.id })).url; } catch (e) { toast(e.message, true); }
                } }, 'Verknüpfen')));
          })));
      };
      drawOidc();
      el.append(box);
    }
  }

  function tabExt(el) {
    const list = h('div');
    const out = h('div');
    const name = h('input', { type: 'text', placeholder: 'z. B. Firefox Laptop', maxlength: 60 });
    const origin = (S.config && S.config.publicUrl) || location.origin;
    const isLocal = /^https?:\/\/(localhost|127\.|\[::1\])/.test(origin);
    const copyBtn = (text) => h('button', { class: 'btn small', onclick: () => navigator.clipboard.writeText(text).then(() => toast('Kopiert')) }, ic('copy'), 'Kopieren');
    const loadTokens = async () => {
      try {
        const tk = await api('GET', '/api/me/tokens');
        clear(list);
        if (!tk.length) { list.append(h('p', { class: 'hint' }, 'Noch keine verbundenen Erweiterungen oder Geräte.')); return; }
        list.append(h('table', { class: 'list' }, h('tr', null, h('th', null, 'Gerät / Name'), h('th', null, 'Erstellt'), h('th', null, 'Zuletzt benutzt'), h('th')),
          tk.map((t) => h('tr', null, h('td', null, t.name, t.scope === 'read' ? h('span', { class: 'badge', style: { marginLeft: '6px' }, title: 'Kann Links nur anzeigen, nichts ändern' }, 'nur lesen') : null), h('td', null, fmtDate(t.created)), h('td', null, t.lastUsed ? fmtDate(t.lastUsed) : '—'),
            h('td', { style: { textAlign: 'right' } }, h('button', {
              class: 'btn small danger', onclick: async () => {
                if (!(await confirmDlg(`Zugang „${t.name}“ widerrufen? ${t.scope === 'read' ? 'Die App' : 'Die Erweiterung'} auf diesem Gerät funktioniert dann nicht mehr.`, { ok: 'Widerrufen', danger: true }))) return;
                await api('DELETE', '/api/me/tokens/' + t.id); loadTokens();
              },
            }, 'Widerrufen'))))));
      } catch (e) { clear(list).append(h('p', { class: 'err' }, e.message)); }
    };
    loadTokens();

    // --- Kopplungscode
    const pairBox = h('div');
    let pairTimer = null;
    const makeCode = async () => {
      try {
        const r = await api('POST', '/api/me/pair');
        clearInterval(pairTimer);
        const left = h('span', { class: 'hint' });
        const tick = () => {
          const s = Math.max(0, Math.round((r.expires - Date.now()) / 1000));
          left.textContent = s ? `gültig noch ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')} min · nur einmal verwendbar` : 'abgelaufen';
          if (!s) clearInterval(pairTimer);
          if (!document.body.contains(left)) { clearInterval(pairTimer); return; }
          // Nach erfolgreicher Kopplung Liste aktualisieren
          if (s % 5 === 0) loadTokens();
        };
        clear(pairBox).append(h('div', { class: 'pair-code' }, r.code.slice(0, 3) + ' ' + r.code.slice(3)), left);
        tick();
        pairTimer = setInterval(tick, 1000);
      } catch (e) { toast(e.message, true); }
    };

    // --- Firefox: signierte Version vorhanden?
    const ffBox = h('div', null, h('p', { class: 'hint' }, 'Prüfe …'));
    Promise.all([api('GET', '/api/ext-builds'), loadQr().catch(() => null)]).then(([r]) => {
      clear(ffBox);
      const xpiUrl = origin + '/linkdash-firefox.xpi';
      if (r.firefoxSigned) {
        const qr = h('div', { class: 'qr', style: { width: '150px', height: '150px' } });
        qr.innerHTML = window.QR.toSvg(xpiUrl); // eigener, statisch erzeugter SVG-Code
        append(ffBox, [
          h('div', { class: 'row', style: { alignItems: 'start', gap: '18px' } },
            h('div', { class: 'grow', style: { minWidth: '240px' } },
              h('p', { style: { marginTop: 0 } }, h('span', { class: 'badge ok' }, 'signiert'), ` Version ${r.firefoxSigned.version || '?'} · ${fmtDate(r.firefoxSigned.date)}`,
                r.sourceVersion && r.firefoxSigned.version && r.sourceVersion.split('.').slice(0, 3).join('.') !== r.firefoxSigned.version.split('.').slice(0, 3).join('.')
                  ? h('span', { class: 'hint' }, ` – neuere Version ${r.sourceVersion.split('.').slice(0, 3).join('.')} verfügbar, bitte neu signieren`) : null),
              h('p', null, h('b', null, 'Desktop: '), 'In Firefox auf den Knopf klicken und „Hinzufügen“ bestätigen (ggf. erst „Erlauben“).'),
              h('a', { class: 'btn primary', href: '/linkdash-firefox.xpi' }, ic('puzzle'), 'In Firefox installieren'),
              h('p', null, h('b', null, 'Android: '), 'QR-Code mit dem Handy scannen und die Datei herunterladen. Dann in Firefox: Einstellungen → Über Firefox → 5× auf das Firefox-Logo tippen → zurück → „Erweiterung aus Datei installieren“ → Datei wählen → „Hinzufügen“.'),
              isLocal ? h('p', { class: 'err' }, 'Achtung: Du hast LinkDash über „localhost“ geöffnet – der QR-Code funktioniert so nicht auf dem Handy. Öffne LinkDash über die IP-Adresse oder den Namen des Servers.') : null),
            qr),
        ]);
      } else {
        append(ffBox, [
          h('p', { style: { marginTop: 0 } }, 'Firefox installiert Erweiterungen nur dauerhaft (auch auf Android), wenn Mozilla sie signiert hat. Das ist kostenlos, die Erweiterung bleibt dabei privat („nicht gelistet“).'),
          h('table', { class: 'list' },
            h('tr', null, h('td', { style: { width: '150px', verticalAlign: 'top' } }, h('b', null, 'Weg A: Skript')), h('td', null,
              '1. Kostenloses Konto auf addons.mozilla.org anlegen. 2. Unter ', h('a', { href: 'https://addons.mozilla.org/developers/addon/api/key/', target: '_blank', rel: 'noopener' }, 'API-Schlüssel'),
              ' Schlüssel erzeugen. 3. Auf dem Server ausführen: ', h('code', null, 'docker compose run --rm -e AMO_JWT_ISSUER=… -e AMO_JWT_SECRET=… linkdash node tools/sign-firefox.js'), '. Die signierte Datei landet im Datenordner unter ', h('code', null, 'extension-signed'), ' und erscheint dann hier.')),
            h('tr', null, h('td', { style: { verticalAlign: 'top' } }, h('b', null, 'Weg B: von Hand')), h('td', null,
              '1. ', h('a', { href: '/linkdash-extension-firefox.zip', download: '' }, 'Firefox-Paket herunterladen'), '. 2. Auf ', h('a', { href: 'https://addons.mozilla.org/developers/addon/submit/distribution', target: '_blank', rel: 'noopener' }, 'addons.mozilla.org → Neues Add-on'),
              ' „Auf eigene Faust“ wählen und das Paket hochladen. 3. Nach der automatischen Prüfung die signierte .xpi herunterladen und in den Datenordner unter ', h('code', null, 'extension-signed/'), ' legen.'))),
          h('p', { class: 'hint' }, 'Zum Ausprobieren ohne Signatur: about:debugging → „Temporäres Add-on laden“ → Firefox-Paket wählen (nur bis zum Neustart, nur Desktop).'),
        ]);
      }
    }).catch((e) => { clear(ffBox).append(h('p', { class: 'err' }, e.message)); });

    append(el, [
      h('div', { class: 'section' }, h('h4', null, '1. Erweiterung oder App installieren'),
        h('p', { class: 'hint', style: { marginTop: 0 } }, 'Seite oder Link speichern, Schlagwörter vergeben, optional archivieren. Neue Links landen in „Unsortiert“.'),
        h('div', { class: 'sub' }, h('h5', null, 'Firefox – Desktop und Android'), ffBox),
        h('div', { class: 'sub' }, h('h5', null, 'Chrome / Edge'),
          h('p', { class: 'hint', style: { marginTop: 0 } }, h('a', { href: '/linkdash-extension.zip', download: 'linkdash-extension.zip' }, 'ZIP herunterladen'), ', entpacken → chrome://extensions bzw. edge://extensions → „Entwicklermodus“ an → „Entpackte Erweiterung laden“ → Ordner wählen.')),
        h('div', { class: 'sub' }, h('h5', null, 'Windows-Begleit-App'),
          h('p', { class: 'hint', style: { marginTop: 0 } }, 'Symbol im Infobereich: Popout mit deinen Links (unten rechts oder mittig), Tastenkürzel (Standard Strg+Alt+L), Start mit Windows. Links öffnen im Standardbrowser oder in Firefox. ',
            h('a', { href: 'https://github.com/hyper22022/linkdash/releases/latest', target: '_blank', rel: 'noopener' }, 'LinkDashCompanion-…-win-x64.exe herunterladen'),
            ' (Releases auf GitHub), starten, Server-Adresse ', h('code', null, origin), ' eintragen und im Popout anmelden – „Angemeldet bleiben“ ankreuzen.')),
        h('div', { class: 'sub' }, h('h5', null, 'Wear-OS-Uhr (z. B. Galaxy Watch)'),
          h('p', { class: 'hint', style: { marginTop: 0 } }, 'Deine Seiten und Unterseiten als Menü auf der Uhr, ein Tipp auf einen Link öffnet ihn im Standardbrowser der Uhr. ',
            h('a', { href: 'https://github.com/hyper22022/linkdash/releases/latest', target: '_blank', rel: 'noopener' }, 'LinkDashWear-….apk herunterladen'),
            ' und per ADB auf die Uhr installieren (Anleitung in der README). Gekoppelt wird wie unten beschrieben: Server-Adresse und Kopplungscode auf der Uhr eingeben. Die Uhr erhält einen Zugang, der nur lesen darf.'))),
      h('div', { class: 'section' }, h('h4', null, '2. Erweiterung oder Uhr verbinden'),
        h('p', { class: 'hint', style: { marginTop: 0 } }, 'Nach der Installation öffnet sich die Einrichtung der Erweiterung (sonst: Erweiterungen → LinkDash → Einstellungen). Dort Server-Adresse und Kopplungscode eingeben. Auf der Uhr: App öffnen, „Server-Adresse“ und „Kopplungscode“ antippen und eingeben.'),
        h('div', { class: 'row' }, h('span', null, 'Server-Adresse:'), h('div', { class: 'secret grow' }, origin), copyBtn(origin)),
        isLocal ? h('p', { class: 'hint', style: { color: 'var(--accent)' } }, 'Für andere Geräte (Handy) stattdessen die IP-Adresse des Servers verwenden, z. B. http://192.168.x.x:3210.') : null,
        h('div', { style: { height: '10px' } }),
        h('div', { class: 'row' }, h('button', { class: 'btn primary', onclick: makeCode }, ic('key'), 'Kopplungscode erzeugen'), pairBox),
        h('details', { style: { marginTop: '12px' } }, h('summary', { class: 'hint', style: { cursor: 'pointer' } }, 'Stattdessen ein Token von Hand erzeugen'),
          h('div', { class: 'row', style: { marginTop: '8px' } }, h('div', { class: 'grow' }, name), h('button', {
            class: 'btn', onclick: async () => {
              try {
                const r = await api('POST', '/api/me/tokens', { name: name.value.trim() });
                name.value = '';
                clear(out).append(h('div', { class: 'section', style: { borderColor: 'var(--accent)', marginTop: '10px' } },
                  h('p', { style: { marginTop: 0 } }, h('b', null, 'Neues Token'), ' – jetzt kopieren, es wird nur einmal angezeigt:'),
                  h('div', { class: 'row' }, h('div', { class: 'secret grow' }, r.token), copyBtn(r.token))));
                loadTokens();
              } catch (e) { toast(e.message, true); }
            },
          }, 'Token erzeugen')), out)),
      h('div', { class: 'section' }, h('h4', null, 'Verbundene Erweiterungen und Geräte'), list),
    ]);
  }

  function tabData(el) {
    const imp = h('input', { type: 'file', accept: '.json,application/json', hidden: true });
    imp.addEventListener('change', async () => {
      const f = imp.files[0]; if (!f) return;
      try {
        const data = JSON.parse(await f.text());
        if (data && data.format !== 'linkdash-export' && (Array.isArray(data.collections) || Array.isArray(data.links))) {
          await importLinkwarden(data);
          imp.value = '';
          return;
        }
        const r = await api('POST', '/api/import', data);
        toast(`${r.boards} Seite(n) importiert`);
        await reloadBoards();
      } catch (e) { toast('Import fehlgeschlagen: ' + e.message, true); }
      imp.value = '';
    });
    const bm = h('input', { type: 'file', accept: '.html,.htm,text/html', hidden: true });
    bm.addEventListener('change', async () => {
      const f = bm.files[0]; if (!f) return;
      try { await importBookmarks(await f.text()); } catch (e) { toast('Import fehlgeschlagen: ' + e.message, true); }
      bm.value = '';
    });
    append(el, [
      h('div', { class: 'section' }, h('h4', null, 'Sichern'),
        h('p', { class: 'hint', style: { marginTop: 0 } }, 'Exportiert alle eigenen Seiten inklusive Icons als JSON-Datei.'),
        h('a', { class: 'btn', href: '/api/export', download: '' }, 'Export herunterladen')),
      h('div', { class: 'section' }, h('h4', null, 'Wiederherstellen'),
        h('p', { class: 'hint', style: { marginTop: 0 } }, 'Importiert Seiten aus einem LinkDash-Export als neue Seiten (bestehende bleiben erhalten). Auch ein Linkwarden-JSON-Export wird erkannt: Sammlungen werden zu Gruppen, Schlagwörter bleiben erhalten.'),
        h('button', { class: 'btn', onclick: () => imp.click() }, 'LinkDash- oder Linkwarden-Export importieren'), imp),
      h('div', { class: 'section' }, h('h4', null, 'Browser-Lesezeichen'),
        h('p', { class: 'hint', style: { marginTop: 0 } }, 'HTML-Export aus Chrome, Edge oder Firefox (Lesezeichen-Manager → Exportieren). Ordner werden zu Gruppen, mitgelieferte Favicons zu Icons.'),
        h('button', { class: 'btn', onclick: () => bm.click() }, ic('folder'), 'Lesezeichen-Datei importieren'), bm),
    ]);
  }
  /** Import aus Linkwarden (JSON-Export): Sammlungen werden zu Gruppen. */
  async function importLinkwarden(data) {
    const mk = (l) => ({
      id: uid(), title: String(l.name || l.title || '').slice(0, 120), url: l.url, desc: String(l.description || '').slice(0, 300),
      tags: (l.tags || []).map((t) => (typeof t === 'string' ? t : (t && (t.name || (t.tag && t.tag.name))) || '')).filter(Boolean),
      added: Date.parse(l.createdAt || l.importDate || '') || Date.now(), autoIcon: true, open: 'default', plate: 'auto',
    });
    const cols = Array.isArray(data.collections) ? data.collections : [{ name: 'Linkwarden', links: data.links }];
    const groups = cols.map((c) => ({
      id: uid(), title: String(c.name || 'Sammlung').slice(0, 80), color: /^#[0-9a-f]{6}$/i.test(c.color || '') ? c.color : '',
      width: 1, layout: 'rows', sort: 'new', links: (c.links || []).filter((l) => l && l.url).map(mk),
    })).filter((g) => g.links.length);
    if (!groups.length) throw new Error('Keine Links in der Datei gefunden');
    const nb = await api('POST', '/api/boards', { name: 'Linkwarden', emoji: '🔗', groups });
    S.boards.push(nb);
    settings().boardOrder = S.boards.map((x) => x.id);
    toast(`${groups.reduce((n, g) => n + g.links.length, 0)} Links aus ${groups.length} Sammlungen importiert – Icons werden ergänzt`);
    selectBoard(nb.id);
  }

  async function reloadBoards() {
    S.boards = await api('GET', '/api/boards');
    if (!S.boards.some((b) => b.id === S.cur)) S.cur = S.boards[0] && S.boards[0].id;
    renderRail(); renderBoard();
  }
  async function importBookmarks(html) {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const groups = [];
    const iconJobs = [];
    const walk = (dl, path) => {
      const links = [];
      for (const dt of Array.from(dl.children).filter((x) => x.tagName === 'DT')) {
        const a = dt.querySelector(':scope > a');
        const h3 = dt.querySelector(':scope > h3');
        if (a && /^(https?|ftp|ssh|rdp|smb|vnc):/i.test(a.getAttribute('href') || '')) {
          const l = { id: uid(), title: (a.textContent || '').trim().slice(0, 120), url: a.getAttribute('href'), desc: '', icon: '', tint: '', plate: 'auto', open: 'default', popupW: 1200, popupH: 800 };
          links.push(l);
          const ico = a.getAttribute('icon');
          if (ico && ico.startsWith('data:image/')) iconJobs.push([l, ico]);
        } else if (h3) {
          const sub = dt.querySelector(':scope > dl');
          if (sub) walk(sub, path ? `${path} / ${h3.textContent.trim()}` : h3.textContent.trim());
        }
      }
      if (links.length) groups.push({ id: uid(), title: (path || 'Lesezeichen').slice(0, 80), color: '', width: 1, layout: 'tiles', collapsed: false, links });
    };
    const root = doc.querySelector('dl');
    if (!root) throw new Error('Keine Lesezeichen gefunden');
    walk(root, '');
    if (!groups.length) throw new Error('Keine Links gefunden');
    toast(`Verarbeite ${iconJobs.length} Icons …`);
    for (const [l, src] of iconJobs.slice(0, 400)) {
      try { const p = await processImage(src, 128); if (p.natural >= 16) { l.icon = await uploadIcon(p.dataUrl); l.tint = p.tint; } } catch { /* ohne Icon */ }
    }
    const nb = await api('POST', '/api/boards', { name: 'Lesezeichen', emoji: '🔖', groups: groups.slice(0, 200) });
    S.boards.push(nb);
    settings().boardOrder = S.boards.map((x) => x.id);
    toast(`${groups.reduce((n, g) => n + g.links.length, 0)} Links in ${groups.length} Gruppen importiert`);
    selectBoard(nb.id);
  }

  // ---------------------------------------------------------------- Verwaltung (Admin)
  function tabAdmin(el) {
    const cfgBox = h('div', { class: 'section' });
    const usersBox = h('div', { class: 'section' });
    const oidcBox = h('div', { class: 'section' });
    el.append(cfgBox, oidcBox, usersBox);
    drawOidcAdmin(oidcBox);
    const drawCfg = () => {
      clear(cfgBox);
      const t = h('input', { type: 'text', value: S.config.appTitle, maxlength: 40 });
      t.addEventListener('change', async () => {
        try { S.config = { ...S.config, ...(await api('PUT', '/api/admin/config', { appTitle: t.value })) }; applyTheme(); renderRail(); toast('Gespeichert'); } catch (e) { toast(e.message, true); }
      });
      const enf = h('input', {
        type: 'checkbox', checked: S.config.enforce2fa, onchange: async () => {
          try { S.config = { ...S.config, ...(await api('PUT', '/api/admin/config', { enforce2fa: enf.checked })) }; toast(enf.checked ? '2FA ist jetzt Pflicht' : '2FA ist freiwillig'); } catch (e) { enf.checked = !enf.checked; toast(e.message, true); }
        },
      });
      append(cfgBox, [h('h4', null, 'Allgemein'), field('Name der Anwendung', t),
        h('label', { class: 'check' }, enf, '2FA für alle Benutzer verpflichtend'),
        h('p', { class: 'hint', style: { margin: 0 } }, 'Benutzer ohne 2FA müssen sie bei der nächsten Anmeldung einrichten, bevor sie das Dashboard sehen.')]);
    };
    const drawUsers = async () => {
      clear(usersBox).append(h('div', { class: 'row', style: { marginBottom: '8px' } }, h('h4', { class: 'grow', style: { margin: 0 } }, 'Benutzer'),
        h('button', { class: 'btn small primary', onclick: () => userDialog(null, drawUsers) }, ic('plus'), 'Benutzer anlegen')));
      try {
        const list = await api('GET', '/api/admin/users');
        usersBox.append(h('table', { class: 'list' },
          h('tr', null, h('th', null, 'Benutzer'), h('th', null, 'Rolle'), h('th', null, '2FA'), h('th', null, 'Letzte Anmeldung'), h('th', null, 'Seiten'), h('th')),
          list.map((u) => h('tr', { style: u.disabled ? { opacity: 0.5 } : null },
            h('td', null, h('b', null, u.displayName), h('div', { class: 'hint' }, u.username + (u.disabled ? ' · deaktiviert' : ''))),
            h('td', null, u.role === 'admin' ? h('span', { class: 'badge acc' }, 'Admin') : 'Benutzer'),
            h('td', null, u.totpEnabled ? h('span', { class: 'badge ok' }, 'aktiv') : h('span', { class: 'badge' }, '—')),
            h('td', null, u.lastLogin ? new Date(u.lastLogin).toLocaleString('de-DE') : 'nie'),
            h('td', null, u.boards),
            h('td', { style: { textAlign: 'right' } }, h('button', { class: 'btn small', onclick: () => userDialog(u, drawUsers) }, 'Bearbeiten'))))));
      } catch (e) { usersBox.append(h('p', { class: 'err' }, e.message)); }
    };
    drawCfg();
    drawUsers();
  }

  // Verwaltung: Anmeldung über Google, Microsoft, Authelia (gilt für die ganze Instanz)
  async function drawOidcAdmin(box) {
    clear(box).append(h('h4', null, 'Anmeldung über OAuth (Google, Microsoft, Authelia)'));
    let v;
    try { v = await api('GET', '/api/admin/oidc'); } catch (e) { box.append(h('p', { class: 'err' }, e.message)); return; }
    if (!v.publicUrl) box.append(h('p', { class: 'err' }, 'PUBLIC_URL ist nicht gesetzt – sie wird als Rücksprungadresse benötigt. Bitte in der .env eintragen und den Container neu starten.'));
    box.append(h('p', { class: 'hint', style: { marginTop: 0 } }, 'Gilt für alle Benutzer dieser Instanz. Jeder Benutzer verknüpft sein Konto danach selbst unter Einstellungen → Sicherheit. Werte aus Umgebungsvariablen (.env) haben Vorrang und sind hier nur lesbar. Secrets werden verschlüsselt gespeichert.'));
    const form = {};
    const LABEL = { google: 'Google', microsoft: 'Microsoft', authelia: 'Authelia / OpenID Connect' };
    for (const id of ['google', 'microsoft', 'authelia']) {
      const p = v.providers[id];
      const ro = p.source === 'env';
      const f = form[id] = {
        enabled: h('input', { type: 'checkbox', checked: p.enabled, disabled: ro }),
        clientId: h('input', { type: 'text', value: p.clientId, disabled: ro, autocomplete: 'off', spellcheck: 'false' }),
        clientSecret: h('input', { type: 'password', value: '', disabled: ro, autocomplete: 'new-password', placeholder: p.hasSecret ? '•••••• gespeichert – leer lassen zum Behalten' : '' }),
      };
      if (id === 'microsoft') f.tenant = h('input', { type: 'text', value: p.tenant, disabled: ro, placeholder: 'common' });
      if (id === 'authelia') {
        f.issuer = h('input', { type: 'text', value: p.issuer, disabled: ro, placeholder: 'https://auth.example.com', spellcheck: 'false' });
        f.name = h('input', { type: 'text', value: p.name, disabled: ro, maxlength: 40 });
      }
      const result = h('span', { class: 'hint' });
      const copy = (t) => navigator.clipboard.writeText(t).then(() => toast('Kopiert'));
      box.append(h('div', { class: 'oidc-admin' },
        h('div', { class: 'row' },
          h('label', { class: 'check grow', style: { margin: 0 } }, f.enabled, h('span', { class: 'oidc-mark ' + id }, PROVIDER_MARK[id]), h('b', null, LABEL[id])),
          ro ? h('span', { class: 'badge' }, 'aus .env') : null,
          p.active ? h('span', { class: 'badge ok' }, 'aktiv') : h('span', { class: 'badge' }, 'inaktiv')),
        h('div', { class: 'oidc-fields' },
          id === 'authelia' ? field('Adresse (Issuer)', f.issuer) : null,
          id === 'authelia' ? field('Name auf dem Knopf', f.name) : null,
          field('Client-ID', f.clientId), field('Client-Secret', f.clientSecret),
          id === 'microsoft' ? field('Mandant', f.tenant, 'common = private und Firmenkonten · consumers = nur private · organizations = nur Firmen · oder Mandanten-ID') : null),
        p.redirectUri ? h('div', { class: 'hint' }, 'Redirect URI beim Anbieter eintragen: ', h('code', null, p.redirectUri), ' ',
          h('button', { type: 'button', class: 'btn small ghost', onclick: () => copy(p.redirectUri) }, ic('copy'), 'Kopieren')) : null,
        h('div', { class: 'row' }, h('button', { type: 'button', class: 'btn small', onclick: async () => {
          result.textContent = 'Prüfe …';
          try { const r = await api('POST', '/api/admin/oidc/test', { provider: id }); result.textContent = r.ok ? `✓ Verbindung in Ordnung (${r.issuer})` : '✗ ' + r.error; } catch (e) { result.textContent = '✗ ' + e.message; }
        } }, 'Verbindung testen'), result)));
    }
    const auto = h('input', { type: 'checkbox', checked: v.autoCreate, disabled: v.locked.autoCreate });
    const req2 = h('input', { type: 'checkbox', checked: v.require2fa, disabled: v.locked.require2fa });
    const allowed = h('input', { type: 'text', value: v.allowedEmails, disabled: v.locked.allowedEmails, placeholder: 'ich@example.com, @meine-firma.de' });
    const err = h('div', { class: 'err' });
    box.append(
      h('label', { class: 'check' }, req2, 'Bei aktiver 2FA den Code auch nach der OAuth-Anmeldung abfragen (empfohlen)'),
      h('label', { class: 'check' }, auto, 'Unbekannte Konten automatisch anlegen (nur mit vom Anbieter bestätigter E-Mail)'),
      field('Erlaubte E-Mail-Adressen/Domains für neue Konten', allowed, 'Leer = alle bestätigten Adressen. Gilt nur für das automatische Anlegen.'),
      err,
      h('div', { class: 'row end' }, h('button', { class: 'btn primary', onclick: async () => {
        err.textContent = '';
        const providers = {};
        for (const [id, f] of Object.entries(form)) {
          if (v.providers[id].source === 'env') continue;
          providers[id] = { enabled: f.enabled.checked, clientId: f.clientId.value };
          if (f.clientSecret.value) providers[id].clientSecret = f.clientSecret.value;
          if (f.tenant) providers[id].tenant = f.tenant.value;
          if (f.issuer) { providers[id].issuer = f.issuer.value; providers[id].name = f.name.value; }
        }
        try {
          await api('PUT', '/api/admin/oidc', { providers, autoCreate: auto.checked, require2fa: req2.checked, allowedEmails: allowed.value });
          S.status = await api('GET', '/api/status');
          toast('OAuth-Einstellungen gespeichert');
          drawOidcAdmin(box);
        } catch (e) { err.textContent = e.message; }
      } }, 'Speichern')));
  }

  function userDialog(u, refresh) {
    const isNew = !u;
    const username = h('input', { type: 'text', value: u ? u.username : '', autocomplete: 'off' });
    const dn = h('input', { type: 'text', value: u ? u.displayName : '' });
    const pw = h('input', { type: 'password', autocomplete: 'new-password', placeholder: isNew ? 'mind. 10 Zeichen' : 'leer lassen = unverändert' });
    let role = u ? u.role : 'user';
    const dis = h('input', { type: 'checkbox', checked: !!(u && u.disabled) });
    const reset = h('input', { type: 'checkbox' });
    const err = h('div', { class: 'err' });
    const body = h('div', null,
      h('div', { class: 'row' }, h('div', { class: 'grow' }, field('Benutzername', username)), h('div', { class: 'grow' }, field('Anzeigename', dn))),
      field(isNew ? 'Passwort' : 'Neues Passwort', pw),
      field('Rolle', seg([['user', 'Benutzer'], ['admin', 'Administrator']], role, (v) => { role = v; })),
      !isNew ? h('label', { class: 'check' }, dis, 'Konto deaktivieren (Anmeldung gesperrt)') : null,
      !isNew && u.totpEnabled ? h('label', { class: 'check' }, reset, '2FA zurücksetzen (z. B. Handy verloren)') : null,
      err);
    const m = openModal({
      title: isNew ? 'Benutzer anlegen' : `Benutzer „${u.username}“`, body,
      foot: [
        !isNew && u.id !== S.user.id ? h('button', {
          class: 'btn danger left', onclick: async () => {
            const keep = await confirmDlg(`Seiten von „${u.username}“ behalten und dir zuordnen? („Abbrechen“ fragt als Nächstes, ob alles gelöscht werden soll.)`, { ok: 'Seiten übernehmen', title: 'Benutzer löschen' });
            if (!keep && !(await confirmDlg(`„${u.username}“ und alle seine Seiten endgültig löschen?`, { ok: 'Endgültig löschen', danger: true }))) return;
            try { await api('DELETE', `/api/admin/users/${u.id}${keep ? '?keepBoards=1' : ''}`); m.close(); refresh(); if (keep) reloadBoards(); } catch (e) { err.textContent = e.message; }
          },
        }, ic('trash'), 'Löschen') : null,
        h('button', { class: 'btn', onclick: () => m.close() }, 'Abbrechen'),
        h('button', {
          class: 'btn primary', onclick: async () => {
            err.textContent = '';
            try {
              if (isNew) await api('POST', '/api/admin/users', { username: username.value.trim(), displayName: dn.value.trim(), password: pw.value, role });
              else {
                const patch = { username: username.value.trim(), displayName: dn.value.trim(), role, disabled: dis.checked };
                if (pw.value) patch.password = pw.value;
                if (reset.checked) patch.reset2fa = true;
                await api('PUT', '/api/admin/users/' + u.id, patch);
              }
              m.close(); refresh();
              toast('Gespeichert');
            } catch (e) { err.textContent = e.message; }
          },
        }, isNew ? 'Anlegen' : 'Speichern'),
      ],
    });
  }

  init();
})();
