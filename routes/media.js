'use strict';
// Icons (Upload, Bild-Proxy, Website-Icons, freie Icon-Sammlungen), Erreichbarkeit, Einbettungsprüfung.
const fs = require('fs');
const path = require('path');
const fetcher = require('../lib/fetcher');
const { newId } = require('../lib/security');

const ICON_LIBS = {
  dashboard: {
    label: 'Dashboard Icons', dir: 'png', ext: 'png',
    lists: [
      'https://data.jsdelivr.com/v1/packages/gh/homarr-labs/dashboard-icons@main?structure=flat',
      'https://cdn.jsdelivr.net/gh/homarr-labs/dashboard-icons@main/tree.json',
    ],
    url: (n) => `https://cdn.jsdelivr.net/gh/homarr-labs/dashboard-icons/png/${n}.png`,
  },
  selfhst: {
    label: 'selfh.st Icons', dir: 'png', ext: 'png',
    lists: ['https://data.jsdelivr.com/v1/packages/gh/selfhst/icons@main?structure=flat'],
    url: (n) => `https://cdn.jsdelivr.net/gh/selfhst/icons/png/${n}.png`,
  },
  simpleicons: {
    label: 'Simple Icons', dir: 'icons', ext: 'svg',
    lists: ['https://data.jsdelivr.com/v1/packages/npm/simple-icons@latest?structure=flat'],
    url: (n) => `https://cdn.simpleicons.org/${n}`,
  },
};
const PUBLIC_NET = { allowPrivate: false, insecureTls: false };

function extractNames(json, dir, ext) {
  const names = new Set();
  const re = new RegExp(`(?:^|/)${dir}/([^/]+)\\.${ext}$`, 'i');
  const reExt = new RegExp(`\\.${ext}$`, 'i');
  const visit = (v, inDir) => {
    if (typeof v === 'string') {
      const m = re.exec(v);
      if (m) names.add(m[1]);
      else if (inDir && reExt.test(v) && !v.includes('/')) names.add(v.replace(reExt, ''));
    } else if (Array.isArray(v)) v.forEach((x) => visit(x, inDir));
    else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) visit(x, inDir || k === dir);
  };
  visit(json, false);
  return [...names].filter((n) => /^[a-z0-9._-]{1,80}$/i.test(n)).sort();
}

function sniffImage(buf, ct) {
  const s = (a, b) => buf.toString('latin1', a, b);
  if (buf.length >= 8 && buf[0] === 0x89 && s(1, 4) === 'PNG') return 'image/png';
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (s(0, 4) === 'GIF8') return 'image/gif';
  if (s(0, 4) === 'RIFF' && s(8, 12) === 'WEBP') return 'image/webp';
  if (buf.length >= 4 && buf[0] === 0 && buf[1] === 0 && (buf[2] === 1 || buf[2] === 2) && buf[3] === 0) return 'image/x-icon';
  if (s(4, 12).startsWith('ftypavif')) return 'image/avif';
  if (buf.subarray(0, 2048).toString('utf8').toLowerCase().includes('<svg')) return 'image/svg+xml';
  return /^image\/(png|jpeg|gif|webp|avif|x-icon|vnd\.microsoft\.icon)/.test(ct) ? ct.split(';')[0] : null;
}

