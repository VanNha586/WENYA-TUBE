// Wenya-Tube Main Application Controller (1920x1080 Samsung Tizen TV)
import { createStore, THEME_NAMES } from './store.js';
import { attachRemoteController } from './ui/remote.js';
import { createVoiceSearchController } from './ui/voice-search.js';
import { telexCompose } from './ui/telex.js';
import { escapeHtml, formatDuration, thumbUrl } from './ui/formatters.js';
import { moveGridIndex, filterVideosForKids, isKidsQueryBlocked } from './ui/nav-state.js';
import { renderHomeScreen } from './ui/screens/home.js';
import { renderSearchScreen, KB_ROWS } from './ui/screens/search.js';
import { renderWatchScreen, WATCH_ACTIONS } from './ui/screens/watch.js';
import { renderChannelScreen, renderLibraryScreen, LIB_TABS } from './ui/screens/channel-library.js';
import { renderSettingsScreen, getSettingsRows, renderKidsScreen, getKidsRows } from './ui/screens/settings-kids.js';
import {
  warmupVisitorData,
  searchVideos,
  browseChannel,
  browsePlaylist,
  fetchRelated,
  fetchSuggestions,
} from './engine/innertube-fast.js';
import { createPrefetchManager } from './engine/prefetch-cache.js';
import { loadSubtitles, getCueAt } from './engine/subtitles.js';
import { fetchSponsorSegments, findActiveSponsorSegment } from './engine/sponsorblock.js';
import { checkForUpdate, downloadAndInstallUpdate, rollbackToBuiltIn, isRunningOta } from './engine/ota.js';
import { createPlayerController, PLAYBACK_RATES } from './player/player-controller.js';

const NAV_TABS = [
  { id: 'SC_HOME', label: 'Trang chủ' },
  { id: 'SC_SEARCH', label: 'Tìm kiếm' },
  { id: 'SC_CHANNEL', label: 'Kênh' },
  { id: 'SC_LIBRARY', label: 'Thư viện' },
  { id: 'SC_SETTINGS', label: 'Cài đặt' },
];

const OSD_BUTTONS = [
  { id: 'playpause', label: 'Phát / Dừng' },
  { id: 'quality', label: 'Chất lượng' },
  { id: 'subtitle', label: 'Phụ đề' },
  { id: 'speed', label: 'Tốc độ' },
  { id: 'frame', label: 'Khung hình' },
  { id: 'zoom', label: 'Zoom' },
  { id: 'stats', label: 'Thông số' },
  { id: 'back', label: 'Thu nhỏ' },
];

const store = createStore();
const prefetch = createPrefetchManager();

const voiceCtrl = createVoiceSearchController({
  onStart() {
    state.voiceListening = true;
    state.voiceInterim = '';
    render();
  },
  onInterim(text) {
    state.voiceInterim = text;
    render();
  },
  onResult(transcript) {
    state.voiceListening = false;
    state.voiceInterim = '';
    state.searchRaw = '';
    runSearch(transcript);
  },
  onError(msg, errCode) {
    state.voiceListening = false;
    state.voiceInterim = '';
    if (!errCode || errCode === 'not-allowed' || errCode === 'service-not-allowed' || errCode === 'audio-capture') {
      state.nativeInputActive = true;
      state.nativeInputValue = telexCompose(state.searchRaw, store.getSettings().telex);
      showToast('Micro trình duyệt bị chặn · Dùng bàn phím TV (có Mic) hoặc gõ trực tiếp', 3500);
      render();
      requestAnimationFrame(() => document.getElementById('native-search-input')?.focus());
      return;
    }
    showToast(msg, 3000);
    render();
  },
  onEnd() {
    if (state.voiceListening) {
      state.voiceListening = false;
      state.voiceInterim = '';
      render();
    }
  },
});

function triggerVoiceSearch() {
  if (state.screen !== 'SC_SEARCH') {
    switchMainTab(1);
  }
  voiceCtrl.toggle();
}

const els = {
  body: document.body,
  brandTitle: document.getElementById('brand-title'),
  kidsPill: document.getElementById('kids-pill'),
  netStatus: document.getElementById('net-status'),
  wallClock: document.getElementById('wall-clock'),
  viewport: document.getElementById('screen-viewport'),
  miniPlayer: document.getElementById('mini-player'),
  bottomNav: document.getElementById('bottom-nav'),
  keyHints: document.getElementById('key-hints'),
  playerLayer: document.getElementById('player-layer'),
  video: document.getElementById('html-player'),
  audioCover: document.getElementById('audio-only-cover'),
  audioTitle: document.getElementById('audio-only-title'),
  audioChannel: document.getElementById('audio-only-channel'),
  subOverlay: document.getElementById('subtitle-overlay'),
  zoomMinimap: document.getElementById('zoom-minimap'),
  zoomViewport: document.getElementById('zoom-viewport'),
  zoomLabel: document.getElementById('zoom-label'),
  statsOverlay: document.getElementById('stats-overlay'),
  spinner: document.getElementById('player-spinner'),
  spinnerText: document.getElementById('player-spinner-text'),
  osd: document.getElementById('fullscreen-osd'),
  osdTitle: document.getElementById('osd-title'),
  osdMeta: document.getElementById('osd-meta'),
  osdBadges: document.getElementById('osd-badges'),
  osdBuf: document.getElementById('osd-progress-buffer'),
  osdFill: document.getElementById('osd-progress-fill'),
  osdSponsor: document.getElementById('osd-sponsor-markers'),
  osdTimeCur: document.getElementById('osd-time-cur'),
  osdTimeDur: document.getElementById('osd-time-dur'),
  osdNote: document.getElementById('osd-status-note'),
  osdControls: document.getElementById('osd-controls'),
  seekPreview: document.getElementById('seek-preview'),
  seekPreviewImg: document.getElementById('seek-preview-img'),
  seekPreviewTime: document.getElementById('seek-preview-time'),
  modalLayer: document.getElementById('modal-layer'),
  toast: document.getElementById('toast'),
};

const state = {
  screen: 'SC_HOME',
  backScreen: 'SC_HOME',
  focusZone: 'GRID', // 'CHIPS' | 'STRIP' | 'GRID' | 'MINI' | 'NAV' | 'KB' | 'SUGGEST' | 'RECENT' | 'SEARCH_BAR' | 'CH_BAR'
  navIdx: 0,
  miniBtnIdx: 0,
  homeChipIdx: 0,
  stripIdx: 0,
  gridIdx: 0,
  homeItems: [],
  homeContinuation: '',
  homeLoading: false,
  homeError: '',

  // Search
  searchRaw: '',
  searchInputText: '',
  searchInputBtn: 0,
  pendingFocusSearchInput: false,
  searchQuery: '',
  searchShowResults: false,
  searchResults: [],
  searchContinuation: '',
  searchSuggests: [],
  searchLoading: false,
  searchError: '',
  searchFilterSp: '',
  kbRow: 1,
  kbCol: 0,
  suggestIdx: 0,
  recentIdx: 0,
  searchBarIdx: 0,
  voiceListening: false,
  voiceInterim: '',
  nativeInputActive: false,
  nativeInputValue: '',

  // Channel
  channelInfo: null,
  channelTab: 'videos',
  channelMode: 'channel', // 'channel' | 'playlist_items'
  channelPlaylistTitle: '',
  channelItems: [],
  channelContinuation: '',
  channelLoading: false,
  chBarIdx: 0,

  // Library
  libTab: 'history',
  libTabIdx: 0,
  libPlaylistIdx: null,

  // Watch (Phương án B) & Fullscreen
  watchVideo: null,
  watchStream: null,
  watchClient: '',
  watchZone: 'SLOT', // 'SLOT' | 'FOLLOW' | 'ACTIONS' | 'NEXT'
  watchActionIdx: 0,
  upNext: [],
  upNextIdx: 0,
  upNextFirst: 0,

  // Fullscreen OSD & Zoom
  osdVisible: false,
  osdZone: 'SEEK', // 'SEEK' | 'CONTROLS'
  osdBtnIdx: 0,
  zoomMode: false,
  statsVisible: false,
  subCues: [],
  subLabel: '',
  sponsorSegments: [],
  sponsorSkipped: new Set(),

  // Modal
  modal: null,
};

let toastTimer = null;
let osdTimer = null;
let suggestTimer = null;
let seekPreviewTimer = null;

function showToast(msg, ms = 2400) {
  els.toast.textContent = msg;
  els.toast.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => els.toast.classList.add('hidden'), ms);
}

function applyThemeAndHeader() {
  const s = store.getSettings();
  els.body.setAttribute('data-theme', String(s.theme || 0));
  const title = (s.appTitle || 'Wenya Tube').trim();
  if (title === 'Wenya Tube') {
    els.brandTitle.innerHTML = 'Wenya <span class="brand-accent">Tube</span>';
  } else {
    els.brandTitle.textContent = title;
  }
  els.kidsPill.classList.toggle('hidden', !store.getKids().enabled);
  els.netStatus.classList.toggle('hidden', !!s.hideNet);
  els.wallClock.classList.toggle('hidden', !!s.hideClock);
  els.subOverlay.className = `subtitle-overlay sz-${s.subSize || 'medium'}`;
}

function updateClock() {
  const now = new Date();
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  els.wallClock.textContent = `${hh}:${mm}`;
  els.netStatus.textContent = navigator.onLine ? 'Wi-Fi' : 'Mất mạng';
}

