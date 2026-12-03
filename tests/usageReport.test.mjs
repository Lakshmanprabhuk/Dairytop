import assert from 'node:assert/strict';
import { usageReport } from '../src/utils/usageReport.js';
const now = Date.parse('2026-12-03T12:00:00Z');
let id = 0;
const event = (session, type, detail, page = 'overview') => ({
  id: ++id, at: new Date(now - 60000 + id * 1000).toISOString(),
  user_id: 'u', session_id: session, event: type, page_id: page, detail: detail || {},
});
assert.deepEqual(usageReport([], now).funnel, [0, 0, 0]);
const rows = [
  event('a', 'page_open'),
  event('a', 'filter'),
  event('a', 'metric', { kind: 'drilldown', release: 'v1' }),
  event('a', 'page_open', {}, 'revenue'),
  event('b', 'metric', { kind: 'drilldown' }),
  event('b', 'page_open'),
  event('b', 'filter'),
  event('a', 'metric', { kind: 'performance', name: 'download', ms: 1200, release: 'v1' }),
  event('a', 'metric', { kind: 'error', name: 'data_load', release: 'v1' }),
  event('a', 'metric', { kind: 'filter_result', count: 0 }),
  event('a', 'metric', { kind: 'snapshot', snapshot: '2026-11-29' }),
];
const result = usageReport([...rows].reverse(), now);
assert.deepEqual(result.funnel, [2, 2, 1], 'drill-down before a filter cannot complete the ordered funnel');
assert.deepEqual(result.paths, [['overview → revenue', 1]], 'journeys cannot cross session boundaries');
assert.equal(result.adoption.find(row => row[0] === 'overview')[1], 1, 'unique users, not visits');
assert.equal(result.emptyResults, 1);
assert.equal(result.staleSessions, 1);
assert.deepEqual(result.performance, [['download', 1, 1200, 1200]]);
assert.equal(result.releases.find(row => row[0] === 'v1')[2], 1);
assert.equal(result.alerts.length, 2);
assert.equal(result.cohorts[0][2], 'Pending');
console.log('Analytics regression checks passed');
