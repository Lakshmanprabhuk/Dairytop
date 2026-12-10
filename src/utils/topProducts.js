// Use the selected rows' actual units, not an all-time unit assigned to the product.
function sumProductQuantities(facts, indices, unit) {
  const result = new Map();
  for (const i of indices || []) {
    const amount = facts[unit][i];
    if (!Number.isFinite(amount) || amount === 0) continue;
    const product = facts.p[i];
    result.set(product, (result.get(product) ?? 0) + amount);
  }
  return result;
}

export function rankProductQuantity(facts, current, comparison, comparableCurrent, unit, pieceScale) {
  const b = sumProductQuantities(facts, comparison, unit);
  const s = sumProductQuantities(facts, comparableCurrent, unit);
  const scale = unit === 'k' ? 1 : pieceScale;
  return [...sumProductQuantities(facts, current, unit)]
    .filter(([, quantity]) => quantity !== 0)
    .sort(([p, a], [q, z]) => z - a || p - q)
    .map(([p, quantity]) => ({
      p,
      value: quantity / scale,
      comparison: b.has(p) ? b.get(p) / scale : null,
      comparableCurrent: s.has(p) ? s.get(p) / scale : null,
    }));
}
