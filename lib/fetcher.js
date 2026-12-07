'use strict';
/*
 * HTTP(S)-Client für Server-Abrufe (Icons, Seiteninfo, Erreichbarkeit, Archiv).
 * Sicherheit (SSRF-Schutz): Ziel-IP wird NACH der Namensauflösung geprüft (auch bei Weiterleitungen),
 * Link-Local/Cloud-Metadaten/Multicast sind immer gesperrt, private Netze nur mit allowPrivate.
 * Optional über HTTPS_PROXY/HTTP_PROXY (NO_PROXY wird beachtet). Größen- und Zeitlimits.
 */
const http = require('http');
const https = require('https');
const tls = require('tls');
const net = require('net');
const dns = require('dns');
const zlib = require('zlib');

const env = process.env;
const UA = 'Mozilla/5.0 (compatible; LinkDash)';

// ---------------------------------------------------------------- Netzwerkregeln
const BLOCKED = new net.BlockList();
[['0.0.0.0', 8], ['169.254.0.0', 16], ['224.0.0.0', 4], ['240.0.0.0', 4]].forEach(([a, p]) => BLOCKED.addSubnet(a, p, 'ipv4'));
[['::', 128], ['fe80::', 10], ['ff00::', 8], ['fd00:ec2::', 32]].forEach(([a, p]) => BLOCKED.addSubnet(a, p, 'ipv6'));
const PRIVATE = new net.BlockList();
[['10.0.0.0', 8], ['172.16.0.0', 12], ['192.168.0.0', 16], ['127.0.0.0', 8], ['100.64.0.0', 10], ['198.18.0.0', 15]].forEach(([a, p]) => PRIVATE.addSubnet(a, p, 'ipv4'));
[['::1', 128], ['fc00::', 7], ['64:ff9b::', 96]].forEach(([a, p]) => PRIVATE.addSubnet(a, p, 'ipv6'));

/** 'blocked' | 'private' | 'public' */
function classify(ip) {
  let addr = String(ip).replace(/^\[|\]$/g, '').replace(/%.*$/, '');
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(addr);
  if (mapped) addr = mapped[1];
  const fam = net.isIP(addr);
  if (!fam) return 'blocked';
  const type = fam === 4 ? 'ipv4' : 'ipv6';
  if (BLOCKED.check(addr, type)) return 'blocked';
  if (PRIVATE.check(addr, type)) return 'private';
  return 'public';
}

class BlockedError extends Error {
  constructor(msg) { super(msg); this.code = 'EBLOCKED'; }
}
function assertAllowed(ip, allowPrivate) {
  const c = classify(ip);
  if (c === 'blocked') throw new BlockedError('Ziel-Adresse ist gesperrt');
  if (c === 'private' && !allowPrivate) throw new BlockedError('Private Netze sind für Abrufe nicht freigegeben');
}

/** Namensauflösung mit Prüfung jeder Adresse (schützt auch vor DNS-Rebinding: verbunden wird mit der geprüften IP). */
function safeLookup(allowPrivate) {
  return (hostname, opts, cb) => {
    if (typeof opts === 'function') { cb = opts; opts = {}; }
    dns.lookup(hostname, { all: true, family: opts.family || 0, hints: opts.hints }, (err, addrs) => {
      if (err) return cb(err);
      try { addrs.forEach((a) => assertAllowed(a.address, allowPrivate)); } catch (e) { return cb(e); }
      if (opts.all) return cb(null, addrs);
      cb(null, addrs[0].address, addrs[0].family);
    });
  };
}

function isPrivateHost(host) {
  const h = String(host).replace(/^\[|\]$/g, '').toLowerCase();
  if (net.isIP(h)) return classify(h) !== 'public';
  return h === 'localhost' || !h.includes('.') || /\.(lan|local|home|internal|intranet|localdomain|fritz\.box|home\.arpa)$/.test(h);
}

