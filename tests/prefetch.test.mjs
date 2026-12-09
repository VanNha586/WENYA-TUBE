import test from 'node:test';
import assert from 'node:assert/strict';
import { createPrefetchManager } from '../src/engine/prefetch-cache.js';

test('prefetch manager caches fast resolution, falls back on UNPLAYABLE, and deduplicates inflight', async () => {
  let fastCalls = 0;
  let fbCalls = 0;

  const pm = createPrefetchManager({
    async fastResolve(id) {
      fastCalls++;
      if (id === 'kids1234567') return { ok: false, needsFallback: true };
      return { ok: true, id, client: 'VISIONOS' };
    },
    async fallbackResolve(id) {
      fbCalls++;
      return { ok: true, id, client: 'TVHTML5' };
    },
  });

  const [a, b] = await Promise.all([pm.resolveStream('fast1234567'), pm.resolveStream('fast1234567')]);
  assert.equal(a.client, 'VISIONOS');
  assert.equal(b.client, 'VISIONOS');
  assert.equal(fastCalls, 1);

  const kids = await pm.resolveStream('kids1234567');
  assert.equal(kids.client, 'TVHTML5');
  assert.equal(fbCalls, 1);

  // Cached hit
  const kids2 = await pm.resolveStream('kids1234567');
  assert.equal(kids2.client, 'TVHTML5');
  assert.equal(fbCalls, 1);
});

test('hover prefetch debounces rapid focus changes', async () => {
  const resolved = [];
  const pm = createPrefetchManager({
    async fastResolve(id) {
      resolved.push(id);
      return { ok: true, id };
    },
  });

  pm.scheduleHoverPrefetch('vid00000001', 25);
  pm.scheduleHoverPrefetch('vid00000002', 25);
  await new Promise((r) => setTimeout(r, 50));
  assert.deepEqual(resolved, ['vid00000002']);
});
