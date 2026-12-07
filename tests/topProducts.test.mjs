import assert from 'node:assert/strict';
import test from 'node:test';
import { rankProductQuantity } from '../src/utils/topProducts.js';

const scale = 1_000_000;

test('rank selected invoice quantity before taking the top products, without a revenue gate', () => {
  const facts = { p: [0, 1, 2, 3, 0], k: [500, 900, 0, 1_000_000, -20],
    q: [0, 0, 6 * scale, 0, 0], r: [60_000, 0, 0, 1000, 0] };
  assert.deepEqual(rankProductQuantity(facts, [0, 1, 2, 4], null, null, 'k', scale).map(d => [d.p, d.value]), [[1, 900], [0, 480]]);
  assert.deepEqual(rankProductQuantity(facts, [0, 1, 2, 4], null, null, 'q', scale).map(d => [d.p, d.value]), [[2, 6]]);
});

test('use the period unit and leave an incompatible comparison unavailable', () => {
  const facts = { p: [8, 8, 9], k: [0, 200, 90], q: [10 * scale, 0, 0] };
  assert.deepEqual(rankProductQuantity(facts, [1, 2], [0], [1], 'k', scale)[0],
    { p: 8, value: 200, comparison: null, comparableCurrent: 200 });
  assert.deepEqual(rankProductQuantity(facts, [0], [1], [], 'q', scale)[0],
    { p: 8, value: 10, comparison: null, comparableCurrent: null });
});

test('keep signed and fractional net quantities and distinguish zero net comparison from missing', () => {
  const facts = { p: [1, 2, 2, 2], k: [0, 0, 0, 0], q: [1.5 * scale, -6 * scale, scale, -scale] };
  assert.deepEqual(rankProductQuantity(facts, [0, 1], [2, 3], [1], 'q', scale), [
    { p: 1, value: 1.5, comparison: null, comparableCurrent: null },
    { p: 2, value: -6, comparison: 0, comparableCurrent: -6 },
  ]);
  assert.deepEqual(rankProductQuantity(facts, [2, 3], null, null, 'q', scale), []);
});
