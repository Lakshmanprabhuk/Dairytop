/* DMIS page analytics.
   Every page is numbered in sidebar order (1-14) and split into three horizontal sections of its
   full content height: n.1 (top third), n.2 (middle third), n.3 (bottom third).
   Recorded: page opens, sections seen, seconds per section, clicks (panel + control), filter changes
   and chatbot picks. Events are buffered and sent in batches to dmis_track (Supabase). */
import { rpc } from './dmisData.js';
import { listenMeasurements, measure, snapshotMeasurement, RELEASE } from './telemetry.js';

export const TRACKED_PAGES = ['overview', 'revenue', 'salesreps', 'ck-volumes', 'customers', 'products', 'ck-products',
  'categories', 'ck-markets', 'channels', 'ck-receivables', 'plsummary', 'finrevcosts', 'finledger'];
export const pageNo = id => TRACKED_PAGES.indexOf(id) + 1 || null;

const TICK_MS = 1000, FLUSH_MS = 15000, IDLE_MS = 60000, MAX_QUEUE = 2000;
const uuid = () => (crypto.randomUUID ? crypto.randomUUID()
  : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => { const r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3 | 8)).toString(16); }));
const device = () => { const w = window.innerWidth; return w <= 600 ? 'phone' : w <= 1024 ? 'tablet' : 'desktop'; };
const clip = (s, n = 120) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, n);

/* Labels are always stored in English, whatever language the screen shows.
   The app supplies readers that undo its on-screen Dutch translation. */
let readText = el => (el ? el.innerText : ''), readAttr = (el, a) => el.getAttribute(a);
export function setLabelReaders({ text, attr } = {}) { if (text) readText = text; if (attr) readAttr = attr; }
const txt = el => (el ? readText(el) : '');

let on = false, sessionId = null, lang = 'en', queue = [], timers = [];
let visit = null;            // { id, page, acc: [ms, ms, ms], seen: Set }
let lastActive = Date.now(), lastTick = 0;

/* Page opens, clicks, filter changes and chatbot picks go out within ~1.5 s, so the admin
   Usage page (live via Supabase Realtime) sees them almost at once; section time stays batched. */
const QUICK = new Set(['page_open', 'click', 'filter', 'chat']);
let quickT = null, stopMeasurements = null, observers = [], pageFrame = null;
const panelSeen = new Set();
function push(ev) {
  if (!on) return;
  queue.push({ session_id: sessionId, at: new Date().toISOString(), device: device(), lang, ...ev,
    detail: { ...ev.detail, release: RELEASE, event_id: uuid() } });
  if (queue.length > MAX_QUEUE) queue.splice(0, queue.length - MAX_QUEUE);
  if (QUICK.has(ev.event)) { clearTimeout(quickT); quickT = setTimeout(() => send(false), 1500); }
}

/* ── geometry: which part of the page's full content height is on screen ── */
function pageEl() { return document.querySelector('.main .page-area'); }
function viewTop() {
  const tb = document.querySelector('.topbar');
  if (!tb) return 0;
  const p = getComputedStyle(tb).position;
  return p === 'fixed' || p === 'sticky' ? Math.max(0, tb.getBoundingClientRect().bottom) : 0;
}
/* Maps a viewport y-range onto content coordinates of the page (handles inner scrolling and zoom). */
function contentRange(el, y0, y1) {
  const r = el.getBoundingClientRect();
  const scale = el.offsetHeight ? r.height / el.offsetHeight : 1;
  return [el.scrollTop + (y0 - r.top) / scale, el.scrollTop + (y1 - r.top) / scale];
}
function bandOverlaps(el) {
  const r = el.getBoundingClientRect(), H = el.scrollHeight;
  const y0 = Math.max(r.top, viewTop()), y1 = Math.min(r.bottom, window.innerHeight);
  if (!H || y1 <= y0) return null;
  const [c0, c1] = contentRange(el, y0, y1), b = H / 3;
  return { b, vis: c1 - c0, ov: [0, 1, 2].map(i => Math.max(0, Math.min(c1, (i + 1) * b) - Math.max(c0, i * b))) };
}
function bandAt(el, clientY) {
  const [c] = contentRange(el, clientY, clientY);
  return Math.min(3, Math.max(1, Math.floor(c / (el.scrollHeight / 3)) + 1));
}

/* ── per-page visit ── */
function flushVisitTime() {
  if (!visit) return;
  visit.acc.forEach((ms, i) => {
    if (ms >= 250) push({ event: 'section_time', visit_id: visit.id, page_id: visit.page, band: i + 1, ms: Math.round(ms) });
  });
  visit.acc = [0, 0, 0];
}
function endVisit() { flushVisitTime(); visit = null; panelSeen.clear(); }

