import { describe, expect, it, vi } from 'vitest';
import { LruCarCache } from './carResourceCache';

describe('LruCarCache — Instant Car Revisit & Bounded VRAM Eviction', () => {
  it('refreshes recency on get() and evicts the least-recently-used car when exceeding capacity', () => {
    const evicted: string[] = [];
    const onEvict = vi.fn((key: string) => evicted.push(key));
    const cache = new LruCarCache<number>(3, onEvict);

    cache.set('e60-m5', 1);
    cache.set('rx7-fd', 2);
    cache.set('vw-t5', 3);
    expect(cache.size).toBe(3);

    // Touch e60-m5 so rx7-fd becomes LRU
    expect(cache.get('e60-m5')).toBe(1);

    // Insert 4th car -> rx7-fd must be evicted, e60-m5 must stay cached!
    cache.set('tofas-sahin', 4);
    expect(cache.size).toBe(3);
    expect(cache.has('rx7-fd')).toBe(false);
    expect(cache.has('e60-m5')).toBe(true);
    expect(cache.has('vw-t5')).toBe(true);
    expect(cache.has('tofas-sahin')).toBe(true);
    expect(evicted).toEqual(['rx7-fd']);

    cache.clear();
    expect(cache.size).toBe(0);
    expect(onEvict).toHaveBeenCalledTimes(4);
  });
});