const playerCtrl = createPlayerController(els.video, {
  onBuffering() {
    els.spinner.classList.remove('hidden');
    els.spinnerText.textContent = 'Đang đệm luồng phát...';
  },
  onBuffered() {
    els.spinner.classList.add('hidden');
  },
  onReady() {
    els.spinner.classList.add('hidden');
    updateOsd();
    if (state.screen === 'SC_WATCH') render();
    else if (hasMiniPlayer()) renderMiniPlayer();
  },
  onStateChange({ choice, audioOnly }) {
    els.audioCover.classList.toggle('hidden', !audioOnly);
    if (audioOnly && state.watchVideo) {
      updateAudioOnlyCover(state.watchVideo);
    }
    if (choice?.label && state.screen === 'SC_WATCH') render();
  },
  onTransformChange({ frameFill, zoom, panX, panY }) {
    els.zoomMinimap.classList.toggle('hidden', zoom <= 1 || state.screen !== 'SC_FULL');
    if (zoom > 1) {
      const wPct = 100 / zoom;
      const hPct = 100 / zoom;
      const lPct = ((panX + 1) / 2) * (100 - wPct);
      const tPct = ((panY + 1) / 2) * (100 - hPct);
      els.zoomViewport.style.width = `${wPct}%`;
      els.zoomViewport.style.height = `${hPct}%`;
      els.zoomViewport.style.left = `${lPct}%`;
      els.zoomViewport.style.top = `${tPct}%`;
      els.zoomLabel.textContent = `×${zoom}${frameFill ? ' · Lấp đầy' : ''}`;
    }
  },
  onEnded() {
    if (store.getSettings().autoplay && state.upNext.length) {
      playVideo(state.upNext[0], { queue: state.upNext.slice(1) });
    }
  },
  onError(err) {
    els.spinner.classList.add('hidden');
    showToast(err?.message || 'Lỗi phát video', 3500);
  },
});

function hasMiniPlayer() {
  return Boolean(state.watchVideo && state.screen !== 'SC_WATCH' && state.screen !== 'SC_FULL');
}

function focusBottomFromContent() {
  if (hasMiniPlayer()) {
    state.focusZone = 'MINI';
    state.miniBtnIdx = 0;
  } else {
    state.focusZone = 'NAV';
  }
}

function reopenWatchFromMini() {
  if (!state.watchVideo) return;
  state.screen = 'SC_WATCH';
  state.watchZone = 'SLOT';
  render();
}

function closeMiniPlayer() {
  playerCtrl.destroy();
  state.watchVideo = null;
  state.watchStream = null;
  if (state.focusZone === 'MINI') state.focusZone = 'GRID';
  render();
}

function updateAudioOnlyCover(video) {
  if (!els.audioCover || !video?.id) return;
  let bg = document.getElementById('audio-only-bg');
  let thumb = document.getElementById('audio-only-thumb');
  if (!bg || !thumb) {
    els.audioCover.innerHTML = `
      <img id="audio-only-bg" class="audio-only-bg" alt="">
      <div class="audio-only-scrim"></div>
      <div class="audio-only-content">
        <div class="audio-art-wrap">
          <img id="audio-only-thumb" class="audio-only-thumb" alt="">
          <div class="audio-disc"></div>
        </div>
        <h2 id="audio-only-title"></h2>
        <p id="audio-only-channel"></p>
        <span class="audio-only-note">Chế độ chỉ nghe nhạc · Đổi chất lượng để hiện hình</span>
      </div>`;
    bg = document.getElementById('audio-only-bg');
    thumb = document.getElementById('audio-only-thumb');
    els.audioTitle = document.getElementById('audio-only-title');
    els.audioChannel = document.getElementById('audio-only-channel');
  }
  const hi = `https://i.ytimg.com/vi/${video.id}/maxresdefault.jpg`;
  const fallback = thumbUrl(video.id);
  for (const img of [bg, thumb]) {
    if (!img) continue;
    img.onerror = () => {
      if (img.src !== fallback) img.src = fallback;
    };
    img.src = hi;
  }
  if (els.audioTitle) els.audioTitle.textContent = video.title || '';
  if (els.audioChannel) els.audioChannel.textContent = video.channel || '';
}

function positionPlayerLayer() {
  if (state.screen === 'SC_FULL') {
    els.playerLayer.classList.remove('hidden', 'mini');
    els.playerLayer.classList.add('fullscreen');
    playerCtrl.setAvDisplayRect(0, 0, 1920, 1080);
    return;
  }
  if (state.screen === 'SC_WATCH' && state.watchVideo) {
    const slot = document.getElementById('watch-player-slot');
    if (slot) {
      const rect = slot.getBoundingClientRect();
      els.playerLayer.classList.remove('hidden', 'fullscreen', 'mini');
      els.playerLayer.style.left = `${Math.round(rect.left)}px`;
      els.playerLayer.style.top = `${Math.round(rect.top)}px`;
      els.playerLayer.style.width = `${Math.round(rect.width)}px`;
      els.playerLayer.style.height = `${Math.round(rect.height)}px`;
      playerCtrl.setAvDisplayRect(Math.round(rect.left), Math.round(rect.top), Math.round(rect.width), Math.round(rect.height));
      return;
    }
  }
  if (hasMiniPlayer()) {
    const slot = document.getElementById('mini-player-slot');
    if (slot) {
      const rect = slot.getBoundingClientRect();
      els.playerLayer.classList.remove('hidden', 'fullscreen');
      els.playerLayer.classList.add('mini');
      els.playerLayer.style.left = `${Math.round(rect.left)}px`;
      els.playerLayer.style.top = `${Math.round(rect.top)}px`;
      els.playerLayer.style.width = `${Math.round(rect.width)}px`;
      els.playerLayer.style.height = `${Math.round(rect.height)}px`;
      playerCtrl.setAvDisplayRect(Math.round(rect.left), Math.round(rect.top), Math.round(rect.width), Math.round(rect.height));
      return;
    }
  }
  els.playerLayer.classList.add('hidden');
  els.playerLayer.classList.remove('fullscreen', 'mini');
}

function ensureMiniPlayerEl() {
  if (els.miniPlayer) return els.miniPlayer;
  const existing = document.getElementById('mini-player');
  if (existing) {
    els.miniPlayer = existing;
    return existing;
  }
  const app = document.getElementById('app');
  if (!app) return null;
  const el = document.createElement('div');
  el.id = 'mini-player';
  el.className = 'mini-player hidden';
  el.setAttribute('aria-label', 'Trình phát thu nhỏ');
  const bottomBar = document.getElementById('bottom-bar');
  if (bottomBar && bottomBar.parentNode === app) app.insertBefore(el, bottomBar);
  else app.appendChild(el);
  els.miniPlayer = el;
  return el;
}

function renderMiniPlayer() {
  const miniEl = ensureMiniPlayerEl();
  if (!miniEl) return;
  if (!hasMiniPlayer()) {
    miniEl.classList.add('hidden');
    miniEl.innerHTML = '';
    return;
  }
  const v = state.watchVideo;
  const pos = playerCtrl.getPosition();
  const dur = playerCtrl.getDuration() || state.watchStream?.duration || v.duration || 0;
  const pct = dur > 0 ? Math.min(100, (pos / dur) * 100) : 0;
  const paused = playerCtrl.isPaused();
  const isMiniFocus = state.focusZone === 'MINI';

  miniEl.classList.remove('hidden');
  miniEl.innerHTML = `
    <div class="mini-player-progress"><div id="mini-progress-fill" class="mini-player-progress-fill" style="width:${pct}%"></div></div>
    <div class="mini-player-left" data-mini-act="open">
      <div id="mini-player-slot" class="mini-player-slot"></div>
      <div class="mini-player-info">
        <div class="mini-player-title">${escapeHtml(v.title || 'Đang phát video')}</div>
        <div class="mini-player-meta">
          <span>${escapeHtml(v.channel || '')}</span>
          <span id="mini-player-time" class="mini-player-time">${formatDuration(pos)}${dur ? ` / ${formatDuration(dur)}` : ''}</span>
        </div>
      </div>
    </div>
    <div class="mini-player-actions">
      <button type="button" class="mini-btn${isMiniFocus && state.miniBtnIdx === 0 ? ' focused' : ''}" data-mini-act="open">Mở rộng</button>
      <button type="button" class="mini-btn${isMiniFocus && state.miniBtnIdx === 1 ? ' focused' : ''}" data-mini-act="playpause">${paused ? 'Tiếp tục' : 'Tạm dừng'}</button>
      <button type="button" class="mini-btn danger${isMiniFocus && state.miniBtnIdx === 2 ? ' focused' : ''}" data-mini-act="close">Đóng</button>
    </div>`;
}

function updateMiniPlayerProgress(pos, dur) {
  if (!hasMiniPlayer()) return;
  const fill = document.getElementById('mini-progress-fill');
  const timeEl = document.getElementById('mini-player-time');
  const pct = dur > 0 ? Math.min(100, (pos / dur) * 100) : 0;
  if (fill) fill.style.width = `${pct}%`;
  if (timeEl) timeEl.textContent = `${formatDuration(pos)}${dur ? ` / ${formatDuration(dur)}` : ''}`;
}

function renderBottomBar() {
  const showNav = ['SC_HOME', 'SC_SEARCH', 'SC_CHANNEL', 'SC_LIBRARY', 'SC_SETTINGS'].includes(state.screen);
  els.bottomNav.classList.toggle('hidden', !showNav);
  els.keyHints.classList.toggle('hidden', showNav);

  if (showNav) {
    els.bottomNav.innerHTML = NAV_TABS.map((t, idx) => {
      const active = state.screen === t.id;
      const focused = state.focusZone === 'NAV' && state.navIdx === idx;
      return `<div class="nav-tab${active ? ' active' : ''}${focused ? ' focused' : ''}" data-nav-idx="${idx}">${escapeHtml(t.label)}</div>`;
    }).join('');
  } else {
    els.keyHints.innerHTML = `
      <div class="hint-item"><span class="hint-key">OK</span> Toàn màn hình / Chọn</div>
      <div class="hint-item"><span class="hint-key">◄ ►</span> Tua 10s / Chuyển</div>
      <div class="hint-item"><span class="hint-key">VÀNG</span> Toàn màn hình</div>
      <div class="hint-item"><span class="hint-key">ĐỎ</span> Chất lượng</div>
      <div class="hint-item"><span class="hint-key">BACK</span> Quay lại</div>
    `;
  }
}