function proxyFor(u) {
  const p = u.protocol === 'https:' ? (env.HTTPS_PROXY || env.https_proxy) : (env.HTTP_PROXY || env.http_proxy);
  if (!p || isPrivateHost(u.hostname)) return null;
  const host = u.hostname.toLowerCase();
  const no = String(env.NO_PROXY || env.no_proxy || '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
  if (no.some((n) => n === '*' || host === n.replace(/^\./, '') || host.endsWith(n.startsWith('.') ? n : '.' + n))) return null;
  try { return new URL(p); } catch { return null; }
}

// ---------------------------------------------------------------- Anfrage öffnen
async function open(u, { method = 'GET', timeout = 8000, insecureTls = false, allowPrivate = false, headers = {} }) {
  if (!['http:', 'https:'].includes(u.protocol)) throw new BlockedError('Nur http/https erlaubt');
  if (u.username || u.password) throw new BlockedError('Zugangsdaten in Adressen sind nicht erlaubt');
  const host = u.hostname.replace(/^\[|\]$/g, '');
  const literal = net.isIP(host);
  if (literal) assertAllowed(host, allowPrivate);
  const proxy = proxyFor(u);
  if (proxy && !literal) {
    // Über Proxy wird nicht selbst verbunden – Ziel trotzdem vorab prüfen
    const addrs = await dns.promises.lookup(host, { all: true });
    addrs.forEach((a) => assertAllowed(a.address, allowPrivate));
  }
  const isHttps = u.protocol === 'https:';
  const port = u.port || (isHttps ? 443 : 80);
  const servername = literal ? undefined : host;
  return new Promise((resolve, reject) => {
    const fire = (opts, mod) => {
      const req = mod.request(opts, (res) => resolve({ res, req }));
      req.on('timeout', () => req.destroy(new Error('Zeitüberschreitung')));
      req.on('error', reject);
      req.end();
    };
    const base = { method, timeout, headers, rejectUnauthorized: !insecureTls, servername };
    if (!proxy) return fire({ ...base, hostname: host, port, path: u.pathname + u.search, lookup: safeLookup(allowPrivate) }, isHttps ? https : http);
    const auth = proxy.username ? { 'Proxy-Authorization': 'Basic ' + Buffer.from(`${decodeURIComponent(proxy.username)}:${decodeURIComponent(proxy.password)}`).toString('base64') } : {};
    if (!isHttps) return fire({ ...base, hostname: proxy.hostname, port: proxy.port || 80, path: u.toString(), headers: { ...headers, ...auth, Host: u.host } }, http);
    const creq = http.request({ hostname: proxy.hostname, port: proxy.port || 80, method: 'CONNECT', path: `${host}:${port}`, headers: { Host: `${host}:${port}`, ...auth }, timeout });
    creq.on('connect', (res, socket) => {
      if (res.statusCode !== 200) { socket.destroy(); return reject(new Error('Proxy: HTTP ' + res.statusCode)); }
      fire({ ...base, hostname: host, port, path: u.pathname + u.search, createConnection: () => tls.connect({ socket, servername, rejectUnauthorized: !insecureTls }) }, https);
    });
    creq.on('timeout', () => creq.destroy(new Error('Zeitüberschreitung (Proxy)')));
    creq.on('error', reject);
    creq.end();
  });
}

function parse(url) {
  try { return new URL(url); } catch { throw new BlockedError('Ungültige URL'); }
}

/** GET mit Weiterleitungen, Dekomprimierung und Größenlimit. */
async function get(url, opts = {}) {
  const { maxBytes = 2 * 1024 * 1024, redirects = 5, accept = '*/*' } = opts;
  const u = parse(url);
  const { res, req } = await open(u, { ...opts, headers: { 'User-Agent': UA, Accept: accept, 'Accept-Encoding': 'gzip, deflate, br' } });
  const status = res.statusCode || 0;
  if (status >= 300 && status < 400 && res.headers.location) {
    res.resume();
    if (redirects <= 0) throw new Error('Zu viele Weiterleitungen');
    return get(new URL(res.headers.location, u).toString(), { ...opts, redirects: redirects - 1 });
  }
  if (status < 200 || status >= 300) { res.resume(); throw new Error('HTTP ' + status); }
  const enc = String(res.headers['content-encoding'] || '').toLowerCase();
  const stream = enc === 'gzip' ? res.pipe(zlib.createGunzip()) : enc === 'deflate' ? res.pipe(zlib.createInflate())
    : enc === 'br' ? res.pipe(zlib.createBrotliDecompress()) : res;
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    stream.on('data', (c) => {
      size += c.length;
      if (size > maxBytes) { req.destroy(); reject(new Error('Antwort zu groß')); return; }
      chunks.push(c);
    });
    stream.on('end', () => resolve({ url: u.toString(), status, contentType: String(res.headers['content-type'] || '').toLowerCase(), body: Buffer.concat(chunks) }));
    stream.on('error', reject);
  });
}

