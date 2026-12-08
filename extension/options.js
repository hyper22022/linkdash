/* global B, LD */
'use strict';
const $ = (id) => document.getElementById(id);
let mode = 'code';

function status(msg, kind) {
  $('status').textContent = msg;
  $('status').className = 'status' + (kind ? ' ' + kind : '');
}
function setMode(m) {
  mode = m;
  $('tabCode').classList.toggle('on', m === 'code');
  $('tabToken').classList.toggle('on', m === 'token');
  $('paneCode').hidden = m !== 'code';
  $('paneToken').hidden = m !== 'token';
  $('submit').textContent = m === 'code' ? 'Verbinden' : 'Speichern & testen';
}
$('tabCode').onclick = () => setMode('code');
$('tabToken').onclick = () => setMode('token');

async function showConnected() {
  const c = await LD.config();
  if (!c.server || !c.token) { $('connected').hidden = true; $('defCard').hidden = true; return; }
  $('connected').hidden = false;
  $('connInfo').textContent = 'Prüfe Verbindung …';
  try {
    const info = await LD.api('/api/ext/info');
    $('connInfo').textContent = `✓ Verbunden mit „${info.appTitle}“ (${c.server}) als ${info.user}.`;
    const sel = $('defTarget');
    LD.fillTargets(sel, info.boards);
    sel.value = LD.hasOption(sel, c.defaultTarget) ? c.defaultTarget : '';
    sel.onchange = () => B.storage.local.set({ defaultTarget: sel.value });
    $('defCard').hidden = false;
  } catch (e) {
    $('connInfo').textContent = `⚠ ${c.server}: ${e.message}`;
  }
}

async function load() {
  const c = await LD.config();
  $('server').value = c.server;
  $('token').value = c.token;
  $('archiveDefault').checked = c.archiveDefault;
  $('shotDefault').checked = c.shotDefault;
  setMode('code');
  showConnected();
}

$('code').addEventListener('input', () => {
  const d = $('code').value.replace(/\D/g, '').slice(0, 6);
  $('code').value = d.length > 3 ? d.slice(0, 3) + ' ' + d.slice(3) : d;
});

$('disconnect').onclick = async () => {
  await B.storage.local.set({ token: '' });
  status('Getrennt. Das Token kann in LinkDash zusätzlich widerrufen werden.');
  showConnected();
};

$('f').addEventListener('submit', (e) => {
  e.preventDefault();
  let server = $('server').value.trim().replace(/\/+$/, '');
  if (!/^https?:\/\//i.test(server)) server = 'http://' + server;
  let url;
  try { url = new URL(server); } catch { status('Ungültige Server-Adresse.', 'err'); return; }
  server = url.origin + url.pathname.replace(/\/+$/, '');
  // Zugriffsrecht anfragen (muss direkt im Klick passieren); Ergebnis nicht abwarten – der Server erlaubt Erweiterungen per CORS
  try { const p = B.permissions.request({ origins: [url.origin + '/*'] }); if (p && p.catch) p.catch(() => {}); } catch (err) { /* nicht unterstützt */ }
  (async () => {
    const base = { server, archiveDefault: $('archiveDefault').checked, shotDefault: $('shotDefault').checked };
    $('submit').disabled = true;
    try {
      if (mode === 'code') {
        const code = $('code').value.replace(/\D/g, '');
        if (code.length !== 6) throw new Error('Bitte den 6-stelligen Kopplungscode eingeben.');
        status('Kopple …');
        const r = await LD.pair(server, code);
        await B.storage.local.set({ ...base, token: r.token });
        $('code').value = '';
        status(`Verbunden mit „${r.appTitle}“ als ${r.user}. Du kannst diese Seite schließen.`, 'ok');
      } else {
        await B.storage.local.set({ ...base, token: $('token').value.trim() });
        status('Teste Verbindung …');
        const info = await LD.api('/api/ext/info');
        status(`Verbunden mit „${info.appTitle}“ als ${info.user}. ${info.boards.length} Seiten verfügbar.`, 'ok');
      }
      showConnected();
    } catch (err) {
      status(err.message, 'err');
    } finally {
      $('submit').disabled = false;
    }
  })();
});

load();
