'use strict';
// Zweiter Faktor: TOTP-Geheimnisse verschlüsselt (an den Benutzer gebunden), Replay-Schutz,
// Wiederherstellungscodes als HMAC, gestaffelte Sperre bei Fehlversuchen.
const totp = require('./totp');
const sec = require('./security');

module.exports = function createMfa({ store, log, fail }) {
  const ctx = (u) => 'totp:' + u.id;
  const secretOf = (u) => sec.open(u.totp && u.totp.secret, ctx(u));
  const pendingOf = (u) => sec.open(u.totp && u.totp.pending, ctx(u));

  function begin(u) {
    const secret = totp.generateSecret();
    u.totp.pending = sec.seal(secret, ctx(u));
    store.save();
    return secret;
  }

  /** Aktiviert 2FA, wenn der Code zum vorbereiteten Geheimnis passt. Liefert die Wiederherstellungscodes. */
  function enable(u, code) {
    const pending = pendingOf(u);
    if (!pending) fail(400, 'Bitte die Einrichtung neu starten.');
    const step = totp.verify(pending, code);
    if (step < 0) fail(400, 'Code stimmt nicht. Uhrzeit von Server und Handy prüfen.');
    Object.assign(u.totp, { enabled: true, secret: sec.seal(pending, ctx(u)), pending: null, lastStep: step });
    sec.registerMfaSuccess(u);
    return makeRecovery(u);
  }

  function makeRecovery(u) {
    const codes = Array.from({ length: 8 }, () => sec.group(sec.randomCode(12)));
    u.recovery = codes.map((c) => sec.mac(sec.normalizeCode(c)));
    store.save();
    return codes;
  }

  function reset(u) {
    u.totp = { enabled: false, secret: null, pending: null, lastStep: -1 };
    u.recovery = [];
    sec.registerMfaSuccess(u);
    store.save();
  }

  /**
   * Prüft TOTP-Code oder Wiederherstellungscode. Wirft 429, solange gesperrt.
   * Fehlversuche werden gezählt (nach je 5: Sperre 15 min, 30 min, … max. 24 h).
   */
  function verify(u, code, meta = {}) {
    const left = sec.lockRemaining(u);
    if (left) fail(429, `Zu viele Fehlversuche – der zweite Faktor ist noch ${Math.ceil(left / 60000)} Minute(n) gesperrt.`);
    const c = String(code || '').replace(/\s+/g, '');
    let used = null;
    if (/^\d{6}$/.test(c)) {
      const secret = secretOf(u);
      const step = secret ? totp.verify(secret, c, { lastStep: u.totp.lastStep ?? -1 }) : -1;
      if (step >= 0) { u.totp.lastStep = step; used = 'totp'; }
    } else if (c.length >= 8) {
      const n = sec.normalizeCode(c);
      const i = (u.recovery || []).findIndex((h) => (h.startsWith('h1.') ? sec.macMatches(n, h) : sec.safeEqual(h, sec.sha256(n))));
      if (i >= 0) { u.recovery.splice(i, 1); used = 'recovery'; }
    }
    if (used) {
      sec.registerMfaSuccess(u);
      store.save();
      if (used === 'recovery') log.warn('auth.recovery_code_used', { user: u.username, ip: meta.ip, left: u.recovery.length });
      return true;
    }
    const locked = sec.registerMfaFailure(u);
    store.save();
    log.warn('auth.2fa_failed', { user: u.username, ip: meta.ip, fails: u.mfaFails, locked });
    return false;
  }

  /** Beim Start: Altwerte (Klartext / alter Schlüssel) mit dem aktuellen Schlüssel neu verschlüsseln. */
  function migrate(users) {
    let changed = false;
    for (const u of users) {
      u.totp ||= { enabled: false, secret: null, pending: null, lastStep: -1 };
      for (const k of ['secret', 'pending']) {
        if (!u.totp[k]) continue;
        const r = sec.unseal(u.totp[k], ctx(u));
        if (!r) { log.error('2fa.secret_unreadable', { user: u.username, hint: 'SECRET_KEY bzw. data/secret.key geändert?' }); continue; }
        if (!r.primary) { u.totp[k] = sec.seal(r.value, ctx(u)); changed = true; }
      }
    }
    if (changed) store.save();
  }

  return { begin, enable, makeRecovery, reset, verify, migrate };
};
