#!/usr/bin/env node
'use strict';
/*
 * Signiert die Firefox-Erweiterung bei Mozilla (nicht gelistet = privat) und legt die .xpi in DATA_DIR/extension-signed.
 * LinkDash bietet sie danach unter Einstellungen → Browser-Erweiterung zum Installieren an (Desktop + Android).
 *
 * Docker:  docker compose run --rm -e AMO_JWT_ISSUER=user:… -e AMO_JWT_SECRET=… linkdash node tools/sign-firefox.js
 * Lokal:   AMO_JWT_ISSUER=… AMO_JWT_SECRET=… npm run sign:firefox
 * API-Schlüssel: https://addons.mozilla.org/developers/addon/api/key/
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const cfg = require('../lib/config');
const ext = require('../lib/extbuild');

const issuer = process.env.AMO_JWT_ISSUER;
const secret = process.env.AMO_JWT_SECRET;
if (!issuer || !secret) {
  console.error('Bitte AMO_JWT_ISSUER und AMO_JWT_SECRET setzen (https://addons.mozilla.org/developers/addon/api/key/).');
  process.exit(2);
}

fs.mkdirSync(cfg.dataDir, { recursive: true });
const counterFile = path.join(cfg.dataDir, 'extension-build');
let build = 0;
try { build = parseInt(fs.readFileSync(counterFile, 'utf8'), 10) || 0; } catch { /* erster Build */ }
build++;

const id = ext.geckoId(cfg.dataDir, cfg.extGeckoId);
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'linkdash-ext-'));
const src = path.join(work, 'firefox');
const manifest = ext.writeFirefoxDir(src, { id, buildNo: build });
const out = path.join(cfg.dataDir, 'extension-signed');
fs.mkdirSync(out, { recursive: true });

console.log(`Signiere LinkDash-Erweiterung ${manifest.version} (${id}) – das dauert meist 1–5 Minuten …`);
// web-ext wird in den Arbeitsordner installiert und direkt mit Node gestartet. So funktioniert es auch,
// wenn /tmp ohne Ausführungsrecht eingehängt ist (Docker-tmpfs ist standardmäßig „noexec“).
const env = {
  ...process.env, HOME: work, npm_config_cache: path.join(work, 'npm-cache'),
  npm_config_update_notifier: 'false', npm_config_fund: 'false', npm_config_audit: 'false',
};
const run = (cmd, args, extra) => spawnSync(cmd, args, { stdio: 'inherit', env: { ...env, ...extra } });
let r = run('npm', ['install', '--prefix', work, '--no-save', '--ignore-scripts', '--loglevel=error', 'web-ext@8']);
if (r.status === 0) {
  const pkgDir = path.join(work, 'node_modules', 'web-ext');
  const bin = require(path.join(pkgDir, 'package.json')).bin;
  const entry = path.join(pkgDir, typeof bin === 'string' ? bin : bin['web-ext']);
  // Nummer sofort festhalten: Mozilla merkt sich jede hochgeladene Version, auch wenn danach etwas schiefgeht.
  fs.writeFileSync(counterFile, String(build));
  r = run(process.execPath, [entry, 'sign', '--channel=unlisted', `--source-dir=${src}`, `--artifacts-dir=${out}`, '--no-input'],
    { WEB_EXT_API_KEY: issuer, WEB_EXT_API_SECRET: secret });
}
fs.rmSync(work, { recursive: true, force: true });
if (r.status !== 0) {
  console.error('Signieren fehlgeschlagen (siehe oben). Beim nächsten Aufruf wird automatisch eine neue Versionsnummer verwendet.');
  process.exit(r.status || 1);
}
console.log(`Fertig: signierte Datei liegt in ${out}. In LinkDash unter Einstellungen → Browser-Erweiterung installieren.`);
