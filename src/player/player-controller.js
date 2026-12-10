// Unified Player Controller: HLS.js, DASH.js, Direct MP4/Audio, and Samsung AVPlay fallback
import { buildAdaptiveChoices, parseHlsMaster, pickFormatForPreference } from './formats.js';
import { createHlsAdapter } from './hls-adapter.js';
import { createDashAdapter } from './dash-adapter.js';
import { createAvPlayAdapter, isAvPlayAvailable } from './avplay-adapter.js';
import { rewriteProxyUrl, timedFetch } from '../engine/net.js';

export const PLAYBACK_RATES = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];
export const ZOOM_LEVELS = [1, 1.25, 1.5, 2, 2.5, 3];

export function createPlayerController(videoEl, hooks = {}, deps = {}) {
  const fetchFn = deps.request || timedFetch;
  const hlsFactory = deps.createHls || createHlsAdapter;
  const dashFactory = deps.createDash || createDashAdapter;
  const avPlayFactory = deps.createAvPlay || createAvPlayAdapter;

  let activeAdapter = null;
  let nativeListeners = [];
  let formats = [];
  let currentChoice = null;
  let playbackRate = 1;
  let paused = false;
  let frameFill = false;
  let zoomIndex = 0;
  let panX = 0;
  let panY = 0;
  let audioOnly = false;
  let loadSeq = 0;

  function clearAdapter() {
    if (activeAdapter) {
      try { activeAdapter.destroy(); } catch { /* ignore */ }
      activeAdapter = null;
    }
    for (const [name, fn] of nativeListeners) {
      videoEl?.removeEventListener(name, fn);
    }
    nativeListeners = [];
    if (videoEl) {
      try {
        videoEl.pause();
        videoEl.removeAttribute('src');
        videoEl.load();
      } catch { /* ignore */ }
    }
  }

  function applyTransform() {
    if (!videoEl) return;
    videoEl.classList?.toggle('fill-cover', !!frameFill);
    const z = ZOOM_LEVELS[zoomIndex] || 1;
    if (z <= 1) {
      videoEl.style.transform = '';
    } else {
      const tx = -panX * ((z - 1) * 35);
      const ty = -panY * ((z - 1) * 35);
      videoEl.style.transform = `translate(${tx}%, ${ty}%) scale(${z})`;
    }
    hooks.onTransformChange?.({ frameFill, zoom: z, panX, panY });
  }

  function mountNative(choice, startPosition, wasPaused) {
    const url = rewriteProxyUrl(choice.url);
    let started = false;
    const listen = (name, fn) => {
      nativeListeners.push([name, fn]);
      videoEl.addEventListener(name, fn);
    };

    listen('canplay', () => {
      hooks.onBuffered?.();
      if (started) return;
      started = true;
      if (startPosition > 0 && Math.abs(videoEl.currentTime - startPosition) > 0.25) {
        videoEl.currentTime = startPosition;
      }
      videoEl.playbackRate = playbackRate;
      if (wasPaused) {
        videoEl.pause();
        hooks.onReady?.();
      } else {
        Promise.resolve(videoEl.play()).then(() => hooks.onReady?.(), (e) => hooks.onError?.(e));
      }
    });
    listen('waiting', () => hooks.onBuffering?.());
    listen('playing', () => hooks.onBuffered?.());
    listen('ended', () => hooks.onEnded?.());
    listen('error', () => {
      // Fallback to Samsung hardware AVPlay if native <video> fails
      if (isAvPlayAvailable() && !choice.audioOnly) {
        clearAdapter();
        activeAdapter = avPlayFactory(choice.url, {
          startPosition,
          paused: wasPaused,
          onReady: hooks.onReady,
          onBuffering: hooks.onBuffering,
          onBuffered: hooks.onBuffered,
          onEnded: hooks.onEnded,
          onError: hooks.onError,
        });
      } else {
        hooks.onError?.(Error(`Không phát được định dạng này (code ${videoEl.error?.code || '?'})`));
      }
    });

    videoEl.src = url;
    videoEl.load();
  }

  function openChoice(choice, startPosition = 0, wasPaused = false) {
    if (!choice) throw Error('Không tìm thấy định dạng phát.');
    clearAdapter();
    currentChoice = choice;
    audioOnly = !!choice.audioOnly;
    paused = wasPaused;
    hooks.onBuffering?.();
    hooks.onStateChange?.({ choice, audioOnly, paused });

    const adapterHooks = {
      startPosition,
      paused: wasPaused,
      onReady: () => {
        if (videoEl && !activeAdapter?.isHardware) videoEl.playbackRate = playbackRate;
        hooks.onReady?.();
      },
      onBuffering: hooks.onBuffering,
      onBuffered: hooks.onBuffered,
      onEnded: hooks.onEnded,
      onError: (err) => {
        // Auto-fallback to muxed MP4 if DASH/HLS fails
        const mp4 = formats.find((f) => f.protocol === 'mp4' && f.id !== choice.id);
        if (mp4 && choice.engine !== 'native') {
          openChoice(mp4, startPosition, paused);
          return;
        }
        hooks.onError?.(err);
      },
    };

    if (choice.engine === 'hls') {
      activeAdapter = hlsFactory(videoEl, choice, adapterHooks);
    } else if (choice.engine === 'dash') {
      activeAdapter = dashFactory(videoEl, choice, adapterHooks);
    } else {
      mountNative(choice, startPosition, wasPaused);
    }
  }

  return {
    async loadStream(streamInfo, { qualityPref = '1080', startPosition = 0 } = {}) {
      const seq = ++loadSeq;
      zoomIndex = 0;
      panX = 0;
      panY = 0;
      applyTransform();

      let hlsChoices = [];
      if (streamInfo.hlsManifestUrl) {
        try {
          const res = await fetchFn(streamInfo.hlsManifestUrl, {}, 8000);
          if (res.ok) hlsChoices = parseHlsMaster(await res.text(), streamInfo.hlsManifestUrl);
        } catch {
          hlsChoices = [{
            id: 'auto',
            label: 'Tự động · HLS',
            url: streamInfo.hlsManifestUrl,
            protocol: 'hls',
            engine: 'hls',
            height: 0,
            fps: 0,
            available: true,
          }];
        }
      }
      if (seq !== loadSeq) return null;

      const dashAndMp4 = buildAdaptiveChoices(
        streamInfo.adaptiveFormats,
        streamInfo.muxedFormats,
        streamInfo.duration,
        deps.isTypeSupported,
      );

      // Prefer DASH for VOD (up to 4K + exact resolution) and HLS for Live streams
      formats = streamInfo.live
        ? [...hlsChoices, ...dashAndMp4]
        : [...dashAndMp4, ...hlsChoices];

      if (!formats.length) {
        throw Error('Không có luồng phát tương thích với Tivi.');
      }

      const chosen = pickFormatForPreference(formats, qualityPref);
      openChoice(chosen, startPosition, false);
      return { formats, currentChoice: chosen };
    },

    getFormats: () => formats,
    getCurrentChoice: () => currentChoice,
    getPosition: () => (activeAdapter?.isHardware ? activeAdapter.getCurrentTime() : Number(videoEl?.currentTime || 0)),
    getDuration: () => (activeAdapter?.isHardware ? activeAdapter.getDuration() : Number(videoEl?.duration || 0)),
    isPaused: () => (activeAdapter?.isHardware ? paused : !!videoEl?.paused),
    isAudioOnly: () => audioOnly,
    getRate: () => playbackRate,
    getTransform: () => ({ frameFill, zoom: ZOOM_LEVELS[zoomIndex], zoomIndex, panX, panY }),

    togglePause() {
      if (activeAdapter?.isHardware) {
        paused = !paused;
        if (paused) activeAdapter.pause(); else activeAdapter.play();
      } else if (videoEl) {
        if (videoEl.paused) {
          paused = false;
          Promise.resolve(videoEl.play()).catch(() => {});
        } else {
          paused = true;
          videoEl.pause();
        }
      }
      return paused;
    },

    seekTo(sec) {
      const target = Math.max(0, sec);
      if (activeAdapter?.isHardware) activeAdapter.seekTo(target);
      else if (videoEl && Number.isFinite(videoEl.duration)) {
        videoEl.currentTime = Math.min(target, Math.max(0, videoEl.duration - 0.5));
      }
    },

    seekBy(deltaSec) {
      this.seekTo(this.getPosition() + deltaSec);
    },

    setRate(rate) {
      playbackRate = rate;
      if (activeAdapter?.isHardware) activeAdapter.setRate(rate);
      else if (videoEl) videoEl.playbackRate = rate;
    },

    selectFormat(choiceId) {
      const target = formats.find((f) => f.id === choiceId);
      if (!target || target.available === false) return false;
      const pos = this.getPosition();
      const wasPaused = this.isPaused();
      if (target.engine === 'hls' && currentChoice?.engine === 'hls' && activeAdapter?.selectFormat) {
        currentChoice = target;
        activeAdapter.selectFormat(target);
        hooks.onStateChange?.({ choice: target, audioOnly: false, paused: wasPaused });
        return true;
      }
      openChoice(target, pos, wasPaused);
      return true;
    },

    setFrameFill(on) {
      frameFill = !!on;
      applyTransform();
      return frameFill;
    },

    stepZoom(delta) {
      zoomIndex = Math.max(0, Math.min(ZOOM_LEVELS.length - 1, zoomIndex + delta));
      if (zoomIndex === 0) { panX = 0; panY = 0; }
      applyTransform();
      return ZOOM_LEVELS[zoomIndex];
    },

    panZoom(dx, dy) {
      if (zoomIndex === 0) return;
      panX = Math.max(-1, Math.min(1, panX + dx * 0.25));
      panY = Math.max(-1, Math.min(1, panY + dy * 0.25));
      applyTransform();
    },

    resetZoom() {
      zoomIndex = 0;
      panX = 0;
      panY = 0;
      applyTransform();
    },

    setAvDisplayRect(x, y, w, h) {
      activeAdapter?.setDisplayRect?.(x, y, w, h);
    },

    destroy() {
      loadSeq++;
      clearAdapter();
      formats = [];
      currentChoice = null;
    },
  };
}
