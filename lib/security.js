'use strict';
// Kryptografie und Missbrauchsschutz: Passwort-Hashing, Verschlüsselung von 2FA-Geheimnissen,
// HMAC für Wiederherstellungscodes, Zufallscodes, Rate-Limits und gestaffelte Sperren.
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { promisify } = require('util');

const scrypt = promisify(crypto.scrypt);

// ---------------------------------------------------------------- Passwörter (scrypt, OWASP: N=2^15, r=8, p=3)
const KDF = { N: 32768, r: 8, p: 3, len: 64 };
const MAXMEM = 128 * 1024 * 1024;
let kdfActive = 0;
const kdfWaiting = [];
// höchstens 2 gleichzeitige Berechnungen → begrenzt Speicher/CPU bei Anmeldeflut
async function kdf(fn) {
  if (kdfActive >= 2) await new Promise((r) => kdfWaiting.push(r));
  kdfActive++;
  try { return await fn(); } finally { kdfActive--; const n = kdfWaiting.shift(); if (n) n(); }
}

async function hashPassword(pw) {
  const salt = crypto.randomBytes(16);
  const key = await kdf(() => scrypt(String(pw), salt, KDF.len, { N: KDF.N, r: KDF.r, p: KDF.p, maxmem: MAXMEM }));
  return `scrypt$${KDF.N}$${KDF.r}$${KDF.p}$${salt.toString('base64')}$${key.toString('base64')}`;
}

async function verifyPassword(pw, stored) {
  const parts = String(stored || '').split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt') return false;
  const [N, r, p] = parts.slice(1, 4).map(Number);
  if (![N, r, p].every(Number.isInteger) || N > 1 << 20 || r > 32 || p > 16) return false;
  try {
    const expected = Buffer.from(parts[5], 'base64');
    const key = await kdf(() => scrypt(String(pw ?? ''), Buffer.from(parts[4], 'base64'), expected.length, { N, r, p, maxmem: MAXMEM }));
    return key.length === expected.length && crypto.timingSafeEqual(key, expected);
  } catch { return false; }
}

const needsRehash = (stored) => !String(stored || '').startsWith(`scrypt$${KDF.N}$${KDF.r}$${KDF.p}$`);

// Vergleichswert für unbekannte Benutzer (gleiche Laufzeit wie ein echter Vergleich)
let dummyHash = null;
const getDummyHash = async () => (dummyHash ||= await hashPassword(crypto.randomBytes(16).toString('hex')));

// ---------------------------------------------------------------- Schlüssel
// Primärschlüssel aus SECRET_KEY (empfohlen, getrennt von Backups) oder data/secret.key.
// Weitere Schlüssel dienen nur zum Entschlüsseln (Umstieg von Datei auf SECRET_KEY).
let keys = [];
function initKeys({ secretKey, dataDir }) {
  const file = path.join(dataDir, 'secret.key');
  let fileKey = null;
  try {
    const k = Buffer.from(fs.readFileSync(file, 'utf8').trim(), 'base64');
    if (k.length === 32) fileKey = k;
  } catch { /* noch keiner */ }
  if (!secretKey && !fileKey) {
    fileKey = crypto.randomBytes(32);
    fs.writeFileSync(file, fileKey.toString('base64') + '\n', { mode: 0o600 });
  }
  const envKey = secretKey ? crypto.createHash('sha256').update('linkdash:' + secretKey).digest() : null;
  const roots = [envKey, fileKey].filter(Boolean);
  keys = roots.map((root) => ({
    enc: Buffer.from(crypto.hkdfSync('sha256', root, Buffer.alloc(0), 'linkdash/enc/v1', 32)),
    mac: Buffer.from(crypto.hkdfSync('sha256', root, Buffer.alloc(0), 'linkdash/mac/v1', 32)),
  }));
}

/** Verschlüsselt kurze Geheimnisse (AES-256-GCM). Ergebnis: "v1.<base64url>" */
function seal(plain, context = '') {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', keys[0].enc, iv);
  c.setAAD(Buffer.from(context));
  const ct = Buffer.concat([c.update(String(plain), 'utf8'), c.final()]);
  return 'v1.' + Buffer.concat([iv, c.getAuthTag(), ct]).toString('base64url');
}

