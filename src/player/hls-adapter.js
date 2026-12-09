// HLS.js Adapter with enableWorker: false for Tizen file:// compatibility
import Hls from 'hls.js';
import { rewriteProxyUrl } from '../engine/net.js';

export function createHlsAdapter(videoEl, choice, hooks = {}) {
  if (!Hls || !Hls.isSupported()) {
    throw Error('HLS MSE không được hỗ trợ trên thiết bị này.');
  }

  const hls = new Hls({
    enableWorker: false,
    lowLatencyMode: false,
    maxBufferLength: 30,
    maxMaxBufferLength: 60,
    xhrSetup(xhr, url) {
      const target = rewriteProxyUrl(url);
      if (target !== url) {
        xhr.open('GET', target, true);
      }
    },
  });

  let destroyed = false;
  let ready = false;
  const listeners = [];
  const listen = (name, fn) => {
    const wrapped = (...args) => { if (!destroyed) fn(...args); };
    listeners.push([name, wrapped]);
    videoEl.addEventListener(name, wrapped);
  };

  const applyLevel = () => {
    if (!choice.height || !hls.levels?.length) {
      hls.currentLevel = -1;
      return;
    }
    const idx = hls.levels.findIndex((lv) => lv.height === choice.height);
    hls.currentLevel = idx >= 0 ? idx : -1;
  };

  hls.on(Hls.Events.MANIFEST_PARSED, () => {
    if (destroyed) return;
    applyLevel();
  });

  hls.on(Hls.Events.ERROR, (_ev, data) => {
    if (destroyed || !data?.fatal) return;
    hooks.onError?.(Error(`Lỗi HLS (${data.type}: ${data.details})`));
  });

  listen('canplay', () => {
    hooks.onBuffered?.();
    if (ready) return;
    ready = true;
    const resume = Number(hooks.startPosition || 0);
    if (resume > 0 && Math.abs(videoEl.currentTime - resume) > 0.25) {
      videoEl.currentTime = resume;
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
  listen('error', () => hooks.onError?.(Error(`Lỗi phát video (code ${videoEl.error?.code || '?'})`)));

  hls.loadSource(rewriteProxyUrl(choice.url));
  hls.attachMedia(videoEl);

  return {
    selectFormat(nextChoice) {
      choice = nextChoice;
      applyLevel();
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      for (const [name, fn] of listeners) videoEl.removeEventListener(name, fn);
      try { hls.destroy(); } catch { /* ignore */ }
    },
  };
}
