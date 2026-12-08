'use strict';
// Ersteinrichtung, Anmeldung (Passwort + zweiter Faktor), Abmeldung.
const sec = require('../lib/security');

module.exports = function authRoutes(app) {
  const { route, db, store, model, sessions, limiter, mfa, log, fail, cfg } = app;
  const M15 = 15 * 60e3;

  // Einrichtungscode: schützt die Ersteinrichtung, solange es noch kein Konto gibt (steht im Server-Log).
  let setupToken = db().users.length ? null : (cfg.setupToken || sec.group(sec.randomCode(12)));
  app.setupToken = () => setupToken;

  route('GET', '/api/status', { auth: 'none' }, (c) => ({
    setupRequired: db().users.length === 0,
    loggedIn: !!c.user && !c.session.mfaPending,
    mfaPending: !!(c.session && c.session.mfaPending),
    appTitle: db().config.appTitle,
    oidc: app.oidc.list(),
  }));

  route('POST', '/api/setup', { auth: 'none' }, async (c) => {
    const ip = sessions.clientIp(c.req);
    if (db().users.length || !setupToken) fail(403, 'Die Ersteinrichtung ist bereits abgeschlossen.');
    if (limiter.hit('setup:' + ip, 10, M15)) fail(429, 'Zu viele Versuche. Bitte später erneut versuchen.');
    if (!sec.safeEqual(sec.normalizeCode(c.body.setupToken), sec.normalizeCode(setupToken))) {
      log.warn('auth.setup_token_invalid', { ip });
      fail(403, 'Einrichtungscode falsch. Er steht im Server-Log (docker compose logs linkdash).');
    }
    model.checkUsername(c.body.username, fail);
    model.checkPassword(c.body.password, fail, c.body.username);
    const reserved = setupToken;
    setupToken = null; // sperrt parallele Einrichtungsversuche
    let u;
    try {
      u = await app.createUser({ username: c.body.username, password: c.body.password, role: 'admin', displayName: c.body.displayName });
    } catch (e) { setupToken = reserved; throw e; }
    u.lastLogin = Date.now();
    sessions.create(c.req, c.res, u);
    log.info('auth.setup_completed', { user: u.username, ip });
    return { ok: true };
  });

  route('POST', '/api/login', { auth: 'none' }, async (c) => {
    const ip = sessions.clientIp(c.req);
    const name = model.str(c.body.username, 64);
    const key = name.toLowerCase();
    // gezählt werden nur Fehlversuche: 20 je IP, 10 je Benutzername in 15 Minuten
    if (limiter.over('login-ip:' + ip, 20, M15) || limiter.over('login-user:' + key, 10, M15)) {
      log.warn('auth.rate_limited', { user: name, ip });
      fail(429, 'Zu viele Anmeldeversuche. Bitte in 15 Minuten erneut versuchen.');
    }
    const pw = typeof c.body.password === 'string' ? c.body.password.slice(0, 256) : '';
    const u = model.userByName(name);
    const ok = u ? await sec.verifyPassword(pw, u.passHash) : (await sec.verifyPassword(pw, await sec.getDummyHash()), false);
    if (!u || !ok || u.disabled) {
      limiter.hit('login-ip:' + ip, 20, M15);
      limiter.hit('login-user:' + key, 10, M15);
      log.warn('auth.login_failed', { user: name, ip });
      fail(401, 'Benutzername oder Passwort falsch.');
    }
    limiter.reset('login-user:' + key);
    if (sec.needsRehash(u.passHash)) u.passHash = await sec.hashPassword(pw);
    if (c.session) sessions.drop(c.session.id);
    if (u.totp && u.totp.enabled) {
      const s = sessions.create(c.req, c.res, u, { mfaPending: true });
      s.wantRemember = !!c.body.remember;
      store.save();
      return { mfa: true };
    }
    u.lastLogin = Date.now();
    sessions.create(c.req, c.res, u, { remember: !!c.body.remember });
    log.info('auth.login', { user: u.username, ip });
    return { ok: true };
  });

  route('POST', '/api/login/2fa', { auth: 'mfa' }, (c) => {
    const s = c.session;
    if (!s.mfaPending) return { ok: true };
    const u = c.user;
    const ip = sessions.clientIp(c.req);
    s.mfaTries = (s.mfaTries || 0) + 1;
    if (s.mfaTries > 5) {
      sessions.drop(s.id);
      sessions.clearCookie(c.req, c.res);
      fail(429, 'Zu viele Fehlversuche. Bitte erneut anmelden.');
    }
    if (!mfa.verify(u, c.body.code, { ip })) fail(401, 'Code ungültig.');
    sessions.drop(s.id);
    u.lastLogin = Date.now();
    sessions.create(c.req, c.res, u, { remember: !!s.wantRemember });
    log.info('auth.login', { user: u.username, ip, mfa: true });
    return { ok: true, recoveryLeft: u.recovery.length };
  });

  route('POST', '/api/logout', { auth: 'none' }, (c) => {
    if (c.session) sessions.drop(c.session.id);
    sessions.clearCookie(c.req, c.res);
    return { ok: true };
  });
};
