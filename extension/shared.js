/* Gemeinsame Funktionen für Popup, Optionen und Hintergrund (Chrome/Edge + Firefox) */
/* global globalThis */
var B = globalThis.browser || globalThis.chrome;

var LD = {
  async config() {
    const c = await B.storage.local.get(['server', 'token', 'archiveDefault', 'shotDefault', 'defaultTarget']);
    return {
      server: String(c.server || '').trim().replace(/\/+$/, ''),
      token: String(c.token || '').trim(),
      archiveDefault: !!c.archiveDefault,
      shotDefault: c.shotDefault !== false,
      defaultTarget: String(c.defaultTarget || ''), // '' = Eingang, sonst "seitenId|gruppenId"
    };
  },

  /** Zielauswahl füllen: Eingang, dann Seiten (Unterseiten direkt unter ihrer Oberseite) mit ihren Gruppen. */
  fillTargets(sel, boards) {
    while (sel.firstChild) sel.firstChild.remove();
    const byId = new Map(boards.map((b) => [b.id, b]));
    const top = boards.filter((b) => !b.parent || !byId.has(b.parent));
    const ordered = [];
    top.forEach((b) => { ordered.push(b); boards.filter((x) => x.parent === b.id).forEach((x) => ordered.push(x)); });
    ordered.forEach((b) => {
      if (b.inbox) { sel.add(new Option(`📥 ${b.name} (Eingang)`, '')); return; }
      const og = document.createElement('optgroup');
      const parent = b.parent && byId.get(b.parent);
      og.label = `${parent ? parent.name + ' › ' : ''}${b.emoji ? b.emoji + ' ' : ''}${b.name}`;
      b.groups.forEach((g) => og.appendChild(new Option(g.title, b.id + '|' + g.id)));
      // Seiten ohne Gruppe trotzdem anbieten – der Server legt dann eine Gruppe an.
      if (!b.groups.length) og.appendChild(new Option(`➕ ${b.name}: neue Gruppe „Links“`, b.id + '|'));
      sel.appendChild(og);
    });
    if (!sel.querySelector('option[value=""]')) sel.insertBefore(new Option('📥 Unsortiert (Eingang)', ''), sel.firstChild);
  },

  /** Gibt es diesen Wert in der Auswahl? */
  hasOption(sel, value) {
    return Array.from(sel.options).some((o) => o.value === value);
  },

  async api(path, opts = {}) {
    const c = await LD.config();
    if (!c.server || !c.token) throw new Error('Bitte zuerst in den Einstellungen Server und Token eintragen.');
    let r;
    try {
      r = await fetch(c.server + path, {
        method: opts.method || 'GET',
        headers: { Authorization: 'Bearer ' + c.token, ...(opts.body ? { 'Content-Type': 'application/json' } : {}) },
        body: opts.body ? JSON.stringify(opts.body) : undefined,
      });
    } catch (e) {
      throw new Error('Server nicht erreichbar (' + c.server + ')');
    }
    let d = null;
    try { d = await r.json(); } catch (e) { /* leer */ }
    if (!r.ok) throw new Error((d && d.error) || 'HTTP ' + r.status);
    return d;
  },

  /** Läuft IN der Webseite: erfasst das aktuell dargestellte HTML (ohne Skripte). */
  capturePage: function () {
    const doc = document;
    const clone = doc.documentElement.cloneNode(true);
    // per JavaScript erzeugte CSS-Regeln (CSS-in-JS) übernehmen
    const live = doc.querySelectorAll('style');
    const cl = clone.querySelectorAll('style');
    live.forEach((st, i) => {
      try {
        const rules = st.sheet && st.sheet.cssRules;
        if (!rules || !cl[i]) return;
        const txt = Array.from(rules).map((r) => r.cssText).join('\n');
        if (txt.length > (st.textContent || '').length) cl[i].textContent = txt;
      } catch (e) { /* fremde Stylesheets */ }
    });
    try {
      const adopted = doc.adoptedStyleSheets || [];
      if (adopted.length) {
        const s = doc.createElement('style');
        s.textContent = adopted.map((sh) => Array.from(sh.cssRules).map((r) => r.cssText).join('\n')).join('\n');
        const head = clone.querySelector('head');
        if (head) head.appendChild(s);
      }
    } catch (e) { /* egal */ }
    // Bilder: die tatsächlich geladene Quelle verwenden (Lazy-Loading, srcset)
    const li = doc.querySelectorAll('img');
    const ci = clone.querySelectorAll('img');
    li.forEach((im, i) => {
      const c = ci[i];
      if (!c) return;
      if (im.currentSrc) c.setAttribute('src', im.currentSrc);
      c.removeAttribute('srcset');
      c.removeAttribute('loading');
    });
    // Canvas-Inhalte als Bild
    const lc = doc.querySelectorAll('canvas');
    const cc = clone.querySelectorAll('canvas');
    lc.forEach((cv, i) => {
      try {
        const img = doc.createElement('img');
        img.src = cv.toDataURL();
        img.setAttribute('style', `width:${cv.clientWidth}px;height:${cv.clientHeight}px`);
        if (cc[i]) cc[i].replaceWith(img);
      } catch (e) { /* geschützt */ }
    });
    // Formularfelder leeren (keine eingetippten Daten archivieren)
    clone.querySelectorAll('input').forEach((el) => { if (el.type !== 'submit' && el.type !== 'button') el.removeAttribute('value'); });
    clone.querySelectorAll('script, noscript, template').forEach((e) => e.remove());
    // Basis-URL setzen, damit relative Adressen auf dem Server richtig aufgelöst werden
    const head = clone.querySelector('head');
    if (head) {
      clone.querySelectorAll('base').forEach((b) => b.remove());
      const base = doc.createElement('base');
      base.setAttribute('href', doc.baseURI || location.href);
      head.insertBefore(base, head.firstChild);
    }
    const meta = doc.querySelector('meta[name="description"], meta[property="og:description"]');
    return {
      html: '<!DOCTYPE html>\n' + clone.outerHTML,
      title: doc.title,
      url: location.href,
      desc: meta ? String(meta.getAttribute('content') || '').slice(0, 300) : '',
    };
  },

  /** Nur Titel/Beschreibung der Seite lesen. */
  readMeta: function () {
    const meta = document.querySelector('meta[name="description"], meta[property="og:description"]');
    return { title: document.title, desc: meta ? String(meta.getAttribute('content') || '').slice(0, 300) : '' };
  },

  async inTab(tabId, func) {
    const res = await B.scripting.executeScript({ target: { tabId }, func });
    return res && res[0] ? res[0].result : null;
  },

  async screenshot(windowId) {
    try { return await B.tabs.captureVisibleTab(windowId, { format: 'jpeg', quality: 80 }); } catch (e) { return null; }
  },

  /** Aktiven Tab ermitteln – robust auch auf Android, wo das Popup selbst als Tab erscheint. */
  async activeTab() {
    const own = B.runtime.getURL('');
    const okTab = (t) => t && t.url && !t.url.startsWith(own);
    let [t] = await B.tabs.query({ active: true, currentWindow: true });
    if (okTab(t)) return t;
    [t] = await B.tabs.query({ active: true, lastFocusedWindow: true });
    if (okTab(t)) return t;
    const all = (await B.tabs.query({})).filter(okTab).sort((a, b) => (b.lastAccessed || 0) - (a.lastAccessed || 0));
    return all[0] || null;
  },

  /** Kopplungscode gegen ein Token tauschen (ohne Anmeldung). */
  async pair(server, code) {
    let r;
    try {
      r = await fetch(server + '/api/ext/pair', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-LinkDash': '1' },
        body: JSON.stringify({ code, name: LD.deviceName() }),
      });
    } catch (e) { throw new Error('Server nicht erreichbar (' + server + ')'); }
    let d = null;
    try { d = await r.json(); } catch (e) { /* leer */ }
    if (!r.ok) throw new Error((d && d.error) || 'HTTP ' + r.status);
    return d;
  },

  deviceName() {
    const ua = navigator.userAgent;
    const br = /Firefox\//.test(ua) ? 'Firefox' : /Edg\//.test(ua) ? 'Edge' : /Chrome\//.test(ua) ? 'Chrome' : 'Browser';
    const os = /Android/.test(ua) ? 'Android' : /Windows/.test(ua) ? 'Windows' : /Mac OS/.test(ua) ? 'macOS' : /Linux/.test(ua) ? 'Linux' : '';
    return 'Erweiterung · ' + br + (os ? ' · ' + os : '');
  },

  isMobile() { return /Android|Mobile/i.test(navigator.userAgent); },

  isSavable(url) { return /^(https?|ftp):\/\//i.test(String(url || '')); },
};
