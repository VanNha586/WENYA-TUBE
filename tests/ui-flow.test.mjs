import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { moveGridIndex, filterVideosForKids, isKidsQueryBlocked } from '../src/ui/nav-state.js';
import { WATCH_ACTIONS } from '../src/ui/screens/watch.js';
import { getSettingsRows } from '../src/ui/screens/settings-kids.js';
import { createStore } from '../src/store.js';
import { formatDuration, formatViews } from '../src/ui/formatters.js';
import { KB_ROWS, renderSearchScreen } from '../src/ui/screens/search.js';
import { createVoiceSearchController, isVoiceSearchSupported } from '../src/ui/voice-search.js';

test('moveGridIndex navigates 4-column grid and reports edges properly', () => {
  assert.deepEqual(moveGridIndex(0, 'LEFT', 10, 4), { index: 0, edge: 'LEFT' });
  assert.deepEqual(moveGridIndex(0, 'UP', 10, 4), { index: 0, edge: 'UP' });
  assert.deepEqual(moveGridIndex(0, 'DOWN', 10, 4), { index: 4, edge: null });
  assert.deepEqual(moveGridIndex(8, 'DOWN', 10, 4), { index: 8, edge: 'DOWN' });
  assert.deepEqual(moveGridIndex(9, 'RIGHT', 10, 4), { index: 9, edge: 'RIGHT' });
});

test('Kids mode filters blocked Vietnamese words (accent-insensitive) and approved channels', () => {
  const kids = {
    enabled: true,
    approvedOnly: true,
    approved: [{ id: 'UC_GOOD', name: 'Thiếu Nhi' }],
    words: ['ma quái', 'kinh dị'],
  };

  assert.equal(isKidsQueryBlocked('phim ma quai', kids), true);
  assert.equal(isKidsQueryBlocked('nhạc thiếu nhi', kids), false);

  const videos = [
    { id: '1', title: 'Truyện Ma Quái', channelId: 'UC_GOOD' },
    { id: '2', title: 'Bé Học Chữ', channelId: 'UC_OTHER' },
    { id: '3', title: 'Ca Nhạc Thiếu Nhi', channelId: 'UC_GOOD' },
  ];
  const filtered = filterVideosForKids(videos, kids);
  assert.deepEqual(filtered.map((v) => v.id), ['3']);
});

test('Watch screen Phương án B has online-only actions without offline download', () => {
  assert.ok(WATCH_ACTIONS.some((a) => a.id === 'fullscreen'));
  assert.ok(WATCH_ACTIONS.some((a) => a.id === 'quality'));
  assert.equal(WATCH_ACTIONS.some((a) => a.id === 'download'), false);
});

test('formatDuration and formatViews format Vietnamese strings cleanly', () => {
  assert.equal(formatDuration(868), '14:28');
  assert.equal(formatDuration(3723), '1:02:03');
  assert.equal(formatViews(1500000), '1.5 Tr lượt xem');
  assert.equal(formatViews(450, true), '450 đang xem');
});

test('OTA settings row does not expose GitHub repo suffix', () => {
  const store = createStore({ getItem: () => null, setItem() {} });
  const otaRow = getSettingsRows(store).find((r) => r.id === 'otaUpdate');
  assert.ok(otaRow);
  assert.equal(otaRow.desc.includes('GitHub'), false);
  assert.equal(otaRow.desc.includes('VanNha586'), false);
});

test('Quality modal and Watch screen layout allow vertical scrolling on small viewports', () => {
  const css = readFileSync('src/ui/themes.css', 'utf8');
  const distCss = readFileSync('dist/app.css', 'utf8');
  assert.equal(css, distCss);
  assert.match(css, /\.modal-box\s*\{[^}]*90vh/);
  assert.match(css, /\.modal-list\s*\{[^}]*overflow-y:\s*auto/);
  assert.match(css, /\.watch-layout\s*\{[^}]*overflow-y:\s*auto/);
  assert.match(css, /\.watch-info\s*\{[^}]*overflow-y:\s*auto/);

  const appJs = readFileSync('src/app.js', 'utf8');
  assert.match(appJs, /state\.modal\s*\?\s*els\.modalLayer\.querySelector\('\.focused'\)/);
});

