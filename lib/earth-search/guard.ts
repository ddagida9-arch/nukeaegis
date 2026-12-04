// Usage protection for the external geocoder.
// All state is in memory for one server process. On multi-instance or serverless
// hosting each instance keeps its own counters; see README for a shared-store option.

type Entry<T> = { value: T; expires: number };

export class TtlCache<T> {
  private map = new Map<string, Entry<T>>();
  constructor(private max: number, private ttlMs: number) {}
  get(key: string): T | undefined {
    const e = this.map.get(key);
    if (!e) return undefined;
    if (e.expires < Date.now()) {
      this.map.delete(key);
      return undefined;
    }
    // refresh LRU order
    this.map.delete(key);
    this.map.set(key, e);
    return e.value;
  }
  set(key: string, value: T, ttlMs = this.ttlMs) {
    if (this.map.has(key)) this.map.delete(key);
    this.map.set(key, { value, expires: Date.now() + ttlMs });
    while (this.map.size > this.max) {
      const oldest = this.map.keys().next().value;
      if (oldest === undefined) break;
      this.map.delete(oldest);
    }
  }
  get size() {
    return this.map.size;
  }
}

/** Fixed-window limiter per client key (e.g. IP). */
export class WindowLimiter {
  private hits = new Map<string, { count: number; reset: number }>();
  constructor(private limit: number, private windowMs: number) {}
  check(key: string): { ok: true } | { ok: false; retryAfterSec: number } {
    const now = Date.now();
    const h = this.hits.get(key);
    if (!h || h.reset <= now) {
      this.hits.set(key, { count: 1, reset: now + this.windowMs });
      if (this.hits.size > 10000) this.sweep(now);
      return { ok: true };
    }
    if (h.count >= this.limit) return { ok: false, retryAfterSec: Math.ceil((h.reset - now) / 1000) };
    h.count++;
    return { ok: true };
  }
  private sweep(now: number) {
    for (const [k, v] of this.hits) if (v.reset <= now) this.hits.delete(k);
  }
}

/**
 * Serializes upstream calls so at most one request starts every `intervalMs`
 * (Nominatim usage policy: max 1 request per second). Rejects when the queue is full.
 */
export class UpstreamThrottle {
  private nextSlot = 0;
  private queued = 0;
  constructor(private intervalMs: number, private maxQueue: number) {}
  async run<T>(fn: () => Promise<T>): Promise<T> {
    if (this.queued >= this.maxQueue) throw new ThrottleFullError();
    this.queued++;
    const now = Date.now();
    const start = Math.max(now, this.nextSlot);
    this.nextSlot = start + this.intervalMs;
    try {
      if (start > now) await new Promise((r) => setTimeout(r, start - now));
      return await fn();
    } finally {
      this.queued--;
    }
  }
}
export class ThrottleFullError extends Error {}

/** Daily cap on upstream requests for this process (resets at UTC midnight). */
export class DailyBudget {
  private day = '';
  private used = 0;
  constructor(private limit: number) {}
  take(): boolean {
    const d = new Date().toISOString().slice(0, 10);
    if (d !== this.day) {
      this.day = d;
      this.used = 0;
    }
    if (this.used >= this.limit) return false;
    this.used++;
    return true;
  }
  get remaining() {
    return Math.max(0, this.limit - this.used);
  }
}
