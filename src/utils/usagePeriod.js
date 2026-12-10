const DAY_MS = 86_400_000;
const IST_OFFSET_MS = 19_800_000;

export const usageCalendarDate = now => new Date(now.getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);

// All Usage calendar dates use IST, matching the existing Today preset.
export function usagePeriodBounds(range, selectedDate, now = new Date(), paddingMs = 0) {
  if (range === 'date') {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(selectedDate ?? '')) return null;
    const midnight = Date.parse(selectedDate + 'T00:00:00Z');
    if (!Number.isFinite(midnight) || new Date(midnight).toISOString().slice(0, 10) !== selectedDate) return null;
    const start = midnight - IST_OFFSET_MS;
    if (start > now.getTime()) return null;
    // Last millisecond of the selected IST date; never send tomorrow's midnight.
    return { from: new Date(start), to: new Date(Math.min(start + DAY_MS - 1, now.getTime())) };
  }
  const current = now.getTime();
  const start = range === 'today'
    ? Math.floor((current + IST_OFFSET_MS) / DAY_MS) * DAY_MS - IST_OFFSET_MS
    : current - (Number(range) || 30) * DAY_MS;
  return { from: new Date(start), to: new Date(current + paddingMs) };
}
