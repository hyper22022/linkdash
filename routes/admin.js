'use strict';
// Verwaltung: Benutzer und globale Einstellungen (nur Administratoren).
const sec = require('../lib/security');

module.exports = function adminRoutes(app) {
  const { route, db, store, model, sessions, mfa, log, fail } = app;
  const opts = { auth: 'admin' };
  const audit = (c, action, fields) => log.info('admin.' + action, { admin: c.user.username, ip: sessions.clientIp(c.req), ...fields });

  // Anmeldung über OAuth/OIDC (Umgebungsvariablen haben Vorrang)
  route('GET', '/api/admin/oidc', opts, () => app.oidc.adminView());
  route('PUT', '/api/admin/oidc', opts, (c) => {
    const r = app.oidc.adminSave(c.body || {}, fail);
    audit(c, 'oidc_changed', { providers: Object.entries(r.providers).filter(([, v]) => v.active).map(([k]) => k).join(',') });
    return r;
  });
  route('POST', '/api/admin/oidc/test', opts, (c) => app.oidc.adminTest(model.str(c.body.provider, 20)));

  route('GET', '/api/admin/users', opts, () => db().users.map((u) => ({
    ...model.publicUser(u), boards: db().boards.filter((b) => b.ownerId === u.id && b.kind !== 'inbox').length,
  })));

  route('POST', '/api/admin/users', opts, async (c) => {
    model.checkUsername(c.body.username, fail);
    model.checkPassword(c.body.password, fail, c.body.username);
    const u = await app.createUser({ username: c.body.username, password: c.body.password, role: c.body.role, displayName: c.body.displayName });
    audit(c, 'user_created', { user: u.username, role: u.role });
    return model.publicUser(u);
  });

  route('PUT', '/api/admin/users/:id', opts, async (c) => {
    const u = model.userById(c.params.id);
    if (!u) fail(404, 'Benutzer nicht gefunden.');
    const activeAdmins = db().users.filter((x) => x.role === 'admin' && !x.disabled);
    const isLastAdmin = u.role === 'admin' && !u.disabled && activeAdmins.length === 1;
    let endSessions = false;
    if ('role' in c.body) {
      const role = c.body.role === 'admin' ? 'admin' : 'user';
      if (isLastAdmin && role !== 'admin') fail(400, 'Der letzte Administrator kann nicht herabgestuft werden.');
      if (role !== u.role) audit(c, 'role_changed', { user: u.username, role });
      u.role = role;
    }
    if ('disabled' in c.body) {
      if (c.body.disabled && isLastAdmin) fail(400, 'Der letzte Administrator kann nicht deaktiviert werden.');
      if (c.body.disabled && u.id === c.user.id) fail(400, 'Du kannst dich nicht selbst deaktivieren.');
      if (!!c.body.disabled !== !!u.disabled) audit(c, c.body.disabled ? 'user_disabled' : 'user_enabled', { user: u.username });
      u.disabled = !!c.body.disabled;
      endSessions ||= u.disabled;
    }
    if (typeof c.body.displayName === 'string') u.displayName = model.str(c.body.displayName, 60) || u.username;
    if (c.body.username && c.body.username !== u.username) {
      model.checkUsername(c.body.username, fail);
      if (model.userByName(c.body.username)) fail(409, 'Benutzername vergeben.');
      u.username = c.body.username;
    }
    if (c.body.password) {
      model.checkPassword(c.body.password, fail, u.username);
      u.passHash = await sec.hashPassword(c.body.password);
      endSessions = true;
      audit(c, 'password_reset', { user: u.username });
    }
    if (c.body.reset2fa) {
      mfa.reset(u);
      endSessions = true;
      audit(c, '2fa_reset', { user: u.username });
    }
    if (endSessions) model.dropUserSessions(u.id, u.id === c.user.id ? c.session.id : undefined);
    store.save();
    return model.publicUser(u);
  });

  route('DELETE', '/api/admin/users/:id', opts, (c) => {
    const u = model.userById(c.params.id);
    if (!u) fail(404, 'Benutzer nicht gefunden.');
    if (u.id === c.user.id) fail(400, 'Du kannst dich nicht selbst löschen.');
    if (u.role === 'admin' && db().users.filter((x) => x.role === 'admin').length === 1) fail(400, 'Letzter Administrator.');
    const d = db();
    d.users = d.users.filter((x) => x !== u);
    model.dropUserSessions(u.id);
    if (c.query.get('keepBoards') === '1') {
      for (const b of d.boards) {
        if (b.ownerId !== u.id) continue;
        b.ownerId = c.user.id;
        b.name = `${b.name} (${u.username})`.slice(0, 60);
        if (b.kind === 'inbox') delete b.kind; // der Eingang des Gelöschten wird zur normalen Seite
      }
    } else d.boards = d.boards.filter((b) => b.ownerId !== u.id);
    store.save();
    audit(c, 'user_deleted', { user: u.username, keepBoards: c.query.get('keepBoards') === '1' });
    return { ok: true };
  });

  route('GET', '/api/admin/config', opts, () => db().config);
  route('PUT', '/api/admin/config', opts, (c) => {
    const cf = db().config;
    if ('appTitle' in c.body) cf.appTitle = model.str(c.body.appTitle, 40) || 'LinkDash';
    if ('enforce2fa' in c.body) {
      if (c.body.enforce2fa && !c.user.totp.enabled) fail(400, 'Richte zuerst für dein eigenes Konto 2FA ein.');
      cf.enforce2fa = !!c.body.enforce2fa;
      audit(c, 'enforce2fa', { value: cf.enforce2fa });
    }
    store.save();
    return cf;
  });
};
