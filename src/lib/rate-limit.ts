/**
 * Best-effort login throttle: 5 failed attempts per key per 15 minutes.
 * In-memory, so each serverless instance keeps its own counter; Supabase Auth applies its
 * own server-side rate limits on top. Documented as a limitation in the README.
 */
const WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILURES = 5;
const failures = new Map<string, number[]>();

function recent(key: string, now: number) {
  const list = (failures.get(key) ?? []).filter((t) => now - t < WINDOW_MS);
  if (list.length) failures.set(key, list);
  else failures.delete(key);
  return list;
}

export function isLimited(key: string, now = Date.now()): boolean {
  return recent(key, now).length >= MAX_FAILURES;
}
export function recordFailure(key: string, now = Date.now()) {
  failures.set(key, [...recent(key, now), now]);
  if (failures.size > 5000) failures.clear(); // crude memory bound
}
export function clearFailures(key: string) {
  failures.delete(key);
}
