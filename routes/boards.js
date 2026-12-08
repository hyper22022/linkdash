'use strict';
// Seiten (Rubriken), Gruppen und Links; Export/Import.
const fs = require('fs');
const path = require('path');

module.exports = function boardRoutes(app) {
  const { route, db, store, model, archive, fail, cfg } = app;
  const MB = 1024 * 1024;

  function getBoard(c, id) {
    const b = db().boards.find((x) => x.id === id);
    if (!b || !model.canView(c.user, b)) fail(404, 'Seite nicht gefunden.');
    return b;
  }
  app.getBoard = getBoard;
  const touch = (b) => { b.version = (b.version || 1) + 1; b.updated = Date.now(); };

  // Unterseiten: genau eine Ebene. Liefert die geprüfte ID der übergeordneten Seite ('' = Hauptseite).
  function checkParent(c, b, pid) {
    pid = model.str(pid, 40);
    if (!pid) return '';
    const p = db().boards.find((x) => x.id === pid);
    if (!p || !model.canView(c.user, p)) fail(400, 'Übergeordnete Seite nicht gefunden.');
    if (b && p.id === b.id) fail(400, 'Eine Seite kann nicht ihre eigene Unterseite sein.');
    if ((b && b.kind === 'inbox') || p.kind === 'inbox') fail(400, 'Der Eingang hat keine Unterseiten.');
    if (p.parent) fail(400, 'Unterseiten können keine eigenen Unterseiten haben.');
    if (b && db().boards.some((x) => x.parent === b.id)) fail(400, 'Diese Seite hat eigene Unterseiten und kann deshalb keine Unterseite werden.');
    return p.id;
  }

  route('GET', '/api/bootstrap', (c) => {
    const need2fa = db().config.enforce2fa && !c.user.totp.enabled;
    if (!need2fa) model.ensureInbox(c.user);
    const boards = need2fa ? [] : model.visibleBoards(c.user);
    return {
      user: model.selfUser(c.user),
      config: { appTitle: db().config.appTitle, enforce2fa: db().config.enforce2fa, publicUrl: cfg.publicUrl },
      need2fa,
      boards,
      archives: need2fa ? {} : archive.forBoards(boards),
      version: cfg.version,
    };
  });

  route('GET', '/api/boards', (c) => model.visibleBoards(c.user));

  route('POST', '/api/boards', { limit: 8 * MB }, (c) => {
    if (db().boards.filter((b) => b.ownerId === c.user.id).length >= 200) fail(400, 'Zu viele Seiten.');
    const order = model.visibleBoards(c.user).map((x) => x.id);
    const parent = checkParent(c, null, c.body.parent);
    const b = model.createBoard(c.user.id, { name: c.body.name, emoji: c.body.emoji, icon: c.body.icon, columns: c.body.columns, visibility: c.body.visibility, groups: c.body.groups });
    b.parent = parent;
    c.user.settings = model.cleanSettings({ boardOrder: [...order, b.id] }, c.user.settings);
    store.save();
    return model.boardForUser(c.user, b);
  });

  route('PUT', '/api/boards/:id', { limit: 8 * MB }, (c) => {
    const b = getBoard(c, c.params.id);
    if (!model.canEdit(c.user, b)) fail(403, 'Keine Berechtigung zum Bearbeiten.');
    if (c.body.version !== undefined && c.body.version !== b.version) {
      fail(409, 'Die Seite wurde zwischenzeitlich geändert.', { board: model.boardForUser(c.user, b) });
    }
    const meta = {};
    for (const k of ['name', 'emoji', 'icon', 'columns']) if (k in c.body) meta[k] = c.body[k];
    if ('visibility' in c.body && model.canManage(c.user, b)) meta.visibility = c.body.visibility;
    if ('parent' in c.body && (c.body.parent || '') !== (b.parent || '')) {
      if (!model.canManage(c.user, b)) fail(403, 'Nur Eigentümer oder Admin können die Seite verschieben.');
      b.parent = checkParent(c, b, c.body.parent);
    }
    model.cleanBoardMeta(meta, b);
    if (Array.isArray(c.body.groups)) {
      b.groups = model.cleanGroups(c.body.groups);
      model.uniqueIds(b);
    }
    touch(b);
    store.save();
    return model.boardForUser(c.user, b);
  });

  route('DELETE', '/api/boards/:id', (c) => {
    const b = getBoard(c, c.params.id);
    if (!model.canManage(c.user, b)) fail(403, 'Nur Eigentümer oder Admin können die Seite löschen.');
    if (b.kind === 'inbox') fail(400, 'Der Eingang „Unsortiert“ kann nicht gelöscht werden.');
    db().boards = db().boards.filter((x) => x !== b);
    for (const x of db().boards) if (x.parent === b.id) { x.parent = ''; touch(x); } // Unterseiten werden Hauptseiten
    store.save();
    return { ok: true };
  });

  // Link verschieben (auch zwischen Seiten) – serverseitig in einem Schritt
  route('POST', '/api/move-link', (c) => {
    const from = getBoard(c, model.str(c.body.fromBoard, 40));
    const to = getBoard(c, model.str(c.body.toBoard, 40));
    if (!model.canEdit(c.user, from) || !model.canEdit(c.user, to)) fail(403, 'Keine Berechtigung.');
    let link = null;
    for (const g of from.groups) {
      const i = g.links.findIndex((l) => l.id === c.body.linkId);
      if (i >= 0) { [link] = g.links.splice(i, 1); break; }
    }
    if (!link) fail(404, 'Link nicht gefunden.');
    let g = to.groups.find((x) => x.id === c.body.toGroup) || to.groups[0];
    if (!g) { g = model.cleanGroup({ title: 'Links' }); to.groups.push(g); }
    const idx = Number.isInteger(c.body.toIndex) ? Math.max(0, Math.min(c.body.toIndex, g.links.length)) : g.links.length;
    g.links.splice(idx, 0, link);
    touch(from);
    if (to !== from) touch(to);
    store.save();
    return { from: model.boardForUser(c.user, from), to: model.boardForUser(c.user, to) };
  });

  // Gruppe samt Links auf eine andere Seite (oder Unterseite) verschieben – serverseitig in einem Schritt
  route('POST', '/api/move-group', (c) => {
    const from = getBoard(c, model.str(c.body.fromBoard, 40));
    const to = getBoard(c, model.str(c.body.toBoard, 40));
    if (!model.canEdit(c.user, from) || !model.canEdit(c.user, to)) fail(403, 'Keine Berechtigung.');
    if (from === to) fail(400, 'Die Gruppe ist bereits auf dieser Seite.');
    const i = from.groups.findIndex((g) => g.id === c.body.groupId);
    if (i < 0) fail(404, 'Gruppe nicht gefunden.');
    if (to.groups.length >= 200) fail(400, 'Die Zielseite hat bereits die maximale Anzahl an Gruppen.');
    const [g] = from.groups.splice(i, 1);
    const idx = Number.isInteger(c.body.toIndex) ? Math.max(0, Math.min(c.body.toIndex, to.groups.length)) : to.groups.length;
    to.groups.splice(idx, 0, g);
    model.uniqueIds(to); // Gruppen-ID auf der Zielseite eindeutig halten
    touch(from);
    touch(to);
    store.save();
    return { from: model.boardForUser(c.user, from), to: model.boardForUser(c.user, to), groupId: g.id };
  });

  // ---------------------------------------------------------------- Export / Import
  route('GET', '/api/export', (c) => {
    const boards = db().boards.filter((b) => b.ownerId === c.user.id);
    const icons = {};
    const addIcon = (id) => {
      if (!id || icons[id]) return;
      try { icons[id] = fs.readFileSync(path.join(store.iconDir, id + '.png')).toString('base64'); } catch { /* fehlt */ }
    };
    for (const b of boards) addIcon(b.icon);
    for (const b of boards) for (const g of b.groups) { addIcon(g.icon); g.links.forEach((l) => addIcon(l.icon)); }
    const payload = {
      format: 'linkdash-export', version: 1, app: cfg.version, exportedAt: new Date().toISOString(),
      boards: boards.map(({ ownerId, version, updated, ...rest }) => rest), icons,
    };
    c.res.writeHead(200, {
      'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store',
      'Content-Disposition': `attachment; filename="linkdash-${c.user.username}-${new Date().toISOString().slice(0, 10)}.json"`,
    });
    c.res.end(JSON.stringify(payload));
  });

  route('POST', '/api/import', { limit: 40 * MB }, (c) => {
    const d = c.body;
    if (!d || d.format !== 'linkdash-export' || !Array.isArray(d.boards)) fail(400, 'Keine LinkDash-Exportdatei.');
    const order = model.visibleBoards(c.user).map((x) => x.id);
    const iconMap = {};
    for (const [oldId, b64] of Object.entries(d.icons || {}).slice(0, 5000)) {
      try { iconMap[oldId] = app.saveIconPng(Buffer.from(String(b64), 'base64')); } catch { /* überspringen */ }
    }
    const remap = (groups) => (Array.isArray(groups) ? groups : []).map((g) => ({
      ...g, id: undefined, icon: iconMap[g.icon] || '', links: (Array.isArray(g.links) ? g.links : []).map((l) => ({ ...l, id: undefined, icon: iconMap[l.icon] || '' })),
    }));
    const created = [];
    const idMap = {};
    const parents = [];
    for (const raw of d.boards.slice(0, 100)) {
      if (!raw || typeof raw !== 'object') continue;
      if (raw.kind === 'inbox') { // Eingang: Links in den eigenen Eingang übernehmen
        const inbox = model.ensureInbox(c.user);
        for (const g of model.cleanGroups(remap(raw.groups))) inbox.groups[0].links.push(...g.links);
        model.uniqueIds(inbox);
        touch(inbox);
        continue;
      }
      const nb = model.createBoard(c.user.id, { name: raw.name || 'Import', emoji: raw.emoji, icon: iconMap[raw.icon] || '', columns: raw.columns, groups: remap(raw.groups) });
      created.push(nb.id);
      idMap[raw.id] = nb;
      if (raw.parent) parents.push([nb, raw.parent]);
    }
    for (const [nb, oldParent] of parents) {
      const p = idMap[oldParent];
      if (p && !p.parent && p !== nb) nb.parent = p.id;
    }
    c.user.settings = model.cleanSettings({ boardOrder: [...order, ...created] }, c.user.settings);
    store.save();
    return { ok: true, boards: created.length };
  });
};
