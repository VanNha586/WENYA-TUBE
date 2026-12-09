// DASH MSE Adapter for 1080p60 / 1440p / 4K UHD playback
import dashjs from 'dashjs';
import { generateDashMpd } from './formats.js';

export function createDashAdapter(videoEl, choice, hooks = {}) {
  const mpd = generateDashMpd(choice);
  const blobUrl = URL.createObjectURL(new Blob([mpd], { type: 'application/dash+xml' }));
  const player = dashjs.MediaPlayer().create();

  let destroyed = false;
  let started = false;
  const listeners = [];
  const listen = (name, fn) => {
    const wrapped = (...args) => { if (!destroyed) fn(...args); };
    listeners.push([name, wrapped]);
    videoEl.addEventListener(name, wrapped);
  };

  const timer = setTimeout(() => {
    if (!destroyed && !started) hooks.onError?.(Error('Quá thời gian khởi tạo DASH.'));
  }, 25000);

  listen('canplay', () => {
    hooks.onBuffered?.();
    if (started) return;
    started = true;
    clearTimeout(timer);
    const target = Number(hooks.startPosition || 0);
    if (target > 0 && Math.abs(videoEl.currentTime - target) > 0.25) {
      videoEl.currentTime = target;
    }
    if (hooks.paused) {
      videoEl.pause();
      hooks.onReady?.();
    } else {
      Promise.resolve(videoEl.play()).then(() => hooks.onReady?.(), (err) => hooks.onError?.(err));
    }
  });

  listen('waiting', () => hooks.onBuffering?.());
  listen('playing', () => hooks.onBuffered?.());
  listen('ended', () => hooks.onEnded?.());
  listen('error', () => hooks.onError?.(Error(`Lỗi phát DASH (code ${videoEl.error?.code || '?'})`)));

  player.on(dashjs.MediaPlayer.events.ERROR, (ev) => {
    if (destroyed) return;
    clearTimeout(timer);
    const code = ev?.error?.code ?? '?';
    hooks.onError?.(Error(`Lỗi DASH (mã ${code})`));
  });

  player.updateSettings({
    debug: { logLevel: 0 },
    streaming: {
      abr: { autoSwitchBitrate: { video: false, audio: false } },
      buffer: { stableBufferTime: 12, bufferTimeAtTopQuality: 15, bufferTimeAtTopQualityLongForm: 15 },
      text: { defaultEnabled: false },
    },
  });

  player.initialize(videoEl, blobUrl, false, Number(hooks.startPosition || 0));

  return {
    destroy() {
      if (destroyed) return;
      destroyed = true;
      clearTimeout(timer);
      for (const [name, fn] of listeners) videoEl.removeEventListener(name, fn);
      try { player.reset(); } finally { URL.revokeObjectURL(blobUrl); }
    },
  };
}
