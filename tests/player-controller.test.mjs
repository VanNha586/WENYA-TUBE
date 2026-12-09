import test from 'node:test';
import assert from 'node:assert/strict';

globalThis.self ??= globalThis;
globalThis.window ??= Object.assign(globalThis, {
  getComputedStyle: () => ({}),
  addEventListener() {},
  removeEventListener() {},
});
globalThis.document ??= { addEventListener() {}, removeEventListener() {}, querySelectorAll: () => [] };
const { createPlayerController } = await import('../src/player/player-controller.js');

function fakeVideoEl() {
  const listeners = new Map();
  return {
    currentTime: 0,
    duration: 200,
    paused: false,
    playbackRate: 1,
    style: {},
    classList: {
      set: new Set(),
      toggle(name, on) { if (on) this.set.add(name); else this.set.delete(name); },
    },
    addEventListener(n, fn) { listeners.set(n, fn); },
    removeEventListener(n) { listeners.delete(n); },
    play() { this.paused = false; return Promise.resolve(); },
    pause() { this.paused = true; },
    load() {},
    removeAttribute() {},
  };
}

test('player controller loads stream, preserves position on quality switch, and manages zoom/frameFill', async () => {
  const videoEl = fakeVideoEl();
  const opened = [];

  const ctrl = createPlayerController(videoEl, {}, {
    isTypeSupported: () => true,
    createDash: (_el, choice, hooks) => {
      opened.push({ id: choice.id, start: hooks.startPosition, paused: hooks.paused });
      return { destroy() {} };
    },
  });

  const streamInfo = {
    live: false,
    duration: 200,
    adaptiveFormats: [
      {
        itag: 137, url: 'https://v.googlevideo.com/1080', mimeType: 'video/mp4; codecs="avc1.640028"',
        bitrate: 3000000, width: 1920, height: 1080, fps: 30, initRange: { start: 0, end: 100 }, indexRange: { start: 101, end: 200 },
      },
      {
        itag: 136, url: 'https://v.googlevideo.com/720', mimeType: 'video/mp4; codecs="avc1.4d401f"',
        bitrate: 1500000, width: 1280, height: 720, fps: 30, initRange: { start: 0, end: 100 }, indexRange: { start: 101, end: 200 },
      },
      {
        itag: 140, url: 'https://v.googlevideo.com/audio', mimeType: 'audio/mp4; codecs="mp4a.40.2"',
        bitrate: 128000, initRange: { start: 0, end: 50 }, indexRange: { start: 51, end: 100 },
      },
    ],
    muxedFormats: [],
  };

  const res = await ctrl.loadStream(streamInfo, { qualityPref: '1080', startPosition: 15 });
  assert.equal(res.currentChoice.height, 1080);
  assert.equal(opened[0].start, 15);

  videoEl.currentTime = 42.5;
  videoEl.paused = true;
  const ok = ctrl.selectFormat('dash-136-140');
  assert.equal(ok, true);
  assert.equal(opened[1].id, 'dash-136-140');
  assert.equal(opened[1].start, 42.5);
  assert.equal(opened[1].paused, true);

  ctrl.setFrameFill(true);
  assert.equal(videoEl.classList.set.has('fill-cover'), true);
  assert.equal(ctrl.stepZoom(1), 1.25);
  ctrl.panZoom(1, -1);
  assert.ok(videoEl.style.transform.includes('scale(1.25)'));
  ctrl.resetZoom();
  assert.equal(videoEl.style.transform, '');
});
