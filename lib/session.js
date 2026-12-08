'use strict';
// Sitzungen: zufälliges Token im Cookie (HttpOnly, SameSite=Lax, bei HTTPS Secure + __Host-Präfix),
// gespeichert wird nur der SHA-256-Hash. Gleitender Ablauf mit absoluter Obergrenze.
const crypto = require('crypto');
const { sha256 } = require('./security');

const SHORT = 12 * 3600e3;        // ohne „angemeldet bleiben“ (gleitend)
const LONG = 30 * 24 * 3600e3;    // mit „angemeldet bleiben“ (gleitend)
const ABSOLUTE = 90 * 24 * 3600e3; // spätestens dann neu anmelden
const MFA_PENDING = 5 * 60e3;
const MAX_PER_USER = 30;

module.exports = function createSessions({ cfg, store }) {
  const db = () => store.data;

  /** Letzte(n) vertrauenswürdige(n) Proxy-Eintrag auswerten – der erste Eintrag ist vom Client fälschbar. */
  function clientIp(req) {
    const direct = (req.socket.remoteAddress || '?').replace(/^::ffff:/, '');
    if (!cfg.trustProxy) return direct;
    const list = String(req.headers['x-forwarded-for'] || '').split(',').map((s) => s.trim()).filter(Boolean);
    return list.length >= cfg.trustProxy ? list[list.length - cfg.trustProxy] : (list[0] || direct);
  }
  function lastHeader(req, name) {
    const v = String(req.headers[name] || '').split(',').map((s) => s.trim()).filter(Boolean);
    return v.length ? v[v.length - 1] : '';
  }
  function isHttps(req) {
    if (cfg.cookieSecure === 'true') return true;
    if (cfg.cookieSecure === 'false') return false;
    if (req.socket.encrypted) return true;
    return cfg.trustProxy > 0 && lastHeader(req, 'x-forwarded-proto').toLowerCase() === 'https';
  }
  /** Hosts, unter denen die Anwendung erreichbar ist (für Herkunftsprüfung). */
  function ownHosts(req) {
    const hosts = new Set([String(req.headers.host || '').toLowerCase()]);
    if (cfg.trustProxy && req.headers['x-forwarded-host']) hosts.add(lastHeader(req, 'x-forwarded-host').toLowerCase());
    if (cfg.publicUrl) hosts.add(new URL(cfg.publicUrl).host.toLowerCase());
    return hosts;
  }
  function selfOrigin(req) {
    return cfg.publicUrl || (isHttps(req) ? 'https://' : 'http://') + ((cfg.trustProxy && lastHeader(req, 'x-forwarded-host')) || req.headers.host);
  }

  const cookieName = (req) => (isHttps(req) ? '__Host-ld_sid' : 'ld_sid');
  function readCookie(req) {
    for (const part of String(req.headers.cookie || '').split(';')) {
      const i = part.indexOf('=');
      if (i < 0) continue;
      const k = part.slice(0, i).trim();
      if (k === '__Host-ld_sid' || k === 'ld_sid') {
        const v = part.slice(i + 1).trim();
        if (/^[A-Za-z0-9_-]{20,100}$/.test(v)) return v;
      }
    }
    return null;
  }
  function setCookie(req, res, token, maxAgeMs) {
    const parts = [`${cookieName(req)}=${token}`, 'Path=/', 'HttpOnly', 'SameSite=Lax'];
    if (maxAgeMs) parts.push(`Max-Age=${Math.floor(maxAgeMs / 1000)}`);
    if (isHttps(req)) parts.push('Secure');
    appendCookie(res, parts.join('; '));
  }
  function appendCookie(res, ...values) {
    const prev = res.getHeader('Set-Cookie');
    res.setHeader('Set-Cookie', [...(prev ? [].concat(prev) : []), ...values]);
  }
  function clearCookie(req, res) {
    const secure = isHttps(req) ? '; Secure' : '';
    appendCookie(res,
      `ld_sid=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure}`,
      ...(secure ? ['__Host-ld_sid=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0; Secure'] : []));
  }

  function create(req, res, user, { remember = false, mfaPending = false } = {}) {
    const token = crypto.randomBytes(32).toString('base64url');
    const t = Date.now();
    const s = {
      id: sha256(token), userId: user.id, created: t, seen: t,
      expires: t + (mfaPending ? MFA_PENDING : remember ? LONG : SHORT),
      remember: !!remember, mfaPending: !!mfaPending, mfaTries: 0,
      ip: clientIp(req), ua: String(req.headers['user-agent'] || '').slice(0, 200),
    };
    const d = db();
    d.sessions.push(s);
    const mine = d.sessions.filter((x) => x.userId === user.id).sort((a, b) => a.seen - b.seen);
    if (mine.length > MAX_PER_USER) {
      const drop = new Set(mine.slice(0, mine.length - MAX_PER_USER).map((x) => x.id));
      d.sessions = d.sessions.filter((x) => !drop.has(x.id));
    }
    store.save();
    setCookie(req, res, token, remember && !mfaPending ? LONG : 0);
    return s;
  }
  function find(req) {
    const token = readCookie(req);
    if (!token) return null;
    const id = sha256(token);
    const s = db().sessions.find((x) => x.id === id);
    if (!s) return null;
    if (s.expires < Date.now() || Date.now() - s.created > ABSOLUTE) { drop(s.id); return null; }
    return s;
  }
  function drop(id) {
    const d = db();
    d.sessions = d.sessions.filter((x) => x.id !== id);
    store.save();
  }
  function touch(s) {
    if (s.mfaPending || Date.now() - s.seen < 5 * 60e3) return;
    s.seen = Date.now();
    s.expires = s.seen + (s.remember ? LONG : SHORT);
    store.save();
  }
  setInterval(() => {
    const d = db();
    const t = Date.now();
    const before = d.sessions.length;
    d.sessions = d.sessions.filter((s) => s.expires > t && t - s.created < ABSOLUTE);
    if (d.sessions.length !== before) store.save();
  }, 15 * 60e3).unref();

  return { clientIp, isHttps, ownHosts, selfOrigin, create, find, drop, touch, clearCookie };
};