test('Pressing BACK on Watch screen minimizes video to bottom mini-player bar instead of destroying playback', () => {
  const html = readFileSync('index.html', 'utf8');
  assert.match(html, /id="mini-player"/);

  const css = readFileSync('src/ui/themes.css', 'utf8');
  assert.match(css, /\.mini-player\s*\{/);
  assert.match(css, /\.player-layer\.mini\s*\{/);

  const appJs = readFileSync('src/app.js', 'utf8');
  assert.match(appJs, /function ensureMiniPlayerEl\(/);
  assert.match(appJs, /function renderMiniPlayer\(/);
  assert.match(appJs, /function closeMiniPlayer\(/);
  assert.match(appJs, /function reopenWatchFromMini\(/);
  // handleWatchAction BACK must not destroy playerCtrl
  const watchBackBlock = appJs.match(/function handleWatchAction\(action\) \{[\s\S]*?if \(action === 'BACK'\) \{[\s\S]*?\}/)?.[0] || '';
  assert.ok(watchBackBlock.length > 0);
  assert.equal(watchBackBlock.includes('playerCtrl.destroy()'), false);
});

test('Focus ring uses rounded box-shadow without outline-offset clipping in modal/grid containers', () => {
  const css = readFileSync('src/ui/themes.css', 'utf8');
  const distCss = readFileSync('dist/app.css', 'utf8');
  assert.equal(css, distCss);
  const focusedRule = css.match(/\.focused\s*\{[^}]*\}/)?.[0] || '';
  assert.match(focusedRule, /outline:\s*none/);
  assert.match(focusedRule, /box-shadow:\s*0 0 0 3px var\(--mustard\)/);
  assert.match(focusedRule, /scroll-margin:\s*12px/);
  assert.match(css, /\.modal-list\s*\{[^}]*padding:\s*10px 12px/);
  assert.match(css, /\.video-grid\s*\{[^}]*padding:\s*10px 12px/);
});

test('Search screen renders compact on-screen mic key and voice controller handles input', () => {
  assert.ok(KB_ROWS.some((row) => row.includes('NÓI')));
  const store = createStore({ getItem: () => null, setItem() {} });
  const html = renderSearchScreen({
    focusZone: 'KB',
    kbRow: 0,
    kbCol: 0,
    searchRaw: '',
    searchSuggests: [],
    searchShowResults: false,
    voiceListening: false,
    voiceInterim: '',
  }, store);
  assert.match(html, /🎤 Nói/);

  const listeningHtml = renderSearchScreen({
    focusZone: 'KB',
    kbRow: 0,
    kbCol: 0,
    searchRaw: '',
    searchSuggests: [],
    searchShowResults: false,
    voiceListening: true,
    voiceInterim: 'nhạc trẻ',
  }, store);
  assert.match(listeningHtml, /nhạc trẻ/);

  assert.equal(isVoiceSearchSupported({}), false);
  assert.equal(isVoiceSearchSupported({ webkitSpeechRecognition: function () {} }), true);

  let fakeInstance = null;
  class FakeSpeechRecognition {
    constructor() { fakeInstance = this; }
    start() { this.onstart?.(); }
    stop() { this.onend?.(); }
  }

  const events = [];
  const ctrl = createVoiceSearchController({
    onStart: () => events.push('start'),
    onInterim: (t) => events.push(`interim:${t}`),
    onResult: (t) => events.push(`result:${t}`),
    onEnd: () => events.push('end'),
  }, { SpeechRecognitionCtor: FakeSpeechRecognition, lang: 'vi-VN' });

  assert.equal(ctrl.start(), true);
  assert.equal(ctrl.isListening(), true);
  assert.equal(fakeInstance.lang, 'vi-VN');

  fakeInstance.onresult({ results: [{ isFinal: false, 0: { transcript: 'nhạc' } }] });
  fakeInstance.onresult({ results: [{ isFinal: true, 0: { transcript: 'nhạc trẻ remix' } }] });
  assert.deepEqual(events, ['start', 'interim:nhạc', 'result:nhạc trẻ remix']);
  assert.equal(ctrl.isListening(), false);
});

test('CH_UP focuses CHIPS and CH_DOWN focuses MINI/NAV for Left/Right navigation, while Home GRID stays in cards', () => {
  const appJs = readFileSync('src/app.js', 'utf8');
  const chUpMatch = appJs.match(/if \(action === 'CH_UP'\) \{[\s\S]*?state\.focusZone = 'CHIPS';[\s\S]*?\}/);
  const chDownMatch = appJs.match(/if \(action === 'CH_DOWN'\) \{[\s\S]*?hasMiniPlayer\(\)[\s\S]*?state\.focusZone = 'NAV';[\s\S]*?\}/);
  assert.ok(chUpMatch);
  assert.ok(chDownMatch);

  const homeBlock = appJs.match(/if \(state\.screen === 'SC_HOME'\) \{[\s\S]*?if \(state\.screen === 'SC_SEARCH'\)/)?.[0] || '';
  assert.ok(homeBlock.length > 0);
  assert.equal(homeBlock.includes("mv.edge === 'UP'"), false);
  assert.equal(homeBlock.includes("mv.edge === 'DOWN'"), false);
});

test('Audio-only cover renders video thumbnail background and framed album art', () => {
  const html = readFileSync('index.html', 'utf8');
  assert.match(html, /id="audio-only-bg"/);
  assert.match(html, /id="audio-only-thumb"/);

  const css = readFileSync('src/ui/themes.css', 'utf8');
  assert.match(css, /\.audio-only-bg\s*\{/);
  assert.match(css, /\.audio-only-thumb\s*\{/);

  const appJs = readFileSync('src/app.js', 'utf8');
  assert.match(appJs, /function updateAudioOnlyCover\(/);
});

test('Search screen renders native <input> for Tizen IME / keyboard fallback', () => {
  const store = createStore({ getItem: () => null, setItem() {} });
  const html = renderSearchScreen({
    focusZone: 'KB',
    kbRow: 0,
    kbCol: 0,
    searchRaw: '',
    searchSuggests: [],
    searchShowResults: false,
    nativeInputActive: true,
    nativeInputValue: 'nhạc vàng',
  }, store);
  assert.match(html, /id="native-search-input"/);
  assert.match(html, /value="nhạc vàng"/);
});
