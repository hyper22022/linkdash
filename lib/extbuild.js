'use strict';
// Erzeugt browserspezifische Varianten der Erweiterung (Manifest-Anpassungen, eindeutige Firefox-ID).
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const SRC = path.join(__dirname, '..', 'extension');
const readManifest = () => JSON.parse(fs.readFileSync(path.join(SRC, 'manifest.json'), 'utf8'));

/** Firefox braucht eine weltweit eindeutige ID – pro Installation einmal erzeugt (oder EXT_GECKO_ID). */
function geckoId(dataDir, override) {
  if (override) return override;
  const file = path.join(dataDir, 'extension-id');
  try {
    const v = fs.readFileSync(file, 'utf8').trim();
    if (/^[\w.+-]+@[\w.-]+$/.test(v)) return v;
  } catch { /* noch keine */ }
  const id = `linkdash-${crypto.randomBytes(6).toString('hex')}@linkdash.local`;
  fs.writeFileSync(file, id + '\n');
  return id;
}

function firefoxManifest({ id, buildNo } = {}) {
  const m = readManifest();
  m.background = { scripts: ['shared.js', 'background.js'] };
  if (id) m.browser_specific_settings.gecko.id = id;
  if (buildNo) m.version = m.version.split('.').slice(0, 3).join('.') + '.' + buildNo;
  return m;
}
function chromeManifest() {
  const m = readManifest();
  m.background = { service_worker: 'background.js' };
  delete m.browser_specific_settings;
  return m;
}

function copyDir(src, dst) {
  fs.mkdirSync(dst, { recursive: true });
  for (const e of fs.readdirSync(src, { withFileTypes: true })) {
    if (e.name.startsWith('.')) continue;
    const s = path.join(src, e.name), d = path.join(dst, e.name);
    if (e.isDirectory()) copyDir(s, d); else fs.copyFileSync(s, d);
  }
}
function writeFirefoxDir(out, opts) {
  fs.rmSync(out, { recursive: true, force: true });
  copyDir(SRC, out);
  const m = firefoxManifest(opts);
  fs.writeFileSync(path.join(out, 'manifest.json'), JSON.stringify(m, null, 2));
  return m;
}

module.exports = { SRC, geckoId, firefoxManifest, chromeManifest, writeFirefoxDir };