/** Entschlüsselt; liefert { value, primary } oder null. Unverschlüsselte Altwerte werden durchgereicht. */
function unseal(sealed, context = '') {
  if (sealed == null || sealed === '') return null;
  const s = String(sealed);
  if (!s.startsWith('v1.')) return { value: s, primary: false, legacy: true };
  const raw = Buffer.from(s.slice(3), 'base64url');
  if (raw.length < 29) return null;
  for (let i = 0; i < keys.length; i++) {
    try {
      const d = crypto.createDecipheriv('aes-256-gcm', keys[i].enc, raw.subarray(0, 12));
      d.setAAD(Buffer.from(context));
      d.setAuthTag(raw.subarray(12, 28));
      const value = Buffer.concat([d.update(raw.subarray(28)), d.final()]).toString('utf8');
      return { value, primary: i === 0 };
    } catch { /* nächster Schlüssel */ }
  }
  return null;
}
const open = (sealed, context) => { const r = unseal(sealed, context); return r ? r.value : null; };

/** HMAC (z. B. für Wiederherstellungscodes) – prüft gegen alle bekannten Schlüssel. */
const mac = (data, k = keys[0]) => 'h1.' + crypto.createHmac('sha256', k.mac).update(String(data)).digest('base64url');
const macMatches = (data, stored) => keys.some((k) => safeEqual(mac(data, k), stored));

function safeEqual(a, b) {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

// ---------------------------------------------------------------- Zufall
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // ohne I, O, 0, 1
function randomCode(len) {
  let s = '';
  for (let i = 0; i < len; i++) s += ALPHABET[crypto.randomInt(ALPHABET.length)];
  return s;
}
const group = (s, n = 4) => s.match(new RegExp(`.{1,${n}}`, 'g')).join('-');
const normalizeCode = (s) => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
const newId = (n = 9) => crypto.randomBytes(n).toString('base64url');
const newToken = () => 'ld_' + crypto.randomBytes(32).toString('base64url');
const sha256 = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');

// ---------------------------------------------------------------- Rate-Limit (im Speicher, Größe begrenzt)
class RateLimiter {
  constructor(maxKeys = 50000) {
    this.map = new Map();
    this.maxKeys = maxKeys;
    setInterval(() => this.sweep(), 5 * 60 * 1000).unref();
  }
  /** true = Grenze überschritten */
  hit(key, limit, windowMs) {
    const t = Date.now();
    let e = this.map.get(key);
    if (!e || t - e.start > windowMs) {
      if (!e && this.map.size >= this.maxKeys) this.map.delete(this.map.keys().next().value);
      e = { start: t, count: 0, win: windowMs };
      this.map.set(key, e);
    }
    e.count++;
    return e.count > limit;
  }
  /** Grenze schon erreicht? (ohne mitzuzählen) */
  over(key, limit, windowMs) {
    const e = this.map.get(key);
    return !!e && Date.now() - e.start <= windowMs && e.count >= limit;
  }
  reset(key) { this.map.delete(key); }
  sweep() { const t = Date.now(); for (const [k, e] of this.map) if (t - e.start > e.win) this.map.delete(k); }
}

// ---------------------------------------------------------------- Gestaffelte Sperre für den zweiten Faktor
// Nach je 5 Fehlversuchen: 15 min, 30 min, 1 h, … bis max. 24 h. Wird im Benutzer gespeichert (übersteht Neustarts).
const MFA_STEP = 5;
const lockRemaining = (u) => Math.max(0, (u.mfaLockUntil || 0) - Date.now());
function registerMfaFailure(u) {
  u.mfaFails = (u.mfaFails || 0) + 1;
  if (u.mfaFails % MFA_STEP === 0) {
    const n = u.mfaFails / MFA_STEP;
    u.mfaLockUntil = Date.now() + Math.min(24 * 3600e3, 15 * 60e3 * 2 ** (n - 1));
    return true;
  }
  return false;
}
function registerMfaSuccess(u) { u.mfaFails = 0; u.mfaLockUntil = 0; }

module.exports = {
  hashPassword, verifyPassword, needsRehash, getDummyHash,
  initKeys, seal, open, unseal, mac, macMatches, safeEqual,
  randomCode, group, normalizeCode, newId, newToken, sha256,
  RateLimiter, lockRemaining, registerMfaFailure, registerMfaSuccess,
};
