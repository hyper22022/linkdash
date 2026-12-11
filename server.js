'use strict';
/*
 * LinkDash – selbst gehostetes Link-Dashboard mit Lesezeichen, Archiv und 2FA.
 * Node.js >= 20, keine externen Abhängigkeiten. Konfiguration: siehe .env.example.
 */
const http = require('http');
const fs = require('fs');
const path = require('path');

const cfg = require('./lib/config');
const log = require('./lib/log');
const sec = require('./lib/security');
const model = require('./lib/model');
const { Store } = require('./lib/store');
const { HttpError, fail, createRouter, sendJson, sendText, readJson, createStatic } = require('./lib/http');

// ---------------------------------------------------------------- Grundlagen
const store = new Store(cfg.dataDir);
sec.initKeys(cfg);
model.init(store);
const db = () => store.data;
const router = createRouter();
const sessions = require('./lib/session')({ cfg, store });
const mfa = require('./lib/mfa')({ store, log, fail });

const app = {
  cfg, log, store, db, model, sessions, mfa, fail, sendText,
  route: router.route,
  limiter: new sec.RateLimiter(),
  /** Dürfen Server-Abrufe dieses Benutzers private Netze erreichen? (OUTBOUND_PRIVATE) */
  allowPrivateFor: (u) => cfg.outboundPrivate === 'all' || (cfg.outboundPrivate === 'admin' && !!u && u.role === 'admin'),
};
app.archive = require('./lib/archive')({ cfg, store, log, allowPrivateFor: app.allowPrivateFor, sendText });

app.createUser = async ({ username, password, role, displayName }) => {
  if (model.userByName(username)) fail(409, 'Dieser Benutzername ist bereits vergeben.');
  const passHash = await sec.hashPassword(password);
  if (model.userByName(username)) fail(409, 'Dieser Benutzername ist bereits vergeben.');
  const u = {
    id: sec.newId(), username, displayName: model.str(displayName, 60) || username, role: role === 'admin' ? 'admin' : 'user',
    passHash, totp: { enabled: false, secret: null, pending: null, lastStep: -1 }, recovery: [], tokens: [],
    settings: { ...model.DEFAULT_SETTINGS }, disabled: false, createdAt: Date.now(),
  };
  db().users.push(u);
  const start = model.createBoard(u.id, { name: 'Start', emoji: '🏠' });
  model.ensureInbox(u);
  u.settings.boardOrder = [start.id];
  store.save();
  return u;
};

// Datenbestand auf aktuellen Stand bringen
for (const u of db().users) { u.tokens ||= []; u.recovery ||= []; u.settings = model.cleanSettings(null, u.settings); }
mfa.migrate(db().users);

app.oidc = require('./lib/oidc')({ cfg, env: process.env, store, model, sessions, limiter: app.limiter, log, createUser: app.createUser, sec });

for (const name of ['auth', 'account', 'boards', 'media', 'archive', 'ext', 'admin']) require(`./routes/${name}`)(app);

// ---------------------------------------------------------------- HTTP
const CSP = [
  "default-src 'self'", "script-src 'self'", "style-src 'self'", "img-src 'self' data: blob:", "connect-src 'self' https://api.ipify.org",
  "font-src 'self'", "frame-src http: https:", "frame-ancestors 'self'", "base-uri 'none'", "form-action 'self'",
  "object-src 'none'", "worker-src 'none'", "manifest-src 'self'",
].join('; ');
const statics = createStatic(path.join(__dirname, 'public'), { indexHeaders: { 'Content-Security-Policy': CSP } });
const MANIFEST = JSON.parse(fs.readFileSync(path.join(__dirname, 'public', 'manifest.webmanifest'), 'utf8'));
const EXT_ORIGIN = /^(chrome-extension|moz-extension|safari-web-extension|ms-browser-extension):\/\/[\w.-]+$/;
const ICON_PATH = /^\/icons\/([A-Za-z0-9_-]{6,40})\.png$/;

function baseHeaders(req, res) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=(), usb=()');
  if (sessions.isHttps(req)) res.setHeader('Strict-Transport-Security', 'max-age=31536000');
}

/** Fetch-Metadata: Zugriffe von fremden Websites auf API und Archiv abweisen (CSRF/XSSI-Schutz). */
function crossSite(req) {
  const site = req.headers['sec-fetch-site'];
  return !!site && site !== 'same-origin' && site !== 'none';
}

