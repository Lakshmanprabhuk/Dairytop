const DAY = 86400000;
const increment = (map, key) => map.set(key, (map.get(key) || 0) + 1);
function ranked(map) { return [...map].sort((a, b) => b[1] - a[1]); }
export function usageReport(events, now = Date.now()) {
  const ordered = [...events].sort((a, b) => a.at.localeCompare(b.at) || Number(a.id) - Number(b.id));
  const sessions = new Map(), paths = new Map(), adoption = new Map(), errors = new Map();
  const performance = new Map(), exposures = new Map(), feedback = new Map(), releases = new Map();
  const snapshots = new Map(), userWeeks = new Map(), firstWeek = new Map(), filters = new Map();
  const weekOf = at => Math.floor((Date.parse(at) + 3 * DAY) / (7 * DAY));
  for (const event of ordered) {
    const detail = event.detail || {}, key = event.user_id + ':' + event.session_id;
    if (!sessions.has(key)) sessions.set(key, { id: key, events: [], pages: [], user: event.user_id, at: event.at, filters: 0, drilldowns: 0 });
    const session = sessions.get(key);
    session.events.push(event);
    const release = detail.release || 'Before instrumentation';
    if (!releases.has(release)) releases.set(release, { sessions: new Set(), errors: 0, loads: [], completed: new Set() });
    const version = releases.get(release);
    version.sessions.add(key);
    if (event.event === 'page_open') {
      const prev = session.pages.at(-1);
      if (prev) increment(paths, prev + ' → ' + event.page_id);
      session.pages.push(event.page_id);
      if (!adoption.has(event.page_id)) adoption.set(event.page_id, { users: new Set(), visits: 0, active: new Set() });
      const page = adoption.get(event.page_id);
      page.users.add(event.user_id); page.visits++;
      if (Date.parse(event.at) >= now - 7 * DAY) page.active.add(event.user_id);
      const week = weekOf(event.at);
      if (!userWeeks.has(event.user_id)) userWeeks.set(event.user_id, new Set());
      userWeeks.get(event.user_id).add(week);
      firstWeek.set(event.user_id, Math.min(firstWeek.get(event.user_id) ?? week, week));
    }
    if (event.event === 'filter') { session.filters++; increment(filters, event.page_id + ' / ' + event.target); }
    if (event.event !== 'metric') continue;
    if (detail.kind === 'drilldown') { session.drilldowns++; version.completed.add(key); }
    if (detail.kind === 'error') { increment(errors, detail.name + ' / ' + (detail.status || 'runtime')); version.errors++; }
    if (detail.kind === 'exposure') increment(exposures, event.page_id + ' / ' + detail.name);
    if (detail.kind === 'chat_feedback') increment(feedback, detail.question + ' / ' + detail.name);
    if (detail.kind === 'chat_question') increment(feedback, detail.question + ' / asked');
    if (detail.kind === 'performance' && typeof detail.ms === 'number') {
      if (!performance.has(detail.name)) performance.set(detail.name, []);
      performance.get(detail.name).push(detail.ms);
      if (detail.name === 'download') version.loads.push(detail.ms);
    }
    if (detail.kind === 'snapshot') {
      const snapshot = detail.snapshot || 'Unknown';
      if (!snapshots.has(snapshot)) snapshots.set(snapshot, new Set());
      snapshots.get(snapshot).add(key);
    }
  }
  const percentile = (values, fraction) => {
    if (!values.length) return null;
    const sorted = [...values].sort((a, b) => a - b);
    return sorted[Math.max(0, Math.ceil(sorted.length * fraction) - 1)];
  };
  const funnel = [0, 0, 0];
  for (const session of sessions.values()) {
    let stage = 0;
    for (const event of session.events) {
      if (stage === 0 && event.event === 'page_open') stage = 1;
      else if (stage === 1 && event.event === 'filter') stage = 2;
      else if (stage === 2 && event.event === 'metric' && event.detail?.kind === 'drilldown') stage = 3;
    }
    for (let i = 0; i < stage; i++) funnel[i]++;
  }
  const cohorts = new Map(), thisWeek = weekOf(new Date(now).toISOString());
  for (const [user, first] of firstWeek) {
    if (!cohorts.has(first)) cohorts.set(first, { users: 0, retained: 0, mature: first + 1 < thisWeek });
    const cohort = cohorts.get(first);
    cohort.users++;
    if (userWeeks.get(user).has(first + 1)) cohort.retained++;
  }
  const allSessions = [...sessions.values()], alerts = [];
  const metricEvents = ordered.filter(e => e.event === 'metric');
  const errorCount = metricEvents.filter(e => e.detail?.kind === 'error').length;
  if (errorCount) alerts.push(errorCount + ' recorded errors in the selected period');
  const dayUsers = new Map();
  for (const e of ordered.filter(e => e.event === 'page_open')) {
    const day = e.at.slice(0, 10);
    if (!dayUsers.has(day)) dayUsers.set(day, new Set());
    dayUsers.get(day).add(e.user_id);
  }
  const yesterday = new Date(now - DAY).toISOString().slice(0, 10);
  const baseline = [...dayUsers].filter(([day]) => day < yesterday && Date.parse(day) >= now - 8 * DAY).map(([, users]) => users.size);
  const average = baseline.reduce((sum, n) => sum + n, 0) / baseline.length;
  if (baseline.length >= 3 && average >= 5 && (dayUsers.get(yesterday)?.size || 0) < average / 2) alerts.push('Yesterday’s active users were below half the observed baseline');
  const latestSnapshot = [...snapshots.keys()].filter(s => /^\d{4}-\d\d-\d\d$/.test(s)).sort().at(-1);
  if (latestSnapshot && now - Date.parse(latestSnapshot + 'T00:00:00Z') > 2 * DAY) alerts.push('Latest observed snapshot is over two days old');
  const slow = performance.get('download') || [];
  if (slow.length >= 5 && percentile(slow, .95) > 10000) alerts.push('Data download p95 exceeds 10 seconds');
  return {
    funnel, paths: ranked(paths), filters: ranked(filters), exposures: ranked(exposures), feedback: ranked(feedback), errors: ranked(errors), alerts,
    adoption: [...adoption].map(([page, value]) => [page, value.users.size, value.visits, value.active.size]),
    performance: [...performance].map(([name, values]) => [name, values.length, Math.round(percentile(values, .5)), Math.round(percentile(values, .95))]),
    snapshots: [...snapshots].map(([date, values]) => [date, values.size]),
    cohorts: [...cohorts].map(([week, value]) => [new Date((week * 7 - 3) * DAY).toISOString().slice(0, 10), value.users, value.mature ? value.retained : 'Pending']),
    releases: [...releases].map(([release, value]) => [release, value.sessions.size, value.errors, value.completed.size, percentile(value.loads, .95) == null ? '—' : Math.round(percentile(value.loads, .95))]),
    sessions: allSessions.sort((a, b) => b.at.localeCompare(a.at)),
    filterVisits: allSessions.filter(s => s.filters).length,
    repeatedFilters: allSessions.filter(s => s.filters >= 3).length,
    staleSessions: new Set(metricEvents.filter(e => e.detail?.kind === 'snapshot' && /^\d{4}-\d\d-\d\d$/.test(e.detail.snapshot) && Date.parse(e.at) - Date.parse(e.detail.snapshot + 'T00:00:00Z') > 2 * DAY).map(e => e.user_id + ':' + e.session_id)).size,
    metricEvents: metricEvents.length,
    emptyResults: metricEvents.filter(e => e.detail?.kind === 'filter_result' && e.detail.count === 0).length,
  };
}
