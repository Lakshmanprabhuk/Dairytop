import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { usageCalendarDate, usagePeriodBounds } from '../src/utils/usagePeriod.js';

test('usage dates use IST, including across a UTC month boundary', () => {
  const now = new Date('2026-12-31T19:00:00Z');
  assert.equal(usageCalendarDate(now), '2027-01-01');
  const { from, to } = usagePeriodBounds('date', '2026-12-31', now);
  assert.equal(from.toISOString(), '2026-12-30T18:30:00.000Z');
  assert.equal(to.toISOString(), '2026-12-31T18:29:59.999Z');
  assert.equal(usagePeriodBounds('date', '2027-01-01', now).to.toISOString(), now.toISOString());
  assert.equal(usagePeriodBounds('date', '2027-01-02', now), null);
  assert.equal(usagePeriodBounds('date', '2026-02-30', now), null);
  assert.equal(usagePeriodBounds('date', '', now), null);
  assert.equal(usagePeriodBounds('today', '', now).from.toISOString(), '2026-12-31T18:30:00.000Z');
  assert.equal(usagePeriodBounds('7', '', now).from.toISOString(), '2026-12-24T19:00:00.000Z');
});
