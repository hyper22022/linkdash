'use strict';
// JSON-Speicher: alles im Arbeitsspeicher, gebündelt und atomar geschrieben (tmp + fsync + rename, Rechte 0600).
const fs = require('fs');
const path = require('path');

const EMPTY = () => ({
  version: 1,
  config: { appTitle: 'LinkDash', enforce2fa: false },
  users: [],
  sessions: [],
  boards: [],
  archives: [],
});

class Store {
  constructor(dataDir) {
    fs.mkdirSync(dataDir, { recursive: true, mode: 0o700 });
    this.file = path.join(dataDir, 'db.json');
    this.iconDir = path.join(dataDir, 'icons');
    fs.mkdirSync(this.iconDir, { recursive: true });
    this.data = this.load();
    this.timer = null;
    this.dirty = false;
  }

  load() {
    const base = EMPTY();
    if (!fs.existsSync(this.file)) return base;
    try {
      const d = JSON.parse(fs.readFileSync(this.file, 'utf8'));
      return { ...base, ...d, config: { ...base.config, ...(d.config || {}) } };
    } catch (e) {
      const bak = `${this.file}.corrupt-${Date.now()}`;
      fs.copyFileSync(this.file, bak);
      throw new Error(`db.json ist beschädigt (Kopie: ${bak}): ${e.message}`);
    }
  }

  /** Änderung vormerken – geschrieben wird gebündelt. */
  save() {
    this.dirty = true;
    if (!this.timer) this.timer = setTimeout(() => { this.timer = null; this.flush(); }, 200);
  }

  flush() {
    if (!this.dirty) return;
    this.dirty = false;
    const tmp = this.file + '.tmp';
    const fd = fs.openSync(tmp, 'w', 0o600);
    try {
      fs.writeSync(fd, JSON.stringify(this.data));
      fs.fsyncSync(fd);
    } finally { fs.closeSync(fd); }
    fs.renameSync(tmp, this.file);
  }
}

module.exports = { Store };
