/* Live signal for the admin Usage page (Supabase Realtime, private channel "dmis-usage").
   The database sends one small message per saved batch of page events: { events, users, at }.
   Only DMIS admins may join the channel (policy on realtime.messages). No SDK: the Phoenix
   channel protocol Supabase Realtime speaks is small enough to use directly. */
import { realtimeUrl, validSession, readSession } from './dmisData.js';

const TOPIC = 'realtime:dmis-usage';
const HEARTBEAT_MS = 25000, TOKEN_CHECK_MS = 60000;

export function subscribeUsage({ onActivity, onStatus }) {
  let ws = null, ref = 0, hb = null, tokenTimer = null, retry = null, attempts = 0, closed = false, token = '';
  const status = s => { try { onStatus && onStatus(s); } catch { /* ignore */ } };
  const send = (topic, event, payload) => {
    if (ws && ws.readyState === 1) ws.send(JSON.stringify({ topic, event, payload, ref: String(++ref), join_ref: topic === TOPIC ? '1' : undefined }));
  };
  const stopTimers = () => { clearInterval(hb); clearInterval(tokenTimer); hb = tokenTimer = null; };
  const reconnect = () => {
    stopTimers();
    if (closed) return;
    status('reconnecting');
    const wait = Math.min(30000, 1000 * 2 ** Math.min(attempts++, 5));
    retry = setTimeout(connect, wait);
  };

  async function connect() {
    const url = realtimeUrl();
    if (!url || closed) { status('off'); return; }
    let s;
    try { s = await validSession(); } catch { s = null; }
    if (!s || closed) { status('off'); return; }
    token = s.access_token;
    try { ws = new WebSocket(url); } catch { reconnect(); return; }
    ws.onopen = () => {
      ref = 0;
      send(TOPIC, 'phx_join', { config: { broadcast: { self: false, ack: false }, presence: { key: '' }, postgres_changes: [], private: true }, access_token: token });
      hb = setInterval(() => send('phoenix', 'heartbeat', {}), HEARTBEAT_MS);
      // keep the channel's token fresh (sessions renew about every hour)
      tokenTimer = setInterval(async () => {
        try { const n = await validSession(); if (n && n.access_token !== token) { token = n.access_token; send(TOPIC, 'access_token', { access_token: token }); } } catch { /* next round */ }
      }, TOKEN_CHECK_MS);
    };
    ws.onmessage = e => {
      let m; try { m = JSON.parse(e.data); } catch { return; }
      if (m.topic !== TOPIC) return;
      if (m.event === 'phx_reply' && m.ref === '1') {
        if (m.payload && m.payload.status === 'ok') { attempts = 0; status('live'); }
        else { status('denied'); closed = true; try { ws.close(); } catch { /* ignore */ } }
      } else if (m.event === 'broadcast' && m.payload && m.payload.event === 'activity') {
        try { onActivity && onActivity(m.payload.payload || {}); } catch { /* ignore */ }
      } else if (m.event === 'phx_error' || m.event === 'phx_close') {
        try { ws.close(); } catch { /* ignore */ }
      }
    };
    ws.onclose = () => { ws = null; reconnect(); };
    ws.onerror = () => { /* onclose follows */ };
  }

  if (readSession()) connect(); else status('off');
  return () => {
    closed = true; stopTimers(); clearTimeout(retry);
    if (ws) { try { send(TOPIC, 'phx_leave', {}); ws.close(); } catch { /* ignore */ } }
  };
}
