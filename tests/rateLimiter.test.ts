/**
 * Unit Tests — Rate Limiter
 * Tests bucket management and rate limiting logic
 */
import { describe, it, expect, beforeEach } from 'vitest';

// ─── Extracted pure functions ──────────────────────────────────────

type RateLimitScope = "global" | "per_user" | "per_tenant" | "per_provider" | "per_endpoint";

interface RateLimitBucket {
  count: number;
  windowStart: number;
  queue: Array<{ resolve: (value: boolean) => void; timestamp: number }>;
}

let buckets: Map<string, RateLimitBucket>;

function resetBuckets() {
  buckets = new Map();
}

function getBucketKey(scope: RateLimitScope, scopeId: string | null): string {
  return `${scope}:${scopeId || "default"}`;
}

function getBucket(key: string, windowSeconds: number): RateLimitBucket {
  const now = Date.now();
  let bucket = buckets.get(key);

  if (!bucket || (now - bucket.windowStart) >= windowSeconds * 1000) {
    bucket = { count: 0, windowStart: now, queue: [] };
    buckets.set(key, bucket);
  }

  return bucket;
}

function checkRateLimitSync(
  bucket: RateLimitBucket,
  maxRequests: number,
  windowSeconds: number
): { allowed: boolean; remaining: number; resetAt: Date } {
  const remaining = maxRequests - bucket.count;
  const resetAt = new Date(bucket.windowStart + windowSeconds * 1000);

  if (remaining <= 0) {
    return { allowed: false, remaining: 0, resetAt };
  }

  bucket.count += 1;
  return { allowed: true, remaining: remaining - 1, resetAt };
}

// ─── Tests ─────────────────────────────────────────────────────────

describe('getBucketKey', () => {
  it('should create key with scope and scopeId', () => {
    expect(getBucketKey('per_user', 'user123')).toBe('per_user:user123');
  });

  it('should use default when scopeId is null', () => {
    expect(getBucketKey('global', null)).toBe('global:default');
  });

  it('should create unique keys for different scopes', () => {
    const key1 = getBucketKey('per_user', 'user1');
    const key2 = getBucketKey('per_tenant', 'user1');
    expect(key1).not.toBe(key2);
  });
});

describe('getBucket', () => {
  beforeEach(() => {
    resetBuckets();
  });

  it('should create new bucket if none exists', () => {
    const bucket = getBucket('test:key', 60);
    expect(bucket.count).toBe(0);
    expect(bucket.queue).toHaveLength(0);
  });

  it('should return existing bucket within window', () => {
    const bucket1 = getBucket('test:key', 60);
    bucket1.count = 5;
    const bucket2 = getBucket('test:key', 60);
    expect(bucket2.count).toBe(5);
  });

  it('should reset bucket when window expires', async () => {
    // Create bucket with very short window
    const key = 'test:expire';
    const bucket1 = getBucket(key, 0.001); // 1ms window
    bucket1.count = 10;

    // Wait for window to expire
    await new Promise(resolve => setTimeout(resolve, 10));

    const bucket2 = getBucket(key, 0.001);
    expect(bucket2.count).toBe(0);
  });
});

describe('checkRateLimitSync', () => {
  beforeEach(() => {
    resetBuckets();
  });

  it('should allow requests under the limit', () => {
    const bucket = getBucket('test:limit', 60);
    const result = checkRateLimitSync(bucket, 10, 60);
    expect(result.allowed).toBe(true);
    expect(result.remaining).toBe(9);
  });

  it('should reject requests over the limit', () => {
    const bucket = getBucket('test:limit', 60);
    bucket.count = 10;
    const result = checkRateLimitSync(bucket, 10, 60);
    expect(result.allowed).toBe(false);
    expect(result.remaining).toBe(0);
  });

  it('should decrement remaining count correctly', () => {
    const bucket = getBucket('test:count', 60);
    
    const r1 = checkRateLimitSync(bucket, 3, 60);
    expect(r1.remaining).toBe(2);
    
    const r2 = checkRateLimitSync(bucket, 3, 60);
    expect(r2.remaining).toBe(1);
    
    const r3 = checkRateLimitSync(bucket, 3, 60);
    expect(r3.remaining).toBe(0);
    
    const r4 = checkRateLimitSync(bucket, 3, 60);
    expect(r4.allowed).toBe(false);
  });

  it('should set correct resetAt time', () => {
    const bucket = getBucket('test:reset', 60);
    const result = checkRateLimitSync(bucket, 10, 60);
    const expectedReset = new Date(bucket.windowStart + 60000);
    expect(result.resetAt.getTime()).toBe(expectedReset.getTime());
  });

  it('should handle maxRequests of 1', () => {
    const bucket = getBucket('test:one', 60);
    const r1 = checkRateLimitSync(bucket, 1, 60);
    expect(r1.allowed).toBe(true);
    expect(r1.remaining).toBe(0);

    const r2 = checkRateLimitSync(bucket, 1, 60);
    expect(r2.allowed).toBe(false);
  });
});

describe('Rate Limiter Integration', () => {
  beforeEach(() => {
    resetBuckets();
  });

  it('should handle multiple users independently', () => {
    const bucket1 = getBucket(getBucketKey('per_user', 'user1'), 60);
    const bucket2 = getBucket(getBucketKey('per_user', 'user2'), 60);

    // Fill user1's bucket
    for (let i = 0; i < 5; i++) {
      checkRateLimitSync(bucket1, 5, 60);
    }

    // User1 should be limited
    expect(checkRateLimitSync(bucket1, 5, 60).allowed).toBe(false);

    // User2 should still be allowed
    expect(checkRateLimitSync(bucket2, 5, 60).allowed).toBe(true);
  });

  it('should handle concurrent scope checks', () => {
    const globalBucket = getBucket(getBucketKey('global', null), 60);
    const userBucket = getBucket(getBucketKey('per_user', 'user1'), 60);

    // Global limit: 100, User limit: 10
    for (let i = 0; i < 10; i++) {
      checkRateLimitSync(userBucket, 10, 60);
      checkRateLimitSync(globalBucket, 100, 60);
    }

    // User should be limited even though global isn't
    expect(checkRateLimitSync(userBucket, 10, 60).allowed).toBe(false);
    expect(checkRateLimitSync(globalBucket, 100, 60).allowed).toBe(true);
  });
});