function nameVariants(q) {
  const base = String(q || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').trim();
  if (!base) return [];
  const dash = base.replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const v = new Set([dash, dash.replace(/-/g, '')]);
  const first = dash.split('-')[0];
  if (first.length >= 4) v.add(first);
  return [...v].filter((x) => x.length >= 2);
}

module.exports = function mediaRoutes(app) {
  const { route, store, model, limiter, fail, cfg, sessions, getBoard } = app;
  const M10 = 10 * 60e3;
  const netFor = (u) => ({ allowPrivate: app.allowPrivateFor(u), insecureTls: cfg.fetchInsecureTls });
  const limit = (c, name, n) => { if (limiter.hit(`${name}:${c.user.id}`, n, M10)) fail(429, 'Zu viele Anfragen – bitte kurz warten.'); };

  // ---------------------------------------------------------------- Eigene Icons
  app.saveIconPng = (buf) => {
    if (buf.length < 8 || buf.readUInt32BE(0) !== 0x89504e47 || buf.readUInt32BE(4) !== 0x0d0a1a0a) fail(400, 'Icon muss als PNG übertragen werden.');
    if (buf.length > 512 * 1024) fail(400, 'Icon ist zu groß.');
    const id = newId(12);
    fs.writeFileSync(path.join(store.iconDir, id + '.png'), buf);
    return id;
  };
  // Nicht mehr verwendete Icons nach 24 h löschen (frische Uploads bleiben verschont)
  function iconGc() {
    const used = new Set();
    for (const u of app.db().users) for (const id of u.iconLib || []) used.add(id); // „Eigene Icons“
    for (const b of app.db().boards) {
      if (b.icon) used.add(b.icon);
      for (const g of b.groups) {
        if (g.icon) used.add(g.icon);
        for (const l of g.links) if (l.icon) used.add(l.icon);
      }
    }
    for (const f of fs.readdirSync(store.iconDir)) {
      const p = path.join(store.iconDir, f);
      try { if (!used.has(f.replace(/\.png$/, '')) && Date.now() - fs.statSync(p).mtimeMs > 24 * 3600e3) fs.unlinkSync(p); } catch { /* egal */ }
    }
  }
  setTimeout(iconGc, 30e3).unref();
  setInterval(iconGc, 6 * 3600e3).unref();

  route('POST', '/api/icons', { limit: 1024 * 1024 }, (c) => {
    const m = /^data:image\/png;base64,([A-Za-z0-9+/=]+)$/.exec(String(c.body.dataUrl || ''));
    if (!m) fail(400, 'Erwarte PNG als data-URL.');
    limit(c, 'icon', 300);
    const id = app.saveIconPng(Buffer.from(m[1], 'base64'));
    // selbst hochgeladene/eingefügte Bilder für die Auswahl „Eigene“ merken
    if (c.body.keep === true && c.user.settings.iconLib !== false) {
      c.user.iconLib = [id, ...(c.user.iconLib || []).filter((x) => x !== id)].slice(0, 200);
      app.store.save();
    }
    return { id };
  });

  const ICON_ID = /^[A-Za-z0-9_-]{8,40}$/;
  route('GET', '/api/me/icons', (c) => {
    const list = (c.user.iconLib || []).filter((id) => ICON_ID.test(id) && fs.existsSync(path.join(store.iconDir, id + '.png')));
    return { icons: list };
  });
  route('DELETE', '/api/me/icons/:id', (c) => {
    c.user.iconLib = (c.user.iconLib || []).filter((x) => x !== c.params.id);
    app.store.save();
    return { ok: true };
  });

  // Bild-Proxy, damit Icons im Browser skaliert werden können (ohne CORS-Probleme)
  route('GET', '/api/img', async (c) => {
    limit(c, 'img', 600);
    let r;
    try {
      r = await fetcher.get(c.query.get('url') || '', { ...netFor(c.user), maxBytes: 3 * 1024 * 1024, accept: 'image/avif,image/webp,image/png,image/svg+xml,image/*;q=0.8,*/*;q=0.5' });
    } catch (e) { fail(e.code === 'EBLOCKED' ? 403 : 502, 'Bild nicht ladbar: ' + e.message); }
    const type = sniffImage(r.body, r.contentType);
    if (!type) fail(415, 'Keine Bilddatei.');
    c.res.writeHead(200, {
      'Content-Type': type, 'Content-Length': r.body.length, 'Cache-Control': 'private, max-age=3600',
      'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox", 'Content-Disposition': 'inline',
    });
    c.res.end(r.body);
  });

  // Titel + Icon-Kandidaten einer Website
  route('GET', '/api/siteinfo', async (c) => {
    let target;
    try { target = new URL(c.query.get('url') || ''); } catch { fail(400, 'Ungültige URL.'); }
    if (!/^https?:$/.test(target.protocol)) return { title: '', candidates: [] };
    limit(c, 'site', 200);
    let info = { icons: [], title: '', siteName: '' };
    let finalUrl = target.toString();
    try {
      const r = await fetcher.get(finalUrl, { ...netFor(c.user), maxBytes: 2 * 1024 * 1024, accept: 'text/html,application/xhtml+xml,*/*;q=0.5' });
      finalUrl = r.url;
      if (r.contentType.includes('html') || /<html/i.test(r.body.subarray(0, 500).toString())) info = fetcher.parseIconLinks(r.body.toString('utf8'), r.url);
    } catch { /* nicht erreichbar – Standard-Kandidaten trotzdem liefern */ }
    const { origin, hostname } = new URL(finalUrl);
    const cands = [];
    const add = (url, label) => { if (url && !cands.some((x) => x.url === url)) cands.push({ url, label }); };
    info.icons.sort((a, b) => b.size - a.size).forEach((i) => add(i.url, i.rel.includes('apple') ? 'Apple-Touch-Icon' : (i.size ? `Website-Icon ${i.size}px` : 'Website-Icon')));
    add(origin + '/apple-touch-icon.png', 'apple-touch-icon.png');
    add(origin + '/favicon.ico', 'favicon.ico');
    if (!fetcher.isPrivateHost(hostname)) {
      add(`https://www.google.com/s2/favicons?domain=${encodeURIComponent(hostname)}&sz=128`, 'Google Favicon-Dienst');
      add(`https://icons.duckduckgo.com/ip3/${encodeURIComponent(hostname)}.ico`, 'DuckDuckGo Favicon-Dienst');
    }
    return { title: info.siteName || info.title, candidates: cands.slice(0, 12) };
  });

  // ---------------------------------------------------------------- Freie Icon-Sammlungen
  const libCache = {};
  const libLoading = {};
  async function loadLib(key) {
    const lib = ICON_LIBS[key];
    const c = libCache[key];
    if (c && Date.now() - c.at < (c.names.length ? 24 * 3600e3 : 5 * 60e3)) return c.names;
    if (libLoading[key]) return libLoading[key];
    libLoading[key] = (async () => {
      const cacheFile = path.join(cfg.dataDir, `iconlib-${key}.json`);
      for (const u of lib.lists) {
        try {
          const r = await fetcher.get(u, { ...PUBLIC_NET, maxBytes: 30 * 1024 * 1024, timeout: 15000, accept: 'application/json' });
          const names = extractNames(JSON.parse(r.body.toString('utf8')), lib.dir, lib.ext);
          if (names.length) {
            fs.writeFileSync(cacheFile, JSON.stringify(names));
            return (libCache[key] = { at: Date.now(), names }).names;
          }
        } catch { /* nächste Quelle */ }
      }
      try { return (libCache[key] = { at: Date.now(), names: JSON.parse(fs.readFileSync(cacheFile, 'utf8')) }).names; } catch { /* kein Cache */ }
      return (libCache[key] = { at: Date.now(), names: [] }).names;
    })().finally(() => { delete libLoading[key]; });
    return libLoading[key];
  }

  route('GET', '/api/iconlib', async (c) => {
    const key = model.oneOf(c.query.get('source'), Object.keys(ICON_LIBS), 'dashboard');
    const q = model.str(c.query.get('q') || '', 60).toLowerCase().replace(/\s+/g, '-');
    const names = await loadLib(key);
    if (!names.length) return { available: false, results: [] };
    const starts = [], contains = [];
    if (q) {
      const flat = q.replace(/-/g, '');
      for (const n of names) {
        if (n.startsWith(q)) starts.push(n);
        else if (n.includes(q) || n.replace(/-/g, '').includes(flat)) contains.push(n);
        if (starts.length > 80) break;
      }
    }
    return { available: true, total: names.length, results: [...starts, ...contains].slice(0, 80).map((n) => ({ name: n, url: ICON_LIBS[key].url(n) })) };
  });

  route('GET', '/api/iconmatch', async (c) => {
    for (const q of c.query.getAll('q').slice(0, 4)) {
      const variants = nameVariants(q);
      for (const key of Object.keys(ICON_LIBS)) {
        const names = await loadLib(key);
        if (!names.length) continue;
        const set = libCache[key].set || (libCache[key].set = new Set(names));
        const v = variants.find((x) => set.has(x));
        if (v) return { found: true, source: key, label: ICON_LIBS[key].label, name: v, url: ICON_LIBS[key].url(v) };
      }
    }
    return { found: false };
  });

  // ---------------------------------------------------------------- Erreichbarkeit
  const reachCache = new Map(); // Regel+URL -> { at, result, pending }
  function checkReach(url, net) {
    const key = (net.allowPrivate ? 'p|' : 'n|') + url;
    const e = reachCache.get(key);
    if (e && e.pending) return e.pending;
    if (e && Date.now() - e.at < 45e3) return Promise.resolve(e.result);
    const pending = fetcher.probe(url, { ...net, timeout: 5000 })
      .then((r) => ({ state: r.code >= 500 ? 'warn' : 'up', code: r.code, ms: r.ms }))
      .catch((err) => ({ state: 'down', error: err.code === 'EBLOCKED' ? 'gesperrt' : String(err.code || err.message || 'Fehler') }))
      .then((result) => { reachCache.set(key, { at: Date.now(), result }); return result; });
    reachCache.set(key, { at: 0, pending });
    return pending;
  }
  setInterval(() => { for (const [k, e] of reachCache) if (!e.pending && Date.now() - e.at > 10 * 60e3) reachCache.delete(k); }, 5 * 60e3).unref();

  route('GET', '/api/reach', async (c) => {
    const b = getBoard(c, model.str(c.query.get('board') || '', 40));
    limit(c, 'reach', 120);
    const net = netFor(c.user);
    const jobs = [];
    for (const g of b.groups) for (const l of g.links) {
      const target = l.check === false ? '' : (l.checkUrl || l.url);
      if (/^https?:\/\//i.test(target)) jobs.push([l.id, target]);
    }
    const out = {};
    let i = 0;
    const worker = async () => { while (i < jobs.length) { const [id, url] = jobs[i++]; out[id] = await checkReach(url, net); } };
    await Promise.all(Array.from({ length: Math.min(8, jobs.length) }, worker));
    return out;
  });

  // ---------------------------------------------------------------- Overlay: darf die Seite eingebettet werden?
  const frameCache = new Map();
  function frameVerdict(h, selfOrigin) {
    const fa = /frame-ancestors([^;]*)/i.exec([].concat(h['content-security-policy'] || []).join(';'));
    if (fa) {
      const srcs = fa[1].trim().split(/\s+/).filter(Boolean);
      if (srcs.includes('*')) return { ok: true };
      if (!srcs.length || srcs.includes("'none'")) return { ok: false, reason: 'Die Seite verbietet jede Einbettung (CSP frame-ancestors).' };
      let so;
      try { so = new URL(selfOrigin); } catch { return { ok: false, reason: 'CSP frame-ancestors' }; }
      const hit = srcs.some((x) => {
        const v = x.replace(/\/+$/, '').toLowerCase();
        if (v === so.origin.toLowerCase() || v === so.host.toLowerCase() || v === so.protocol) return true;
        const wm = /^(?:https?:\/\/)?\*\.(.+)$/.exec(v);
        return !!(wm && so.hostname.endsWith('.' + wm[1].split(':')[0]));
      });
      return hit ? { ok: true } : { ok: false, reason: 'Die Seite erlaubt Einbettung nur auf eigenen Seiten (CSP frame-ancestors).' };
    }
    const xfo = String(h['x-frame-options'] || '').toLowerCase();
    if (xfo.includes('deny')) return { ok: false, reason: 'Die Seite verbietet jede Einbettung (X-Frame-Options: DENY).' };
    if (xfo.includes('sameorigin')) return { ok: false, reason: 'Die Seite erlaubt Einbettung nur auf eigenen Seiten (X-Frame-Options: SAMEORIGIN).' };
    return { ok: true };
  }
  route('GET', '/api/frame-check', async (c) => {
    limit(c, 'frame', 300);
    const selfOrigin = sessions.selfOrigin(c.req);
    const net = netFor(c.user);
    const out = {};
    await Promise.all(c.query.getAll('url').slice(0, 60).map(async (u) => {
      if (!/^https?:\/\//i.test(u)) { out[u] = { ok: null }; return; }
      const key = (net.allowPrivate ? 'p|' : 'n|') + u;
      const e = frameCache.get(key);
      if (e && Date.now() - e.at < 3600e3) { out[u] = e.v; return; }
      let v;
      try { v = frameVerdict((await fetcher.headers(u, net)).headers, selfOrigin); } catch { v = { ok: null, reason: 'Nicht prüfbar' }; }
      if (frameCache.size > 5000) frameCache.clear();
      frameCache.set(key, { at: Date.now(), v });
      out[u] = v;
    }));
    return out;
  });
};
