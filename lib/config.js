'use strict';
// Konfiguration ausschließlich über Umgebungsvariablen (siehe .env.example).
const path = require('path');

const env = process.env;
const int = (v, def) => { const n = parseInt(v, 10); return Number.isFinite(n) ? n : def; };
const bool = (v, def) => (v === undefined || v === '' ? def : /^(1|true|yes|on)$/i.test(v));
const oneOf = (v, list, def) => (list.includes(String(v || '').toLowerCase()) ? String(v).toLowerCase() : def);

function parsePublicUrl(v) {
  if (!v) return '';
  let u;
  try { u = new URL(v); } catch { throw new Error(`PUBLIC_URL ist keine gültige Adresse: ${v}`); }
  if (!/^https?:$/.test(u.protocol)) throw new Error('PUBLIC_URL muss mit http:// oder https:// beginnen');
  return u.origin;
}

const trust = String(env.TRUST_PROXY || '').trim();

module.exports = Object.freeze({
  version: require('../package.json').version,
  port: int(env.PORT, 3210),
  host: env.HOST || '0.0.0.0',
  dataDir: path.resolve(env.DATA_DIR || path.join(__dirname, '..', 'data')),
  // Öffentliche Adresse hinter dem Reverse-Proxy, z. B. https://dash.example.com
  publicUrl: parsePublicUrl(env.PUBLIC_URL),
  // Anzahl vertrauenswürdiger Proxys vor LinkDash (0 = keiner; „true“ = 1)
  trustProxy: /^(true|yes|on)$/i.test(trust) ? 1 : Math.max(0, int(trust, 0)),
  cookieSecure: oneOf(env.COOKIE_SECURE, ['auto', 'true', 'false'], 'auto'),
  // Server-Abrufe (Icons, Status, Archiv) zu privaten Netzen: all | admin | none
  outboundPrivate: oneOf(env.OUTBOUND_PRIVATE, ['all', 'admin', 'none'], 'all'),
  // Selbst signierte Zertifikate interner Dienste beim Abrufen akzeptieren
  fetchInsecureTls: bool(env.FETCH_INSECURE_TLS, true),
  archiveMaxMb: Math.max(1, int(env.ARCHIVE_MAX_MB, 40)),
  archiveKeep: Math.max(1, int(env.ARCHIVE_KEEP, 5)),
  secretKey: env.SECRET_KEY || '',
  setupToken: env.SETUP_TOKEN || '',
  extGeckoId: env.EXT_GECKO_ID || '',
});
