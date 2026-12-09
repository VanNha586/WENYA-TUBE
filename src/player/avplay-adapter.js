// Samsung Native Hardware AVPlay Fallback Adapter (window.webapis.avplay)

export function isAvPlayAvailable() {
  return typeof globalThis.webapis?.avplay?.open === 'function';
}

export function createAvPlayAdapter(url, hooks = {}) {
  const avplay = globalThis.webapis?.avplay;
  if (!avplay) throw Error('AVPlay không khả dụng.');

  if (typeof document !== 'undefined' && !document.getElementById('av-player')) {
    const stage = document.getElementById('player-stage');
    if (stage) {
      const obj = document.createElement('object');
      obj.id = 'av-player';
      obj.type = 'application/avplayer';
      stage.prepend(obj);
    }
  }

  let destroyed = false;
  let currentMs = 0;
  let durationMs = 0;

  try {
    avplay.open(url);
    avplay.setDisplayRect(0, 0, 1920, 1080);
    avplay.setListener({
      onbufferingstart: () => { if (!destroyed) hooks.onBuffering?.(); },
      onbufferingcomplete: () => { if (!destroyed) hooks.onBuffered?.(); },
      oncurrentplaytime: (ms) => { currentMs = ms; },
      onstreamcompleted: () => { if (!destroyed) hooks.onEnded?.(); },
      onerror: (err) => { if (!destroyed) hooks.onError?.(Error(`AVPlay lỗi: ${err}`)); },
    });

    avplay.prepareAsync(() => {
      if (destroyed) return;
      durationMs = avplay.getDuration() || 0;
      const startMs = Math.round((hooks.startPosition || 0) * 1000);
      if (startMs > 0) avplay.seekTo(startMs);
      if (!hooks.paused) avplay.play();
      hooks.onReady?.();
    }, (err) => {
      if (!destroyed) hooks.onError?.(Error(`AVPlay prepare lỗi: ${err}`));
    });
  } catch (err) {
    hooks.onError?.(err);
  }

  return {
    isHardware: true,
    getCurrentTime: () => currentMs / 1000,
    getDuration: () => durationMs / 1000,
    play: () => { try { avplay.play(); } catch { /* ignore */ } },
    pause: () => { try { avplay.pause(); } catch { /* ignore */ } },
    seekTo: (sec) => { try { avplay.seekTo(Math.max(0, Math.round(sec * 1000))); } catch { /* ignore */ } },
    setRate: (r) => { try { avplay.setSpeed(r); } catch { /* ignore */ } },
    setDisplayRect: (x, y, w, h) => { try { avplay.setDisplayRect(x, y, w, h); } catch { /* ignore */ } },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      try { avplay.stop(); avplay.close(); } catch { /* ignore */ }
    },
  };
}
