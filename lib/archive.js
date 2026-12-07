'use strict';
// Archiv: statische Kopien von Webseiten (Warteschlange, Speicherung, sichere Auslieferung).
const fs = require('fs');
const path = require('path');
const archiver = require('./archiver');
const { newId } = require('./security');
const model = require('./model');

const MB = 1024 * 1024;
const ARCHIVE_CSP = "default-src 'none'; img-src data:; style-src 'unsafe-inline' data:; font-src data:; media-src data:; "
  + "frame-ancestors 'self'; base-uri 'none'; form-action 'none'; sandbox allow-popups allow-popups-to-escape-sandbox";

module.exports = function createArchive({ cfg, store, log, allowPrivateFor, sendText }) {
  const db = () => store.data;
  const dir = path.join(cfg.dataDir, 'archives');
  fs.mkdirSync(dir, { recursive: true });
  const queue = [];
  let active = 0;

  for (const a of db().archives) if (a.status === 'pending') Object.assign(a, { status: 'error', error: 'Server wurde während der Archivierung neu gestartet' });

  const publicArchive = (a) => ({
    id: a.id, linkId: a.linkId, at: a.at, status: a.status, error: a.error || '', source: a.source,
    size: a.size || 0, title: a.title || '', shot: !!a.shot, resources: a.resources || 0, failed: a.failed || 0,
  });

  function forBoards(boards) {
    const ids = new Set();
    for (const b of boards) for (const g of b.groups) for (const l of g.links) ids.add(l.id);
    const out = {};
    for (const a of db().archives) if (ids.has(a.linkId)) (out[a.linkId] ||= []).push(publicArchive(a));
    for (const list of Object.values(out)) list.sort((x, y) => y.at - x.at);
    return out;
  }
  const forLink = (linkId) => db().archives.filter((a) => a.linkId === linkId).sort((a, b) => b.at - a.at).map(publicArchive);

  function remove(a) {
    for (const ext of ['html', 'jpg', 'png']) fs.rm(path.join(dir, `${a.id}.${ext}`), { force: true }, () => {});
    db().archives = db().archives.filter((x) => x !== a);
    store.save();
  }
  function canSee(u, a) {
    if (a.userId === u.id) return true;
    const f = model.findLink(a.linkId);
    return !!(f && model.canView(u, f.b));
  }
  function canDelete(u, a) {
    const f = model.findLink(a.linkId);
    return a.userId === u.id || !!(f && model.canEdit(u, f.b));
  }

  function pump() {
    while (active < 2 && queue.length) {
      const job = queue.shift();
      active++;
      job().finally(() => { active--; pump(); });
    }
  }

  /** Legt einen Schnappschuss an und archiviert im Hintergrund. */
  function start(user, link, { html = null, shot = null } = {}) {
    const rec = { id: newId(12), linkId: link.id, userId: user.id, url: link.url, at: Date.now(), status: 'pending', source: html ? 'browser' : 'server', title: '', size: 0, shot: '' };
    const m = typeof shot === 'string' && /^data:image\/(png|jpeg);base64,([A-Za-z0-9+/=]+)$/.exec(shot);
    if (m) {
      const buf = Buffer.from(m[2], 'base64');
      const ok = m[1] === 'png' ? buf.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47])) : buf[0] === 0xff && buf[1] === 0xd8;
      if (ok && buf.length < 12 * MB) {
        rec.shot = m[1] === 'png' ? 'png' : 'jpg';
        fs.writeFileSync(path.join(dir, `${rec.id}.${rec.shot}`), buf);
      }
    }
    db().archives.push(rec);
    db().archives.filter((a) => a.linkId === link.id).sort((a, b) => b.at - a.at).slice(cfg.archiveKeep).forEach(remove);
    store.save();
    const net = { insecureTls: cfg.fetchInsecureTls, allowPrivate: allowPrivateFor(user) };
    queue.push(async () => {
      try {
        const r = await archiver.archive(rec.url, { html, ...net, maxTotal: cfg.archiveMaxMb * MB });
        await fs.promises.writeFile(path.join(dir, rec.id + '.html'), r.html);
        Object.assign(rec, { status: 'ok', size: r.bytes, title: r.title, resources: r.resources, failed: r.failed });
      } catch (e) {
        Object.assign(rec, { status: 'error', error: String(e.message || e).slice(0, 200) });
        log.info('archive.failed', { id: rec.id, error: rec.error });
      }
      store.save();
    });
    pump();
    return rec;
  }

  // Archive gelöschter Links nach einem Tag entfernen
  function gc() {
    const ids = new Set();
    for (const b of db().boards) for (const g of b.groups) for (const l of g.links) ids.add(l.id);
    for (const a of [...db().archives]) if (!ids.has(a.linkId) && Date.now() - a.at > 24 * 3600e3) remove(a);
  }
  setTimeout(gc, 60e3).unref();
  setInterval(gc, 6 * 3600e3).unref();

  /** GET /archive/<id> bzw. /archive/<id>/shot – nur angemeldet, strenge Sandbox. */
  function serve(req, res, p, user) {
    const m = /^\/archive\/([A-Za-z0-9_-]{8,40})(\/shot)?$/.exec(p);
    if (!user) return sendText(res, 401, 'Bitte zuerst in LinkDash anmelden.');
    const a = m && db().archives.find((x) => x.id === m[1]);
    if (!a || !canSee(user, a)) return sendText(res, 404, 'Archiv nicht gefunden.');
    const dl = /[?&]download=1\b/.test(req.url);
    let host = 'seite';
    try { host = new URL(a.url).hostname.replace(/[^\w.-]/g, '_'); } catch { /* egal */ }
    const name = `${host}-${new Date(a.at).toISOString().slice(0, 10)}`;
    if (m[2]) {
      if (!a.shot) return sendText(res, 404, 'Kein Screenshot.');
      return fs.readFile(path.join(dir, `${a.id}.${a.shot}`), (err, buf) => {
        if (err) return sendText(res, 404, 'Nicht gefunden');
        res.writeHead(200, {
          'Content-Type': a.shot === 'png' ? 'image/png' : 'image/jpeg', 'Cache-Control': 'private, max-age=86400',
          ...(dl ? { 'Content-Disposition': `attachment; filename="${name}.${a.shot}"` } : {}),
        });
        res.end(buf);
      });
    }
    if (a.status !== 'ok') return sendText(res, 409, a.status === 'pending' ? 'Archivierung läuft noch …' : 'Archivierung fehlgeschlagen: ' + (a.error || ''));
    const file = path.join(dir, a.id + '.html');
    fs.stat(file, (err, st) => {
      if (err) return sendText(res, 404, 'Nicht gefunden');
      res.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8', 'Content-Length': st.size, 'Cache-Control': 'private, max-age=3600',
        'Content-Security-Policy': ARCHIVE_CSP,
        ...(dl ? { 'Content-Disposition': `attachment; filename="${name}.html"` } : {}),
      });
      fs.createReadStream(file).pipe(res);
    });
  }

  return { publicArchive, forBoards, forLink, remove, canSee, canDelete, start, serve };
};