export function trackPage(page) {
  if (!on) return;
  endVisit();
  if (!pageNo(page)) return;          // admin pages are not tracked
  visit = { id: uuid(), page, acc: [0, 0, 0], seen: new Set() };
  push({ event: 'page_open', visit_id: visit.id, page_id: page });
  lastTick = Date.now();
  const started = performance.now();
  cancelAnimationFrame(pageFrame);
  pageFrame = requestAnimationFrame(() => requestAnimationFrame(() => {
    measure('performance', { name: 'page_ready', ms: performance.now() - started });
  }));
}

function tick() {
  const now = Date.now(), dt = Math.min(now - lastTick, 5000);
  lastTick = now;
  if (!visit || document.hidden || now - lastActive > IDLE_MS) return;
  const el = pageEl();
  if (!el) return;
  const g = bandOverlaps(el);
  if (!g) return;
  el.querySelectorAll('.chart-panel, .kpi-card').forEach((panel, index) => {
    const rect = panel.getBoundingClientRect();
    const visible = Math.max(0, Math.min(rect.bottom, window.innerHeight) - Math.max(rect.top, viewTop()));
    if (visible > 0 && rect.width > 0 && visible >= Math.min(rect.height, window.innerHeight - viewTop()) / 2 && !panelSeen.has(index)) {
      panelSeen.add(index);
      measure('exposure', { name: clip(txt(panel.querySelector('.cp-title, .kpi-lbl')), 80) || 'Panel' });
    }
  });
  const sum = g.ov.reduce((a, b) => a + b, 0);
  g.ov.forEach((o, i) => {
    if (sum > 0) visit.acc[i] += dt * o / sum;   // the three sections always add up to the time on the page
    if (!visit.seen.has(i) && o > 0 && o >= 0.5 * Math.min(g.b, g.vis)) {
      visit.seen.add(i);
      push({ event: 'section_seen', visit_id: visit.id, page_id: visit.page, band: i + 1 });
    }
  });
}

/* ── clicks: section + panel + control (labels only, never data typed by the user) ── */
function controlLabel(t) {
  const c = t.closest('button, [role="button"], a, select, input, label, .kpi-card, th, tr');
  if (!c) return t.closest('svg, canvas') ? 'Chart' : null;
  if (c.matches('tr')) return 'Table row';
  if (c.matches('th')) return 'Sort: ' + clip(txt(c), 40);
  if (c.matches('input')) return c.type === 'checkbox' || c.type === 'radio' ? 'Option' : 'Search box';
  if (c.matches('select')) return 'Dropdown';
  if (c.matches('.kpi-card')) return 'KPI: ' + clip(txt(c.querySelector('.kpi-lbl')), 60);
  return clip((c.hasAttribute('aria-label') && readAttr(c, 'aria-label')) || (c.hasAttribute('title') && readAttr(c, 'title')) || txt(c), 50) || 'Button';
}
function panelLabel(t) {
  const p = t.closest('.chart-panel');
  if (p) return clip(txt(p.querySelector('.cp-title')), 60);
  return null;
}
function onClick(e) {
  if (!on || !visit) return;
  const t = e.target instanceof Element ? e.target : null;
  if (!t) return;
  // chatbot: which tile / question was picked
  const chat = t.closest('.cb-tile, .cb-q, .cb-fu-chip, .cb-ctx-pill');
  if (chat) {
    const kind = chat.matches('.cb-tile') ? 'Tile' : chat.matches('.cb-q') ? 'Question' : chat.matches('.cb-fu-chip') ? 'Follow-up' : 'Topic bar';
    push({ event: 'chat', visit_id: visit.id, page_id: visit.page, target: `${kind}: ${clip(chat.dataset.track || chat.innerText, 150)}` });
    return;
  }
  const el = pageEl();
  if (el && el.contains(t)) {
    const ctl = controlLabel(t);
    if (!ctl) return;
    const panel = panelLabel(t);
    push({ event: 'click', visit_id: visit.id, page_id: visit.page, band: bandAt(el, e.clientY), target: panel ? `${panel} › ${ctl}` : ctl });
    return;
  }
  // top bar actions (export, language, zoom); sidebar and filter bar are recorded as page opens / filter changes
  if (t.closest('.topbar') && t.closest('button, [role="button"]') && !t.closest('.tb-search')) {
    push({ event: 'click', visit_id: visit.id, page_id: visit.page, target: 'Top bar › ' + controlLabel(t) });
  }
}

