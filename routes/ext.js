'use strict';
// Browser-Erweiterung: Kopplung, Speichern von Lesezeichen, Pakete und signierte Firefox-Datei.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const sec = require('../lib/security');
const ext = require('../lib/extbuild');
const { zipDir } = require('../lib/zip');

module.exports = function extRoutes(app) {
  const { route, db, store, model, archive, limiter, sessions, log, fail, cfg } = app;
  const MB = 1024 * 1024;

  // ---------------------------------------------------------------- Zugangs-Tokens
  // scope 'read' = darf nur lesen (z. B. Wear-OS-Uhr), sonst voller Erweiterungszugang
  app.createToken = (u, name, scope) => {
    if ((u.tokens || []).length >= 20) fail(400, 'Höchstens 20 Zugänge – bitte alte widerrufen.');
    const token = sec.newToken();
    const read = scope === 'read';
    const t = { id: sec.newId(), name: model.str(name, 60) || (read ? 'Wear-OS-Uhr' : 'Browser-Erweiterung'), hash: sec.sha256(token), created: Date.now(), lastUsed: 0, ...(read ? { scope: 'read' } : {}) };
    u.tokens = [...(u.tokens || []), t];
    store.save();
    return { token, t };
  };
  /** Benutzer und Zugang zu einem Token finden (Vergleich über Hash, konstante Zeit je Kandidat). */
  app.tokenFor = (token) => {
    if (!/^ld_[A-Za-z0-9_-]{40,60}$/.test(token)) return null;
    const h = sec.sha256(token);
    for (const u of db().users) {
      const t = (u.tokens || []).find((x) => sec.safeEqual(x.hash, h));
      if (t) {
        if (Date.now() - (t.lastUsed || 0) > 60e3) { t.lastUsed = Date.now(); store.save(); }
        return { user: u, token: t };
      }
    }
    return null;
  };
  app.userForToken = (token) => { const r = app.tokenFor(token); return r ? r.user : null; };

  // ---------------------------------------------------------------- Kopplung per 6-stelligem Code
  const codes = new Map(); // Code -> { userId, exp }
  setInterval(() => { for (const [k, v] of codes) if (v.exp < Date.now()) codes.delete(k); }, 60e3).unref();
  app.pairing = {
    create(u) {
      for (const [k, v] of codes) if (v.userId === u.id) codes.delete(k);
      let code;
      do { code = String(crypto.randomInt(0, 1e6)).padStart(6, '0'); } while (codes.has(code));
      const exp = Date.now() + 10 * 60e3;
      codes.set(code, { userId: u.id, exp });
      return { code, expires: exp };
    },
  };
  route('POST', '/api/ext/pair', { auth: 'none' }, (c) => {
    const ip = sessions.clientIp(c.req);
    // pro IP und zusätzlich global begrenzt → Durchprobieren von 10^6 Codes ist ausgeschlossen
    if (limiter.hit('pair:' + ip, 10, 15 * 60e3) || limiter.hit('pair:global', 60, 10 * 60e3)) fail(429, 'Zu viele Versuche – bitte später erneut versuchen.');
    const code = String(c.body.code || '').replace(/\D/g, '');
    const e = codes.get(code);
    if (!e || e.exp < Date.now()) { log.warn('ext.pair_failed', { ip }); fail(401, 'Kopplungscode ungültig oder abgelaufen.'); }
    codes.delete(code);
    const u = model.userById(e.userId);
    if (!u || u.disabled) fail(401, 'Konto nicht verfügbar.');
    if (db().config.enforce2fa && !u.totp.enabled) fail(403, '2FA muss zuerst eingerichtet werden.');
    const { token, t } = app.createToken(u, c.body.name, c.body.scope);
    t.lastUsed = Date.now();
    log.info('ext.paired', { user: u.username, name: t.name, scope: t.scope || 'full', ip });
    return { token, user: u.displayName || u.username, appTitle: db().config.appTitle };
  });

  // ---------------------------------------------------------------- Erweiterungs-API (Token oder Sitzung)
  route('GET', '/api/ext/info', { token: true }, (c) => {
    const inbox = model.ensureInbox(c.user);
    const boards = model.visibleBoards(c.user).filter((b) => b.canEdit);
    const tags = new Set();
    for (const b of boards) for (const g of b.groups) for (const l of g.links) l.tags.forEach((t) => tags.add(t));
    return {
      user: c.user.displayName || c.user.username, appTitle: db().config.appTitle, version: cfg.version,
      inbox: inbox.id, archiveDefault: !!(c.user.settings && c.user.settings.archiveDefault),
      boards: boards.map((b) => ({ id: b.id, name: b.name, emoji: b.emoji, parent: b.parent || '', inbox: b.kind === 'inbox', groups: b.groups.map((g) => ({ id: g.id, title: g.title || 'Ohne Titel' })) })),
      tags: [...tags].sort(),
    };
  });

  // ---------------------------------------------------------------- Wear-OS-App: Seiten, Unterseiten und Links (nur lesen)
  const collator = new Intl.Collator('de', { sensitivity: 'base', numeric: true });
  const sortedLinks = (g) => {
    if (!g.sort || g.sort === 'manual') return g.links;
    if (g.sort === 'new') return [...g.links].sort((a, b) => (b.added || 0) - (a.added || 0));
    const dir = g.sort === 'za' ? -1 : 1;
    return [...g.links].sort((a, b) => collator.compare(a.title, b.title) * dir);
  };
  route('GET', '/api/watch', { token: true }, (c) => {
    const visible = model.visibleBoards(c.user).filter((b) => b.kind !== 'inbox' || b.own);
    const ids = new Set(visible.map((b) => b.id));
    const boards = visible.map((b) => ({
      id: b.id, name: b.name || 'Ohne Namen', emoji: b.emoji || '', icon: b.icon || '',
      parent: b.parent && ids.has(b.parent) ? b.parent : '', inbox: b.kind === 'inbox', own: !!b.own,
      groups: b.groups.map((g) => ({
        title: g.title || '', emoji: g.emoji || '', icon: g.icon || '', color: g.color || '',
        links: sortedLinks(g).filter((l) => /^https?:\/\//i.test(l.url)).map((l) => ({ id: l.id, title: l.title || l.url, url: l.url, icon: l.icon || '' })),
      })).filter((g) => g.links.length),
    }));
    return { user: c.user.displayName || c.user.username, appTitle: db().config.appTitle, version: cfg.version, boards };
  });

  const norm = (u) => String(u || '').trim().replace(/#.*$/, '').replace(/\/+$/, '').replace(/^https?:\/\/(www\.)?/i, '').toLowerCase();
  route('GET', '/api/ext/lookup', { token: true }, (c) => {
    const want = norm(c.query.get('url'));
    const found = [];
    if (want) {
      for (const b of model.visibleBoards(c.user)) for (const g of b.groups) for (const l of g.links) {
        if (norm(l.url) === want) found.push({ board: b.name, group: g.title, linkId: l.id, title: l.title, archived: db().archives.some((a) => a.linkId === l.id && a.status === 'ok') });
      }
    }
    return { found };
  });

  route('POST', '/api/ext/save', { token: true, limit: 45 * MB }, (c) => {
    const body = c.body;
    if (limiter.hit('save:' + c.user.id, 120, 10 * 60e3)) fail(429, 'Zu viele Speicherungen.');
    let b, g;
    if (body.board) {
      b = app.getBoard(c, model.str(body.board, 40));
      if (!model.canEdit(c.user, b)) fail(403, 'Keine Berechtigung für diese Seite.');
      g = b.groups.find((x) => x.id === body.group) || b.groups[0];
      if (!g) { g = model.cleanGroup({ title: 'Links' }); b.groups.push(g); }
    } else {
      b = model.ensureInbox(c.user);
      [g] = b.groups;
    }
    const link = model.cleanLink({ title: body.title, url: body.url, desc: body.desc, tags: body.tags, autoIcon: true, iconHint: body.favicon, added: Date.now() });
    if (!link) fail(400, 'Ungültige Adresse.');
    if (b.kind === 'inbox' || g.sort === 'new') g.links.unshift(link); else g.links.push(link);
    model.uniqueIds(b);
    b.version = (b.version || 1) + 1;
    b.updated = Date.now();
    store.save();
    let rec = null;
    if (body.archive && /^https?:\/\//i.test(link.url)) {
      const html = typeof body.html === 'string' && body.html.length > 50 && body.html.length < 30 * MB ? body.html : null;
      rec = archive.start(c.user, link, { html, shot: body.screenshot });
    }
    return { ok: true, linkId: link.id, board: b.name, group: g.title, archive: rec ? archive.publicArchive(rec) : null };
  });

  // ---------------------------------------------------------------- Pakete und signierte Firefox-Datei
  const signedDir = path.join(cfg.dataDir, 'extension-signed');
  function signedXpi() {
    let best = null;
    let files = [];
    try { files = fs.readdirSync(signedDir).filter((f) => /\.xpi$/i.test(f)); } catch { return null; }
    for (const f of files) {
      const st = fs.statSync(path.join(signedDir, f));
      if (!best || st.mtimeMs > best.mtime) best = { file: path.join(signedDir, f), name: f, size: st.size, mtime: st.mtimeMs };
    }
    if (best) best.version = (/(\d+\.\d+\.\d+(?:\.\d+)?)/.exec(best.name) || [])[1] || '';
    return best;
  }
  route('GET', '/api/ext-builds', () => {
    const x = signedXpi();
    return { sourceVersion: ext.firefoxManifest().version, firefoxSigned: x ? { name: x.name, size: x.size, date: x.mtime, version: x.version } : null };
  });

  let zips = null;
  /** Liefert Downloads aus, die keine Anmeldung brauchen (Inhalt ist nicht geheim). */
  app.serveExtensionFile = (req, res, p) => {
    if (p === '/linkdash-firefox.xpi') {
      const x = signedXpi();
      if (!x) return app.sendText(res, 404, 'Noch keine signierte Firefox-Erweiterung vorhanden.');
      res.writeHead(200, {
        'Content-Type': 'application/x-xpinstall', 'Content-Length': x.size, 'Cache-Control': 'no-cache',
        'Content-Disposition': `attachment; filename="linkdash-firefox-${x.version || 'signiert'}.xpi"`,
      });
      return fs.createReadStream(x.file).pipe(res);
    }
    zips ||= {
      '/linkdash-extension.zip': zipDir(ext.SRC, { 'manifest.json': JSON.stringify(ext.chromeManifest(), null, 2) }),
      '/linkdash-extension-firefox.zip': zipDir(ext.SRC, { 'manifest.json': JSON.stringify(ext.firefoxManifest({ id: ext.geckoId(cfg.dataDir, cfg.extGeckoId) }), null, 2) }),
    };
    const buf = zips[p];
    res.writeHead(200, { 'Content-Type': 'application/zip', 'Content-Length': buf.length, 'Cache-Control': 'no-cache', 'Content-Disposition': `attachment; filename="${p.slice(1)}"` });
    return res.end(buf);
  };
};