function renderModal() {
  if (!state.modal) {
    els.modalLayer.classList.add('hidden');
    els.modalLayer.innerHTML = '';
    return;
  }
  const m = state.modal;
  els.modalLayer.classList.remove('hidden');
  if (m.type === 'TEXT_INPUT') {
    const composed = telexCompose(m.raw, store.getSettings().telex);
    els.modalLayer.innerHTML = `
      <div class="modal-box" style="width:min(920px, 94vw);">
        <div class="modal-title">${escapeHtml(m.title)}</div>
        <div class="modal-sub">${escapeHtml(m.subtitle || 'Dùng bàn phím trên màn hình hoặc phím số')}</div>
        <div class="search-top-bar"><div class="search-input-box">${escapeHtml(composed || ' ')}</div></div>
        <div class="kb-panel">
          ${KB_ROWS.map((row, r) => `
            <div class="kb-row">
              ${row.map((k, c) => {
                const f = m.kbRow === r && m.kbCol === c;
                const label = k === 'TÌM KIẾM' ? 'LƯU LẠI' : k === 'SPACE' ? 'Khoảng trắng' : k;
                return `<div class="kb-key${k === 'SPACE' ? ' space' : k.length > 2 ? ' wide' : ''}${k === 'TÌM KIẾM' ? ' accent' : ''}${f ? ' focused' : ''}">${escapeHtml(label)}</div>`;
              }).join('')}
            </div>
          `).join('')}
        </div>
      </div>`;
    return;
  }

  els.modalLayer.innerHTML = `
    <div class="modal-box">
      <div class="modal-title">${escapeHtml(m.title)}</div>
      ${m.subtitle ? `<div class="modal-sub">${escapeHtml(m.subtitle)}</div>` : ''}
      <div class="modal-list">
        ${m.options.map((opt, idx) => `
          <div class="modal-opt${idx === m.idx ? ' focused' : ''}${opt.selected ? ' selected' : ''}">
            <span>${escapeHtml(opt.label)}</span>
            ${opt.badge ? `<span style="color:var(--mustard);font-size:18px;">${escapeHtml(opt.badge)}</span>` : ''}
          </div>
        `).join('')}
      </div>
      <div class="osd-hint">▲ ▼ Chọn · OK Áp dụng · Back Đóng</div>
    </div>`;
}

function render() {
  applyThemeAndHeader();
  if (state.screen === 'SC_HOME') {
    els.viewport.innerHTML = renderHomeScreen(state, store);
  } else if (state.screen === 'SC_SEARCH') {
    els.viewport.innerHTML = renderSearchScreen(state, store);
  } else if (state.screen === 'SC_WATCH') {
    els.viewport.innerHTML = renderWatchScreen(state, store, playerCtrl);
  } else if (state.screen === 'SC_CHANNEL') {
    els.viewport.innerHTML = renderChannelScreen(state, store);
  } else if (state.screen === 'SC_LIBRARY') {
    els.viewport.innerHTML = renderLibraryScreen(state, store);
  } else if (state.screen === 'SC_SETTINGS') {
    els.viewport.innerHTML = renderSettingsScreen(state, store);
  } else if (state.screen === 'SC_KIDS') {
    els.viewport.innerHTML = renderKidsScreen(state, store);
  }

  renderMiniPlayer();
  renderBottomBar();
  renderModal();
  requestAnimationFrame(() => {
    positionPlayerLayer();
    if (state.pendingFocusSearchInput && state.screen === 'SC_SEARCH' && !state.searchShowResults) {
      state.pendingFocusSearchInput = false;
      document.getElementById('native-search-input')?.focus?.();
    }
    const focused = state.modal
      ? els.modalLayer.querySelector('.focused')
      : els.viewport.querySelector('.focused');
    focused?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  });
}

function openSearchFilterModal() {
  state.modal = {
    type: 'LIST',
    title: 'Bộ lọc tìm kiếm',
    idx: 0,
    options: [
      { label: 'Mặc định (Liên quan nhất)', onSelect() { state.searchFilterSp = ''; state.modal = null; render(); } },
      { label: 'Mới nhất (Ngày tải lên)', onSelect() { state.searchFilterSp = 'CAISAhAB'; state.modal = null; render(); } },
      { label: 'Video dài (> 20 phút)', onSelect() { state.searchFilterSp = 'EgIYAg%3D%3D'; state.modal = null; render(); } },
      { label: 'Đang phát trực tiếp (Live)', onSelect() { state.searchFilterSp = 'EgJAAQ%3D%3D'; state.modal = null; render(); } },
    ],
  };
  render();
}

function setupMouseClicks() {
  document.addEventListener('click', (ev) => {
    const t = ev.target?.closest?.('[data-chip-idx], [data-grid-idx], [data-nav-idx], [data-watch-act], [data-next-idx], [data-set-idx], [data-mini-act], [data-search-edit], [data-search-go], [data-search-filter], [data-suggest-idx], [data-recent-idx], [data-native-input-wrap], #watch-player-slot, .btn-follow, .modal-opt');
    if (!t) return;

    if (t.matches('[data-native-input-wrap]')) {
      state.focusZone = 'SEARCH_INPUT';
      state.searchInputBtn = 0;
      document.getElementById('native-search-input')?.focus?.();
      return;
    }
    if (t.matches('[data-search-go]')) {
      const val = document.getElementById('native-search-input')?.value ?? state.searchInputText;
      runSearch(val);
      return;
    }
    if (t.matches('[data-search-filter]')) {
      openSearchFilterModal();
      return;
    }
    if (t.matches('[data-suggest-idx]')) {
      const s = state.searchSuggests[Number(t.dataset.suggestIdx)];
      if (s) runSearch(s);
      return;
    }
    if (t.matches('[data-recent-idx]')) {
      const q = store.getSearches()[Number(t.dataset.recentIdx)];
      if (q) runSearch(q);
      return;
    }

    if (t.matches('[data-search-edit]')) {
      state.searchShowResults = false;
      state.focusZone = 'SEARCH_INPUT';
      state.searchInputBtn = 0;
      state.pendingFocusSearchInput = true;
      render();
      return;
    }

    if (t.matches('[data-mini-act]')) {
      const act = t.dataset.miniAct;
      if (act === 'open') reopenWatchFromMini();
      else if (act === 'playpause') { playerCtrl.togglePause(); renderMiniPlayer(); }
      else if (act === 'close') closeMiniPlayer();
      return;
    }

    if (t.matches('[data-chip-idx]')) {
      const idx = Number(t.dataset.chipIdx);
      if (state.screen === 'SC_HOME') loadHomeChip(idx);
      return;
    }
    if (t.matches('[data-grid-idx]')) {
      const idx = Number(t.dataset.gridIdx);
      state.focusZone = 'GRID';
      state.gridIdx = idx;
      handleAction('OK');
      return;
    }
    if (t.matches('[data-nav-idx]')) {
      switchMainTab(Number(t.dataset.navIdx));
      return;
    }
    if (t.id === 'watch-player-slot') {
      enterFullscreen();
      return;
    }
    if (t.classList.contains('btn-follow') && state.screen === 'SC_WATCH') {
      state.watchZone = 'FOLLOW';
      handleAction('OK');
      return;
    }
    if (t.matches('[data-watch-act]')) {
      state.watchZone = 'ACTIONS';
      state.watchActionIdx = Number(t.dataset.watchAct);
      handleAction('OK');
      return;
    }
    if (t.matches('[data-next-idx]')) {
      state.watchZone = 'NEXT';
      state.upNextIdx = Number(t.dataset.nextIdx);
      handleAction('OK');
      return;
    }
    if (t.matches('[data-set-idx]')) {
      state.focusZone = 'GRID';
      state.gridIdx = Number(t.dataset.setIdx);
      handleAction('OK');
      return;
    }
    if (t.classList.contains('modal-opt') && state.modal?.type === 'LIST') {
      const list = Array.from(els.modalLayer.querySelectorAll('.modal-opt'));
      const idx = list.indexOf(t);
      if (idx >= 0) {
        state.modal.idx = idx;
        handleAction('OK');
      }
    }
  });

  els.viewport?.addEventListener('scroll', () => {
    if (state.screen === 'SC_WATCH') positionPlayerLayer();
  }, { passive: true, capture: true });

  document.addEventListener('input', (ev) => {
    if (ev.target?.id !== 'native-search-input') return;
    state.searchInputText = ev.target.value;
    clearTimeout(suggestTimer);
    suggestTimer = setTimeout(async () => {
      state.searchSuggests = await fetchSuggestions(state.searchInputText);
      const row = document.querySelector('.search-suggest-row');
      if (row && state.screen === 'SC_SEARCH' && !state.searchShowResults) {
        row.innerHTML = state.searchSuggests.length
          ? state.searchSuggests.map((s, idx) => `<div class="suggest-chip" data-suggest-idx="${idx}">${escapeHtml(s)}</div>`).join('')
          : '<span style="color:var(--dim);font-size:18px;">Gợi ý từ khóa sẽ hiện ở đây khi bạn nhập hoặc nói...</span>';
      }
    }, 250);
  });

  document.addEventListener('keydown', (ev) => {
    if (ev.target?.id !== 'native-search-input') return;
    if (ev.key === 'Enter' || ev.keyCode === 13 || ev.keyCode === 65376) {
      ev.preventDefault();
      const q = ev.target.value.trim();
      state.searchInputText = q;
      ev.target.blur?.();
      if (q) runSearch(q);
    } else if (ev.key === 'Escape' || ev.keyCode === 10009 || ev.keyCode === 65385) {
      ev.preventDefault();
      ev.target.blur?.();
    }
  });
}

function schedulePrefetchForFocused() {
  if (!store.getSettings().prefetch) return;
  let videoId = null;
  if (state.screen === 'SC_HOME' && state.focusZone === 'GRID') {
    videoId = state.homeItems[state.gridIdx]?.id;
  } else if (state.screen === 'SC_SEARCH' && state.searchShowResults && state.focusZone === 'GRID') {
    videoId = state.searchResults[state.gridIdx]?.id;
  } else if (state.screen === 'SC_WATCH' && state.watchZone === 'NEXT') {
    videoId = state.upNext[state.upNextIdx]?.id;
  }
  if (videoId) prefetch.scheduleHoverPrefetch(videoId, 350);
}