function currentUser(req) {
  const s = sessions.find(req);
  if (!s || s.mfaPending) return null;
  const u = model.userById(s.userId);
  return u && !u.disabled ? u : null;
}

async function handle(req, res) {
  baseHeaders(req, res);
  let url;
  try { url = new URL(req.url, 'http://localhost'); } catch { return sendText(res, 400, 'Ungültige Anfrage'); }
  const p = url.pathname;

  if (!p.startsWith('/api/')) {
    if (req.method !== 'GET' && req.method !== 'HEAD') return sendText(res, 405, 'Methode nicht erlaubt', { Allow: 'GET, HEAD' });
    if (p === '/healthz') return sendText(res, 200, 'ok');
    const icon = ICON_PATH.exec(p);
    if (icon) {
      return fs.readFile(path.join(store.iconDir, icon[1] + '.png'), (err, buf) => {
        if (err) return sendText(res, 404, 'Nicht gefunden');
        res.writeHead(200, { 'Content-Type': 'image/png', 'Content-Length': buf.length, 'Cache-Control': 'public, max-age=31536000, immutable' });
        res.end(buf);
      });
    }
    if (p.startsWith('/archive/')) {
      if (crossSite(req)) return sendText(res, 403, 'Fremde Herkunft abgelehnt.');
      return app.archive.serve(req, res, p, currentUser(req));
    }
    // App-Manifest: „?mode=browser“ = Verknüpfung, die als normaler Browser-Tab öffnet (Links öffnen dann als neue Tabs)
    if (p === '/manifest.webmanifest') {
      const m = { ...MANIFEST };
      if (url.searchParams.get('mode') === 'browser') { m.display = 'browser'; m.id = '/?mode=browser'; }
      const body = JSON.stringify(m);
      res.writeHead(200, { 'Content-Type': 'application/manifest+json; charset=utf-8', 'Cache-Control': 'no-cache', 'Content-Length': Buffer.byteLength(body), 'X-Content-Type-Options': 'nosniff' });
      return res.end(req.method === 'HEAD' ? undefined : body);
    }
    if (p.startsWith('/auth/oidc/')) return app.oidc.handle(req, res, url); // Anmeldung über Google/Microsoft/Authelia
    if (p === '/linkdash-firefox.xpi' || p === '/linkdash-extension.zip' || p === '/linkdash-extension-firefox.zip') return app.serveExtensionFile(req, res, p);
    return statics.serve(req, res, p, url.search);
  }

  // ---------------- API
  const origin = String(req.headers.origin || '');
  const extOrigin = EXT_ORIGIN.test(origin);
  const isExt = p.startsWith('/api/ext/');
  if (isExt && extOrigin) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type, X-LinkDash');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Max-Age', '600');
    if (req.method === 'OPTIONS') { res.writeHead(204); return res.end(); }
  }
  if (!isExt && crossSite(req)) return sendJson(req, res, 403, { error: 'Fremde Herkunft abgelehnt.' });

  const hit = router.match(req.method, p);
  if (!hit) return sendJson(req, res, 404, { error: 'Unbekannter Endpunkt.' });
  if (hit.methodNotAllowed) return sendJson(req, res, 405, { error: 'Methode nicht erlaubt.' });
  const { r } = hit;

  // Zugangs-Token der Browser-Erweiterung (nur für dafür freigegebene Endpunkte)
  const bearer = /^Bearer\s+(\S+)$/i.exec(String(req.headers.authorization || ''));
  let tokenUser = null;
  if (bearer) {
    if (!r.token) return sendJson(req, res, 401, { error: 'Token hier nicht zulässig.' });
    const found = app.tokenFor(bearer[1]);
    tokenUser = found && found.user;
    if (!tokenUser || tokenUser.disabled) {
      const ip = sessions.clientIp(req);
      if (app.limiter.hit('token-fail:' + ip, 30, 15 * 60e3)) return sendJson(req, res, 429, { error: 'Zu viele Versuche.' });
      log.warn('auth.token_invalid', { ip });
      return sendJson(req, res, 401, { error: 'Token ungültig.' });
    }
    // Lese-Zugang (z. B. Uhr): nichts verändern
    if (found.token.scope === 'read' && req.method !== 'GET') return sendJson(req, res, 403, { error: 'Dieser Zugang darf nur lesen.' });
  }

  // CSRF: schreibende Anfragen nur mit eigenem Header und von eigener Herkunft (Token-Anfragen sind ausgenommen)
  if (req.method !== 'GET' && !tokenUser && !(p === '/api/ext/pair' && extOrigin)) {
    if (req.headers['x-linkdash'] !== '1') return sendJson(req, res, 403, { error: 'CSRF-Prüfung fehlgeschlagen.' });
    if (origin) {
      let host = '';
      try { host = new URL(origin).host.toLowerCase(); } catch { /* ungültig */ }
      if (!sessions.ownHosts(req).has(host)) return sendJson(req, res, 403, { error: 'Fremde Herkunft abgelehnt.' });
    }
  }

  const ctx = { req, res, url, query: url.searchParams, params: {}, body: {}, session: null, user: null };
  try { for (const [k, v] of Object.entries(hit.params)) ctx.params[k] = decodeURIComponent(v); } catch { return sendJson(req, res, 400, { error: 'Ungültige Adresse.' }); }

  if (tokenUser) {
    ctx.user = tokenUser;
    ctx.session = { id: 'token', token: true, mfaPending: false };
  } else {
    const s = sessions.find(req);
    if (s) {
      const u = model.userById(s.userId);
      if (!u || u.disabled) sessions.drop(s.id);
      else { ctx.session = s; ctx.user = u; }
    }
  }
  if (r.auth !== 'none') {
    if (!ctx.user) return sendJson(req, res, 401, { error: 'Nicht angemeldet.' });
    if (ctx.session.mfaPending && r.auth !== 'mfa') return sendJson(req, res, 401, { error: 'Zweiter Faktor erforderlich.' });
    if (r.auth === 'admin' && ctx.user.role !== 'admin') return sendJson(req, res, 403, { error: 'Nur für Administratoren.' });
    if (!ctx.session.mfaPending && !ctx.session.token) sessions.touch(ctx.session);
    // 2FA-Pflicht: ohne eingerichtete 2FA nur Konto-/2FA-Endpunkte
    if (db().config.enforce2fa && !ctx.user.totp.enabled && r.auth !== 'mfa' && !/^\/api\/(me\/|bootstrap$|logout$)/.test(p)) {
      return sendJson(req, res, 403, { error: '2FA muss zuerst eingerichtet werden.', code: 'need2fa' });
    }
  }
  if (req.method !== 'GET') ctx.body = await readJson(req, r.limit);
  const out = await r.handler(ctx);
  if (out !== undefined && !res.headersSent) sendJson(req, res, 200, out);
}

