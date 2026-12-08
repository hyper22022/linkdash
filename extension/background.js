/* Hintergrund: Kontextmenüs. Chrome lädt shared.js per importScripts, Firefox über manifest background.scripts. */
/* global B, LD, importScripts */
'use strict';
if (typeof LD === 'undefined' && typeof importScripts === 'function') importScripts('shared.js');

async function createMenus() {
  if (!B.contextMenus) return; // Firefox für Android hat keine Kontextmenüs
  try { await B.contextMenus.removeAll(); } catch (e) { /* egal */ }
  B.contextMenus.create({ id: 'ld-page', title: 'Seite in LinkDash speichern', contexts: ['page'] });
  B.contextMenus.create({ id: 'ld-page-archive', title: 'Seite in LinkDash speichern und archivieren', contexts: ['page'] });
  B.contextMenus.create({ id: 'ld-link', title: 'Link in LinkDash speichern', contexts: ['link'] });
}
B.runtime.onInstalled.addListener(createMenus);
if (B.runtime.onStartup) B.runtime.onStartup.addListener(createMenus);
// Nach der Installation gleich die Einrichtung öffnen
B.runtime.onInstalled.addListener((d) => { if (d && d.reason === 'install') B.runtime.openOptionsPage(); });

async function badge(text, color, title) {
  try {
    await B.action.setBadgeBackgroundColor({ color });
    await B.action.setBadgeText({ text });
    if (title) await B.action.setTitle({ title });
    setTimeout(() => { B.action.setBadgeText({ text: '' }); B.action.setTitle({ title: 'In LinkDash speichern' }); }, 4000);
  } catch (e) { /* egal */ }
}

if (B.contextMenus) B.contextMenus.onClicked.addListener(async (info, tab) => {
  try {
    const cfg = await LD.config();
    if (!cfg.server || !cfg.token) { B.runtime.openOptionsPage(); return; }
    let body;
    if (info.menuItemId === 'ld-link') {
      body = { url: info.linkUrl, title: (info.linkText || info.selectionText || '').trim() || info.linkUrl, archive: cfg.archiveDefault };
    } else {
      body = {
        url: tab.url, title: tab.title || tab.url,
        favicon: /^https?:/i.test(tab.favIconUrl || '') ? tab.favIconUrl : undefined,
        archive: info.menuItemId === 'ld-page-archive' || cfg.archiveDefault,
      };
      if (!LD.isSavable(body.url)) throw new Error('Diese Seite kann nicht gespeichert werden.');
      try { const m = await LD.inTab(tab.id, LD.readMeta); if (m && m.desc) body.desc = m.desc; } catch (e) { /* egal */ }
      if (body.archive) {
        badge('…', '#e0a43a', 'Erfasse Seite …');
        try { const cap = await LD.inTab(tab.id, LD.capturePage); if (cap && cap.html) body.html = cap.html; } catch (e) { /* Server archiviert selbst */ }
        if (cfg.shotDefault) body.screenshot = await LD.screenshot(tab.windowId);
      }
    }
    const [board, group] = cfg.defaultTarget.split('|');
    let r;
    if (board) {
      try { r = await LD.api('/api/ext/save', { method: 'POST', body: { ...body, board, group: group || undefined } }); }
      catch (e) { if (!/nicht gefunden|Berechtigung/i.test(e.message)) throw e; } // Standard-Ziel weg → Eingang
    }
    if (!r) r = await LD.api('/api/ext/save', { method: 'POST', body });
    badge('✓', '#2f8f51', `Gespeichert in „${r.board}“`);
  } catch (e) {
    badge('!', '#c4402f', 'LinkDash: ' + e.message);
  }
});