async function loadHomeChip(idx, { forceRefresh = false } = {}) {
  const chips = store.getVisibleChips();
  const chip = chips[idx] || chips[0];
  state.homeChipIdx = Math.max(0, Math.min(chips.length - 1, idx));
  state.gridIdx = 0;
  state.homeError = '';

  if (chip.id === 2) {
    state.homeItems = filterVideosForKids(store.getHistory(), store.getKids());
    state.homeLoading = false;
    render();
    return;
  }

  if (chip.id === 'k7') {
    const approved = store.getKids().approved || [];
    if (!approved.length) {
      state.homeItems = [];
      state.homeLoading = false;
      render();
      return;
    }
  }

  const cacheKey = `chip_${chip.id}_${chip.query}`;
  const cached = store.loadFeed(cacheKey);
  if (cached && !forceRefresh) {
    state.homeItems = filterVideosForKids(cached.items, store.getKids());
    render();
    if (!cached.stale) return;
  } else {
    state.homeLoading = true;
    render();
  }

  try {
    let items = [];
    let continuation = '';
    if (chip.id === 1) {
      const followed = store.getChannels();
      if (followed.length) {
        const res = await browseChannel(followed[0].channelId, { tab: 'videos' });
        items = res.items;
        continuation = res.continuation;
      }
    } else {
      const res = await searchVideos(chip.query || 'video thịnh hành việt nam', {
        newest: !!chip.newest,
        safetyMode: store.getKids().enabled,
      });
      items = res.items;
      continuation = res.continuation;
    }
    store.saveFeed(cacheKey, items);
    if (state.homeChipIdx === idx) {
      state.homeItems = filterVideosForKids(items, store.getKids());
      state.homeContinuation = continuation;
      state.homeLoading = false;
      render();
      schedulePrefetchForFocused();
    }
  } catch (err) {
    if (state.homeChipIdx === idx) {
      state.homeLoading = false;
      state.homeError = err.message;
      render();
    }
  }
}

async function playVideo(video, { queue = [] } = {}) {
  if (!video?.id) return;
  prefetch.cancelHoverPrefetch();

  if (state.screen !== 'SC_WATCH' && state.screen !== 'SC_FULL') {
    state.backScreen = state.screen;
  }

  state.watchVideo = video;
  state.watchStream = null;
  state.watchClient = '';
  state.upNext = queue.length ? queue : state.upNext;
  state.upNextIdx = 0;
  state.upNextFirst = 0;
  state.subCues = [];
  state.subLabel = '';
  state.sponsorSegments = [];
  state.sponsorSkipped = new Set();
  state.screen = 'SC_WATCH'; // Phương án B: Open intermediate Watch page first
  state.watchZone = 'SLOT';
  render();

  els.spinner.classList.remove('hidden');
  els.spinnerText.textContent = 'Đang mở luồng siêu tốc...';

  try {
    const stream = await prefetch.resolveStream(video.id);
    if (state.watchVideo?.id !== video.id) return;
    state.watchStream = stream;
    state.watchClient = stream.client;
    if (stream.title && !video.title) video.title = stream.title;
    if (stream.channel && !video.channel) video.channel = stream.channel;
    if (stream.channelId && !video.channelId) video.channelId = stream.channelId;

    const s = store.getSettings();
    const resume = store.getResumePosition(video.id);
    await playerCtrl.loadStream(stream, { qualityPref: s.defaultQuality, startPosition: resume });
    playerCtrl.setFrameFill(!!s.frameFill);

    if (s.subMode !== 'off' && stream.captions?.length) {
      loadSubtitles(stream.captions, { mode: s.subMode, targetLang: s.subLang }).then((res) => {
        if (state.watchVideo?.id === video.id) {
          state.subCues = res.cues;
          state.subLabel = res.label;
          render();
        }
      });
    }

    if (s.sponsorMode !== 'off') {
      fetchSponsorSegments(video.id, stream.duration || Infinity).then((segs) => {
        if (state.watchVideo?.id === video.id) {
          state.sponsorSegments = segs;
          renderSponsorMarkers();
        }
      });
    }

    if (!queue.length) {
      fetchRelated(video.id).then((rel) => {
        if (state.watchVideo?.id === video.id && rel.length) {
          state.upNext = filterVideosForKids(rel, store.getKids());
          if (state.upNext[0]?.id && s.prefetch) prefetch.scheduleHoverPrefetch(state.upNext[0].id, 600);
          if (state.screen === 'SC_WATCH') render();
        }
      });
    }
    render();
  } catch (err) {
    els.spinner.classList.add('hidden');
    showToast(err.message || 'Không phát được video này', 3500);
  }
}

function enterFullscreen() {
  state.screen = 'SC_FULL';
  state.zoomMode = false;
  showOsd();
  render();
}

function exitFullscreen() {
  hideOsd();
  playerCtrl.resetZoom();
  state.zoomMode = false;
  state.screen = 'SC_WATCH';
  state.watchZone = 'SLOT';
  render();
}

function showOsd() {
  state.osdVisible = true;
  els.osd.classList.remove('hidden');
  updateOsd();
  clearTimeout(osdTimer);
  osdTimer = setTimeout(hideOsd, 4200);
}

function hideOsd() {
  state.osdVisible = false;
  els.osd.classList.add('hidden');
  clearTimeout(osdTimer);
}

function renderSponsorMarkers() {
  const dur = playerCtrl.getDuration() || state.watchStream?.duration || 0;
  if (!dur || !state.sponsorSegments.length) {
    els.osdSponsor.innerHTML = '';
    return;
  }
  els.osdSponsor.innerHTML = state.sponsorSegments.map((seg) => {
    const left = (seg.start / dur) * 100;
    const width = Math.max(0.5, ((seg.end - seg.start) / dur) * 100);
    return `<div class="sponsor-mark" style="left:${left}%;width:${width}%"></div>`;
  }).join('');
}

function updateOsd() {
  if (!state.watchVideo) return;
  const pos = playerCtrl.getPosition();
  const dur = playerCtrl.getDuration() || state.watchStream?.duration || 0;
  const pct = dur > 0 ? Math.min(100, (pos / dur) * 100) : 0;

  els.osdTitle.textContent = state.watchVideo.title || '';
  els.osdMeta.textContent = state.watchVideo.channel || '';
  els.osdFill.style.width = `${pct}%`;
  els.osdTimeCur.textContent = formatDuration(pos) || '0:00';
  els.osdTimeDur.textContent = formatDuration(dur) || '0:00';

  const choice = playerCtrl.getCurrentChoice();
  const badges = [
    choice?.label || '',
    playerCtrl.getRate() !== 1 ? `${playerCtrl.getRate()}x` : '',
    state.subLabel ? 'CC' : '',
  ].filter(Boolean);
  els.osdBadges.innerHTML = badges.map((b) => `<span class="osd-badge">${escapeHtml(b)}</span>`).join('');

  els.osdControls.innerHTML = OSD_BUTTONS.map((btn, idx) => {
    const focused = state.osdZone === 'CONTROLS' && state.osdBtnIdx === idx;
    const lbl = btn.id === 'playpause' ? (playerCtrl.isPaused() ? 'Tiếp tục' : 'Tạm dừng') : btn.label;
    return `<div class="osd-btn${focused ? ' focused' : ''}">${escapeHtml(lbl)}</div>`;
  }).join('');
}

function showSeekPreview(targetTime) {
  const sb = state.watchStream?.storyboard;
  els.seekPreview.classList.remove('hidden');
  els.seekPreviewTime.textContent = formatDuration(targetTime) || '0:00';
  const dur = playerCtrl.getDuration() || state.watchStream?.duration || 1;
  els.seekPreview.style.left = `${Math.max(10, Math.min(90, (targetTime / dur) * 100))}%`;

  if (sb) {
    const frameIdx = Math.max(0, Math.min(sb.count - 1, Math.floor(targetTime / sb.intervalSec)));
    const perSheet = sb.cols * sb.rows;
    const sheetIdx = Math.floor(frameIdx / perSheet);
    const localIdx = frameIdx % perSheet;
    const col = localIdx % sb.cols;
    const row = Math.floor(localIdx / sb.cols);
    const imgUrl = sb.url.replace('$M', String(sheetIdx));
    els.seekPreviewImg.style.backgroundImage = `url("${imgUrl}")`;
    els.seekPreviewImg.style.backgroundSize = `${sb.cols * 200}px ${sb.rows * 112}px`;
    els.seekPreviewImg.style.backgroundPosition = `-${col * 200}px -${row * 112}px`;
  }
  clearTimeout(seekPreviewTimer);
  seekPreviewTimer = setTimeout(() => els.seekPreview.classList.add('hidden'), 1500);
}

// 1-second playback ticker: Subtitles, SponsorBlock, Watch History, Kids Time Limit
setInterval(() => {
  if (!state.watchVideo) return;
  const pos = playerCtrl.getPosition();
  const dur = playerCtrl.getDuration() || state.watchStream?.duration || state.watchVideo?.duration || 0;

  if (hasMiniPlayer()) {
    updateMiniPlayerProgress(pos, dur);
  }

  if (state.osdVisible && state.screen === 'SC_FULL') updateOsd();

  // Subtitles
  if (state.screen === 'SC_WATCH' || state.screen === 'SC_FULL') {
    const cue = getCueAt(state.subCues, pos);
    if (cue) {
      els.subOverlay.classList.remove('hidden');
      els.subOverlay.innerHTML = `<span class="subtitle-cue">${escapeHtml(cue)}</span>`;
    } else {
      els.subOverlay.classList.add('hidden');
    }
  } else {
    els.subOverlay.classList.add('hidden');
  }

  // SponsorBlock auto-skip
  if (store.getSettings().sponsorMode === 'skip' && state.sponsorSegments.length && !playerCtrl.isPaused()) {
    const seg = findActiveSponsorSegment(state.sponsorSegments, pos, state.sponsorSkipped);
    if (seg) {
      state.sponsorSkipped.add(seg.uuid);
      playerCtrl.seekTo(seg.end);
      showToast('Đã bỏ qua đoạn tài trợ (SponsorBlock)');
    }
  }

  // Stats for Nerds
  if (state.statsVisible && state.screen === 'SC_FULL') {
    const c = playerCtrl.getCurrentChoice();
    els.statsOverlay.classList.remove('hidden');
    els.statsOverlay.innerHTML = `
      <div>Luồng: ${escapeHtml(state.watchClient || '?')} (${escapeHtml(c?.engine || '?')})</div>
      <div>Chất lượng: ${escapeHtml(c?.label || '?')}</div>
      <div>Codec: ${escapeHtml(c?.codec || '?')}</div>
      <div>Vị trí: ${formatDuration(pos)} / ${formatDuration(dur)}</div>
    `;
  } else {
    els.statsOverlay.classList.add('hidden');
  }

  // Save resume position every ~5 seconds
  if (!playerCtrl.isPaused() && Math.floor(pos) % 5 === 0 && pos > 3) {
    store.addHistory(state.watchVideo, pos, dur);
    if (store.getKids().enabled) {
      store.recordKidsWatch(state.watchVideo, 1);
      if (store.getKidsLockReason()) {
        playerCtrl.destroy();
        state.watchVideo = null;
        state.screen = 'SC_HOME';
        render();
      }
    }
  }
}, 500);

