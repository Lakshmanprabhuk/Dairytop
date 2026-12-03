import { measure, rememberSnapshot } from './telemetry.js';
/* DMIS sign-in and data loading through Supabase (no SDK: plain REST calls).
   - Users type their DMIS username; Supabase signs in <username>@dmis.dairytop.com.
   - The data (dash.json) lives in the private Storage bucket "dmis"; only a signed-in
     session can download it. Nothing about the data is bundled into the page. */

const URL_ = (import.meta.env.VITE_SUPABASE_URL || '').replace(/\/+$/, '');
const KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || '';
const LOGIN_DOMAIN = 'dmis.dairytop.com';
const BUCKET = 'dmis', OBJECT = 'dash.json';
const SESSION_KEY = 'dmis_session';

export const supabaseReady = () => !!(URL_ && KEY);
/* Realtime websocket address (publishable key only; private channels also need the user's access token). */
export const realtimeUrl = () => (URL_ && KEY ? `${URL_.replace(/^http/, 'ws')}/realtime/v1/websocket?apikey=${encodeURIComponent(KEY)}&vsn=1.0.0` : '');
export const loginEmail = username => {
  const u = String(username || '').trim().toLowerCase();
  return u.includes('@') ? u : `${u}@${LOGIN_DOMAIN}`;
};

/* ── Session (kept in localStorage so a refresh within the idle limit stays signed in) ── */
export function readSession() {
  try { const s = JSON.parse(localStorage.getItem(SESSION_KEY) || 'null'); return s && s.refresh_token ? s : null; } catch { return null; }
}
function saveSession(j) {
  const s = { access_token: j.access_token, refresh_token: j.refresh_token, expires_at: Date.now() + (j.expires_in || 3600) * 1000, email: j.user?.email || '' };
  try { localStorage.setItem(SESSION_KEY, JSON.stringify(s)); } catch { /* ignore */ }
  return s;
}
export function clearSession() { try { localStorage.removeItem(SESSION_KEY); } catch { /* ignore */ } }

async function authCall(path, body) {
  const r = await fetch(`${URL_}/auth/v1/${path}`, { method: 'POST', headers: { apikey: KEY, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(j.msg || j.error_description || j.message || `HTTP ${r.status}`); e.status = r.status; e.code = j.error_code; throw e; }
  return j;
}

/* Returns the session, or throws (err.code === 'invalid_credentials' for a wrong username/password). */
export async function signIn(username, password) {
  if (!supabaseReady()) throw new Error('Sign-in is not configured (Supabase URL / key missing).');
  const started = performance.now();
  try {
    const session = saveSession(await authCall('token?grant_type=password', { email: loginEmail(username), password }));
    measure('performance', { name: 'sign_in', ms: performance.now() - started });
    return session;
  } catch (e) { measure('error', { name: 'sign_in', status: String(e.status || 'network') }); throw e; }
}

/* A valid access token, refreshing it when it is (nearly) expired. Null when the session is gone. */
export async function validSession() {
  const s = readSession();
  if (!s) return null;
  if (s.expires_at - Date.now() > 60_000) return s;
  try { return saveSession(await authCall('token?grant_type=refresh_token', { refresh_token: s.refresh_token })); }
  catch { clearSession(); return null; }
}

/* Ends the session on Supabase (this is what records the logout in the login history) and locally. */
export async function signOut() {
  const s = readSession();
  clearSession();
  if (!s || !supabaseReady()) return;
  try { await fetch(`${URL_}/auth/v1/logout`, { method: 'POST', headers: { apikey: KEY, Authorization: `Bearer ${s.access_token}` }, keepalive: true }); } catch { /* ignore */ }
}

/* Calls a database function as the signed-in user. keepalive: send even while the page unloads
   (then the stored token is used as-is, without refreshing). */
export async function rpc(name, body = {}, { keepalive = false } = {}) {
  const s = keepalive ? readSession() : await validSession();
  if (!s || !supabaseReady()) return null;
  const r = await fetch(`${URL_}/rest/v1/rpc/${name}`, {
    method: 'POST', keepalive,
    headers: { apikey: KEY, Authorization: `Bearer ${s.access_token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!r.ok) { const e = new Error(`HTTP ${r.status}`); e.status = r.status; throw e; }
  return r.status === 204 ? null : r.json();
}

/* Downloads and parses dash.json. onProgress({ stage, pct }) reports real progress:
   stage 'check' → 'download' (pct 0–100 of bytes received) → 'parse'. */
export async function loadDashJson(onProgress = () => {}) {
  const started = performance.now();
  try { return await downloadDash(onProgress, started); }
  catch (e) { measure('error', { name: 'data_load', status: String(e.status || 'parse_or_network') }); throw e; }
}
async function downloadDash(onProgress, started) {
  const s = await validSession();
  if (!s) { const e = new Error('Your session has ended. Please sign in again.'); e.code = 'no_session'; throw e; }
  const H = { apikey: KEY, Authorization: `Bearer ${s.access_token}` };

  onProgress({ stage: 'check', pct: 0 });
  let total = 0;
  try {   // uncompressed size of the file, so the download bar shows true progress
    const r = await fetch(`${URL_}/rest/v1/rpc/dmis_data_info`, { method: 'POST', headers: { ...H, 'Content-Type': 'application/json' }, body: '{}' });
    if (r.ok) { const j = await r.json(); total = +(j?.[0]?.size_bytes || 0); }
  } catch { /* size unknown: bar falls back to an estimate */ }

  const r = await fetch(`${URL_}/storage/v1/object/authenticated/${BUCKET}/${OBJECT}`, { headers: H, cache: 'no-store' });
  if (!r.ok) {
    const e = new Error(r.status === 400 || r.status === 404 ? 'The dashboard data could not be found.' : `Data download failed (HTTP ${r.status}).`);
    e.status = r.status; throw e;
  }
  let text;
  if (r.body && r.body.getReader) {
    const reader = r.body.getReader(), dec = new TextDecoder(), parts = [];
    let got = 0;
    const est = total || 1_300_000;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      got += value.length; parts.push(dec.decode(value, { stream: true }));
      onProgress({ stage: 'download', pct: Math.min(99, Math.round(got / est * 100)) });
    }
    parts.push(dec.decode());
    text = parts.join('');
  } else {
    text = await r.text();
  }
  onProgress({ stage: 'download', pct: 100 });
  onProgress({ stage: 'parse', pct: 100 });
  measure('performance', { name: 'download', ms: performance.now() - started });
  const parseStart = performance.now(), data = JSON.parse(text);
  measure('performance', { name: 'parse', ms: performance.now() - parseStart });
  rememberSnapshot(data.meta);
  return data;
}
