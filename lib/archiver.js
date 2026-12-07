'use strict';
/*
 * Archiver: erzeugt eine eigenständige HTML-Kopie einer Webseite (ähnlich SingleFile / archive.org).
 * - Skripte, Frames, Ereignis-Attribute werden entfernt (Archiv ist rein statisch)
 * - Stylesheets, Bilder und Schriften werden als data:-URIs eingebettet
 * - Links zeigen weiterhin auf die Originalseiten
 * Ohne externe Abhängigkeiten (arbeitet mit regulären Ausdrücken auf dem HTML).
 */
const fetcher = require('./fetcher');

const MAX_RES = 3 * 1024 * 1024;   // pro Ressource
const MAX_COUNT = 400;             // Ressourcen pro Archiv

function decodeHtml(buf, contentType) {
  let cs = (/charset=([\w-]+)/i.exec(contentType || '') || [])[1];
  if (!cs) {
    const head = buf.subarray(0, 4096).toString('latin1');
    cs = (/<meta[^>]+charset=["']?([\w-]+)/i.exec(head) || [])[1];
  }
  cs = (cs || 'utf-8').toLowerCase();
  try { return new TextDecoder(cs).decode(buf); } catch { return buf.toString('utf8'); }
}

const entityDecode = (s) => String(s).replace(/&amp;/g, '&').replace(/&#x2F;/gi, '/').replace(/&#47;/g, '/').replace(/&quot;/g, '"').replace(/&#39;/g, "'");
const attrEscape = (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
const htmlEscape = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function parseAttrs(tag) {
  const inner = tag.replace(/^<\s*[\w-]+/, '').replace(/\/?>$/, '');
  const out = [];
  const re = /([^\s"'=<>\/]+)(?:\s*=\s*("([^"]*)"|'([^']*)'|([^\s>]+)))?/g;
  let m;
  while ((m = re.exec(inner))) out.push([m[1].toLowerCase(), m[2] === undefined ? null : (m[3] ?? m[4] ?? m[5] ?? '')]);
  return out;
}
function buildTag(name, attrs, selfClose) {
  return '<' + name + attrs.map(([k, v]) => (v === null ? ' ' + k : ` ${k}="${attrEscape(v)}"`)).join('') + (selfClose ? ' />' : '>');
}
const getAttr = (attrs, k) => { const a = attrs.find((x) => x[0] === k); return a ? a[1] : null; };
const setAttr = (attrs, k, v) => { const a = attrs.find((x) => x[0] === k); if (a) a[1] = v; else attrs.push([k, v]); };
const delAttr = (attrs, ...ks) => attrs.filter((x) => !ks.includes(x[0]));

function guessType(url, ct) {
  const t = String(ct || '').split(';')[0].trim().toLowerCase();
  if (t && t !== 'application/octet-stream' && t !== 'binary/octet-stream') return t;
  const ext = (/\.([a-z0-9]{2,5})(?:[?#]|$)/i.exec(url) || [])[1] || '';
  return ({
    png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', avif: 'image/avif', svg: 'image/svg+xml', ico: 'image/x-icon',
    woff2: 'font/woff2', woff: 'font/woff', ttf: 'font/ttf', otf: 'font/otf', eot: 'application/vnd.ms-fontobject', css: 'text/css',
  })[ext.toLowerCase()] || 'application/octet-stream';
}

class Job {
  constructor({ insecureTls = false, allowPrivate = false, maxTotal = 40 * 1024 * 1024 } = {}) {
    this.cache = new Map();
    this.total = 0;
    this.count = 0;
    this.errors = 0;
    this.maxTotal = maxTotal;
    this.net = { insecureTls, allowPrivate };
    this.active = 0;
    this.queue = [];
  }
  async limit(fn) {
    if (this.active >= 6) await new Promise((r) => this.queue.push(r));
    this.active++;
    try { return await fn(); } finally { this.active--; const n = this.queue.shift(); if (n) n(); }
  }
  /** Lädt eine Ressource und liefert eine data:-URI (oder die absolute URL, wenn nicht möglich). */
  dataUri(url) {
    if (!/^https?:/i.test(url)) return Promise.resolve(url);
    if (this.cache.has(url)) return this.cache.get(url);
    const p = this.limit(async () => {
      if (this.count >= MAX_COUNT || this.total >= this.maxTotal) return url;
      this.count++;
      try {
        const r = await fetcher.get(url, { maxBytes: MAX_RES, timeout: 15000, ...this.net });
        if (this.total + r.body.length > this.maxTotal) return url;
        this.total += r.body.length;
        return `data:${guessType(url, r.contentType)};base64,${r.body.toString('base64')}`;
      } catch { this.errors++; return url; }
    });
    this.cache.set(url, p);
    return p;
  }
  async text(url) {
    try {
      const r = await this.limit(() => fetcher.get(url, { maxBytes: MAX_RES, timeout: 15000, ...this.net, accept: 'text/css,*/*;q=0.1' }));
      this.total += r.body.length;
      return decodeHtml(r.body, r.contentType);
    } catch { this.errors++; return null; }
  }
}

const abs = (u, base) => {
  const v = entityDecode(String(u || '').trim());
  if (!v || /^(data|blob|javascript|about|mailto|tel):/i.test(v) || v.startsWith('#')) return v;
  try { return new URL(v, base).toString(); } catch { return v; }
};

/** CSS: @import einbetten und url(...) durch data:-URIs ersetzen. */
async function processCss(css, base, job, depth = 0) {
  // @import
  const imports = [];
  css = css.replace(/@import\s+(?:url\()?\s*["']?([^"')\s;]+)["']?\s*\)?([^;]*);/gi, (m, u, media) => {
    const key = `\u0000IMPORT${imports.length}\u0000`;
    imports.push({ url: abs(u, base), media: media.trim() });
    return key;
  });
  for (let i = 0; i < imports.length; i++) {
    let inner = '';
    if (depth < 3) {
      const t = await job.text(imports[i].url);
      if (t) inner = await processCss(t, imports[i].url, job, depth + 1);
    }
    if (inner && imports[i].media) inner = `@media ${imports[i].media} {\n${inner}\n}`;
    css = css.replace(`\u0000IMPORT${i}\u0000`, () => inner);
  }
  // url(...)
  const urls = new Map();
  css.replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/gi, (m, q, u) => {
    const a = abs(u, base);
    if (/^https?:/i.test(a)) urls.set(u, a);
    return m;
  });
  const resolved = new Map();
  await Promise.all([...urls].map(async ([orig, a]) => resolved.set(orig, await job.dataUri(a))));
  return css.replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/gi, (m, q, u) => {
    if (resolved.has(u)) return `url("${resolved.get(u)}")`;
    const a = abs(u, base);
    return /^https?:/i.test(a) ? `url("${a}")` : m;
  });
}

function pickSrcset(srcset, base) {
  let best = null, bestW = -1;
  for (const part of String(srcset).split(/,\s+(?=\S)/)) {
    const [u, d] = part.trim().split(/\s+/);
    if (!u) continue;
    let w = 1;
    if (d && /w$/.test(d)) w = parseInt(d, 10);
    else if (d && /x$/.test(d)) w = parseFloat(d) * 1000;
    if (w > 1800 && best) continue; // nicht unnötig riesig
    if (w > bestW) { best = u; bestW = w; }
  }
  return best ? abs(best, base) : null;
}

/** Ersetzt asynchron alle Treffer eines regulären Ausdrucks. */
async function replaceAsync(str, re, fn) {
  const jobs = [];
  str.replace(re, (...args) => { jobs.push(fn(...args)); return args[0]; });
  const results = await Promise.all(jobs);
  let i = 0;
  return str.replace(re, () => results[i++]);
}

/**
 * Archiviert eine Seite.
 * @param {string} url Original-URL
 * @param {object} opt { html?: bereits erfasstes HTML (z. B. aus der Browser-Erweiterung), insecureTls, allowPrivate, maxTotal }
 */
async function archive(url, opt = {}) {
  const job = new Job(opt);
  let html = opt.html;
  let base = url;
  let source = 'server';
  if (!html) {
    const r = await fetcher.get(url, { maxBytes: 10 * 1024 * 1024, timeout: 20000, ...job.net, accept: 'text/html,application/xhtml+xml,*/*;q=0.5' });
    if (!/html|xml/.test(r.contentType) && !/<html|<body|<!doctype/i.test(r.body.subarray(0, 2000).toString('latin1'))) {
      throw new Error('Keine HTML-Seite (' + (r.contentType || 'unbekannter Typ') + ')');
    }
    html = decodeHtml(r.body, r.contentType);
    base = r.url;
  } else source = 'browser';

  const baseTag = /<base\s[^>]*href\s*=\s*["']?([^"'\s>]+)/i.exec(html);
  if (baseTag) base = abs(baseTag[1], base);
  const title = (/<title[^>]*>([\s\S]{0,300}?)<\/title>/i.exec(html) || [])[1] || '';

  // 1) Aktive Inhalte entfernen
  html = html
    .replace(/<script\b[\s\S]*?<\/script\s*>/gi, '')
    .replace(/<script\b[^>]*\/?>/gi, '')
    .replace(/<noscript\b[\s\S]*?<\/noscript\s*>/gi, '')
    .replace(/<(iframe|frame|object|embed|applet|portal)\b[\s\S]*?<\/\1\s*>/gi, '')
    .replace(/<(iframe|frame|frameset|object|embed|applet|portal)\b[^>]*>/gi, '')
    .replace(/<base\b[^>]*>/gi, '')
    .replace(/<meta\b[^>]*(http-equiv\s*=\s*["']?(refresh|content-security-policy|set-cookie))[^>]*>/gi, '')
    .replace(/<meta\b[^>]*charset[^>]*>/gi, '');

  // 2) Stylesheets einbetten
  html = await replaceAsync(html, /<link\b[^>]*>/gi, async (tag) => {
    const attrs = parseAttrs(tag);
    const rel = (getAttr(attrs, 'rel') || '').toLowerCase();
    const href = getAttr(attrs, 'href');
    if (/\bstylesheet\b/.test(rel) && href && !/\balternate\b/.test(rel)) {
      const u = abs(href, base);
      const css = await job.text(u);
      if (css === null) return '';
      const media = getAttr(attrs, 'media');
      return `<style${media ? ` media="${attrEscape(media)}"` : ''}>\n${(await processCss(css, u, job)).replace(/<\/style/gi, '<\\/style')}\n</style>`;
    }
    if (/\bicon\b/.test(rel) && href) {
      return buildTag('link', [['rel', 'icon'], ['href', await job.dataUri(abs(href, base))]]);
    }
    return ''; // preload, manifest, alternate usw. entfernen
  });
  html = await replaceAsync(html, /(<style\b[^>]*>)([\s\S]*?)(<\/style\s*>)/gi, async (m, open, css, close) => open + await processCss(css, base, job) + close);

  // 3) Elemente mit Ressourcen / Links
  html = await replaceAsync(html, /<(img|source|video|audio|input|a|area|form|track|use|image|link|body|table|td|th)\b[^>]*>/gi, async (tag, name) => {
    let attrs = parseAttrs(tag);
    const n = name.toLowerCase();
    const selfClose = /\/>$/.test(tag);
    attrs = attrs.filter(([k]) => !/^on/.test(k));
    if (n === 'img' || n === 'source' || n === 'input') {
      const lazy = getAttr(attrs, 'data-src') || getAttr(attrs, 'data-lazy-src') || getAttr(attrs, 'data-original');
      const lazySet = getAttr(attrs, 'data-srcset') || getAttr(attrs, 'data-lazy-srcset');
      let src = getAttr(attrs, 'src');
      if (lazy && (!src || /^data:image\/(gif|svg)/i.test(src) || /blank|placeholder|spacer/i.test(src))) src = lazy;
      const set = getAttr(attrs, 'srcset') || lazySet;
      const fromSet = set ? pickSrcset(set, base) : null;
      if (n === 'source') {
        if (fromSet || src) { attrs = delAttr(attrs, 'srcset', 'data-srcset', 'sizes', 'src'); setAttr(attrs, 'srcset', await job.dataUri(fromSet || abs(src, base))); }
      } else if (src || fromSet) {
        const target = fromSet || abs(src, base);
        attrs = delAttr(attrs, 'srcset', 'data-srcset', 'data-src', 'data-lazy-src', 'data-lazy-srcset', 'sizes', 'loading', 'decoding');
        setAttr(attrs, 'src', await job.dataUri(target));
      }
    } else if (n === 'video') {
      const poster = getAttr(attrs, 'poster');
      if (poster) setAttr(attrs, 'poster', await job.dataUri(abs(poster, base)));
      attrs = delAttr(attrs, 'src', 'autoplay');
    } else if (n === 'audio' || n === 'track') {
      attrs = delAttr(attrs, 'src', 'autoplay');
    } else if (n === 'a' || n === 'area') {
      const href = getAttr(attrs, 'href');
      if (href !== null) {
        const a = abs(href, base);
        setAttr(attrs, 'href', /^javascript:/i.test(a) ? '#' : a);
        if (/^https?:/i.test(a)) { setAttr(attrs, 'target', '_blank'); setAttr(attrs, 'rel', 'noopener noreferrer'); }
      }
    } else if (n === 'form') {
      attrs = delAttr(attrs, 'action');
    } else if (n === 'use' || n === 'image') {
      for (const k of ['href', 'xlink:href']) {
        const v = getAttr(attrs, k);
        if (v && !v.startsWith('#')) setAttr(attrs, k, await job.dataUri(abs(v, base)));
      }
    } else if (n === 'link') {
      return '';
    }
    const bg = getAttr(attrs, 'background');
    if (bg) setAttr(attrs, 'background', await job.dataUri(abs(bg, base)));
    const href = getAttr(attrs, 'href');
    if (href && /^\s*javascript:/i.test(href)) setAttr(attrs, 'href', '#');
    return buildTag(name, attrs, selfClose);
  });

  // Inline-Styles in sonstigen Elementen (z. B. Hintergrundbilder)
  html = await replaceAsync(html, /\sstyle\s*=\s*(?:"([^"]*url\([^"]*)"|'([^']*url\([^']*)')/gi, async (m, st1, st2) =>
    ` style="${attrEscape(await processCss(entityDecode(st1 ?? st2), base, job))}"`);
  // Ereignis-Attribute überall entfernen (mehrere pro Element möglich)
  for (let i = 0; i < 12; i++) {
    const before = html;
    html = html.replace(/(<[a-z][\w:-]*\b[^>]*?)\s+on[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, (m, pre) => pre);
    if (html === before) break;
  }

  // 4) Kopfzeile + Zeichensatz
  const when = new Date();
  const banner = `<div id="linkdash-archive-banner" style="all:initial;display:block;position:relative;z-index:2147483647;font:13px/1.4 system-ui,-apple-system,'Segoe UI',sans-serif;background:#15181c;color:#e9e6df;padding:8px 14px;border-bottom:2px solid #e0a43a">`
    + `<span style="all:unset;font-weight:600;color:#e0a43a">LinkDash-Archiv</span> <span style="all:unset;color:#a7a59e">· ${htmlEscape(when.toLocaleString('de-DE'))} · ${source === 'browser' ? 'aus dem Browser erfasst' : 'vom Server abgerufen'} ·</span> `
    + `<a href="${attrEscape(url)}" target="_blank" rel="noopener noreferrer" style="all:unset;color:#e9e6df;text-decoration:underline;cursor:pointer;word-break:break-all">${htmlEscape(url)}</a></div>`;
  if (/<head\b[^>]*>/i.test(html)) html = html.replace(/<head\b[^>]*>/i, (m) => `${m}<meta charset="utf-8"><meta name="linkdash-archive" content="${attrEscape(url)}">`);
  else html = `<head><meta charset="utf-8"></head>` + html;
  if (/<body\b[^>]*>/i.test(html)) html = html.replace(/<body\b[^>]*>/i, (m) => m + banner);
  else html = banner + html;
  if (!/^\s*<!doctype/i.test(html)) html = '<!DOCTYPE html>\n' + html;

  return {
    html,
    title: entityDecode(title.trim()).slice(0, 200),
    source,
    resources: job.count,
    failed: job.errors,
    bytes: Buffer.byteLength(html),
  };
}

module.exports = { archive };