function openQualityModal() {
  const formats = playerCtrl.getFormats();
  const cur = playerCtrl.getCurrentChoice();
  if (!formats.length) { showToast('Chưa có danh sách chất lượng'); return; }
  state.modal = {
    type: 'LIST',
    title: 'Chọn chất lượng phát (tới 4K)',
    subtitle: 'Đổi chất lượng giữ nguyên giây đang xem',
    idx: Math.max(0, formats.findIndex((f) => f.id === cur?.id)),
    options: formats.map((f) => ({
      label: f.label,
      badge: f.available === false ? 'TV không hỗ trợ' : (f.id === cur?.id ? 'Đang chọn' : ''),
      selected: f.id === cur?.id,
      onSelect() {
        if (f.available === false) { showToast('Định dạng này TV không hỗ trợ'); return; }
        playerCtrl.selectFormat(f.id);
        state.modal = null;
        render();
      },
    })),
  };
  render();
}

function openSpeedModal() {
  const cur = playerCtrl.getRate();
  state.modal = {
    type: 'LIST',
    title: 'Tốc độ phát',
    idx: Math.max(0, PLAYBACK_RATES.indexOf(cur)),
    options: PLAYBACK_RATES.map((r) => ({
      label: `${r}x`,
      selected: r === cur,
      onSelect() {
        playerCtrl.setRate(r);
        state.modal = null;
        render();
      },
    })),
  };
  render();
}

function openSubtitleModal() {
  const tracks = state.watchStream?.captions || [];
  const opts = [
    {
      label: 'Tắt phụ đề',
      onSelect() { state.subCues = []; state.subLabel = ''; state.modal = null; render(); },
    },
    {
      label: 'Tự động dịch sang Tiếng Việt',
      onSelect: async () => {
        const res = await loadSubtitles(tracks, { mode: 'always', targetLang: 'vi' });
        state.subCues = res.cues;
        state.subLabel = res.label || 'Tiếng Việt';
        state.modal = null;
        render();
      },
    },
    ...tracks.map((t) => ({
      label: `Gốc: ${t.name}`,
      onSelect: async () => {
        const res = await loadSubtitles([t], { mode: 'original' });
        state.subCues = res.cues;
        state.subLabel = res.label;
        state.modal = null;
        render();
      },
    })),
  ];
  state.modal = { type: 'LIST', title: 'Phụ đề video', idx: 0, options: opts };
  render();
}

function openPlaylistModal(video) {
  const pls = store.getPlaylists();
  state.modal = {
    type: 'LIST',
    title: 'Lưu vào Danh sách phát',
    idx: 0,
    options: [
      {
        label: '+ Tạo danh sách phát mới...',
        onSelect() {
          openTextInputModal('Tạo danh sách phát mới', '', (name) => {
            const idx = store.createPlaylist(name);
            if (idx >= 0) {
              store.toggleInPlaylist(idx, video);
              showToast(`Đã lưu vào "${name}"`);
            } else showToast('Đã đạt tối đa 30 danh sách phát');
          });
        },
      },
      ...pls.map((pl, idx) => {
        const has = store.hasInPlaylist(idx, video.id);
        return {
          label: pl.name,
          badge: has ? 'Đã có' : '',
          selected: has,
          onSelect() {
            const added = store.toggleInPlaylist(idx, video);
            showToast(added ? `Đã thêm vào "${pl.name}"` : `Đã bỏ khỏi "${pl.name}"`);
            state.modal = null;
            render();
          },
        };
      }),
    ],
  };
  render();
}

function openQuickVideoMenu(video) {
  if (!video?.id) return;
  const later = store.isWatchLater(video.id);
  const followed = store.isChannelFollowed(video.channelId);
  state.modal = {
    type: 'LIST',
    title: video.title,
    idx: 0,
    options: [
      { label: 'Phát video này', onSelect() { state.modal = null; playVideo(video); } },
      { label: later ? 'Bỏ khỏi Xem sau' : 'Thêm vào Xem sau', onSelect() { store.toggleWatchLater(video); state.modal = null; render(); } },
      { label: 'Lưu vào Danh sách phát...', onSelect() { openPlaylistModal(video); } },
      ...(video.channelId ? [{ label: followed ? `Bỏ theo dõi ${video.channel}` : `Theo dõi ${video.channel}`, onSelect() { store.toggleChannelFollow(video); state.modal = null; render(); } }] : []),
      ...(video.channelId ? [{ label: `Mở kênh: ${video.channel}`, onSelect() { state.modal = null; openChannelPage({ channelId: video.channelId, title: video.channel }); } }] : []),
    ],
  };
  render();
}

async function openOtaModal() {
  state.modal = {
    type: 'LIST',
    title: 'Cập nhật trực tiếp trên TV (OTA)',
    subtitle: 'Đang kiểm tra bản cập nhật mới...',
    idx: 0,
    options: [{ label: 'Đang kiểm tra phiên bản mới...', onSelect() {} }],
  };
  render();

  try {
    const res = await checkForUpdate();
    const opts = [];
    let sub = `Phiên bản hiện tại: v${res.currentVersion}`;

    if (res.status === 'available') {
      sub = `Có bản mới v${res.remote.version}! ${res.remote.notes || ''}`.trim();
      opts.push({
        label: `Tải & Cài đặt ngay v${res.remote.version}`,
        badge: 'Khuyên dùng',
        onSelect: async () => {
          try {
            await downloadAndInstallUpdate(res.remote, {
              onProgress(pct, msg) { showToast(`${pct}% · ${msg}`, 2000); },
            });
            state.modal = {
              type: 'LIST',
              title: `Đã cài đặt xong v${res.remote.version}!`,
              subtitle: 'Khởi động lại ứng dụng để áp dụng bản mới ngay lập tức.',
              idx: 0,
              options: [
                { label: 'Khởi động lại ứng dụng ngay', badge: 'OK', onSelect() { globalThis.location.reload(); } },
                { label: 'Để sau', onSelect() { state.modal = null; render(); } },
              ],
            };
            render();
          } catch (err) {
            showToast(err.message || 'Cập nhật thất bại', 3500);
          }
        },
      });
    } else if (res.status === 'wgt_required') {
      sub = `Bản v${res.remote.version} yêu cầu cập nhật tệp .wgt mới qua Apps2Samsung.`;
      opts.push({ label: 'Đã hiểu (Đóng)', onSelect() { state.modal = null; render(); } });
    } else {
      sub = `Bạn đang dùng bản mới nhất (v${res.currentVersion}).`;
      opts.push({ label: 'Kiểm tra lại', onSelect() { openOtaModal(); } });
    }

    if (isRunningOta()) {
      opts.push({
        label: 'Khôi phục về bản gốc (.wgt)',
        badge: 'An toàn',
        onSelect: async () => {
          await rollbackToBuiltIn();
          globalThis.location.reload();
        },
      });
    }
    opts.push({ label: 'Đóng', onSelect() { state.modal = null; render(); } });

    state.modal = {
      type: 'LIST',
      title: 'Cập nhật trực tiếp trên TV (OTA)',
      subtitle: sub,
      idx: 0,
      options: opts,
    };
  } catch (err) {
    state.modal = {
      type: 'LIST',
      title: 'Không kiểm tra được cập nhật',
      subtitle: err.message || 'Kiểm tra kết nối Wi-Fi của Tivi',
      idx: 0,
      options: [
        { label: 'Thử lại', onSelect() { openOtaModal(); } },
        { label: 'Đóng', onSelect() { state.modal = null; render(); } },
      ],
    };
  }
  render();
}

function openTextInputModal(title, initialRaw, onSave) {
  state.modal = {
    type: 'TEXT_INPUT',
    title,
    raw: initialRaw || '',
    kbRow: 1,
    kbCol: 0,
    onSave,
  };
  render();
}

async function openChannelPage(ch) {
  if (!ch?.channelId) { showToast('Không tìm thấy mã kênh'); return; }
  state.backScreen = state.screen;
  state.channelInfo = ch;
  state.channelTab = 'videos';
  state.channelMode = 'channel';
  state.channelItems = [];
  state.channelLoading = true;
  state.screen = 'SC_CHANNEL';
  state.focusZone = 'GRID';
  state.gridIdx = 0;
  render();

  try {
    const res = await browseChannel(ch.channelId, { tab: 'videos' });
    state.channelItems = res.items;
    state.channelContinuation = res.continuation;
  } catch (err) {
    showToast(err.message);
  } finally {
    state.channelLoading = false;
    render();
  }
}

async function runSearch(queryText) {
  const q = String(queryText || '').trim();
  if (!q) return;
  if (isKidsQueryBlocked(q, store.getKids())) {
    showToast('Từ khóa này đang bị chặn ở Chế độ Trẻ em');
    return;
  }
  store.addSearch(q);
  state.searchQuery = q;
  state.searchShowResults = true;
  state.searchResults = [];
  state.searchLoading = true;
  state.searchError = '';
  state.focusZone = 'GRID';
  state.gridIdx = 0;
  render();

  try {
    const res = await searchVideos(q, {
      filterSp: state.searchFilterSp,
      safetyMode: store.getKids().enabled,
    });
    state.searchResults = filterVideosForKids(res.items, store.getKids());
    state.searchContinuation = res.continuation;
  } catch (err) {
    state.searchError = err.message;
  } finally {
    state.searchLoading = false;
    render();
    schedulePrefetchForFocused();
  }
}

