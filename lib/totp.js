'use strict';
// TOTP nach RFC 6238 (HMAC-SHA1, 30 s, 6 Stellen) – ohne externe Abhängigkeiten.
const crypto = require('crypto');

const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

function base32Encode(buf) {
  let bits = 0, value = 0, out = '';
  for (const byte of buf) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += B32[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += B32[(value << (5 - bits)) & 31];
  return out;
}

function base32Decode(str) {
  const clean = String(str).toUpperCase().replace(/[^A-Z2-7]/g, '');
  let bits = 0, value = 0;
  const out = [];
  for (const ch of clean) {
    value = (value << 5) | B32.indexOf(ch);
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

function generateSecret(bytes = 20) {
  return base32Encode(crypto.randomBytes(bytes));
}

function hotp(secretB32, counter, digits = 6) {
  const key = base32Decode(secretB32);
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(counter));
  const h = crypto.createHmac('sha1', key).update(msg).digest();
  const off = h[h.length - 1] & 0x0f;
  const code = ((h[off] & 0x7f) << 24) | (h[off + 1] << 16) | (h[off + 2] << 8) | h[off + 3];
  return String(code % 10 ** digits).padStart(digits, '0');
}

function currentStep(now = Date.now(), period = 30) {
  return Math.floor(now / 1000 / period);
}

/**
 * Prüft einen Code mit ±window Zeitschritten Toleranz.
 * Gibt den verwendeten Zeitschritt zurück (für Replay-Schutz) oder -1.
 */
function verify(secretB32, code, { window = 1, now = Date.now(), lastStep = -1 } = {}) {
  const c = String(code || '').replace(/\s+/g, '');
  if (!/^\d{6}$/.test(c)) return -1;
  const step = currentStep(now);
  for (let w = -window; w <= window; w++) {
    const s = step + w;
    if (s <= lastStep) continue; // bereits benutzt
    const expected = hotp(secretB32, s);
    if (crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(c))) return s;
  }
  return -1;
}

function otpauthUri({ secret, account, issuer = 'LinkDash' }) {
  const label = encodeURIComponent(issuer) + ':' + encodeURIComponent(account);
  const q = new URLSearchParams({ secret, issuer, algorithm: 'SHA1', digits: '6', period: '30' });
  return `otpauth://totp/${label}?${q.toString()}`;
}

module.exports = { base32Encode, base32Decode, generateSecret, hotp, verify, otpauthUri, currentStep };
