'use strict';
// Integrationstest der API: startet den Server mit leerem Datenordner und prüft die Kernabläufe.
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const assert = require('assert');
const totp = require('../lib/totp');

const PORT = 3900 + Math.floor(Math.random() * 90);
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'linkdash-test-'));
const BASE = `http://127.0.0.1:${PORT}`;

class Client {
  constructor() { this.cookie = ''; }
  async req(method, url, body, extra = {}) {
    const headers = { 'X-LinkDash': '1', ...(extra.headers || {}) };
    if (this.cookie) headers.Cookie = this.cookie;
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const r = await fetch(BASE + url, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined });
    const sc = r.headers.get('set-cookie');
    if (sc) { const v = sc.split(';')[0]; this.cookie = v.endsWith('=') ? '' : v; }
    let data = null;
    const ct = r.headers.get('content-type') || '';
    data = r.status === 304 || r.status === 204 ? null : ct.includes('json') ? await r.json() : await r.text();
    return { status: r.status, data, headers: r.headers };
  }
  get(u) { return this.req('GET', u); }
  post(u, b) { return this.req('POST', u, b || {}); }
  put(u, b) { return this.req('PUT', u, b); }
  del(u) { return this.req('DELETE', u); }
}

// ---------------------------------------------------------------- Mock-OIDC-Anbieter (wie Authelia)
const http = require('http');
const crypto = require('crypto');
const MOCK_PORT = PORT + 100;
const ISS = `http://127.0.0.1:${MOCK_PORT}`;
const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
const mockCodes = new Map();
function signJwt(claims) {
  const enc = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const data = enc({ alg: 'RS256', kid: 'k1', typ: 'JWT' }) + '.' + enc(claims);
  return data + '.' + crypto.sign('sha256', Buffer.from(data), privateKey).toString('base64url');
}
const mock = http.createServer((req, res) => {
  const json = (o, st = 200) => { res.writeHead(st, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };
  if (req.url === '/.well-known/openid-configuration') {
    return json({ issuer: ISS, authorization_endpoint: ISS + '/authorize', token_endpoint: ISS + '/token', jwks_uri: ISS + '/jwks', token_endpoint_auth_methods_supported: ['client_secret_basic'] });
  }
  if (req.url === '/jwks') return json({ keys: [{ ...publicKey.export({ format: 'jwk' }), kid: 'k1', use: 'sig', alg: 'RS256' }] });
  if (req.url === '/token' && req.method === 'POST') {
    let body = '';
    req.on('data', (d) => { body += d; });
    return req.on('end', () => {
      const f = new URLSearchParams(body);
      if (req.headers.authorization !== 'Basic ' + Buffer.from('linkdash:mock-secret').toString('base64')) return json({ error: 'invalid_client' }, 401);
      const c = mockCodes.get(f.get('code'));
      mockCodes.delete(f.get('code'));
      if (!c) return json({ error: 'invalid_grant' }, 400);
      if (crypto.createHash('sha256').update(f.get('code_verifier') || '').digest('base64url') !== c.challenge) return json({ error: 'invalid_grant', error_description: 'PKCE' }, 400);
      const now = Math.floor(Date.now() / 1000);
      const claims = { iss: ISS, aud: 'linkdash', sub: c.sub, email: c.email, email_verified: true, nonce: c.nonce, iat: now, exp: now + 300, ...(c.claims || {}) };
      let idToken = signJwt(claims);
      if (c.tamper) idToken = idToken.slice(0, -4) + (idToken.endsWith('AAAA') ? 'BBBB' : 'AAAA');
      return json({ access_token: 'x', token_type: 'Bearer', id_token: idToken });
    });
  }
  return json({ error: 'not found' }, 404);
});

/** Kompletter Anmelde-Durchlauf über den Mock-Anbieter. Gibt die Rücksprungadresse von LinkDash zurück. */
const dora2 = () => { const c = new Client(); return { put: async (u, b) => { await c.post('/api/login', { username: 'dora', password: 'Gruene-Wiese-99x' }); return c.put(u, b); } }; };
async function oidcFlow(client, { sub, email = '', startPath = '/auth/oidc/authelia/start', tamper = false, claims, badState = false }) {
  const r1 = await fetch(BASE + startPath, { redirect: 'manual', headers: client.cookie ? { Cookie: client.cookie } : {} });
  const loc = r1.headers.get('location');
  if (!loc.startsWith(ISS)) return loc;
  const u = new URL(loc);
  const flow = r1.headers.getSetCookie().find((c) => c.startsWith('ld_oidc=')).split(';')[0];
  const code = 'code-' + crypto.randomBytes(6).toString('hex');
  mockCodes.set(code, { sub, email, nonce: u.searchParams.get('nonce'), challenge: u.searchParams.get('code_challenge'), tamper, claims });
  const state = badState ? 'falsch' : u.searchParams.get('state');
  const r2 = await fetch(`${BASE}/auth/oidc/authelia/callback?code=${code}&state=${encodeURIComponent(state)}`, {
    redirect: 'manual', headers: { Cookie: [client.cookie, flow].filter(Boolean).join('; ') },
  });
  const sid = r2.headers.getSetCookie().find((c) => /^(__Host-)?ld_sid=[^;]/.test(c));
  if (sid) client.cookie = sid.split(';')[0];
  return r2.headers.get('location');
}

let passed = 0;
async function step(name, fn) {
  try { await fn(); passed++; console.log('  ✓', name); } catch (e) { console.error('  ✗', name, '\n   ', e.message); process.exitCode = 1; throw e; }
}

(async () => {
  await new Promise((r) => mock.listen(MOCK_PORT, '127.0.0.1', r));
  const srv = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], {
    env: {
      ...process.env, PORT, DATA_DIR: DATA, HOST: '127.0.0.1', SETUP_TOKEN: 'TEST-SETUP-CODE', TRUST_PROXY: '1', SECRET_KEY: 'test-secret-key-0123456789',
      PUBLIC_URL: BASE, OIDC_AUTHELIA_ISSUER: ISS, OIDC_AUTHELIA_CLIENT_ID: 'linkdash', OIDC_AUTHELIA_CLIENT_SECRET: 'mock-secret', OIDC_ALLOW_HTTP: 'true',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  srv.stderr.on('data', (d) => process.stderr.write(d));
  await new Promise((res) => srv.stdout.on('data', (d) => { if (String(d).includes('server.started')) res(); }));
  const admin = new Client();
  const bob = new Client();
  let secret, board, bobBoard, recovery;
  try {
    console.log('LinkDash API-Test');
    await step('Status meldet Ersteinrichtung', async () => {
      const r = await admin.get('/api/status');
      assert.strictEqual(r.data.setupRequired, true);
    });
    await step('Schreibzugriff ohne CSRF-Header wird abgelehnt', async () => {
      const r = await fetch(BASE + '/api/setup', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
      assert.strictEqual(r.status, 403);
    });
    await step('Fremde Origin wird abgelehnt', async () => {
      const r = await admin.req('POST', '/api/setup', {}, { headers: { Origin: 'http://evil.example' } });
      assert.strictEqual(r.status, 403);
    });
    await step('Zu kurzes Passwort wird abgelehnt', async () => {
      const r = await admin.post('/api/setup', { username: 'admin', password: 'kurz', setupToken: 'TEST-SETUP-CODE' });
      assert.strictEqual(r.status, 400);
    });
    await step('Setup nur mit Einrichtungscode', async () => {
      const r = await admin.post('/api/setup', { username: 'admin', password: 'geheim123!', setupToken: 'FALSCH' });
      assert.strictEqual(r.status, 403);
    });
    await step('Admin anlegen (Setup) und angemeldet sein', async () => {
      const r = await admin.post('/api/setup', { username: 'admin', password: 'geheim123!', displayName: 'Chef', setupToken: 'test-setup-code' });
      assert.strictEqual(r.status, 200, JSON.stringify(r.data));
      assert.ok(admin.cookie.startsWith('ld_sid='));
      const b = await admin.get('/api/bootstrap');
      assert.strictEqual(b.data.user.role, 'admin');
      assert.strictEqual(b.data.boards.length, 2);
      assert.ok(b.data.boards.some((x) => x.kind === 'inbox' && x.name === 'Unsortiert'));
      board = b.data.boards.find((x) => x.kind !== 'inbox');
    });
    await step('Zweites Setup ist gesperrt', async () => {
      const r = await new Client().post('/api/setup', { username: 'x', password: 'geheim123!' });
      assert.strictEqual(r.status, 403);
    });
    await step('Session-Cookie ist HttpOnly + SameSite=Lax; hinter HTTPS-Proxy __Host- und Secure', async () => {
      const c = new Client();
      const r = await c.post('/api/login', { username: 'admin', password: 'geheim123!' });
      const sc = r.headers.get('set-cookie');
      assert.ok(/HttpOnly/.test(sc) && /SameSite=Lax/.test(sc) && !/Secure/.test(sc), sc);
      const r2 = await new Client().req('POST', '/api/login', { username: 'admin', password: 'geheim123!' }, { headers: { 'X-Forwarded-Proto': 'https' } });
      const sc2 = r2.headers.get('set-cookie');
      assert.ok(/^__Host-ld_sid=/.test(sc2) && /Secure/.test(sc2), sc2);
      assert.ok(/max-age/.test(r2.headers.get('strict-transport-security') || ''));
    });
    await step('Zugriffe fremder Websites (Sec-Fetch-Site) werden abgewiesen', async () => {
      const r = await admin.req('GET', '/api/bootstrap', undefined, { headers: { 'Sec-Fetch-Site': 'cross-site' } });
      assert.strictEqual(r.status, 403);
      const ok = await admin.req('GET', '/api/bootstrap', undefined, { headers: { 'Sec-Fetch-Site': 'same-origin' } });
      assert.strictEqual(ok.status, 200);
    });
    await step('Bootstrap mit ETag (304 bei unverändertem Stand)', async () => {
      const a = await admin.get('/api/bootstrap');
      const tag = a.headers.get('etag');
      assert.ok(tag);
      const b = await admin.req('GET', '/api/bootstrap', undefined, { headers: { 'If-None-Match': tag } });
      assert.strictEqual(b.status, 304);
    });
    await step('Board speichern mit Gruppen/Links, gefährliche URLs werden verworfen', async () => {
      const groups = [{ id: 'grp1', title: 'Infra', width: 2, layout: 'tiles', links: [
        { id: 'lnk1', title: 'Proxmox', url: 'https://192.168.1.10:8006', open: 'popup' },
        { id: 'lnk2', title: 'Böse', url: 'javascript:alert(1)' },
        { id: 'lnk3', title: 'RDP', url: 'rdp://server', open: 'tab' },
      ] }];
      const r = await admin.put('/api/boards/' + board.id, { name: 'Start', groups, version: board.version });
      assert.strictEqual(r.status, 200, JSON.stringify(r.data));
      assert.strictEqual(r.data.groups[0].links.length, 2);
      assert.strictEqual(r.data.groups[0].links[0].open, 'popup');
      board = r.data;
    });
    await step('Veraltete Version liefert 409', async () => {
      const r = await admin.put('/api/boards/' + board.id, { name: 'X', version: board.version - 1 });
      assert.strictEqual(r.status, 409);
    });
    await step('Icon-Upload (PNG) und Auslieferung', async () => {
      const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
      const r = await admin.post('/api/icons', { dataUrl: 'data:image/png;base64,' + png });
      assert.strictEqual(r.status, 200);
      const img = await fetch(BASE + '/icons/' + r.data.id + '.png');
      assert.strictEqual(img.status, 200);
      assert.strictEqual(img.headers.get('content-type'), 'image/png');
      const bad = await admin.post('/api/icons', { dataUrl: 'data:image/png;base64,PHN2Zz4=' });
      assert.strictEqual(bad.status, 400);
    });
    await step('Admin legt Benutzer bob an', async () => {
      const r = await admin.post('/api/admin/users', { username: 'bob', password: 'Sicher-Passwort-42', role: 'user' });
      assert.strictEqual(r.status, 200, JSON.stringify(r.data));
      const dup = await admin.post('/api/admin/users', { username: 'BOB', password: 'Sicher-Passwort-42' });
      assert.strictEqual(dup.status, 409);
    });
    await step('bob meldet sich an, sieht private Admin-Seite nicht', async () => {
      const r = await bob.post('/api/login', { username: 'bob', password: 'Sicher-Passwort-42' });
      assert.strictEqual(r.status, 200);
      const b = await bob.get('/api/bootstrap');
      assert.strictEqual(b.data.boards.length, 2);
      bobBoard = b.data.boards.find((x) => x.kind !== 'inbox');
      assert.ok(!b.data.boards.some((x) => x.id === board.id));
      const direct = await bob.put('/api/boards/' + board.id, { name: 'gehackt' });
      assert.strictEqual(direct.status, 404);
    });
    await step('Fremde Link-IDs können nicht übernommen werden', async () => {
      const own = (await bob.get('/api/boards')).data.find((x) => x.id === bobBoard.id);
      const r = await bob.put('/api/boards/' + bobBoard.id, { groups: [{ id: 'grpbob', title: 'X', links: [{ id: 'lnk1', title: 'Kopie', url: 'https://x.example' }] }] });
      assert.strictEqual(r.status, 200);
      assert.notStrictEqual(r.data.groups[0].links[0].id, 'lnk1');
      await bob.put('/api/boards/' + bobBoard.id, { groups: own.groups });
    });
    await step('bob hat keinen Zugriff auf Admin-API', async () => {
      assert.strictEqual((await bob.get('/api/admin/users')).status, 403);
    });
    await step('Geteilt (lesen): bob sieht, darf aber nicht ändern', async () => {
      const r = await admin.put('/api/boards/' + board.id, { visibility: 'shared' });
      assert.strictEqual(r.data.visibility, 'shared');
      const list = (await bob.get('/api/boards')).data;
      const sb = list.find((x) => x.id === board.id);
      assert.ok(sb && !sb.canEdit && !sb.own);
      assert.strictEqual((await bob.put('/api/boards/' + board.id, { name: 'x' })).status, 403);
    });
    await step('Geteilt (bearbeiten): bob darf Links ändern, aber nicht Sichtbarkeit/Löschen', async () => {
      await admin.put('/api/boards/' + board.id, { visibility: 'shared-edit' });
      const r = await bob.put('/api/boards/' + board.id, { name: 'Gemeinsam', visibility: 'private' });
      assert.strictEqual(r.status, 200);
      assert.strictEqual(r.data.name, 'Gemeinsam');
      assert.strictEqual(r.data.visibility, 'shared-edit');
      assert.strictEqual((await bob.del('/api/boards/' + board.id)).status, 403);
      board = r.data;
    });
    await step('Link zwischen Seiten verschieben', async () => {
      const r = await bob.post('/api/move-link', { fromBoard: board.id, toBoard: bobBoard.id, linkId: 'lnk3' });
      assert.strictEqual(r.status, 200, JSON.stringify(r.data));
      assert.strictEqual(r.data.to.groups[0].links[0].url, 'rdp://server');
    });
    await step('Link an bestimmte Position einer anderen Seite verschieben', async () => {
      const own = (await bob.get('/api/boards')).data.find((x) => x.id === bobBoard.id);
      own.groups[0].links.push({ id: 'pos1abc', title: 'Eins', url: 'https://eins.example' }, { id: 'pos2abc', title: 'Zwei', url: 'https://zwei.example' });
      await bob.put('/api/boards/' + bobBoard.id, { groups: own.groups });
      const r = await bob.post('/api/move-link', { fromBoard: board.id, toBoard: bobBoard.id, linkId: 'lnk1', toGroup: own.groups[0].id, toIndex: 1 });
      assert.strictEqual(r.status, 200, JSON.stringify(r.data));
      assert.deepStrictEqual(r.data.to.groups[0].links.map((l) => l.title).slice(0, 3), ['RDP', 'Proxmox', 'Eins']);
      // Breite bis 8 und „Links pro Zeile“ werden gespeichert
      const g = r.data.to.groups[0];
      g.width = 7; g.perRow = 1;
      const s2 = await bob.put('/api/boards/' + bobBoard.id, { groups: r.data.to.groups });
      assert.strictEqual(s2.data.groups[0].width, 7);
      assert.strictEqual(s2.data.groups[0].perRow, 1);
      // zurück, damit spätere Tests gleich bleiben
      await bob.post('/api/move-link', { fromBoard: bobBoard.id, toBoard: board.id, linkId: 'lnk1', toGroup: 'grp1', toIndex: 0 });
    });
    await step('Gruppe zwischen Seiten verschieben (inkl. Position, Rechte, zurück)', async () => {
      // bob legt eine Gruppe auf seiner Seite an und schiebt sie auf die geteilte Seite (an Position 0)
      const own = (await bob.get('/api/boards')).data.find((x) => x.id === bobBoard.id);
      own.groups.push({ id: 'mvgrp01', title: 'Wandert', links: [{ id: 'mvlnk01', title: 'W', url: 'https://w.example' }] });
      await bob.put('/api/boards/' + bobBoard.id, { groups: own.groups });
      const r = await bob.post('/api/move-group', { fromBoard: bobBoard.id, toBoard: board.id, groupId: 'mvgrp01', toIndex: 0 });
      assert.strictEqual(r.status, 200, JSON.stringify(r.data));
      assert.strictEqual(r.data.to.groups[0].title, 'Wandert');
      assert.strictEqual(r.data.to.groups[0].links[0].id, 'mvlnk01');
      assert.ok(!r.data.from.groups.some((g) => g.id === 'mvgrp01'));
      // gleiche Seite, unbekannte Gruppe und fremde Seite ohne Schreibrecht werden abgelehnt
      assert.strictEqual((await bob.post('/api/move-group', { fromBoard: board.id, toBoard: board.id, groupId: 'mvgrp01' })).status, 400);
      assert.strictEqual((await bob.post('/api/move-group', { fromBoard: board.id, toBoard: bobBoard.id, groupId: 'gibtsnicht' })).status, 404);
      const priv = (await admin.post('/api/boards', { name: 'Privat-Ziel' })).data;
      assert.strictEqual((await bob.post('/api/move-group', { fromBoard: board.id, toBoard: priv.id, groupId: 'mvgrp01' })).status, 404);
      await admin.del('/api/boards/' + priv.id);
      // zurück ans Ende von bobs Seite
      const back = await bob.post('/api/move-group', { fromBoard: board.id, toBoard: bobBoard.id, groupId: 'mvgrp01' });
      assert.strictEqual(back.status, 200);
      assert.strictEqual(back.data.to.groups[back.data.to.groups.length - 1].title, 'Wandert');
    });
    await step('2FA einrichten: falscher Code abgelehnt, richtiger aktiviert', async () => {
      const b = await admin.post('/api/me/2fa/begin');
      secret = b.data.secret;
      assert.ok(b.data.uri.startsWith('otpauth://totp/LinkDash:admin?'));
      assert.strictEqual((await admin.post('/api/me/2fa/enable', { code: '000000' })).status, 400);
      const ok = await admin.post('/api/me/2fa/enable', { code: totp.hotp(secret, totp.currentStep()) });
      assert.strictEqual(ok.status, 200, JSON.stringify(ok.data));
      recovery = ok.data.recoveryCodes;
      assert.strictEqual(recovery.length, 8);
    });
    await step('Login mit 2FA: Passwort allein reicht nicht', async () => {
      const c = new Client();
      const r = await c.post('/api/login', { username: 'admin', password: 'geheim123!' });
      assert.strictEqual(r.data.mfa, true);
      assert.strictEqual((await c.get('/api/bootstrap')).status, 401);
      assert.strictEqual((await c.post('/api/login/2fa', { code: '123456' })).status, 401);
      // Code des aktuellen Schritts ist bereits verbraucht (Replay-Schutz) -> nächsten Schritt nehmen
      const code = totp.hotp(secret, totp.currentStep() + 1);
      const ok = await c.post('/api/login/2fa', { code });
      assert.strictEqual(ok.status, 200, JSON.stringify(ok.data));
      assert.strictEqual((await c.get('/api/bootstrap')).status, 200);
      // derselbe Code ein zweites Mal -> abgelehnt
      const c2 = new Client();
      await c2.post('/api/login', { username: 'admin', password: 'geheim123!' });
      assert.strictEqual((await c2.post('/api/login/2fa', { code })).status, 401);
    });
    await step('Login mit Wiederherstellungscode (einmalig)', async () => {
      const c = new Client();
      await c.post('/api/login', { username: 'admin', password: 'geheim123!' });
      assert.strictEqual((await c.post('/api/login/2fa', { code: recovery[0].toLowerCase() })).status, 200);
      const c2 = new Client();
      await c2.post('/api/login', { username: 'admin', password: 'geheim123!' });
      assert.strictEqual((await c2.post('/api/login/2fa', { code: recovery[0] })).status, 401);
    });
    await step('Neue Wiederherstellungscodes nur mit Passwort UND Code', async () => {
      assert.strictEqual((await admin.post('/api/me/2fa/recovery', { password: 'geheim123!' })).status, 401);
      const r = await admin.post('/api/me/2fa/recovery', { password: 'geheim123!', code: recovery[1] });
      assert.strictEqual(r.status, 200, JSON.stringify(r.data));
      assert.ok(/^[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/.test(r.data.recoveryCodes[0]));
      recovery = r.data.recoveryCodes;
    });
    await step('2FA-Geheimnis ist verschlüsselt gespeichert', async () => {
      await new Promise((r) => setTimeout(r, 400));
      const d = JSON.parse(fs.readFileSync(path.join(DATA, 'db.json'), 'utf8'));
      const a = d.users.find((u) => u.username === 'admin');
      assert.ok(a.totp.secret.startsWith('v1.') && !a.totp.secret.includes(secret));
      assert.ok(a.recovery.every((h) => h.startsWith('h1.')));
      assert.strictEqual((fs.statSync(path.join(DATA, 'db.json')).mode & 0o777), 0o600);
    });
    await step('Gestaffelte Sperre nach 5 falschen 2FA-Codes (auch richtiger Code wird dann abgelehnt)', async () => {
      await admin.post('/api/admin/users', { username: 'carol', password: 'Sehr-Geheim-77x', role: 'user' });
      const carol = new Client();
      await carol.post('/api/login', { username: 'carol', password: 'Sehr-Geheim-77x' });
      const b = await carol.post('/api/me/2fa/begin');
      await carol.post('/api/me/2fa/enable', { code: totp.hotp(b.data.secret, totp.currentStep()) });
      let last;
      for (let i = 0; i < 5; i++) {
        const c = new Client();
        await c.post('/api/login', { username: 'carol', password: 'Sehr-Geheim-77x' });
        last = await c.post('/api/login/2fa', { code: '000000' });
      }
      assert.strictEqual(last.status, 401);
      const c = new Client();
      await c.post('/api/login', { username: 'carol', password: 'Sehr-Geheim-77x' });
      const locked = await c.post('/api/login/2fa', { code: totp.hotp(b.data.secret, totp.currentStep() + 1) });
      assert.strictEqual(locked.status, 429, JSON.stringify(locked.data));
      assert.ok(/gesperrt/.test(locked.data.error));
    });
    await step('2FA-Pflicht: bob muss einrichten, bevor er Boards sieht', async () => {
      await admin.put('/api/admin/config', { enforce2fa: true });
      const b = await bob.get('/api/bootstrap');
      assert.strictEqual(b.data.need2fa, true);
      assert.strictEqual(b.data.boards.length, 0);
      assert.strictEqual((await bob.get('/api/boards')).status, 403);
      const s = await bob.post('/api/me/2fa/begin');
      assert.strictEqual(s.status, 200);
      await bob.post('/api/me/2fa/enable', { code: totp.hotp(s.data.secret, totp.currentStep()) });
      assert.strictEqual((await bob.get('/api/boards')).status, 200);
      assert.strictEqual((await bob.post('/api/me/2fa/disable', { password: 'Sicher-Passwort-42', code: '1' })).status, 403);
      await admin.put('/api/admin/config', { enforce2fa: false });
    });
    await step('Admin setzt 2FA von bob zurück und deaktiviert ihn', async () => {
      const users = (await admin.get('/api/admin/users')).data;
      const b = users.find((u) => u.username === 'bob');
      assert.strictEqual(b.totpEnabled, true);
      const r = await admin.put('/api/admin/users/' + b.id, { reset2fa: true, disabled: true });
      assert.strictEqual(r.data.totpEnabled, false);
      assert.strictEqual((await bob.get('/api/bootstrap')).status, 401);
      assert.strictEqual((await new Client().post('/api/login', { username: 'bob', password: 'Sicher-Passwort-42' })).status, 401);
    });
    await step('Letzter Admin kann nicht herabgestuft werden', async () => {
      const me = (await admin.get('/api/bootstrap')).data.user;
      assert.strictEqual((await admin.put('/api/admin/users/' + me.id, { role: 'user' })).status, 400);
    });
    await step('Gruppen-Sortierung und kompakte Liste werden gespeichert', async () => {
      const cur = (await admin.get('/api/boards')).data.find((x) => x.id === board.id);
      cur.groups[0].layout = 'rows'; cur.groups[0].sort = 'az';
      const r = await admin.put('/api/boards/' + board.id, { groups: cur.groups });
      assert.strictEqual(r.data.groups[0].layout, 'rows');
      assert.strictEqual(r.data.groups[0].sort, 'az');
      assert.strictEqual(r.data.groups[0].links[0].check, true);
      board = r.data;
    });
    await step('Erreichbarkeit: erreichbar / Serverfehler / nicht erreichbar', async () => {
      const http = require('http');
      const probeSrv = http.createServer((req, res) => {
        if (req.url === '/broken') { res.writeHead(503); return res.end(); }
        if (req.method === 'HEAD' && req.url === '/nohead') { res.writeHead(405); return res.end(); }
        res.writeHead(200); res.end('ok');
      });
      await new Promise((r) => probeSrv.listen(0, '127.0.0.1', r));
      const pp = probeSrv.address().port;
      const links = [
        { id: 'reach1', title: 'Gut', url: `http://127.0.0.1:${pp}/` },
        { id: 'reach2', title: 'Kaputt', url: `http://127.0.0.1:${pp}/broken` },
        { id: 'reach3', title: 'Weg', url: 'http://127.0.0.1:1/' },
        { id: 'reach4', title: 'Ohne HEAD', url: 'https://extern.invalid/', checkUrl: `http://127.0.0.1:${pp}/nohead` },
        { id: 'reach5', title: 'Aus', url: `http://127.0.0.1:${pp}/`, check: false },
      ];
      const cur = (await admin.get('/api/boards')).data.find((x) => x.id === board.id);
      cur.groups.push({ id: 'reachg', title: 'Status', links });
      board = (await admin.put('/api/boards/' + board.id, { groups: cur.groups })).data;
      const r = await admin.get('/api/reach?board=' + board.id);
      probeSrv.close();
      assert.strictEqual(r.data.reach1.state, 'up', JSON.stringify(r.data));
      assert.strictEqual(r.data.reach2.state, 'warn');
      assert.strictEqual(r.data.reach3.state, 'down');
      assert.strictEqual(r.data.reach4.state, 'up');
      assert.strictEqual(r.data.reach4.code, 200);
      assert.ok(!('reach5' in r.data));
      assert.strictEqual((await bob.get('/api/reach?board=' + board.id)).status, 401);
    });
    await step('Server-Abrufe: Cloud-Metadaten/Link-Local immer gesperrt', async () => {
      const r = await admin.get('/api/img?url=' + encodeURIComponent('http://169.254.169.254/latest/meta-data/'));
      assert.strictEqual(r.status, 403);
      const fetcher = require('../lib/fetcher');
      await assert.rejects(fetcher.get('http://127.0.0.1:' + PORT + '/healthz', { allowPrivate: false }), /Private Netze/);
      assert.strictEqual((await fetcher.get('http://127.0.0.1:' + PORT + '/healthz', { allowPrivate: true })).status, 200);
      await assert.rejects(fetcher.get('http://[::ffff:169.254.169.254]/', { allowPrivate: true }), /gesperrt/);
      await assert.rejects(fetcher.get('http://localhost:' + PORT + '/healthz', { allowPrivate: false }), /Private Netze/);
    });
    await step('Icon-Suche nach Namen antwortet (auch ohne Internet)', async () => {
      const r = await admin.get('/api/iconmatch?q=Jellyfin&q=jellyfin');
      assert.strictEqual(r.status, 200);
      assert.strictEqual(typeof r.data.found, 'boolean');
    });
    let token, savedId;
    await step('API-Token anlegen; Token gilt nur für Erweiterungs-Endpunkte', async () => {
      const r = await admin.post('/api/me/tokens', { name: 'Firefox' });
      token = r.data.token;
      assert.ok(/^ld_/.test(token));
      const list = (await admin.get('/api/me/tokens')).data;
      assert.ok(list.length === 1 && !('hash' in list[0]));
      const info = await fetch(BASE + '/api/ext/info', { headers: { Authorization: 'Bearer ' + token } });
      assert.strictEqual(info.status, 200);
      const ij = await info.json();
      assert.ok(ij.inbox && ij.boards.some((b) => b.inbox));
      const other = await fetch(BASE + '/api/boards', { headers: { Authorization: 'Bearer ' + token } });
      assert.strictEqual(other.status, 401);
      const bad = await fetch(BASE + '/api/ext/info', { headers: { Authorization: 'Bearer ld_falsch' } });
      assert.strictEqual(bad.status, 401);
    });
    await step('CORS-Preflight nur für Erweiterungen', async () => {
      const ok = await fetch(BASE + '/api/ext/save', { method: 'OPTIONS', headers: { Origin: 'moz-extension://abc', 'Access-Control-Request-Method': 'POST' } });
      assert.strictEqual(ok.status, 204);
      assert.strictEqual(ok.headers.get('access-control-allow-origin'), 'moz-extension://abc');
      const no = await fetch(BASE + '/api/ext/info', { headers: { Origin: 'https://evil.example', Authorization: 'Bearer ' + token } });
      assert.strictEqual(no.headers.get('access-control-allow-origin'), null);
    });
    await step('Erweiterung speichert Link mit Archiv in „Unsortiert“', async () => {
      const http = require('http');
      const site = http.createServer((req, res) => {
        if (req.url === '/style.css') { res.writeHead(200, { 'Content-Type': 'text/css' }); return res.end('body{color:green;background:url(/bg.png)}'); }
        if (req.url === '/bg.png') { res.writeHead(200, { 'Content-Type': 'image/png' }); return res.end(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64')); }
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'X-Frame-Options': 'DENY' });
        res.end('<html><head><title>Testseite</title><link rel="stylesheet" href="/style.css"><script>alert(1)</script></head><body onload="x()"><h1>Hallo Archiv</h1></body></html>');
      });
      await new Promise((r) => site.listen(0, '127.0.0.1', r));
      const surl = `http://127.0.0.1:${site.address().port}/seite`;
      const r = await fetch(BASE + '/api/ext/save', { method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: surl, title: 'Testseite', tags: ['#Test', 'lesen später'], archive: true, screenshot: 'data:image/jpeg;base64,/9j/4AAQ' }) });
      const j = await r.json();
      assert.strictEqual(r.status, 200, JSON.stringify(j));
      assert.strictEqual(j.board, 'Unsortiert');
      assert.strictEqual(j.archive.status, 'pending');
      savedId = j.linkId;
      let a;
      for (let i = 0; i < 40; i++) {
        await new Promise((res) => setTimeout(res, 150));
        a = (await admin.get('/api/archives?link=' + savedId)).data[0];
        if (a.status !== 'pending') break;
      }
      assert.strictEqual(a.status, 'ok', JSON.stringify(a));
      assert.strictEqual(a.title, 'Testseite');
      assert.ok(a.shot);
      const page = await fetch(BASE + '/archive/' + a.id, { headers: { Cookie: admin.cookie } });
      const html = await page.text();
      assert.strictEqual(page.status, 200);
      assert.ok(html.includes('Hallo Archiv') && html.includes('data:image/png;base64') && !html.includes('<script') && !html.includes('onload'));
      assert.ok(/sandbox/.test(page.headers.get('content-security-policy')));
      assert.strictEqual((await fetch(BASE + '/archive/' + a.id)).status, 401);
      // Verdikt für Overlay
      const fc = await admin.get('/api/frame-check?url=' + encodeURIComponent(surl));
      assert.strictEqual(fc.data[surl].ok, false);
      site.close();
      const inbox = (await admin.get('/api/boards')).data.find((b) => b.kind === 'inbox');
      const l = inbox.groups[0].links[0];
      assert.strictEqual(l.id, savedId);
      assert.deepStrictEqual(l.tags, ['test', 'lesen-später']);
      assert.strictEqual(l.autoIcon, true);
      const look = await fetch(BASE + '/api/ext/lookup?url=' + encodeURIComponent(surl + '/'), { headers: { Authorization: 'Bearer ' + token } });
      assert.strictEqual((await look.json()).found.length, 1);
    });
    await step('Eingang kann nicht gelöscht oder geteilt werden', async () => {
      const inbox = (await admin.get('/api/boards')).data.find((b) => b.kind === 'inbox');
      assert.strictEqual((await admin.del('/api/boards/' + inbox.id)).status, 400);
      const r = await admin.put('/api/boards/' + inbox.id, { visibility: 'shared' });
      assert.strictEqual(r.data.visibility, 'private');
    });
    await step('Kopplungscode: einmalig, tauscht gegen Token, Erweiterungs-Herkunft erlaubt', async () => {
      const r = await admin.post('/api/me/pair');
      assert.ok(/^\d{6}$/.test(r.data.code));
      const pair = (code, origin) => fetch(BASE + '/api/ext/pair', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-LinkDash': '1', Origin: origin || 'moz-extension://1234' }, body: JSON.stringify({ code, name: 'Firefox · Android' }) });
      const bad = await pair('000000' === r.data.code ? '111111' : '000000');
      assert.strictEqual(bad.status, 401);
      const ok = await pair(r.data.code);
      const j = await ok.json();
      assert.strictEqual(ok.status, 200, JSON.stringify(j));
      assert.ok(/^ld_/.test(j.token));
      assert.strictEqual(ok.headers.get('access-control-allow-origin'), 'moz-extension://1234');
      const again = await pair(r.data.code);
      assert.strictEqual(again.status, 401);
      const info = await fetch(BASE + '/api/ext/info', { headers: { Authorization: 'Bearer ' + j.token } });
      assert.strictEqual(info.status, 200);
      const evil = await admin.post('/api/me/pair');
      const fromWeb = await pair(evil.data.code, 'https://evil.example');
      assert.strictEqual(fromWeb.status, 403);
    });
    await step('Wear-OS-Uhr: Kopplung ohne Origin, nur-lesen-Zugang, Seiten/Unterseiten/Links', async () => {
      // Seite mit Unterseite, sortierter Gruppe und einem Nicht-HTTP-Link anlegen
      const top = (await admin.post('/api/boards', { name: 'Uhr-Test' })).data;
      const sub = (await admin.post('/api/boards', { name: 'Uhr-Unter', parent: top.id })).data;
      await admin.put('/api/boards/' + top.id, { version: top.version, groups: [{ title: 'Dienste', sort: 'az', links: [
        { title: 'Zebra', url: 'https://z.example' }, { title: 'Alpha', url: 'https://a.example' }, { title: 'Datei', url: 'file:///etc/passwd' }] }] });
      const r = await admin.post('/api/me/pair');
      // Uhr: kein Origin-Header, nur X-LinkDash (wie die App)
      const ok = await fetch(BASE + '/api/ext/pair', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-LinkDash': '1' }, body: JSON.stringify({ code: r.data.code, name: 'Galaxy Watch', scope: 'read' }) });
      const j = await ok.json();
      assert.strictEqual(ok.status, 200, JSON.stringify(j));
      const auth = { Authorization: 'Bearer ' + j.token };
      const w = await fetch(BASE + '/api/watch', { headers: auth });
      assert.strictEqual(w.status, 200);
      const data = await w.json();
      const t = data.boards.find((b) => b.id === top.id);
      const u = data.boards.find((b) => b.id === sub.id);
      assert.ok(t && u, 'Seite und Unterseite fehlen');
      assert.strictEqual(u.parent, top.id);
      assert.deepStrictEqual(t.groups[0].links.map((l) => l.title), ['Alpha', 'Zebra']); // sortiert, file:// entfernt
      assert.ok(!('passHash' in data) && !JSON.stringify(data).includes('tokens'));
      // nur lesen: Speichern über die Erweiterungs-API abgelehnt, Lesen der Info erlaubt
      const save = await fetch(BASE + '/api/ext/save', { method: 'POST', headers: { ...auth, 'Content-Type': 'application/json' }, body: JSON.stringify({ url: 'https://x.example' }) });
      assert.strictEqual(save.status, 403);
      assert.strictEqual((await fetch(BASE + '/api/ext/info', { headers: auth })).status, 200);
      // Kennzeichnung in der Liste; normale Erweiterungs-Tokens bleiben „full“
      const list = (await admin.get('/api/me/tokens')).data;
      assert.strictEqual(list.find((x) => x.name === 'Galaxy Watch').scope, 'read');
      assert.ok(list.some((x) => x.scope === 'full'));
      // ohne Token kein Zugriff
      assert.strictEqual((await fetch(BASE + '/api/watch')).status, 401);
      await admin.del('/api/boards/' + sub.id);
      await admin.del('/api/boards/' + top.id);
    });
    await step('Firefox-Paket ohne service_worker; signierte XPI wird ausgeliefert', async () => {
      const zr = await fetch(BASE + '/linkdash-extension-firefox.zip');
      assert.strictEqual(zr.status, 200);
      const zip = Buffer.from(await zr.arrayBuffer());
      const i = zip.indexOf('manifest.json');
      assert.ok(i > 0);
      const zlib = require('zlib');
      const nameLen = zip.readUInt16LE(i - 4), extraLen = zip.readUInt16LE(i - 2), compLen = zip.readUInt32LE(i - 12);
      const man = JSON.parse(zlib.inflateRawSync(zip.subarray(i + nameLen + extraLen, i + nameLen + extraLen + compLen)).toString());
      assert.deepStrictEqual(man.background, { scripts: ['shared.js', 'background.js'] });
      assert.ok(man.browser_specific_settings.gecko.data_collection_permissions);
      assert.strictEqual((await fetch(BASE + '/linkdash-firefox.xpi')).status, 404);
      fs.mkdirSync(path.join(DATA, 'extension-signed'), { recursive: true });
      fs.writeFileSync(path.join(DATA, 'extension-signed', 'linkdash-1.1.0.3.xpi'), 'PKdummy');
      const x = await fetch(BASE + '/linkdash-firefox.xpi');
      assert.strictEqual(x.status, 200);
      assert.strictEqual(x.headers.get('content-type'), 'application/x-xpinstall');
      const b = await admin.get('/api/ext-builds');
      assert.strictEqual(b.data.firefoxSigned.version, '1.1.0.3');
    });
    await step('Token widerrufen', async () => {
      const list = (await admin.get('/api/me/tokens')).data;
      await admin.del('/api/me/tokens/' + list[0].id);
      const r = await fetch(BASE + '/api/ext/info', { headers: { Authorization: 'Bearer ' + token } });
      assert.strictEqual(r.status, 401);
    });
    await step('Export und Import', async () => {
      const ex = await admin.get('/api/export');
      assert.strictEqual(ex.data.format, 'linkdash-export');
      const before = (await admin.get('/api/boards')).data.filter((b) => b.own).length;
      const im = await admin.post('/api/import', ex.data);
      assert.strictEqual(im.status, 200, JSON.stringify(im.data));
      const after = (await admin.get('/api/boards')).data.filter((b) => b.own).length;
      assert.strictEqual(after, before + ex.data.boards.filter((b) => b.kind !== 'inbox').length);
    });
    await step('OAuth/OIDC: Anbieter, unbekanntes Konto, Verknüpfen, Anmelden, Angriffe', async () => {
      const st = (await new Client().get('/api/status')).data;
      assert.deepStrictEqual(st.oidc, [{ id: 'authelia', name: 'Authelia' }]);
      await admin.post('/api/admin/users', { username: 'dora', password: 'Gruene-Wiese-99x', role: 'user' });
      const dora = new Client();
      assert.strictEqual((await dora.post('/api/login', { username: 'dora', password: 'Gruene-Wiese-99x' })).status, 200);
      // unbekanntes Konto → keine Anmeldung
      const anon = new Client();
      assert.strictEqual(await oidcFlow(anon, { sub: 'u-dora', email: 'dora@example.org' }), '/?login_error=not_linked');
      assert.strictEqual((await anon.get('/api/bootstrap')).status, 401);
      // Verknüpfen nur über Einmal-Adresse aus der angemeldeten Sitzung
      const link = await dora.post('/api/me/oidc/link', { provider: 'authelia' });
      assert.ok(link.data.url.startsWith('/auth/oidc/authelia/start?t='));
      assert.strictEqual(await oidcFlow(dora, { sub: 'u-dora', startPath: link.data.url }), '/?oidc=linked');
      assert.strictEqual(await oidcFlow(dora, { sub: 'u-dora', startPath: link.data.url }), '/?login_error=link_expired'); // nur einmal
      assert.strictEqual((await dora.get('/api/bootstrap')).data.user.oidc[0].provider, 'authelia');
      // Anmelden über den Anbieter
      const fresh = new Client();
      assert.strictEqual(await oidcFlow(fresh, { sub: 'u-dora' }), '/?');
      assert.strictEqual((await fresh.get('/api/bootstrap')).data.user.username, 'dora');
      // falscher state, manipulierte Signatur, falsche nonce, falscher Empfänger
      assert.strictEqual(await oidcFlow(new Client(), { sub: 'u-dora', badState: true }), '/?login_error=state');
      assert.strictEqual(await oidcFlow(new Client(), { sub: 'u-dora', tamper: true }), '/?login_error=provider');
      assert.strictEqual(await oidcFlow(new Client(), { sub: 'u-dora', claims: { nonce: 'anders' } }), '/?login_error=provider');
      assert.strictEqual(await oidcFlow(new Client(), { sub: 'u-dora', claims: { aud: 'fremd' } }), '/?login_error=provider');
      assert.strictEqual(await oidcFlow(new Client(), { sub: 'u-dora', claims: { iss: 'http://evil.example' } }), '/?login_error=provider');
      assert.strictEqual(await oidcFlow(new Client(), { sub: 'u-dora', claims: { exp: 1000 } }), '/?login_error=provider');
      // dieselbe Kennung kann nicht an ein zweites Konto gehängt werden
      const l2 = await admin.post('/api/me/oidc/link', { provider: 'authelia' });
      assert.strictEqual(await oidcFlow(admin, { sub: 'u-dora', startPath: l2.data.url }), '/?login_error=in_use');
      // E-Mail allein verknüpft nichts
      assert.strictEqual(await oidcFlow(new Client(), { sub: 'anderer', email: 'dora@example.org' }), '/?login_error=not_linked');
      // trennen
      assert.strictEqual((await dora.del('/api/me/oidc/authelia')).status, 200);
      assert.strictEqual(await oidcFlow(new Client(), { sub: 'u-dora' }), '/?login_error=not_linked');
    });
    await step('OAuth-Einstellungen in der Verwaltung (Secret verschlüsselt, Umgebung hat Vorrang)', async () => {
      const v = (await admin.get('/api/admin/oidc')).data;
      assert.strictEqual(v.providers.authelia.source, 'env');
      assert.ok(!JSON.stringify(v).includes('mock-secret'));
      const bad = await admin.put('/api/admin/oidc', { providers: { google: { enabled: true, clientId: 'g-id' } } });
      assert.strictEqual(bad.status, 400); // Secret fehlt
      const r = await admin.put('/api/admin/oidc', { providers: { google: { enabled: true, clientId: 'g-id', clientSecret: 'super-geheim-google-123' }, authelia: { clientId: 'ueberschrieben' } }, autoCreate: false });
      assert.strictEqual(r.status, 200);
      assert.strictEqual(r.data.providers.google.active, true);
      assert.strictEqual(r.data.providers.google.hasSecret, true);
      assert.strictEqual(r.data.providers.authelia.clientId, 'linkdash'); // Umgebung bleibt maßgeblich
      assert.ok(!JSON.stringify(r.data).includes('super-geheim'));
      const st = (await new Client().get('/api/status')).data;
      assert.deepStrictEqual(st.oidc.map((x) => x.id), ['google', 'authelia']);
      await new Promise((res) => setTimeout(res, 400));
      assert.ok(!fs.readFileSync(path.join(DATA, 'db.json'), 'utf8').includes('super-geheim-google'));
      // Secret bleibt beim Speichern ohne neues Secret erhalten, Deaktivieren entfernt den Knopf
      const r2 = await admin.put('/api/admin/oidc', { providers: { google: { enabled: false } } });
      assert.strictEqual(r2.data.providers.google.hasSecret, true);
      assert.deepStrictEqual((await new Client().get('/api/status')).data.oidc.map((x) => x.id), ['authelia']);
      assert.strictEqual((await dora2().put('/api/admin/oidc', {})).status, 403);
    });
    await step('Eigene Icons: nur ausdrücklich gemerkte erscheinen, Entfernen möglich', async () => {
      const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';
      const a = (await admin.post('/api/icons', { dataUrl: png, keep: true })).data.id;
      const b = (await admin.post('/api/icons', { dataUrl: png })).data.id;
      let list = (await admin.get('/api/me/icons')).data.icons;
      assert.ok(list.includes(a) && !list.includes(b));
      assert.strictEqual((await admin.del('/api/me/icons/' + a)).status, 200);
      list = (await admin.get('/api/me/icons')).data.icons;
      assert.ok(!list.includes(a));
    });
    await step('Unterseiten: eine Ebene, Löschen der Hauptseite löst sie', async () => {
      const top = (await admin.post('/api/boards', { name: 'Gaming' })).data;
      const kid = (await admin.post('/api/boards', { name: 'Diablo 4', parent: top.id })).data;
      assert.strictEqual(kid.parent, top.id);
      const deep = await admin.post('/api/boards', { name: 'Zu tief', parent: kid.id });
      assert.strictEqual(deep.status, 400);
      const self = await admin.put('/api/boards/' + top.id, { parent: kid.id });
      assert.strictEqual(self.status, 400); // hat Unterseiten
      const inbox = (await admin.get('/api/boards')).data.find((x) => x.kind === 'inbox');
      assert.strictEqual((await admin.put('/api/boards/' + kid.id, { parent: inbox.id })).status, 400);
      const info = (await admin.get('/api/boards')).data.find((x) => x.id === kid.id);
      assert.strictEqual(info.parent, top.id);
      await admin.del('/api/boards/' + top.id);
      const after = (await admin.get('/api/boards')).data.find((x) => x.id === kid.id);
      assert.strictEqual(after.parent, '');
      await admin.del('/api/boards/' + kid.id);
    });
    await step('Login-Sperre nach vielen Fehlversuchen', async () => {
      const c = new Client();
      let last;
      for (let i = 0; i < 11; i++) last = await c.post('/api/login', { username: 'nobody', password: 'falschfalsch' });
      assert.strictEqual(last.status, 429);
    });
    await step('Statische Seite mit CSP ausgeliefert', async () => {
      const r = await fetch(BASE + '/');
      assert.strictEqual(r.status, 200);
      assert.ok((r.headers.get('content-security-policy') || '').includes("script-src 'self'"));
      assert.ok(!/unsafe-inline/.test(r.headers.get('content-security-policy')));
      const html = await r.text();
      const js = /src="(\/app\.js\?v=[^"]+)"/.exec(html)[1];
      const a = await fetch(BASE + js, { headers: { 'Accept-Encoding': 'gzip' } });
      assert.strictEqual(a.headers.get('content-encoding'), 'gzip');
      assert.ok(/immutable/.test(a.headers.get('cache-control')));
      const again = await fetch(BASE + js, { headers: { 'If-None-Match': a.headers.get('etag') } });
      assert.strictEqual(again.status, 304);
      for (const bad of ['/../server.js', '/%2e%2e/server.js', '/..%2fserver.js', '/lib/config.js', '/icons/../db.json']) {
        const t = await fetch(BASE + bad);
        assert.ok(!(await t.text()).includes("require("), bad);
      }
    });
    await step('App-Manifest in beiden Varianten', async () => {
      const a = await (await fetch(BASE + '/manifest.webmanifest')).json();
      const b = await (await fetch(BASE + '/manifest.webmanifest?mode=browser')).json();
      assert.strictEqual(a.display, 'standalone');
      assert.strictEqual(b.display, 'browser');
      assert.ok(a.icons.some((i) => i.purpose === 'maskable'));
    });
    await step('Daten landen auf der Platte, Passwörter gehasht', async () => {
      await new Promise((r) => setTimeout(r, 400));
      const raw = fs.readFileSync(path.join(DATA, 'db.json'), 'utf8');
      assert.ok(!raw.includes('geheim123!'));
      assert.ok(raw.includes('scrypt$'));
    });
    console.log(`\n${passed} Tests bestanden.`);
  } catch {
    console.log(`\nAbbruch nach ${passed} bestandenen Tests.`);
  } finally {
    srv.kill();
    mock.close();
    await new Promise((r) => srv.once('exit', r));
    fs.rmSync(DATA, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
})();
