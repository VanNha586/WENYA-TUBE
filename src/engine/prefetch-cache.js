// 24-Slot LRU Stream Cache + 350ms Debounced Hover Prefetch
import { fastResolvePlayer } from './innertube-fast.js';
import { tvFallbackResolve } from './tv-fallback.js';

const MAX_CACHE = 24;
const CACHE_TTL_MS = 4 * 3600 * 1000;

export function createPrefetchManager({
  fastResolve = fastResolvePlayer,
  fallbackResolve = tvFallbackResolve,
  nowFn = () => Date.now(),
} = {}) {
  const cache = new Map(); // videoId -> { data, at }
  const inflight = new Map(); // videoId -> Promise
  let hoverTimer = null;

  function getCached(videoId) {
    const entry = cache.get(videoId);
    if (!entry) return null;
    if (nowFn() - entry.at > CACHE_TTL_MS) {
      cache.delete(videoId);
      return null;
    }
    // Refresh LRU order
    cache.delete(videoId);
    cache.set(videoId, entry);
    return entry.data;
  }

  function setCached(videoId, data) {
    if (cache.has(videoId)) cache.delete(videoId);
    else if (cache.size >= MAX_CACHE) {
      const oldestKey = cache.keys().next().value;
      if (oldestKey) cache.delete(oldestKey);
    }
    cache.set(videoId, { data, at: nowFn() });
  }

  async function resolveStream(videoId) {
    const cached = getCached(videoId);
    if (cached) return cached;
    if (inflight.has(videoId)) return inflight.get(videoId);

    const task = (async () => {
      const fast = await fastResolve(videoId);
      if (fast?.ok) {
        setCached(videoId, fast);
        return fast;
      }
      const fb = await fallbackResolve(videoId);
      setCached(videoId, fb);
      return fb;
    })().finally(() => {
      inflight.delete(videoId);
    });

    inflight.set(videoId, task);
    return task;
  }

  function scheduleHoverPrefetch(videoId, delayMs = 350) {
    if (hoverTimer) {
      clearTimeout(hoverTimer);
      hoverTimer = null;
    }
    if (!videoId || getCached(videoId) || inflight.has(videoId)) return;
    hoverTimer = setTimeout(() => {
      hoverTimer = null;
      resolveStream(videoId).catch(() => { /* silent background prefetch */ });
    }, delayMs);
  }

  function cancelHoverPrefetch() {
    if (hoverTimer) {
      clearTimeout(hoverTimer);
      hoverTimer = null;
    }
  }

  return {
    getCached,
    resolveStream,
    scheduleHoverPrefetch,
    cancelHoverPrefetch,
    cacheSize: () => cache.size,
  };
}
