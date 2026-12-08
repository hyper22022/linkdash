#!/usr/bin/env node
'use strict';
/*
 * Signiert die Firefox-Erweiterung bei Mozilla (nicht gelistet = privat) und legt die .xpi in DATA_DIR/extension-signed.
 * LinkDash bietet sie danach unter Einstellungen → Browser-Erweiterung zum Installieren an (Desktop + Android).
 * Die Erweiterung trägt dieselbe Versionsnummer wie LinkDash; jede Version kann bei Mozilla nur einmal signiert werden.
 *
 * Docker:  docker compose run --rm -e AMO_JWT_ISSUER=user:… -e AMO_JWT_SECRET=… linkdash node tools/sign-firefox.js
 * Lokal:   AMO_JWT_ISSUER=… AMO_JWT_SECRET=… npm run sign:firefox
 * API-Schlüssel: https://addons.mozilla.org/developers/addon/api/key/
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn, spawnSync } = require('child_process');
const cfg = require('../lib/config');
const ext = require('../lib/extbuild');

const issuer = process.env.AMO_JWT_ISSUER;
const secret = process.env.AMO_JWT_SECRET;
if (!issuer || !secret) {
  console.error('Bitte AMO_JWT_ISSUER und AMO_JWT_SECRET setzen (https://addons.mozilla.org/developers/addon/api/key/).');
  process.exit(2);
}

const out = path.join(cfg.dataDir, 'extension-signed');
fs.mkdirSync(out, { recursive: true });
const id = ext.geckoId(cfg.dataDir, cfg.extGeckoId);
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'linkdash-ext-'));
const src = path.join(work, 'firefox');
const { version } = ext.writeFirefoxDir(src, { id });
const cleanup = () => fs.rmSync(work, { recursive: true, force: true });

const already = fs.readdirSync(out).find((f) => f.endsWith(`-${version}.xpi`));
if (already) {
  console.log(`Version ${version} ist bereits signiert (${already}). Nichts zu tun.`);
  cleanup();
  process.exit(0);
}

console.log(`Signiere LinkDash-Erweiterung ${version} (${id}) – das dauert meist 1–5 Minuten …`);
// web-ext wird in den Arbeitsordner installiert und direkt mit Node gestartet. So funktioniert es auch,
// wenn /tmp ohne Ausführungsrecht eingehängt ist (Docker-tmpfs ist standardmäßig „noexec“).
const env = {
  ...process.env, HOME: work, npm_config_cache: path.join(work, 'npm-cache'),
  npm_config_update_notifier: 'false', npm_config_fund: 'false', npm_config_audit: 'false',
};
const inst = spawnSync('npm', ['install', '--prefix', work, '--no-save', '--ignore-scripts', '--loglevel=error', 'web-ext@8'], { stdio: 'inherit', env });
if (inst.status !== 0) {
  cleanup();
  console.error('web-ext konnte nicht installiert werden (Internetverbindung?).');
  process.exit(inst.status || 1);
}
const pkgDir = path.join(work, 'node_modules', 'web-ext');
const bin = require(path.join(pkgDir, 'package.json')).bin;
const entry = path.join(pkgDir, typeof bin === 'string' ? bin : bin['web-ext']);

// Ausgabe live anzeigen und mitschneiden, um bekannte Fehler verständlich zu erklären
let log = '';
const child = spawn(process.execPath, [entry, 'sign', '--channel=unlisted', `--source-dir=${src}`, `--artifacts-dir=${out}`, '--no-input'], {
  stdio: ['ignore', 'pipe', 'pipe'], env: { ...env, WEB_EXT_API_KEY: issuer, WEB_EXT_API_SECRET: secret },
});
for (const [stream, target] of [[child.stdout, process.stdout], [child.stderr, process.stderr]]) {
  stream.on('data', (d) => { target.write(d); log += d; });
}
child.on('close', (code) => {
  cleanup();
  if (code === 0) {
    console.log(`Fertig: signierte Datei liegt in ${out}. In LinkDash unter Einstellungen → Browser-Erweiterung installieren.`);
    return;
  }
  if (/already exists/i.test(log)) {
    console.error(`\nVersion ${version} wurde bei Mozilla schon hochgeladen. Die signierte Datei unter addons.mozilla.org → Developer Hub →`
      + ' LinkDash → Status & Versionen herunterladen und in den Datenordner unter extension-signed/ legen.');
  } else if (/timeout|timed out/i.test(log)) {
    console.error('\nMozilla prüft noch. Sobald die Version dort als genehmigt erscheint, die .xpi herunterladen und unter extension-signed/ ablegen.');
  } else {
    console.error('Signieren fehlgeschlagen (siehe oben).');
  }
  process.exit(code || 1);
});
