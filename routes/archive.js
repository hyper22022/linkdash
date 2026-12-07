'use strict';
// Archiv-Endpunkte (die Archivierung selbst steckt in lib/archive.js).
module.exports = function archiveRoutes(app) {
  const { route, model, archive, limiter, fail } = app;

  route('POST', '/api/archive', (c) => {
    const f = model.findLink(c.body.linkId);
    if (!f || !model.canView(c.user, f.b)) fail(404, 'Link nicht gefunden.');
    if (!/^https?:\/\//i.test(f.l.url)) fail(400, 'Nur http(s)-Adressen können archiviert werden.');
    if (limiter.hit('archive:' + c.user.id, 60, 10 * 60e3)) fail(429, 'Zu viele Archivierungen – bitte kurz warten.');
    return archive.publicArchive(archive.start(c.user, f.l));
  });

  route('GET', '/api/archives', (c) => {
    const f = model.findLink(c.query.get('link'));
    return f && model.canView(c.user, f.b) ? archive.forLink(f.l.id) : [];
  });

  route('DELETE', '/api/archives/:id', (c) => {
    const a = app.db().archives.find((x) => x.id === c.params.id);
    if (!a || !archive.canSee(c.user, a)) fail(404, 'Archiv nicht gefunden.');
    if (!archive.canDelete(c.user, a)) fail(403, 'Keine Berechtigung.');
    archive.remove(a);
    return { ok: true };
  });
};