function handleModalAction(action) {
  const m = state.modal;
  if (action === 'BACK') {
    state.modal = null;
    render();
    return;
  }
  if (m.type === 'LIST') {
    if (action === 'UP') m.idx = (m.idx - 1 + m.options.length) % m.options.length;
    else if (action === 'DOWN') m.idx = (m.idx + 1) % m.options.length;
    else if (action === 'OK') m.options[m.idx]?.onSelect?.();
    render();
    return;
  }
  if (m.type === 'TEXT_INPUT') {
    if (action === 'UP') m.kbRow = Math.max(0, m.kbRow - 1);
    else if (action === 'DOWN') m.kbRow = Math.min(KB_ROWS.length - 1, m.kbRow + 1);
    else if (action === 'LEFT') m.kbCol = Math.max(0, m.kbCol - 1);
    else if (action === 'RIGHT') m.kbCol = Math.min(KB_ROWS[m.kbRow].length - 1, m.kbCol + 1);
    else if (action === 'OK') {
      const k = KB_ROWS[m.kbRow][m.kbCol];
      if (k === '⌫') m.raw = m.raw.slice(0, -1);
      else if (k === 'XÓA') m.raw = '';
      else if (k === 'SPACE') m.raw += ' ';
      else if (k === 'TELEX') store.updateSettings({ telex: !store.getSettings().telex });
      else if (k === 'TÌM KIẾM') {
        const val = telexCompose(m.raw, store.getSettings().telex).trim();
        state.modal = null;
        m.onSave?.(val);
      } else if (k !== 'LỌC') m.raw += k;
    }
    m.kbCol = Math.min(m.kbCol, KB_ROWS[m.kbRow].length - 1);
    render();
  }
}

function handleFullscreenAction(action) {
  if (state.zoomMode) {
    if (action === 'LEFT') playerCtrl.panZoom(-1, 0);
    else if (action === 'RIGHT') playerCtrl.panZoom(1, 0);
    else if (action === 'UP') playerCtrl.panZoom(0, -1);
    else if (action === 'DOWN') playerCtrl.panZoom(0, 1);
    else if (action === 'CH_UP' || action === 'GREEN') playerCtrl.stepZoom(1);
    else if (action === 'CH_DOWN' || action === 'RED') playerCtrl.stepZoom(-1);
    else if (action === 'BACK' || action === 'YELLOW') {
      state.zoomMode = false;
      playerCtrl.resetZoom();
      showToast('Đã tắt chế độ Zoom');
    }
    return;
  }

  if (action === 'BACK') {
    if (state.osdVisible) { hideOsd(); return; }
    exitFullscreen();
    return;
  }
  if (action === 'PLAY_PAUSE' || (action === 'OK' && (!state.osdVisible || state.osdZone === 'SEEK'))) {
    playerCtrl.togglePause();
    showOsd();
    return;
  }
  if (action === 'RED') { openQualityModal(); return; }
  if (action === 'GREEN') { openSubtitleModal(); return; }
  if (action === 'YELLOW') {
    const fill = playerCtrl.setFrameFill(!playerCtrl.getTransform().frameFill);
    showToast(fill ? 'Khung hình: Lấp đầy màn hình' : 'Khung hình: Mặc định');
    return;
  }
  if (action === 'BLUE' || action === 'INFO') {
    state.statsVisible = !state.statsVisible;
    return;
  }
  if (action === 'CH_UP' && state.upNext.length) {
    playVideo(state.upNext[0], { queue: state.upNext.slice(1) });
    return;
  }

  if (!state.osdVisible) {
    if (action === 'LEFT' || action === 'RW') {
      playerCtrl.seekBy(-10);
      showOsd();
      showSeekPreview(playerCtrl.getPosition());
    } else if (action === 'RIGHT' || action === 'FF') {
      playerCtrl.seekBy(10);
      showOsd();
      showSeekPreview(playerCtrl.getPosition());
    } else {
      showOsd();
    }
    return;
  }

  showOsd();
  if (state.osdZone === 'SEEK') {
    if (action === 'LEFT' || action === 'RW') { playerCtrl.seekBy(-10); showSeekPreview(playerCtrl.getPosition()); }
    else if (action === 'RIGHT' || action === 'FF') { playerCtrl.seekBy(10); showSeekPreview(playerCtrl.getPosition()); }
    else if (action === 'DOWN' || action === 'UP') { state.osdZone = 'CONTROLS'; updateOsd(); }
  } else {
    if (action === 'LEFT') { state.osdBtnIdx = Math.max(0, state.osdBtnIdx - 1); updateOsd(); }
    else if (action === 'RIGHT') { state.osdBtnIdx = Math.min(OSD_BUTTONS.length - 1, state.osdBtnIdx + 1); updateOsd(); }
    else if (action === 'UP') { state.osdZone = 'SEEK'; updateOsd(); }
    else if (action === 'OK') {
      const id = OSD_BUTTONS[state.osdBtnIdx]?.id;
      if (id === 'playpause') { playerCtrl.togglePause(); updateOsd(); }
      else if (id === 'quality') openQualityModal();
      else if (id === 'subtitle') openSubtitleModal();
      else if (id === 'speed') openSpeedModal();
      else if (id === 'frame') {
        const fill = playerCtrl.setFrameFill(!playerCtrl.getTransform().frameFill);
        showToast(fill ? 'Khung hình: Lấp đầy' : 'Khung hình: Vừa khung');
      } else if (id === 'zoom') {
        state.zoomMode = true;
        playerCtrl.stepZoom(1);
        hideOsd();
        showToast('Zoom: Dùng ◄►▲▼ di chuyển, CH⌃⌄ phóng/thu, Back thoát');
      } else if (id === 'stats') state.statsVisible = !state.statsVisible;
      else if (id === 'back') exitFullscreen();
    }
  }
}

function handleWatchAction(action) {
  if (action === 'BACK') {
    const target = state.backScreen || 'SC_HOME';
    state.screen = target;
    state.focusZone = target === 'SC_SEARCH' ? 'KB' : 'GRID';
    render();
    return;
  }
  if (action === 'PLAY_PAUSE') { playerCtrl.togglePause(); render(); return; }
  if (action === 'YELLOW') { enterFullscreen(); return; }
  if (action === 'RED') { openQualityModal(); return; }
  if (action === 'GREEN') { openSubtitleModal(); return; }
  if (action === 'CH_UP' && state.upNext.length) {
    playVideo(state.upNext[0], { queue: state.upNext.slice(1) });
    return;
  }

  if (state.watchZone === 'SLOT') {
    if (action === 'OK') enterFullscreen();
    else if (action === 'LEFT' || action === 'RW') { playerCtrl.seekBy(-10); showToast('Tua lùi 10 giây', 1000); }
    else if (action === 'RIGHT' || action === 'FF') { state.watchZone = 'FOLLOW'; render(); }
    else if (action === 'DOWN' && state.upNext.length) { state.watchZone = 'NEXT'; render(); }
  } else if (state.watchZone === 'FOLLOW') {
    if (action === 'LEFT') state.watchZone = 'SLOT';
    else if (action === 'DOWN') { state.watchZone = 'ACTIONS'; state.watchActionIdx = 0; }
    else if (action === 'OK') {
      const followed = store.toggleChannelFollow(state.watchVideo);
      showToast(followed ? `Đã theo dõi ${state.watchVideo.channel}` : 'Đã bỏ theo dõi kênh');
    }
    render();
  } else if (state.watchZone === 'ACTIONS') {
    if (action === 'LEFT') {
      if (state.watchActionIdx % 2 === 0) state.watchZone = 'SLOT';
      else state.watchActionIdx--;
    } else if (action === 'RIGHT' && state.watchActionIdx % 2 === 0) {
      state.watchActionIdx++;
    } else if (action === 'UP') {
      if (state.watchActionIdx < 2) state.watchZone = 'FOLLOW';
      else state.watchActionIdx -= 2;
    } else if (action === 'DOWN') {
      if (state.watchActionIdx + 2 < WATCH_ACTIONS.length) state.watchActionIdx += 2;
      else if (state.upNext.length) state.watchZone = 'NEXT';
    } else if (action === 'OK') {
      const act = WATCH_ACTIONS[state.watchActionIdx]?.id;
      if (act === 'fullscreen') { enterFullscreen(); return; }
      if (act === 'playpause') playerCtrl.togglePause();
      else if (act === 'later') {
        const added = store.toggleWatchLater(state.watchVideo);
        showToast(added ? 'Đã lưu vào Xem sau' : 'Đã bỏ khỏi Xem sau');
      } else if (act === 'playlist') { openPlaylistModal(state.watchVideo); return; }
      else if (act === 'quality') { openQualityModal(); return; }
      else if (act === 'subtitle') { openSubtitleModal(); return; }
      else if (act === 'speed') { openSpeedModal(); return; }
      else if (act === 'frame') {
        const fill = playerCtrl.setFrameFill(!playerCtrl.getTransform().frameFill);
        showToast(fill ? 'Khung hình: Lấp đầy' : 'Khung hình: Mặc định');
      }
    }
    render();
  } else if (state.watchZone === 'NEXT') {
    if (action === 'UP') state.watchZone = 'SLOT';
    else if (action === 'LEFT' && state.upNextIdx > 0) {
      state.upNextIdx--;
      if (state.upNextIdx < state.upNextFirst) state.upNextFirst = state.upNextIdx;
    } else if (action === 'RIGHT' && state.upNextIdx + 1 < state.upNext.length) {
      state.upNextIdx++;
      if (state.upNextIdx >= state.upNextFirst + 5) state.upNextFirst = state.upNextIdx - 4;
    } else if (action === 'OK') {
      const chosen = state.upNext[state.upNextIdx];
      if (chosen) playVideo(chosen, { queue: state.upNext.slice(state.upNextIdx + 1) });
      return;
    }
    render();
    schedulePrefetchForFocused();
  }
}

function switchMainTab(navIdx) {
  const target = NAV_TABS[navIdx];
  if (!target) return;
  state.navIdx = navIdx;
  state.screen = target.id;
  state.focusZone = target.id === 'SC_SEARCH' ? 'SEARCH_INPUT' : 'GRID';
  if (target.id === 'SC_SEARCH' && !state.searchShowResults) {
    state.searchInputBtn = 0;
    state.pendingFocusSearchInput = true;
  }
  state.gridIdx = 0;

  if (target.id === 'SC_CHANNEL' && !state.channelInfo) {
    const followed = store.getChannels();
    if (followed.length) openChannelPage(followed[0]);
    else render();
    return;
  }
  render();
}

