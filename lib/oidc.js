'use strict';
/*
 * Anmeldung über OpenID Connect (Google, Microsoft, Authelia bzw. jeder OIDC-Anbieter).
 * Ablauf: Authorization Code mit PKCE (S256), state und nonce. Das ID-Token wird mit den
 * öffentlichen Schlüsseln des Anbieters (JWKS) geprüft, dazu Aussteller, Empfänger, Ablauf und nonce.
 * Konten werden nur über die feste Kennung (Aussteller + sub) zugeordnet – nie über die E-Mail-Adresse.
 */
const crypto = require('crypto');
const { sha256, newToken } = require('./security');

const b64url = (buf) => Buffer.from(buf).toString('base64url');
const STATE_TTL = 10 * 60e3;
const LINK_TTL = 2 * 60e3;
const COOKIE = 'ld_oidc';

function providersFromEnv(env) {
  const list = [];
  const add = (id, name, issuer, clientId, clientSecret, extra = {}) => {
    if (issuer && clientId && clientSecret) list.push({ id, name, issuer: issuer.replace(/\/+$/, ''), clientId, clientSecret, scope: 'openid email profile', ...extra });
  };
  add('google', 'Google', 'https://accounts.google.com', env.OIDC_GOOGLE_CLIENT_ID, env.OIDC_GOOGLE_CLIENT_SECRET);
  const tenant = (env.OIDC_MICROSOFT_TENANT || 'common').trim();
  if (!/^[a-zA-Z0-9.-]+$/.test(tenant)) throw new Error('OIDC_MICROSOFT_TENANT ist ungültig');
  add('microsoft', 'Microsoft', `https://login.microsoftonline.com/${tenant}/v2.0`, env.OIDC_MICROSOFT_CLIENT_ID, env.OIDC_MICROSOFT_CLIENT_SECRET, { msTemplate: true });
  add('authelia', env.OIDC_AUTHELIA_NAME || 'Authelia', env.OIDC_AUTHELIA_ISSUER, env.OIDC_AUTHELIA_CLIENT_ID, env.OIDC_AUTHELIA_CLIENT_SECRET);
  return list;
}

