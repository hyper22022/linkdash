/* global B, LD */
'use strict';
const $ = (id) => document.getElementById(id);
let tab = null;

function status(msg, kind) {
  const el = $('status');
  el.textContent = msg || '';
  el.className = 'status' + (kind ? ' ' + kind : '');
}

async function init() {
  $('openOpts').onclick = () => B.runtime.openOptionsPage();
  $('goSetup').onclick = () => B.runtime.openOptionsPage();
  const cfg = await LD.config();
  $('openDash').onclick = () => { if (cfg.server) B.tabs.create({ url: cfg.server }); };
  if (!cfg.server || !cfg.token) { $('setup').hidden = false; return; }

  if (LD.isMobile()) document.body.classList.add('mobile');
  tab = await LD.activeTab();
  $('form').hidden = false;
  $('title').value = (tab && tab.title) || '';
  $('url').value = (tab && tab.url) || '';
  $('archive').checked = cfg.archiveDefault;
  $('shot').checked = cfg.shotDefault;
  const savable = LD.isSavable(tab && tab.url);
  const updShot = () => { $('shot').disabled = !$('archive').checked; };
  $('archive').onchange = updShot;
  updShot();
  if (!savable) { $('archive').checked = false; $('archive').disabled = true; updShot(); }

  // Beschreibung der Seite lesen (geht nicht auf Browser-internen Seiten)
  if (savable) {
    LD.inTab(tab.id, LD.readMeta).then((m) => { if (m && m.desc && !$('desc').value) $('desc').value = m.desc; }).catch(() => {});
  }

  status('Verbinde …');
  try {
    const [info, look] = await Promise.all([
      LD.api('/api/ext/info'),
      LD.api('/api/ext/lookup?url=' + encodeURIComponent($('url').value)),
    ]);
    status('');
    const sel = $('target');
    LD.fillTargets(sel, info.boards);
    let def = LD.hasOption(sel, cfg.defaultTarget) ? cfg.defaultTarget : '';
    sel.value = def;
    const mk = $('mkDefault');
    const updDefault = () => {
      const isDef = sel.value === def;
      mk.textContent = isDef ? '★ Standard-Ziel' : '☆ Als Standard-Ziel merken';
      mk.disabled = isDef;
    };
    sel.addEventListener('change', updDefault);
    mk.onclick = async () => { def = sel.value; await B.storage.local.set({ defaultTarget: def }); updDefault(); };
    mk.hidden = false;
    updDefault();
    const dl = $('taglist');
    info.tags.forEach((t) => dl.appendChild(new Option(t)));
    if (look.found.length) {
      const f = look.found[0];
      $('known').hidden = false;
      $('known').textContent = `Bereits gespeichert in „${f.board}“${f.group ? ' › ' + f.group : ''}${f.archived ? ' (archiviert)' : ''}${look.found.length > 1 ? ` und ${look.found.length - 1}× weiteren` : ''}.`;
    }
  } catch (e) {
    status(e.message, 'err');
  }
  $('title').focus();
  $('title').select();
}

async function save(e) {
  e.preventDefault();
  const btn = $('save');
  btn.disabled = true;
  try {
    const [boardId, groupId] = ($('target').value || '').split('|');
    const body = {
      url: $('url').value.trim(),
      title: $('title').value.trim(),
      desc: $('desc').value.trim(),
      tags: $('tags').value.split(/[,;]+/).map((t) => t.trim()).filter(Boolean),
      board: boardId || undefined,
      group: groupId || undefined,
      favicon: tab && /^https?:/i.test(tab.favIconUrl || '') ? tab.favIconUrl : undefined,
      archive: $('archive').checked,
    };
    if (body.archive) {
      const sameUrl = tab && body.url === tab.url;
      if (sameUrl) {
        status('Erfasse Seite …');
        try {
          const cap = await LD.inTab(tab.id, LD.capturePage);
          if (cap && cap.html) body.html = cap.html;
        } catch (err) { /* Server archiviert dann selbst */ }
        if ($('shot').checked) body.screenshot = await LD.screenshot(tab.windowId);
      }
    }
    status('Speichere …');
    const r = await LD.api('/api/ext/save', { method: 'POST', body });
    $('form').hidden = true;
    $('done').hidden = false;
    $('doneText').textContent = `Gespeichert in „${r.board}“${r.archive ? ' – Archivierung läuft auf dem Server' : ''}.`;
    setTimeout(() => { try { window.close(); } catch (e) { /* Android: Tab bleibt offen */ } }, 1600);
  } catch (err) {
    status(err.message, 'err');
    btn.disabled = false;
  }
}

$('form').addEventListener('submit', save);
document.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && !$('form').hidden) save(e);
});
init();
