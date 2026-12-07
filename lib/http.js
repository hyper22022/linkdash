'use strict';
// HTTP-Grundlagen: Router, JSON-Antworten (ETag + gzip), Body-Parser, statische Dateien aus dem Speicher.
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const crypto = require('crypto');

class HttpError extends Error {
  constructor(status, message, extra) { super(message); this.status = status; this.extra = extra; }
}
const fail = (status, msg, extra) => { throw new HttpError(status, msg, extra); };

const etagOf = (buf) => '"' + crypto.createHash('sha1').update(buf).digest('base64url').slice(0, 22) + '"';
const acceptsGzip = (req) => /\bgzip\b/.test(String(req.headers['accept-encoding'] || ''));
const acceptsBr = (req) => /\bbr\b/.test(String(req.headers['accept-encoding'] || ''));

// ---------------------------------------------------------------- Router
function createRouter() {
  const routes = [];
  const route = (method, pattern, opts, handler) => {
    if (typeof opts === 'function') { handler = opts; opts = {}; }
    const keys = [];
    const re = new RegExp('^' + pattern.replace(/:(\w+)/g, (_, k) => { keys.push(k); return '([^/]+)'; }) + '$');
    routes.push({ method, re, keys, handler, auth: opts.auth || 'user', limit: opts.limit || 256 * 1024, token: !!opts.token });
  };
  const match = (method, p) => {
    let pathMatch = false;
    for (const r of routes) {
      const m = r.re.exec(p);
      if (!m) continue;
      pathMatch = true;
      if (r.method !== method) continue;
      const params = {};
      r.keys.forEach((k, i) => { params[k] = m[i + 1]; });
      return { r, params };
    }
    return pathMatch ? { methodNotAllowed: true } : null;
  };
  return { route, match };
}

// ---------------------------------------------------------------- Antworten
function sendJson(req, res, status, obj) {
  let body = Buffer.from(JSON.stringify(obj));
  const headers = {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'",
  };
  if (req.method === 'GET' && status === 200) {
    const tag = etagOf(body);
    headers.ETag = tag;
    headers['Cache-Control'] = 'private, no-cache';
    if (req.headers['if-none-match'] === tag) { res.writeHead(304, headers); return res.end(); }
  }
  if (body.length > 1400 && acceptsGzip(req)) {
    body = zlib.gzipSync(body, { level: 6 });
    headers['Content-Encoding'] = 'gzip';
    headers.Vary = 'Accept-Encoding';
  }
  headers['Content-Length'] = body.length;
  res.writeHead(status, headers);
  res.end(body);
}

function sendText(res, status, text, extra = {}) {
  res.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', ...extra });
  res.end(text);
}

function readJson(req, limit) {
  return new Promise((resolve, reject) => {
    const len = parseInt(req.headers['content-length'] || '0', 10);
    if (len > limit) { req.resume(); return reject(new HttpError(413, 'Anfrage zu groß.')); }
    const chunks = [];
    let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) { reject(new HttpError(413, 'Anfrage zu groß.')); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => {
      if (!size) return resolve({});
      if (!/^application\/json\b/i.test(String(req.headers['content-type'] || ''))) return reject(new HttpError(415, 'Erwarte application/json.'));
      try {
        const v = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        resolve(v && typeof v === 'object' ? v : {});
      } catch { reject(new HttpError(400, 'Ungültiges JSON.')); }
    });
    req.on('error', reject);
  });
}

// ---------------------------------------------------------------- Statische Dateien
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.json': 'application/json',
  '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2',
};

/**
 * Lädt alle Dateien aus dir einmalig, komprimiert sie und versieht index.html mit Versions-Parametern
 * (?v=<hash>) – dadurch dürfen Browser Skripte/Styles dauerhaft zwischenspeichern.
 */
function createStatic(dir, { indexHeaders = {} } = {}) {
  const files = new Map();
  const add = (rel, buf) => {
    const ext = path.extname(rel);
    const compressible = /\.(html|js|css|svg|json|webmanifest)$/.test(rel);
    files.set(rel, {
      buf, type: MIME[ext] || 'application/octet-stream', etag: etagOf(buf),
      gz: compressible ? zlib.gzipSync(buf, { level: 9 }) : null,
      br: compressible ? zlib.brotliCompressSync(buf) : null,
    });
  };
  const walk = (d, base = '') => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const rel = base + '/' + e.name;
      if (e.isDirectory()) walk(path.join(d, e.name), rel);
      else if (rel !== '/index.html') add(rel, fs.readFileSync(path.join(d, e.name)));
    }
  };
  walk(dir);
  let index = fs.readFileSync(path.join(dir, 'index.html'), 'utf8');
  index = index.replace(/(src|href)="(\/[^"?#]+)"/g, (m, attr, rel) => (files.has(rel) ? `${attr}="${rel}?v=${files.get(rel).etag.slice(1, 11)}"` : m));
  add('/index.html', Buffer.from(index));
  const versionOf = (rel) => (files.has(rel) ? files.get(rel).etag.slice(1, 11) : '');

  function serve(req, res, pathname, search) {
    let rel = pathname;
    if (rel === '/' || !path.extname(rel)) rel = '/index.html'; // App-Routen → index.html
    const f = files.get(rel);
    if (!f) return sendText(res, 404, 'Nicht gefunden');
    const headers = { 'Content-Type': f.type, ETag: f.etag, Vary: 'Accept-Encoding' };
    if (rel === '/index.html') Object.assign(headers, indexHeaders, { 'Cache-Control': 'no-cache' });
    else headers['Cache-Control'] = /[?&]v=/.test(search) ? 'public, max-age=31536000, immutable' : 'public, max-age=3600';
    if (rel.endsWith('.svg')) headers['Content-Security-Policy'] = "default-src 'none'; style-src 'unsafe-inline'";
    if (req.headers['if-none-match'] === f.etag) { res.writeHead(304, headers); return res.end(); }
    let body = f.buf;
    if (f.br && acceptsBr(req)) { body = f.br; headers['Content-Encoding'] = 'br'; }
    else if (f.gz && acceptsGzip(req)) { body = f.gz; headers['Content-Encoding'] = 'gzip'; }
    headers['Content-Length'] = body.length;
    res.writeHead(200, headers);
    res.end(req.method === 'HEAD' ? undefined : body);
  }
  return { serve, versionOf };
}

module.exports = { HttpError, fail, createRouter, sendJson, sendText, readJson, createStatic };
