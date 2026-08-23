// In-process fixed-window rate limiter keyed by caller (e.g. user id). Safe for
// a single instance; a horizontally scaled deployment should move this to a
// shared store (Redis) — the interface stays the same.
export type RateLimitResult =
  | { ok: true }
  | { ok: false; retryAfterSeconds: number };

type Bucket = { count: number; resetAt: number };

const buckets = new Map<string, Bucket>();
const PRUNE_INTERVAL_MS = 60_000;
let lastPruneAt = 0;

export function checkRateLimit(
  key: string,
  limit: number,
  windowMs: number
): RateLimitResult {
  const now = Date.now();

  if (now - lastPruneAt > PRUNE_INTERVAL_MS) {
    for (const [bucketKey, bucket] of buckets) {
      if (bucket.resetAt <= now) buckets.delete(bucketKey);
    }
    lastPruneAt = now;
  }

  const bucket = buckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return { ok: true };
  }

  if (bucket.count < limit) {
    bucket.count += 1;
    return { ok: true };
  }

  return { ok: false, retryAfterSeconds: Math.max(1, Math.ceil((bucket.resetAt - now) / 1000)) };
}