const server = http.createServer((req, res) => {
  handle(req, res).catch((e) => {
    const status = e instanceof HttpError ? e.status : 500;
    if (status >= 500) log.error('request.failed', { path: (req.url || '').split('?')[0], error: e.stack || String(e) });
    if (res.headersSent) return res.end();
    sendJson(req, res, status, { error: status >= 500 ? 'Interner Fehler.' : e.message, ...(e.extra || {}) });
  });
});
server.requestTimeout = 120e3;
server.headersTimeout = 20e3;
server.keepAliveTimeout = 65e3;

function shutdown(sig) {
  log.info('server.stopping', { signal: sig });
  try { store.flush(); } catch (e) { log.error('store.flush_failed', { error: String(e) }); }
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 3000).unref();
}
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('unhandledRejection', (e) => log.error('unhandled_rejection', { error: String(e && e.stack || e) }));

server.listen(cfg.port, cfg.host, () => {
  log.info('server.started', {
    version: cfg.version, listen: `${cfg.host}:${cfg.port}`, publicUrl: cfg.publicUrl || undefined,
    trustProxy: cfg.trustProxy, outboundPrivate: cfg.outboundPrivate, dataDir: cfg.dataDir,
  });
  if (!cfg.secretKey) log.warn('config.no_secret_key', { hint: 'SECRET_KEY setzen, damit 2FA-Geheimnisse nicht mit dem Datenordner zusammen liegen' });
  const token = app.setupToken();
  if (token) {
    const line = '='.repeat(64);
    console.log(`\n${line}\n  LinkDash ist noch nicht eingerichtet.\n  Im Browser öffnen und mit diesem Einrichtungscode das Admin-Konto anlegen:\n\n      ${token}\n${line}\n`);
  }
});

module.exports = { server };
