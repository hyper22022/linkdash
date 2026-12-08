'use strict';
// Datenmodell: Validierung/Bereinigung aller Eingaben, Rechte, Benutzer- und Seiten-Hilfen.
const { newId } = require('./security');

let store = null;
const db = () => store.data;
const now = () => Date.now();
function init(s) { store = s; }

// ---------------------------------------------------------------- Validierung
const str = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const hex = (v) => (typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v) ? v.toLowerCase() : '');
const clampInt = (v, min, max, def) => { const n = parseInt(v, 10); return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : def; };
const oneOf = (v, list, def) => (list.includes(v) ? v : def);
const ID_RE = /^[A-Za-z0-9_-]{4,40}$/;
const ICON_ID = /^[A-Za-z0-9_-]{6,40}$/;
const keepId = (v) => (typeof v === 'string' && ID_RE.test(v) ? v : newId());

const BLOCKED_SCHEMES = new Set(['javascript', 'data', 'vbscript', 'blob', 'file', 'filesystem']);
/** Erlaubt beliebige Schemata (rdp://, ssh:// …) außer gefährlichen; keine Steuerzeichen. */
function cleanUrl(v) {
  const u = str(v, 2048);
  const m = /^([a-zA-Z][a-zA-Z0-9+.-]*):/.exec(u);
  if (!m || BLOCKED_SCHEMES.has(m[1].toLowerCase()) || /[\u0000-\u001f\u007f\s]/.test(u)) return '';
  return u;
}
const cleanHttpUrl = (v) => { const u = cleanUrl(v); return /^https?:\/\//i.test(u) ? u : ''; };

// ---------------------------------------------------------------- Einstellungen
const DEFAULT_SETTINGS = Object.freeze({
  theme: 'dark', accent: '#e0a43a', openMode: 'tab', showClock: true, showGreeting: true,
  searchEngine: 'https://duckduckgo.com/?q=%s', tileSize: 'm', boardOrder: [], railFold: [], lastBoard: '',
  railCollapsed: false, showStatus: true, overlayFallback: 'tab', archiveDefault: false,
  railPos: 'left', railLabels: true, railNumbers: true, startBoard: '', pwaMode: 'app', swipe: true, swipeSubs: true, subNav: 'popup', subClick: 'menu', subIcons: false, subIndent: true,
  groupFill: 'glass', groupFillColor: '', groupAlign: 'left', groupDivider: false, groupDesc: true, linkHover: true, dragLinks: true, minimalUi: false, iconLib: true,
  systemDark: 'dark', showIp: 'off', searchPos: 100,
});
function cleanSettings(input, prev = {}) {
  const s = { ...DEFAULT_SETTINGS, ...prev };
  if (!input || typeof input !== 'object') return s;
  const bools = ['showClock', 'showGreeting', 'railCollapsed', 'showStatus', 'archiveDefault', 'railLabels', 'railNumbers', 'swipe', 'swipeSubs', 'subIcons', 'subIndent', 'groupDivider', 'groupDesc', 'linkHover', 'dragLinks', 'minimalUi', 'iconLib'];
  for (const k of bools) if (k in input) s[k] = !!input[k];
  if ('theme' in input) s.theme = oneOf(input.theme, ['dark', 'amoled', 'light', 'system'], s.theme);
  if ('systemDark' in input) s.systemDark = oneOf(input.systemDark, ['dark', 'amoled'], s.systemDark);
  if ('groupFill' in input) s.groupFill = oneOf(input.groupFill, ['glass', 'solid', 'color', 'custom', 'none'], s.groupFill);
  if ('groupFillColor' in input) s.groupFillColor = hex(input.groupFillColor) || '';
  if ('groupAlign' in input) s.groupAlign = oneOf(input.groupAlign, ['left', 'center'], s.groupAlign);
  if ('subClick' in input) s.subClick = oneOf(input.subClick, ['menu', 'open'], s.subClick);
  if ('subNav' in input) s.subNav = oneOf(input.subNav, ['inline', 'popup'], s.subNav);
  if ('pwaMode' in input) s.pwaMode = oneOf(input.pwaMode, ['app', 'browser'], s.pwaMode);
  if ('showIp' in input) s.showIp = oneOf(input.showIp, ['off', 'external', 'server'], s.showIp);
  if ('searchPos' in input) s.searchPos = clampInt(input.searchPos, 0, 100, 100);
  if ('accent' in input) s.accent = hex(input.accent) || s.accent;
  if ('openMode' in input) s.openMode = oneOf(input.openMode, ['tab', 'same', 'popup', 'overlay'], s.openMode);
  if ('tileSize' in input) s.tileSize = oneOf(input.tileSize, ['s', 'm', 'l'], s.tileSize);
  if ('overlayFallback' in input) s.overlayFallback = oneOf(input.overlayFallback, ['tab', 'popup'], s.overlayFallback);
  if ('searchEngine' in input) { const se = cleanHttpUrl(input.searchEngine); if (se.includes('%s')) s.searchEngine = se; }
  if (Array.isArray(input.boardOrder)) s.boardOrder = input.boardOrder.filter((x) => typeof x === 'string' && ID_RE.test(x)).slice(0, 500);
  if (Array.isArray(input.railFold)) s.railFold = input.railFold.filter((x) => typeof x === 'string' && ID_RE.test(x)).slice(0, 200);
  if ('lastBoard' in input) s.lastBoard = str(input.lastBoard, 40);
  if ('railPos' in input) s.railPos = oneOf(input.railPos, ['left', 'top'], s.railPos);
  if ('startBoard' in input) s.startBoard = typeof input.startBoard === 'string' && ID_RE.test(input.startBoard) ? input.startBoard : '';
  return s;
}

// ---------------------------------------------------------------- Links, Gruppen, Seiten
function cleanLink(l) {
  if (!l || typeof l !== 'object') return null;
  const url = cleanUrl(l.url);
  if (!url) return null;
  const icon = typeof l.icon === 'string' && ICON_ID.test(l.icon) ? l.icon : '';
  return {
    id: keepId(l.id),
    title: str(l.title, 120) || url.replace(/^[a-z][a-z0-9+.-]*:\/\//i, '').slice(0, 60),
    url,
    desc: str(l.desc, 300),
    icon,
    tint: hex(l.tint),
    plate: oneOf(l.plate, ['auto', 'none', 'light', 'dark'], 'auto'),
    open: oneOf(l.open, ['default', 'tab', 'same', 'popup', 'overlay'], 'default'),
    popupW: clampInt(l.popupW, 200, 4000, 1200),
    popupH: clampInt(l.popupH, 200, 4000, 800),
    check: l.check !== false,
    checkUrl: cleanHttpUrl(l.checkUrl),
    tags: Array.isArray(l.tags)
      ? [...new Set(l.tags.map((t) => str(t, 40).replace(/^#/, '').replace(/[,\s]+/g, '-').toLowerCase()).filter(Boolean))].slice(0, 20) : [],
    added: Number.isFinite(l.added) && l.added > 0 ? Math.min(Math.floor(l.added), now()) : now(),
    autoIcon: !!l.autoIcon && !icon,
    iconHint: cleanHttpUrl(l.iconHint),
  };
}
function cleanGroup(g) {
  if (!g || typeof g !== 'object') return null;
  return {
    id: keepId(g.id),
    title: str(g.title, 80),
    desc: str(g.desc, 200),
    color: hex(g.color),
    icon: typeof g.icon === 'string' && ICON_ID.test(g.icon) ? g.icon : '',
    emoji: str(g.emoji, 16),
    width: clampInt(g.width, 0, 8, 0), // 0 = automatisch nach Inhalt
    perRow: clampInt(g.perRow, 0, 8, 0),
    layout: oneOf(g.layout, ['tiles', 'list', 'rows', 'compact'], 'tiles'),
    sort: oneOf(g.sort, ['manual', 'az', 'za', 'new'], 'manual'),
    collapsed: !!g.collapsed,
    links: Array.isArray(g.links) ? g.links.slice(0, 500).map(cleanLink).filter(Boolean) : [],
  };
}
const cleanGroups = (list) => (Array.isArray(list) ? list.slice(0, 200).map(cleanGroup).filter(Boolean) : []);

function cleanBoardMeta(input, b) {
  if ('name' in input) b.name = str(input.name, 60) || b.name || 'Neue Seite';
  if ('emoji' in input) b.emoji = str(input.emoji, 16);
  if ('icon' in input) b.icon = typeof input.icon === 'string' && ICON_ID.test(input.icon) ? input.icon : '';
  if ('visibility' in input) b.visibility = oneOf(input.visibility, ['private', 'shared', 'shared-edit'], b.visibility || 'private');
  if ('columns' in input) b.columns = clampInt(input.columns, 0, 8, 0);
  if (b.kind === 'inbox') b.visibility = 'private';
}

/**
 * IDs von Gruppen/Links innerhalb der Seite und Link-IDs global eindeutig machen.
 * Wichtig: Archive und Rechteprüfungen hängen an der Link-ID – fremde IDs dürfen nicht übernommen werden.
 */
function uniqueIds(board) {
  const foreign = new Set();
  for (const b of db().boards) if (b !== board && b.id !== board.id) for (const g of b.groups) for (const l of g.links) foreign.add(l.id);
  const groups = new Set(), links = new Set();
  for (const g of board.groups) {
    if (groups.has(g.id)) g.id = newId();
    groups.add(g.id);
    for (const l of g.links) {
      if (links.has(l.id) || foreign.has(l.id)) l.id = newId();
      links.add(l.id);
    }
  }
  return board;
}

function createBoard(ownerId, props = {}) {
  const b = { id: newId(), ownerId, parent: '', name: 'Neue Seite', emoji: '', icon: '', visibility: 'private', columns: 0, version: 1, groups: [] };
  if (props.kind) b.kind = props.kind;
  cleanBoardMeta(props, b);
  b.groups = cleanGroups(props.groups);
  uniqueIds(b);
  db().boards.push(b);
  store.save();
  return b;
}

/** Eingang „Unsortiert“: Ziel für neue Lesezeichen (z. B. aus der Browser-Erweiterung). */
function ensureInbox(u) {
  let b = db().boards.find((x) => x.ownerId === u.id && x.kind === 'inbox');
  if (!b) b = createBoard(u.id, { kind: 'inbox', name: 'Unsortiert', emoji: '📥' });
  if (!b.groups.length) {
    b.groups.push(cleanGroup({ title: 'Neu', layout: 'list', sort: 'new' }));
    store.save();
  }
  return b;
}

function findLink(linkId) {
  if (typeof linkId !== 'string' || !ID_RE.test(linkId)) return null;
  for (const b of db().boards) for (const g of b.groups) for (const l of g.links) if (l.id === linkId) return { b, g, l };
  return null;
}

// ---------------------------------------------------------------- Rechte
const canView = (u, b) => b.ownerId === u.id || b.visibility !== 'private';
const canEdit = (u, b) => b.ownerId === u.id || b.visibility === 'shared-edit' || (u.role === 'admin' && b.visibility !== 'private');
const canManage = (u, b) => b.ownerId === u.id || (u.role === 'admin' && b.visibility !== 'private');

function boardForUser(u, b) {
  const owner = userById(b.ownerId);
  return { ...b, ownerName: owner ? owner.displayName || owner.username : '—', canEdit: canEdit(u, b), canManage: canManage(u, b), own: b.ownerId === u.id };
}
function visibleBoards(u) {
  const order = new Map(((u.settings && u.settings.boardOrder) || []).map((id, i) => [id, i]));
  const all = db().boards;
  const idx = (b) => (order.has(b.id) ? order.get(b.id) : 1e6 + all.indexOf(b));
  return all.filter((b) => canView(u, b)).sort((a, b) => idx(a) - idx(b)).map((b) => boardForUser(u, b));
}

// ---------------------------------------------------------------- Benutzer
const userById = (id) => db().users.find((u) => u.id === id);
const userByName = (name) => db().users.find((u) => u.username.toLowerCase() === String(name || '').toLowerCase());
const publicUser = (u) => ({
  id: u.id, username: u.username, displayName: u.displayName || u.username, role: u.role,
  totpEnabled: !!(u.totp && u.totp.enabled), disabled: !!u.disabled, createdAt: u.createdAt, lastLogin: u.lastLogin || null,
  oidc: (u.oidc || []).map((x) => x.provider),
});
const selfUser = (u) => ({
  ...publicUser(u), settings: cleanSettings(null, u.settings), recoveryLeft: (u.recovery || []).length, noPassword: !!u.noPassword,
  oidc: (u.oidc || []).map((x) => ({ provider: x.provider, email: x.email || '', linkedAt: x.linkedAt })),
});

function checkUsername(u, fail) {
  if (typeof u !== 'string' || !/^[a-zA-Z0-9._-]{2,32}$/.test(u)) fail(400, 'Benutzername: 2–32 Zeichen, erlaubt sind Buchstaben, Ziffern, Punkt, Binde- und Unterstrich.');
}
function checkPassword(pw, fail, username) {
  if (typeof pw !== 'string' || pw.length < 10) fail(400, 'Das Passwort muss mindestens 10 Zeichen lang sein.');
  if (pw.length > 256) fail(400, 'Das Passwort ist zu lang.');
  if (username && pw.toLowerCase().includes(String(username).toLowerCase())) fail(400, 'Das Passwort darf den Benutzernamen nicht enthalten.');
  if (/^(.)\1+$/.test(pw)) fail(400, 'Das Passwort ist zu einfach.');
}

/** Alle Sitzungen eines Benutzers beenden (optional außer einer). */
function dropUserSessions(userId, exceptId) {
  const d = db();
  d.sessions = d.sessions.filter((s) => s.userId !== userId || s.id === exceptId);
  store.save();
}

module.exports = {
  init, db, now, str, hex, clampInt, oneOf, ID_RE, ICON_ID, cleanUrl, cleanHttpUrl,
  DEFAULT_SETTINGS, cleanSettings, cleanLink, cleanGroup, cleanGroups, cleanBoardMeta, uniqueIds,
  createBoard, ensureInbox, findLink, canView, canEdit, canManage, boardForUser, visibleBoards,
  userById, userByName, publicUser, selfUser, checkUsername, checkPassword, dropUserSessions,
};