/* ── filters ── */
const FILTER_NAMES = { from: 'Period from', to: 'Period to', cmp: 'Compare', reps: 'Verkoper', grps: 'Product group', mkts: 'Market', grain: 'Grain', preset: 'Period preset' };
export function trackFilterChange(prev, next, labelOf = v => v) {
  if (!on || !visit || !prev || !next) return;
  const presetChanged = JSON.stringify(prev.preset ?? null) !== JSON.stringify(next.preset ?? null) && next.preset !== 'custom';
  Object.keys(FILTER_NAMES).forEach(k => {
    const a = JSON.stringify(prev[k] ?? null), b = JSON.stringify(next[k] ?? null);
    if (a === b) return;
    if (presetChanged && (k === 'from' || k === 'to')) return;   // one event for one preset pick
    const v = Array.isArray(next[k]) ? (next[k].length ? next[k].join(', ') : 'All') : labelOf(k, next[k]);
    push({ event: 'filter', visit_id: visit.id, page_id: visit.page, target: FILTER_NAMES[k], detail: { value: clip(v, 150) } });
  });
}

/* ── sending ── */
function send(keepalive = false) {
  if (!queue.length) return;
  const batch = queue.splice(0, keepalive ? 120 : 300);   // keepalive requests are capped at 64 KB
  rpc('dmis_track', { events: batch }, { keepalive }).catch(() => {
    if (!keepalive) queue.unshift(...batch); queue = queue.slice(-MAX_QUEUE);   // try again with the next batch
  });
  if (queue.length && !keepalive) setTimeout(() => send(), 200);
}
function flushAll(keepalive) { flushVisitTime(); send(keepalive); }
const onHide = () => { if (document.visibilityState === 'hidden') flushAll(true); };
const onPageHide = () => flushAll(true);
const active = () => { lastActive = Date.now(); };
const ACT = ['mousemove', 'mousedown', 'keydown', 'wheel', 'scroll', 'touchstart'];

export function setTrackLang(l) { lang = l === 'nl' ? 'nl' : 'en'; }

export function startTracking({ lang: l } = {}) {
  if (on) return;
  on = true; sessionId = uuid(); setTrackLang(l); lastActive = lastTick = Date.now();
  stopMeasurements = listenMeasurements(detail => push({ event: 'metric', visit_id: visit?.id, page_id: visit?.page, target: detail.kind, detail }));
  snapshotMeasurement();
  window.addEventListener('error', onRuntimeError);
  window.addEventListener('unhandledrejection', onUnhandled);
  observePerformance();
  push({ event: 'session_start', detail: { release: RELEASE, w: window.innerWidth, h: window.innerHeight } });
  timers = [setInterval(tick, TICK_MS), setInterval(() => flushAll(false), FLUSH_MS)];
  document.addEventListener('click', onClick, true);
  document.addEventListener('visibilitychange', onHide);
  window.addEventListener('pagehide', onPageHide);
  ACT.forEach(ev => window.addEventListener(ev, active, { passive: true, capture: true }));
}

/* Call before the session is cleared (sign-out) so the last batch still goes out. */
export function stopTracking() {
  if (!on) return;
  endVisit();
  send(true);
  on = false; visit = null; clearTimeout(quickT);
  stopMeasurements?.(); stopMeasurements = null;
  observers.forEach(o => o.disconnect()); observers = [];
  cancelAnimationFrame(pageFrame);
  window.removeEventListener('error', onRuntimeError);
  window.removeEventListener('unhandledrejection', onUnhandled);
  timers.forEach(clearInterval); timers = [];
  document.removeEventListener('click', onClick, true);
  document.removeEventListener('visibilitychange', onHide);
  window.removeEventListener('pagehide', onPageHide);
  ACT.forEach(ev => window.removeEventListener(ev, active, { capture: true }));
}

// Error categories deliberately omit messages, stack traces, URLs and rejected values.
function onRuntimeError() { measure('error', { name: 'javascript' }); }
function onUnhandled() { measure('error', { name: 'unhandled_promise' }); }
function observePerformance() {
  if (!window.PerformanceObserver) return;
  for (const type of ['longtask', 'largest-contentful-paint', 'layout-shift', 'event']) {
    if (!PerformanceObserver.supportedEntryTypes.includes(type)) continue;
    try {
      const observer = new PerformanceObserver(list => {
        const entries = list.getEntries();
        if (type === 'layout-shift') {
          const value = entries.filter(e => !e.hadRecentInput).reduce((sum, e) => sum + e.value, 0);
          if (value) measure('performance', { name: 'layout_shift_batch', value });
        } else {
          const ms = Math.max(0, ...entries.map(e => type === 'largest-contentful-paint' ? e.startTime : e.duration));
          if (ms) measure('performance', { name: type, ms, count: entries.length });
        }
      });
      observer.observe({ type, buffered: true, ...(type === 'event' ? { durationThreshold: 104 } : {}) });
      observers.push(observer);
    } catch { /* unsupported browser capability */ }
  }
}
