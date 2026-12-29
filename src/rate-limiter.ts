interface Bucket {
  count: number;
  resetAt: number;
}

export class RateLimiter {
  private readonly buckets = new Map<string, Bucket>();

  constructor(private readonly now: () => number = Date.now) {}

  consume(key: string, limit: number, windowMs: number) {
    const currentTime = this.now();
    const current = this.buckets.get(key);
    if (!current || current.resetAt <= currentTime) {
      this.buckets.set(key, {
        count: 1,
        resetAt: currentTime + windowMs,
      });
      return { allowed: true, retryAfter: 0 };
    }
    current.count += 1;
    return {
      allowed: current.count <= limit,
      retryAfter: Math.max(1, Math.ceil((current.resetAt - currentTime) / 1_000)),
    };
  }

  cleanup() {
    const currentTime = this.now();
    for (const [key, bucket] of this.buckets) {
      if (bucket.resetAt <= currentTime) this.buckets.delete(key);
    }
  }
}
