/**
 * Bounded LRU cache for rigged 3D cars + preloaded GLB tracking.
 *
 * - Keeps the N most recently viewed cars already rigged, merged, and GPU-ready
 *   so switching back between recent cars is instant (< 1 frame, zero re-rigging!).
 * - Evicts the oldest car beyond capacity and invokes `onEvict` to dispose geometries/materials
 *   and release cached GLTF buffers so VRAM never leaks across all 39 cars.
 */
export class LruCarCache<T> {
  private readonly maxEntries: number;
  private readonly map = new Map<string, T>();
  private readonly onEvict?: (key: string, entry: T) => void;

  constructor(maxEntries: number, onEvict?: (key: string, entry: T) => void) {
    this.maxEntries = Math.max(1, maxEntries);
    this.onEvict = onEvict;
  }

  get(key: string): T | undefined {
    const existing = this.map.get(key);
    if (existing === undefined) return undefined;
    // Refresh recency (move to MRU tail)
    this.map.delete(key);
    this.map.set(key, existing);
    return existing;
  }

  set(key: string, entry: T): void {
    if (this.map.has(key)) {
      const prev = this.map.get(key)!;
      this.map.delete(key);
      if (prev !== entry) {
        this.onEvict?.(key, prev);
      }
    }
    this.map.set(key, entry);

    while (this.map.size > this.maxEntries) {
      const oldest = this.map.entries().next().value as [string, T] | undefined;
      if (!oldest) break;
      const [evictKey, evictVal] = oldest;
      this.map.delete(evictKey);
      this.onEvict?.(evictKey, evictVal);
    }
  }

  has(key: string): boolean {
    return this.map.has(key);
  }

  get size(): number {
    return this.map.size;
  }

  clear(): void {
    for (const [k, v] of this.map.entries()) {
      this.onEvict?.(k, v);
    }
    this.map.clear();
  }
}

const preloadedUrls = new Set<string>();

/**
 * Deduplicated GLB preloader invoked on hover/focus or idle neighbor lookahead.
 * Limits background preloads so we never saturate browser bandwidth or VRAM.
 */
export function requestGlbPreload(
  url: string,
  preloadFn: (u: string) => void,
  clearFn?: (u: string) => void,
): void {
  if (!url || url.startsWith('blob:') || preloadedUrls.has(url)) return;
  // Strictly cap preloaded GLBs to at most 2 entries so huge 15-130MB models never bloat VRAM!
  while (preloadedUrls.size >= 2) {
    const first = preloadedUrls.values().next().value as string | undefined;
    if (!first) break;
    preloadedUrls.delete(first);
    try {
      clearFn?.(first);
    } catch {
      // Ignore cleanup errors
    }
  }
  preloadedUrls.add(url);
  try {
    preloadFn(url);
  } catch {
    // Ignore transient preload errors; primary useGLTF fetch will retry on click
  }
}

export function forgetPreloadedUrl(url: string): void {
  preloadedUrls.delete(url);
}