function handleAction(action) {
  if (state.modal) { handleModalAction(action); return; }
  if (state.screen === 'SC_FULL') { handleFullscreenAction(action); return; }
  if (state.screen === 'SC_WATCH') { handleWatchAction(action); return; }

  // Global color shortcuts on browsing screens
  if (action === 'PLAY_PAUSE' && hasMiniPlayer()) {
    playerCtrl.togglePause();
    renderMiniPlayer();
    return;
  }
  if (action === 'VOICE') { triggerVoiceSearch(); return; }
  if (action === 'CH_UP') {
    const chips = store.getVisibleChips();
    if (state.screen !== 'SC_HOME') {
      state.navIdx = 0;
      state.screen = 'SC_HOME';
      state.focusZone = 'CHIPS';
      render();
      return;
    }
    if (state.focusZone !== 'CHIPS') {
      state.focusZone = 'CHIPS';
      render();
      return;
    }
    loadHomeChip((state.homeChipIdx + 1) % chips.length);
    return;
  }
  if (action === 'CH_DOWN') {
    if (hasMiniPlayer() && state.focusZone !== 'MINI' && state.focusZone !== 'NAV') {
      state.focusZone = 'MINI';
      state.miniBtnIdx = 0;
      render();
      return;
    }
    if (state.focusZone !== 'NAV') {
      state.focusZone = 'NAV';
      render();
      return;
    }
    switchMainTab((state.navIdx + 1) % NAV_TABS.length);
    state.focusZone = 'NAV';
    render();
    return;
  }
  if (action === 'RED') { switchMainTab(1); return; }
  if (action === 'BLUE') { switchMainTab(4); return; }
  if (action === 'GREEN' && state.screen === 'SC_HOME') { loadHomeChip(state.homeChipIdx, { forceRefresh: true }); return; }

  if (state.focusZone === 'MINI') {
    if (!hasMiniPlayer()) { state.focusZone = 'NAV'; render(); return; }
    if (action === 'LEFT') state.miniBtnIdx = Math.max(0, state.miniBtnIdx - 1);
    else if (action === 'RIGHT') state.miniBtnIdx = Math.min(2, state.miniBtnIdx + 1);
    else if (action === 'UP') state.focusZone = state.screen === 'SC_SEARCH' && !state.searchShowResults ? 'SEARCH_INPUT' : 'GRID';
    else if (action === 'DOWN') state.focusZone = 'NAV';
    else if (action === 'OK') {
      if (state.miniBtnIdx === 0) { reopenWatchFromMini(); return; }
      if (state.miniBtnIdx === 1) playerCtrl.togglePause();
      else if (state.miniBtnIdx === 2) { closeMiniPlayer(); return; }
    }
    render();
    return;
  }

  if (state.focusZone === 'NAV') {
    if (action === 'LEFT') state.navIdx = Math.max(0, state.navIdx - 1);
    else if (action === 'RIGHT') state.navIdx = Math.min(NAV_TABS.length - 1, state.navIdx + 1);
    else if (action === 'UP') {
      if (hasMiniPlayer()) { state.focusZone = 'MINI'; state.miniBtnIdx = 0; }
      else state.focusZone = state.screen === 'SC_SEARCH' && !state.searchShowResults ? 'SEARCH_INPUT' : 'GRID';
    }
    else if (action === 'OK') switchMainTab(state.navIdx);
    render();
    return;
  }

  if (state.screen === 'SC_HOME') {
    const chips = store.getVisibleChips();

    if (state.focusZone === 'CHIPS') {
      if (action === 'LEFT' && state.homeChipIdx > 0) loadHomeChip(state.homeChipIdx - 1);
      else if (action === 'RIGHT' && state.homeChipIdx + 1 < chips.length) loadHomeChip(state.homeChipIdx + 1);
      else if (action === 'DOWN') {
        const isSubs = chips[state.homeChipIdx]?.id === 1 && store.getChannels().length > 0;
        state.focusZone = isSubs ? 'STRIP' : 'GRID';
        render();
      } else if (action === 'OK') loadHomeChip(state.homeChipIdx, { forceRefresh: true });
      return;
    }

    if (state.focusZone === 'STRIP') {
      const chs = store.getChannels();
      if (action === 'LEFT' && state.stripIdx > 0) state.stripIdx--;
      else if (action === 'RIGHT' && state.stripIdx + 1 < chs.length) state.stripIdx++;
      else if (action === 'UP') state.focusZone = 'CHIPS';
      else if (action === 'DOWN') state.focusZone = 'GRID';
      else if (action === 'OK' && chs[state.stripIdx]) { openChannelPage(chs[state.stripIdx]); return; }
      render();
      return;
    }

    const mv = moveGridIndex(state.gridIdx, action, state.homeItems.length, 4);
    if (action === 'OK' && state.homeItems[state.gridIdx]) {
      playVideo(state.homeItems[state.gridIdx], { queue: state.homeItems.slice(state.gridIdx + 1) });
      return;
    } else if (action === 'OK_LONG' && state.homeItems[state.gridIdx]) {
      openQuickVideoMenu(state.homeItems[state.gridIdx]);
      return;
    } else {
      state.gridIdx = mv.index;
    }
    render();
    schedulePrefetchForFocused();
    return;
  }

  if (state.screen === 'SC_SEARCH') {
    if (state.voiceListening && action === 'BACK') {
      voiceCtrl.stop();
      return;
    }
    if (state.searchShowResults) {
      if (action === 'BACK') {
        state.searchShowResults = false;
        state.focusZone = 'SEARCH_INPUT';
        state.searchInputBtn = 0;
        state.pendingFocusSearchInput = true;
        render();
        return;
      }
      const mv = moveGridIndex(state.gridIdx, action, state.searchResults.length, 4);
      if (mv.edge === 'DOWN') focusBottomFromContent();
      else if (action === 'OK' && state.searchResults[state.gridIdx]) {
        playVideo(state.searchResults[state.gridIdx], { queue: state.searchResults.slice(state.gridIdx + 1) });
        return;
      } else if (action === 'OK_LONG' && state.searchResults[state.gridIdx]) {
        openQuickVideoMenu(state.searchResults[state.gridIdx]);
        return;
      } else state.gridIdx = mv.index;
      render();
      schedulePrefetchForFocused();
      return;
    }

    if (state.focusZone === 'SEARCH_INPUT') {
      if (action === 'LEFT') state.searchInputBtn = Math.max(0, (state.searchInputBtn || 0) - 1);
      else if (action === 'RIGHT') state.searchInputBtn = Math.min(2, (state.searchInputBtn || 0) + 1);
      else if (action === 'DOWN') {
        if (state.searchSuggests.length) { state.focusZone = 'SUGGEST'; state.suggestIdx = 0; }
        else if (store.getSearches().length) { state.focusZone = 'RECENT'; state.recentIdx = 0; }
        else focusBottomFromContent();
      } else if (action === 'OK') {
        const btn = state.searchInputBtn || 0;
        if (btn === 0) {
          document.getElementById('native-search-input')?.focus?.();
          return;
        }
        if (btn === 1) {
          const val = document.getElementById('native-search-input')?.value ?? state.searchInputText;
          runSearch(val);
          return;
        }
        if (btn === 2) {
          openSearchFilterModal();
          return;
        }
      }
      render();
      return;
    }

    if (state.focusZone === 'SUGGEST') {
      if (action === 'LEFT') state.suggestIdx = Math.max(0, state.suggestIdx - 1);
      else if (action === 'RIGHT') state.suggestIdx = Math.min(state.searchSuggests.length - 1, state.suggestIdx + 1);
      else if (action === 'UP') { state.focusZone = 'SEARCH_INPUT'; state.searchInputBtn = 0; }
      else if (action === 'DOWN') {
        if (store.getSearches().length) { state.focusZone = 'RECENT'; state.recentIdx = 0; }
        else focusBottomFromContent();
      } else if (action === 'OK' && state.searchSuggests[state.suggestIdx]) {
        runSearch(state.searchSuggests[state.suggestIdx]);
        return;
      }
      render();
      return;
    }

    if (state.focusZone === 'RECENT') {
      const rec = store.getSearches();
      const maxRec = Math.min(8, rec.length);
      if (action === 'LEFT') state.recentIdx = Math.max(0, state.recentIdx - 1);
      else if (action === 'RIGHT') state.recentIdx = Math.min(maxRec - 1, state.recentIdx + 1);
      else if (action === 'UP') {
        if (state.recentIdx - 2 >= 0) state.recentIdx -= 2;
        else if (state.searchSuggests.length) { state.focusZone = 'SUGGEST'; state.suggestIdx = 0; }
        else { state.focusZone = 'SEARCH_INPUT'; state.searchInputBtn = 0; }
      } else if (action === 'DOWN') {
        if (state.recentIdx + 2 < maxRec) state.recentIdx += 2;
        else focusBottomFromContent();
      } else if (action === 'OK' && rec[state.recentIdx]) {
        runSearch(rec[state.recentIdx]);
        return;
      }
      render();
      return;
    }
  }

  if (state.screen === 'SC_LIBRARY') {
    if (state.focusZone === 'CHIPS') {
      if (action === 'LEFT' && state.libTabIdx > 0) state.libTabIdx--;
      else if (action === 'RIGHT' && state.libTabIdx + 1 < LIB_TABS.length) state.libTabIdx++;
      else if (action === 'DOWN') state.focusZone = 'GRID';
      state.libTab = LIB_TABS[state.libTabIdx].id;
      state.libPlaylistIdx = null;
      state.gridIdx = 0;
      render();
      return;
    }

    if (state.libTab === 'playlists') {
      if (state.libPlaylistIdx !== null) {
        const pl = store.getPlaylists()[state.libPlaylistIdx];
        const items = pl?.items || [];
        if (action === 'BACK') { state.libPlaylistIdx = null; state.gridIdx = 0; render(); return; }
        const mv = moveGridIndex(state.gridIdx, action, items.length, 4);
        if (mv.edge === 'UP') state.focusZone = 'CHIPS';
        else if (mv.edge === 'DOWN') focusBottomFromContent();
        else if (action === 'OK' && items[state.gridIdx]) {
          playVideo(items[state.gridIdx], { queue: items.slice(state.gridIdx + 1) });
          return;
        } else state.gridIdx = mv.index;
        render();
        return;
      }

      const totalRows = store.getPlaylists().length + 1;
      if (action === 'UP') {
        if (state.gridIdx === 0) state.focusZone = 'CHIPS'; else state.gridIdx--;
      } else if (action === 'DOWN') {
        if (state.gridIdx + 1 < totalRows) state.gridIdx++; else focusBottomFromContent();
      } else if (action === 'OK') {
        if (state.gridIdx === 0) {
          openTextInputModal('Tạo danh sách phát mới', '', (name) => {
            if (store.createPlaylist(name) >= 0) showToast(`Đã tạo "${name}"`);
            else showToast('Đã đạt tối đa 30 danh sách phát');
            render();
          });
          return;
        }
        state.libPlaylistIdx = state.gridIdx - 1;
        state.gridIdx = 0;
      } else if (action === 'OK_LONG' && state.gridIdx > 1) {
        store.deletePlaylist(state.gridIdx - 1);
        state.gridIdx = Math.max(0, state.gridIdx - 1);
        showToast('Đã xóa danh sách phát');
      }
      render();
      return;
    }

    const list = state.libTab === 'history' ? store.getHistory()
      : state.libTab === 'later' ? store.getWatchLater()
      : store.getChannels();
    const mv = moveGridIndex(state.gridIdx, action, list.length, 4);
    if (mv.edge === 'UP') state.focusZone = 'CHIPS';
    else if (mv.edge === 'DOWN') focusBottomFromContent();
    else if (action === 'OK' && list[state.gridIdx]) {
      if (state.libTab === 'channels') openChannelPage(list[state.gridIdx]);
      else playVideo(list[state.gridIdx], { queue: list.slice(state.gridIdx + 1) });
      return;
    } else if (action === 'OK_LONG' && state.libTab !== 'channels' && list[state.gridIdx]) {
      openQuickVideoMenu(list[state.gridIdx]);
      return;
    } else state.gridIdx = mv.index;
    render();
    return;
  }

  if (state.screen === 'SC_CHANNEL') {
    if (action === 'BACK') {
      if (state.channelMode === 'playlist_items') {
        state.channelMode = 'channel';
        openChannelPage(state.channelInfo);
        return;
      }
      state.screen = state.backScreen || 'SC_HOME';
      render();
      return;
    }
    if (state.focusZone === 'CH_BAR') {
      const maxIdx = state.channelMode === 'playlist_items' ? 1 : 2;
      if (action === 'LEFT') state.chBarIdx = Math.max(0, state.chBarIdx - 1);
      else if (action === 'RIGHT') state.chBarIdx = Math.min(maxIdx, state.chBarIdx + 1);
      else if (action === 'DOWN') state.focusZone = 'GRID';
      else if (action === 'OK') {
        if (state.channelMode === 'playlist_items') {
          if (state.chBarIdx === 0) state.channelItems = [...state.channelItems].reverse();
          else if (state.channelItems[0]) playVideo(state.channelItems[0], { queue: state.channelItems.slice(1) });
        } else if (state.chBarIdx === 0 || state.chBarIdx === 1) {
          state.channelTab = state.chBarIdx === 0 ? 'videos' : 'playlists';
          state.channelLoading = true;
          render();
          browseChannel(state.channelInfo.channelId, { tab: state.channelTab }).then((res) => {
            state.channelItems = state.channelTab === 'playlists' ? res.playlists : res.items;
            state.channelLoading = false;
            render();
          });
          return;
        } else if (state.chBarIdx === 2) {
          const f = store.toggleChannelFollow(state.channelInfo);
          showToast(f ? 'Đã theo dõi kênh' : 'Đã bỏ theo dõi kênh');
        }
      }
      render();
      return;
    }
    const mv = moveGridIndex(state.gridIdx, action, state.channelItems.length, 4);
    if (mv.edge === 'UP') state.focusZone = 'CH_BAR';
    else if (mv.edge === 'DOWN') focusBottomFromContent();
    else if (action === 'OK' && state.channelItems[state.gridIdx]) {
      const item = state.channelItems[state.gridIdx];
      if (state.channelTab === 'playlists' && state.channelMode !== 'playlist_items') {
        state.channelMode = 'playlist_items';
        state.channelPlaylistTitle = item.title;
        state.channelLoading = true;
        state.gridIdx = 0;
        render();
        browsePlaylist(item.playlistId).then((res) => {
          state.channelItems = res.items;
          state.channelLoading = false;
          render();
        });
        return;
      }
      playVideo(item, { queue: state.channelItems.slice(state.gridIdx + 1) });
      return;
    } else state.gridIdx = mv.index;
    render();
    return;
  }

  if (state.screen === 'SC_SETTINGS') {
    const rows = getSettingsRows(store);
    if (action === 'UP') state.gridIdx = Math.max(0, state.gridIdx - 1);
    else if (action === 'DOWN') {
      if (state.gridIdx + 1 < rows.length) state.gridIdx++;
      else focusBottomFromContent();
    } else if (action === 'OK') {
      const row = rows[state.gridIdx];
      const s = store.getSettings();
      if (row.id === 'theme') {
        store.updateSettings({ theme: ((s.theme || 0) + 1) % THEME_NAMES.length });
      } else if (row.id === 'appTitle') {
        openTextInputModal('Đổi tên hiển thị góc trái', s.appTitle, (val) => {
          if (val) store.updateSettings({ appTitle: val });
          render();
        });
        return;
      } else if (row.id === 'defaultQuality') {
        const qs = ['auto', '2160', '1440', '1080', '720', '480', '360'];
        const next = qs[(qs.indexOf(s.defaultQuality) + 1) % qs.length];
        store.updateSettings({ defaultQuality: next });
      } else if (row.id === 'autoplay') store.updateSettings({ autoplay: !s.autoplay });
      else if (row.id === 'prefetch') store.updateSettings({ prefetch: !s.prefetch });
      else if (row.id === 'frameFill') store.updateSettings({ frameFill: !s.frameFill });
      else if (row.id === 'subMode') {
        const modes = ['auto', 'always', 'original', 'off'];
        store.updateSettings({ subMode: modes[(modes.indexOf(s.subMode) + 1) % modes.length] });
      } else if (row.id === 'subSize') {
        const sizes = ['small', 'medium', 'large'];
        store.updateSettings({ subSize: sizes[(sizes.indexOf(s.subSize) + 1) % sizes.length] });
      } else if (row.id === 'sponsorMode') {
        const sp = ['skip', 'show', 'off'];
        store.updateSettings({ sponsorMode: sp[(sp.indexOf(s.sponsorMode) + 1) % sp.length] });
      } else if (row.id === 'customTab') {
        openTextInputModal('Thêm từ khóa Tab Trang chủ (Slot 1)', s.customChips?.[0] || '', (kw) => {
          const next = [...(s.customChips || ['', '', '', ''])];
          next[0] = kw;
          store.updateSettings({ customChips: next });
          showToast(kw ? `Đã thêm tab "${kw}"` : 'Đã xóa tab tùy chỉnh');
          render();
        });
        return;
      } else if (row.id === 'kids') {
        state.screen = 'SC_KIDS';
        state.gridIdx = 0;
      } else if (row.id === 'clearHistory') {
        store.clearHistory();
        store.clearSearches();
        showToast('Đã xóa toàn bộ lịch sử xem & tìm kiếm');
      } else if (row.id === 'remoteHelp') {
        state.modal = {
          type: 'LIST',
          title: 'Hướng dẫn dùng Remote Samsung U8500H',
          subtitle: 'Mọi thao tác tối ưu cho One Remote / SolarCell',
          idx: 0,
          options: [
            { label: '▲ ▼ ◄ ► : Di chuyển chọn thẻ / nút / tua 10 giây', onSelect() { state.modal = null; render(); } },
            { label: 'OK (Nhấn) : Mở video / Phóng toàn màn hình / Tạm dừng', onSelect() { state.modal = null; render(); } },
            { label: 'OK (Nhấn giữ) : Mở menu nhanh (Xem sau, Playlist, Kênh)', onSelect() { state.modal = null; render(); } },
            { label: 'CH ⌃ / ⌄ : Đổi nhanh Tab Trang chủ hoặc chuyển Video', onSelect() { state.modal = null; render(); } },
            { label: 'Đỏ / Lá / Vàng / Lam : Tìm kiếm / Phụ đề / Toàn màn hình / Cài đặt', onSelect() { state.modal = null; render(); } },
          ],
        };
      } else if (row.id === 'otaUpdate') {
        openOtaModal();
        return;
      } else if (row.id === 'otaAuto') {
        store.updateSettings({ otaAuto: !s.otaAuto });
      }
    }
    render();
    return;
  }

  if (state.screen === 'SC_KIDS') {
    const rows = getKidsRows(store);
    if (action === 'BACK') { state.screen = 'SC_SETTINGS'; state.gridIdx = 0; render(); return; }
    if (action === 'UP') state.gridIdx = Math.max(0, state.gridIdx - 1);
    else if (action === 'DOWN') state.gridIdx = Math.min(rows.length - 1, state.gridIdx + 1);
    else if (action === 'OK') {
      const r = rows[state.gridIdx];
      const k = store.getKids();
      if (r.id === 'enabled') {
        store.updateKids({ enabled: !k.enabled });
        loadHomeChip(0, { forceRefresh: true });
      } else if (r.id === 'dailyMin') {
        const mins = [0, 30, 60, 90, 120];
        store.updateKids({ dailyMin: mins[(mins.indexOf(k.dailyMin) + 1) % mins.length] });
      } else if (r.id === 'approvedOnly') {
        store.updateKids({ approvedOnly: !k.approvedOnly });
      } else if (r.id === 'addWord') {
        openTextInputModal('Thêm từ khóa cần chặn cho bé', '', (w) => {
          if (w) store.updateKids({ words: [...(k.words || []), w] });
          render();
        });
        return;
      } else if (r.id === 'back') {
        state.screen = 'SC_SETTINGS';
        state.gridIdx = 0;
      }
    }
    render();
  }
}

// Boot Sequence
globalThis.__WENYA_BOOT_OK__?.();
applyThemeAndHeader();
updateClock();
setInterval(updateClock, 15000);
attachRemoteController(handleAction);
setupMouseClicks();
warmupVisitorData().catch(() => {});
loadHomeChip(0);

if (globalThis.__WENYA_ROLLBACK_NOTICE__) {
  showToast('Đã tự động khôi phục bản gốc (.wgt) an toàn', 3500);
}
if (store.getSettings().otaAuto) {
  setTimeout(() => {
    checkForUpdate().then((res) => {
      if (res.status === 'available') {
        showToast(`Có bản cập nhật mới v${res.remote.version} · Vào Cài đặt để cập nhật!`, 4000);
      }
    }).catch(() => {});
  }, 3500);
}
