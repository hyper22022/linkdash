'use strict';
// Eigenes Konto: Einstellungen, Passwort, Sitzungen, Zwei-Faktor-Anmeldung, Zugangs-Tokens.
const sec = require('../lib/security');
const totp = require('../lib/totp');

module.exports = function accountRoutes(app) {
  const { route, db, store, model, sessions, limiter, mfa, log, fail } = app;
  const M15 = 15 * 60e3;
  const ipOf = (c) => sessions.clientIp(c.req);

  // IP, wie der Server (bzw. der Reverse-Proxy) den Browser sieht
  route('GET', '/api/me/ip', (c) => ({ ip: String(ipOf(c) || '').replace(/^::ffff:/, '') }));

  async function requirePassword(c, pw) {
    if (limiter.hit('reauth:' + c.user.id, 10, M15)) fail(429, 'Zu viele Versuche.');
    if (!(await sec.verifyPassword(typeof pw === 'string' ? pw.slice(0, 256) : '', c.user.passHash))) {
      log.warn('auth.reauth_failed', { user: c.user.username, ip: ipOf(c) });
      fail(401, 'Passwort falsch.');
    }
  }

  route('PUT', '/api/me/settings', (c) => {
    c.user.settings = model.cleanSettings(c.body, c.user.settings);
    if (typeof c.body.displayName === 'string') c.user.displayName = model.str(c.body.displayName, 60) || c.user.username;
    store.save();
    return { user: model.selfUser(c.user) };
  });

  route('POST', '/api/me/password', async (c) => {
    await requirePassword(c, c.body.current);
    model.checkPassword(c.body.password, fail, c.user.username);
    c.user.passHash = await sec.hashPassword(c.body.password);
    model.dropUserSessions(c.user.id, c.session.id);
    log.info('account.password_changed', { user: c.user.username, ip: ipOf(c) });
    return { ok: true };
  });

  route('GET', '/api/me/sessions', (c) => db().sessions
    .filter((s) => s.userId === c.user.id && !s.mfaPending)
    .map((s) => ({ current: s.id === c.session.id, created: s.created, seen: s.seen, ip: s.ip, ua: s.ua })));

  route('POST', '/api/me/sessions/logout-others', (c) => {
    model.dropUserSessions(c.user.id, c.session.id);
    return { ok: true };
  });

  // ---------------------------------------------------------------- Zwei-Faktor-Anmeldung
  route('POST', '/api/me/2fa/begin', (c) => {
    if (c.user.totp.enabled) fail(400, '2FA ist bereits aktiv.');
    const secret = mfa.begin(c.user);
    return { secret, uri: totp.otpauthUri({ secret, account: c.user.username, issuer: db().config.appTitle || 'LinkDash' }) };
  });

  route('POST', '/api/me/2fa/enable', (c) => {
    if (c.user.totp.enabled) fail(400, '2FA ist bereits aktiv.');
    if (limiter.hit('2fa-enable:' + c.user.id, 10, M15)) fail(429, 'Zu viele Versuche.');
    const recoveryCodes = mfa.enable(c.user, c.body.code);
    model.dropUserSessions(c.user.id, c.session.id); // andere Geräte müssen sich mit 2FA neu anmelden
    log.info('account.2fa_enabled', { user: c.user.username, ip: ipOf(c) });
    return { ok: true, recoveryCodes };
  });

  route('POST', '/api/me/2fa/disable', async (c) => {
    if (db().config.enforce2fa) fail(403, '2FA ist für alle Konten vorgeschrieben.');
    if (!c.user.totp.enabled) return { ok: true };
    await requirePassword(c, c.body.password);
    if (!mfa.verify(c.user, c.body.code, { ip: ipOf(c) })) fail(401, 'Code ungültig.');
    mfa.reset(c.user);
    model.dropUserSessions(c.user.id, c.session.id);
    log.warn('account.2fa_disabled', { user: c.user.username, ip: ipOf(c) });
    return { ok: true };
  });

  route('POST', '/api/me/2fa/recovery', async (c) => {
    if (!c.user.totp.enabled) fail(400, '2FA ist nicht aktiv.');
    await requirePassword(c, c.body.password);
    if (!mfa.verify(c.user, c.body.code, { ip: ipOf(c) })) fail(401, 'Code ungültig.');
    log.info('account.recovery_codes_renewed', { user: c.user.username, ip: ipOf(c) });
    return { recoveryCodes: mfa.makeRecovery(c.user) };
  });

  // ---------------------------------------------------------------- Zugangs-Tokens (Browser-Erweiterung)
  route('GET', '/api/me/tokens', (c) => (c.user.tokens || []).map((t) => ({ id: t.id, name: t.name, created: t.created, lastUsed: t.lastUsed || null })));
  route('POST', '/api/me/tokens', (c) => {
    const { token, t } = app.createToken(c.user, c.body.name);
    log.info('account.token_created', { user: c.user.username, name: t.name, ip: ipOf(c) });
    return { id: t.id, name: t.name, token };
  });
  route('DELETE', '/api/me/tokens/:id', (c) => {
    c.user.tokens = (c.user.tokens || []).filter((t) => t.id !== c.params.id);
    store.save();
    log.info('account.token_revoked', { user: c.user.username, ip: ipOf(c) });
    return { ok: true };
  });

  // Kopplungscode für die Erweiterung (10 min gültig, einmalig)
  route('POST', '/api/me/pair', (c) => {
    if ((c.user.tokens || []).length >= 20) fail(400, 'Höchstens 20 Zugänge – bitte alte widerrufen.');
    return app.pairing.create(c.user);
  });
};
