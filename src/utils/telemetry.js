// Only allow fixed measurement fields. Never collect screen contents or business values.
export const RELEASE = import.meta.env.VITE_VERCEL_GIT_COMMIT_SHA || import.meta.env.VITE_APP_RELEASE || 'local';
let sink = null, pending = [], snapshot = null;
export function measure(kind, fields = {}) {
  const detail = { kind, release: RELEASE };
  for (const key of ['name', 'status', 'snapshot', 'ledger', 'outcome', 'question', 'value', 'count', 'ms']) {
    const v = fields[key];
    if (typeof v === 'number' && Number.isFinite(v)) detail[key] = Math.max(0, Math.min(v, 1e12));
    else if (typeof v === 'string') detail[key] = v.slice(0, 100);
  }
  if (sink) sink(detail);
  else { pending.push(detail); pending = pending.slice(-60); }
}
export function listenMeasurements(listener) {
  sink = listener;
  pending.splice(0).forEach(listener);
  return () => { sink = null; };
}
export function rememberSnapshot(meta) { snapshot = { snapshot: meta?.snapshot, ledger: meta?.ledgerThrough }; }
export function snapshotMeasurement() { if (snapshot) measure('snapshot', snapshot); }