/** Erreichbarkeit: HEAD (bei 405/501 GET), Weiterleitungen werden nicht verfolgt. */
async function probe(url, opts = {}) {
  const u = parse(url);
  const t0 = Date.now();
  const once = async (method) => {
    const { res, req } = await open(u, { timeout: 5000, ...opts, method, headers: { 'User-Agent': UA, Accept: '*/*' } });
    res.resume();
    req.destroy();
    return res.statusCode || 0;
  };
  let code = await once('HEAD');
  if (code === 405 || code === 501) code = await once('GET');
  return { code, ms: Date.now() - t0 };
}

/** Folgt Weiterleitungen per GET und liefert nur die Kopfzeilen der Zielseite. */
async function headers(url, opts = {}) {
  const { redirects = 5 } = opts;
  const u = parse(url);
  const { res, req } = await open(u, { timeout: 6000, ...opts, headers: { 'User-Agent': UA, Accept: 'text/html,*/*;q=0.5' } });
  const status = res.statusCode || 0;
  const h = res.headers;
  res.resume();
  req.destroy();
  if (status >= 300 && status < 400 && h.location && redirects > 0) {
    return headers(new URL(h.location, u).toString(), { ...opts, redirects: redirects - 1 });
  }
  return { url: u.toString(), status, headers: h };
}

/** Icon-Kandidaten und Titel aus dem HTML einer Seite. */
function parseIconLinks(html, baseUrl) {
  const out = [];
  const head = html.slice(0, 200000);
  const tagRe = /<link\b[^>]*>/gi;
  let m;
  while ((m = tagRe.exec(head))) {
    const tag = m[0];
    const attr = (name) => {
      const r = new RegExp(name + '\\s*=\\s*("([^"]*)"|\'([^\']*)\'|([^\\s>]+))', 'i').exec(tag);
      return r ? (r[2] ?? r[3] ?? r[4] ?? '') : '';
    };
    const rel = attr('rel').toLowerCase();
    if (!/(^|\s)(icon|apple-touch-icon|apple-touch-icon-precomposed|mask-icon|fluid-icon)(\s|$)/.test(rel)) continue;
    const href = attr('href');
    if (!href || (href.startsWith('data:') && href.length > 200000)) continue;
    let abs;
    try { abs = new URL(href.replace(/&amp;/g, '&'), baseUrl).toString(); } catch { continue; }
    if (!/^(https?|data):/i.test(abs)) continue;
    const sizes = attr('sizes');
    const size = /(\d+)x\d+/i.test(sizes) ? parseInt(/(\d+)x/i.exec(sizes)[1], 10) : (rel.includes('apple') ? 180 : 0);
    out.push({ url: abs, rel, size });
  }
  const decode = (s) => s.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n)).trim();
  const title = (/<title[^>]*>([^<]{0,200})<\/title>/i.exec(head) || [])[1];
  const site = (/<meta[^>]+property=["']og:site_name["'][^>]+content=["']([^"']{0,120})["']/i.exec(head) || [])[1];
  return { icons: out, title: title ? decode(title) : '', siteName: site ? decode(site) : '' };
}

module.exports = { get, probe, headers, parseIconLinks, classify, isPrivateHost, BlockedError };