module.exports = function createOidc({ cfg, env, store, model, sessions, limiter, log, createUser }) {
  const db = () => store.data;
  const allowHttp = /^(1|true|yes|on)$/i.test(env.OIDC_ALLOW_HTTP || '');
  const autoCreate = /^(1|true|yes|on)$/i.test(env.OIDC_AUTO_CREATE || '');
  const require2fa = !/^(0|false|no|off)$/i.test(env.OIDC_REQUIRE_2FA || '');
  const allowed = String(env.OIDC_ALLOWED_EMAILS || '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
  let providers = providersFromEnv(env);
  if (providers.length && !cfg.publicUrl) {
    log.warn('oidc.disabled', { reason: 'PUBLIC_URL fehlt – sie wird für die Rücksprungadresse benötigt' });
    providers = [];
  }
  for (const p of providers) {
    const u = new URL(p.issuer);
    if (u.protocol !== 'https:' && !allowHttp) throw new Error(`OIDC: ${p.name} muss über https erreichbar sein (OIDC_ALLOW_HTTP=true nur für Tests)`);
  }
  if (providers.length) log.info('oidc.enabled', { providers: providers.map((p) => p.id).join(','), autoCreate });

  const byId = (id) => providers.find((p) => p.id === id);
  const redirectUri = (p) => `${cfg.publicUrl}/auth/oidc/${p.id}/callback`;
  const states = new Map(); // state → Ablaufdaten (nur im Speicher, 10 Minuten)
  const linkTokens = new Map(); // Einmal-Token zum Verknüpfen (aus einer angemeldeten Sitzung)
  const sweep = () => {
    const now = Date.now();
    for (const [k, v] of states) if (v.expires < now) states.delete(k);
    for (const [k, v] of linkTokens) if (v.expires < now) linkTokens.delete(k);
  };
  setInterval(sweep, 60e3).unref();

  // ---------------------------------------------------------------- Anbieter-Metadaten
  async function getJson(url, opts = {}) {
    const r = await fetch(url, { ...opts, redirect: 'error', signal: AbortSignal.timeout(10000), headers: { Accept: 'application/json', ...(opts.headers || {}) } });
    const text = await r.text();
    let data;
    try { data = JSON.parse(text); } catch { throw new Error(`Antwort von ${new URL(url).host} ist kein JSON (HTTP ${r.status})`); }
    if (!r.ok) throw new Error(`${new URL(url).host}: ${data.error_description || data.error || 'HTTP ' + r.status}`);
    return data;
  }
  const meta = new Map();
  async function discovery(p) {
    const c = meta.get(p.id);
    if (c && c.at > Date.now() - 3600e3) return c.doc;
    const doc = await getJson(p.issuer + '/.well-known/openid-configuration');
    const iss = String(doc.issuer || '').replace(/\/+$/, '');
    if (iss !== p.issuer && !(p.msTemplate && iss.includes('{tenantid}'))) throw new Error(`Aussteller passt nicht (${iss})`);
    for (const k of ['authorization_endpoint', 'token_endpoint', 'jwks_uri']) {
      const u = new URL(doc[k]);
      if (u.protocol !== 'https:' && !allowHttp) throw new Error(`${k} ist nicht https`);
    }
    meta.set(p.id, { at: Date.now(), doc, keys: null, keysAt: 0 });
    return doc;
  }
  async function keyFor(p, kid, retry = true) {
    const doc = await discovery(p);
    const c = meta.get(p.id);
    if (!c.keys || Date.now() - c.keysAt > 3600e3) { c.keys = (await getJson(doc.jwks_uri)).keys || []; c.keysAt = Date.now(); }
    const jwk = c.keys.find((k) => (!kid || k.kid === kid) && (!k.use || k.use === 'sig'));
    if (!jwk && retry && Date.now() - c.keysAt > 60e3) { c.keys = null; return keyFor(p, kid, false); } // Schlüsselwechsel beim Anbieter
    if (!jwk) throw new Error('Signaturschlüssel des Anbieters nicht gefunden');
    return crypto.createPublicKey({ key: jwk, format: 'jwk' });
  }

  // ---------------------------------------------------------------- ID-Token prüfen
  async function verifyIdToken(p, token, nonce) {
    const parts = String(token || '').split('.');
    if (parts.length !== 3) throw new Error('ID-Token fehlt oder ist ungültig');
    const header = JSON.parse(Buffer.from(parts[0], 'base64url').toString());
    const claims = JSON.parse(Buffer.from(parts[1], 'base64url').toString());
    const data = Buffer.from(parts[0] + '.' + parts[1]);
    const sig = Buffer.from(parts[2], 'base64url');
    const key = await keyFor(p, header.kid);
    const algs = {
      RS256: () => crypto.verify('sha256', data, key, sig),
      RS384: () => crypto.verify('sha384', data, key, sig),
      RS512: () => crypto.verify('sha512', data, key, sig),
      PS256: () => crypto.verify('sha256', data, { key, padding: crypto.constants.RSA_PKCS1_PSS_PADDING, saltLength: 32 }, sig),
      ES256: () => crypto.verify('sha256', data, { key, dsaEncoding: 'ieee-p1363' }, sig),
      ES384: () => crypto.verify('sha384', data, { key, dsaEncoding: 'ieee-p1363' }, sig),
      EdDSA: () => crypto.verify(null, data, key, sig),
    };
    if (!algs[header.alg]) throw new Error(`Signaturverfahren ${header.alg} wird nicht unterstützt`);
    if (!algs[header.alg]()) throw new Error('Signatur des ID-Tokens ungültig');
    // Aussteller (Microsoft „common“: {tenantid} durch die Mandanten-ID aus dem Token ersetzen)
    let wantIss = p.issuer;
    const doc = await discovery(p);
    if (p.msTemplate && String(doc.issuer).includes('{tenantid}')) {
      if (!/^[0-9a-f-]{36}$/i.test(claims.tid || '')) throw new Error('Mandanten-ID fehlt');
      wantIss = String(doc.issuer).replace('{tenantid}', claims.tid).replace(/\/+$/, '');
    }
    if (String(claims.iss || '').replace(/\/+$/, '') !== wantIss) throw new Error('Aussteller des ID-Tokens passt nicht');
    const aud = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
    if (!aud.includes(p.clientId)) throw new Error('ID-Token ist nicht für LinkDash bestimmt');
    if (aud.length > 1 && claims.azp && claims.azp !== p.clientId) throw new Error('azp passt nicht');
    const now = Date.now() / 1000;
    if (!(claims.exp > now - 60)) throw new Error('ID-Token ist abgelaufen');
    if (claims.iat && claims.iat > now + 300) throw new Error('ID-Token stammt aus der Zukunft');
    if (!claims.nonce || claims.nonce !== nonce) throw new Error('nonce passt nicht');
    if (typeof claims.sub !== 'string' || !claims.sub) throw new Error('Kennung (sub) fehlt');
    return { ...claims, iss: wantIss };
  }

  // ---------------------------------------------------------------- Cookie für die Anmelde-Runde
  function readFlowCookie(req) {
    for (const part of String(req.headers.cookie || '').split(';')) {
      const [k, ...v] = part.trim().split('=');
      if (k === COOKIE) return v.join('=');
    }
    return '';
  }
  function setFlowCookie(req, res, value, maxAge) {
    const parts = [`${COOKIE}=${value}`, 'Path=/auth/oidc/', 'HttpOnly', 'SameSite=Lax', `Max-Age=${maxAge}`];
    if (sessions.isHttps(req)) parts.push('Secure');
    const prev = res.getHeader('Set-Cookie');
    res.setHeader('Set-Cookie', [...(prev ? [].concat(prev) : []), parts.join('; ')]);
  }
  function redirect(res, to) {
    res.writeHead(302, { Location: to, 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' });
    res.end();
  }
  const back = (res, err, extra = '') => redirect(res, '/?' + (err ? 'login_error=' + encodeURIComponent(err) : extra));

  // ---------------------------------------------------------------- Ablauf
  async function start(req, res, p, url) {
    const ip = sessions.clientIp(req);
    if (limiter.hit('oidc-start:' + ip, 30, 15 * 60e3)) return back(res, 'rate');
    let mode = 'login';
    let userId = null;
    const t = url.searchParams.get('t');
    if (t) { // Verknüpfen: Einmal-Token aus einer angemeldeten Sitzung (per POST mit CSRF-Schutz erzeugt)
      const lt = linkTokens.get(sha256(t));
      linkTokens.delete(sha256(t));
      if (!lt || lt.expires < Date.now() || lt.provider !== p.id) return back(res, 'link_expired');
      if (!db().sessions.some((x) => x.id === lt.sessionId)) return back(res, 'link_expired');
      mode = 'link';
      userId = lt.userId;
    }
    const doc = await discovery(p);
    const state = b64url(crypto.randomBytes(24));
    const nonce = b64url(crypto.randomBytes(24));
    const verifier = b64url(crypto.randomBytes(48));
    const binding = b64url(crypto.randomBytes(24));
    if (states.size > 5000) sweep();
    if (states.size > 5000) return back(res, 'rate');
    states.set(state, { provider: p.id, nonce, verifier, mode, userId, binding: sha256(binding), expires: Date.now() + STATE_TTL });
    setFlowCookie(req, res, binding, STATE_TTL / 1000);
    const q = new URLSearchParams({
      response_type: 'code', client_id: p.clientId, redirect_uri: redirectUri(p), scope: p.scope, state, nonce,
      code_challenge: b64url(crypto.createHash('sha256').update(verifier).digest()), code_challenge_method: 'S256',
    });
    if (p.id === 'google' || p.id === 'microsoft') q.set('prompt', 'select_account');
    redirect(res, doc.authorization_endpoint + (doc.authorization_endpoint.includes('?') ? '&' : '?') + q);
  }

  async function exchange(p, code, verifier) {
    const doc = await discovery(p);
    const body = new URLSearchParams({ grant_type: 'authorization_code', code, redirect_uri: redirectUri(p), code_verifier: verifier });
    const headers = { 'Content-Type': 'application/x-www-form-urlencoded' };
    const methods = doc.token_endpoint_auth_methods_supported || ['client_secret_basic'];
    if (methods.includes('client_secret_basic')) {
      headers.Authorization = 'Basic ' + Buffer.from(`${encodeURIComponent(p.clientId)}:${encodeURIComponent(p.clientSecret)}`).toString('base64');
    } else {
      body.set('client_id', p.clientId);
      body.set('client_secret', p.clientSecret);
    }
    return getJson(doc.token_endpoint, { method: 'POST', headers, body: body.toString() });
  }

  function emailAllowed(email) {
    if (!email) return false;
    if (!allowed.length) return true;
    return allowed.some((a) => (a.startsWith('@') ? email.endsWith(a) : email === a));
  }
  function uniqueUsername(base) {
    let name = String(base || 'user').toLowerCase().replace(/[^a-z0-9._-]/g, '').slice(0, 24) || 'user';
    if (name.length < 2) name += 'user';
    let n = name;
    for (let i = 2; model.userByName(n); i++) n = `${name}${i}`;
    return n;
  }

  async function callback(req, res, p, url) {
    const ip = sessions.clientIp(req);
    if (limiter.hit('oidc-cb:' + ip, 30, 15 * 60e3)) return back(res, 'rate');
    const st = states.get(url.searchParams.get('state') || '');
    states.delete(url.searchParams.get('state') || '');
    setFlowCookie(req, res, '', 0);
    const binding = readFlowCookie(req);
    if (!st || st.expires < Date.now() || st.provider !== p.id || !binding || sha256(binding) !== st.binding) {
      log.warn('auth.oidc_failed', { provider: p.id, reason: 'state', ip });
      return back(res, 'state');
    }
    if (url.searchParams.get('error')) {
      log.info('auth.oidc_cancelled', { provider: p.id, error: url.searchParams.get('error').slice(0, 60), ip });
      return back(res, 'cancelled');
    }
    let claims;
    try {
      const tok = await exchange(p, String(url.searchParams.get('code') || '').slice(0, 2048), st.verifier);
      claims = await verifyIdToken(p, tok.id_token, st.nonce);
    } catch (e) {
      log.warn('auth.oidc_failed', { provider: p.id, reason: e.message, ip });
      return back(res, 'provider');
    }
    const ident = { provider: p.id, iss: claims.iss, sub: claims.sub };
    const email = typeof claims.email === 'string' ? claims.email.trim().toLowerCase().slice(0, 200) : '';
    const emailVerified = claims.email_verified === true || claims.email_verified === 'true';
    const owner = db().users.find((u) => (u.oidc || []).some((x) => x.provider === ident.provider && x.iss === ident.iss && x.sub === ident.sub));

    if (st.mode === 'link') {
      const u = model.userById(st.userId);
      if (!u || u.disabled) return back(res, 'state');
      if (owner && owner !== u) return back(res, 'in_use');
      if (!owner) {
        u.oidc = [...(u.oidc || []), { ...ident, email: email || String(claims.preferred_username || '').slice(0, 200), linkedAt: Date.now() }];
        store.save();
        log.info('auth.oidc_linked', { user: u.username, provider: p.id, ip });
      }
      return back(res, null, 'oidc=linked');
    }

    let u = owner;
    if (!u) {
      // Neues Konto nur, wenn ausdrücklich erlaubt und die E-Mail-Adresse vom Anbieter bestätigt ist
      if (!autoCreate || !emailVerified || !emailAllowed(email)) {
        log.warn('auth.oidc_unknown', { provider: p.id, email, ip });
        return back(res, 'not_linked');
      }
      u = await createUser({
        username: uniqueUsername(email.split('@')[0]), password: newToken() + 'Aa1!', role: 'user',
        displayName: String(claims.name || '').slice(0, 60),
      });
      u.noPassword = true;
      u.oidc = [{ ...ident, email, linkedAt: Date.now() }];
      log.info('auth.oidc_user_created', { user: u.username, provider: p.id, ip });
    }
    if (u.disabled) return back(res, 'disabled');
    const old = sessions.find(req);
    if (old) sessions.drop(old.id);
    if (require2fa && u.totp && u.totp.enabled) {
      sessions.create(req, res, u, { mfaPending: true });
      store.save();
      return back(res, null, 'mfa=1');
    }
    u.lastLogin = Date.now();
    sessions.create(req, res, u, {});
    log.info('auth.login', { user: u.username, ip, via: p.id });
    return back(res, null);
  }

  /** GET /auth/oidc/<anbieter>/start|callback */
  async function handle(req, res, url) {
    const m = /^\/auth\/oidc\/([a-z]+)\/(start|callback)$/.exec(url.pathname);
    const p = m && byId(m[1]);
    if (!p) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); return res.end('Nicht gefunden'); }
    try {
      return await (m[2] === 'start' ? start(req, res, p, url) : callback(req, res, p, url));
    } catch (e) {
      log.warn('auth.oidc_failed', { provider: p.id, reason: e.message });
      return back(res, 'provider');
    }
  }

  function linkUrl(user, session, providerId) {
    const p = byId(providerId);
    if (!p) return null;
    const t = newToken();
    linkTokens.set(sha256(t), { userId: user.id, sessionId: session.id, provider: p.id, expires: Date.now() + LINK_TTL });
    return `/auth/oidc/${p.id}/start?t=${encodeURIComponent(t)}`;
  }

  return {
    handle, linkUrl,
    list: () => providers.map((p) => ({ id: p.id, name: p.name })),
    has: (id) => !!byId(id),
    redirectUri,
  };
};
