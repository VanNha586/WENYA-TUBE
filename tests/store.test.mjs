import test from 'node:test';
import assert from 'node:assert/strict';
import { createStore, PL_LIMIT } from '../src/store.js';

function memStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
  };
}

test('store defaults to WENYA TUBE and manages history resume positions', () => {
  const store = createStore(memStorage());
  assert.equal(store.getSettings().appTitle, 'WENYA TUBE');

  const v = { id: 'abc12345678', title: 'Test Video', channel: 'Test Ch', duration: 300 };
  store.addHistory(v, 125, 300);
  assert.equal(store.getResumePosition('abc12345678'), 125);

  // Near the end resets resume position to 0
  store.addHistory(v, 295, 300);
  assert.equal(store.getResumePosition('abc12345678'), 0);
});

test('store manages up to 30 custom playlists + Yêu thích', () => {
  const store = createStore(memStorage());
  assert.equal(store.getPlaylists().length, 1);
  for (let i = 1; i <= 30; i++) {
    assert.equal(store.createPlaylist(`List ${i}`), i);
  }
  assert.equal(store.getPlaylists().length, PL_LIMIT);
  assert.equal(store.createPlaylist('Overflow'), -1);

  assert.equal(store.deletePlaylist(0), false); // cannot delete Yêu thích
  assert.equal(store.deletePlaylist(1), true);
  assert.equal(store.getPlaylists().length, PL_LIMIT - 1);
});

test('store manages feed cache and kids time/hours lock', () => {
  const store = createStore(memStorage());
  store.saveFeed('home_0', [{ id: '11111111111', title: 'V1' }]);
  const cached = store.loadFeed('home_0');
  assert.equal(cached.items.length, 1);
  assert.equal(cached.stale, false);

  store.updateKids({ enabled: true, fromH: 8, toH: 20, dailyMin: 10 });
  const night = new Date(2026, 11, 9, 22, 0, 0);
  assert.equal(store.getKidsLockReason(night), 'outside_hours');

  const noon = new Date(2026, 11, 9, 12, 0, 0);
  assert.equal(store.getKidsLockReason(noon), null);
});
