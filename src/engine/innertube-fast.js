// Wenya Fast Engine: Direct InnerTube API (VISIONOS player + WEB search/browse/next)
// Ported and optimized from SpringThong/NXT-Retro-Tube/src/innertube.c

import { timedFetch } from './net.js';

const VISIONOS_UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 15_7_3) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15';
const WEB_CLIENT_VERSION_FALLBACK = '2.20260708.00.00';
const VISITOR_CACHE_KEY = 'wenya_tube_v1_visitor';
const VISITOR_TTL_MS = 5 * 24 * 3600 * 1000;

let memVisitor = '';
let memWebVersion = WEB_CLIENT_VERSION_FALLBACK;

function loadVisitorCache(storage = globalThis.localStorage) {
  if (memVisitor) return { visitor: memVisitor, webVersion: memWebVersion };
  try {
    const raw = storage?.getItem(VISITOR_CACHE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed?.visitor && Date.now() - (parsed.at || 0) < VISITOR_TTL_MS) {
        memVisitor = parsed.visitor;
        memWebVersion = parsed.webVersion || WEB_CLIENT_VERSION_FALLBACK;
        return { visitor: memVisitor, webVersion: memWebVersion };
      }
    }
  } catch { /* ignore */ }
  return { visitor: '', webVersion: memWebVersion };
}

function saveVisitorCache(visitor, webVersion, storage = globalThis.localStorage) {
  if (!visitor) return;
  memVisitor = visitor;
  if (webVersion) memWebVersion = webVersion;
  try {
    storage?.setItem(VISITOR_CACHE_KEY, JSON.stringify({
      visitor: memVisitor,
      webVersion: memWebVersion,
      at: Date.now(),
    }));
  } catch { /* ignore */ }
}

export function resetVisitorMemoryForTest() {
  memVisitor = '';
  memWebVersion = WEB_CLIENT_VERSION_FALLBACK;
}

export async function warmupVisitorData({ force = false, request = timedFetch, storage = globalThis.localStorage } = {}) {
  const cached = loadVisitorCache(storage);
  if (cached.visitor && !force) return cached;

  try {
    const res = await request('https://www.youtube.com/?hl=vi&gl=VN', {
      headers: {
        'Accept-Language': 'vi-VN,vi;q=0.9,en-US;q=0.8',
        Cookie: 'CONSENT=YES+1; SOCS=CAI',
      },
    }, 12000);
    if (!res.ok) return cached;
    const html = await res.text();
    const vis = html.match(/"VISITOR_DATA":"([^"]+)"/)?.[1] || html.match(/"visitorData":"([^"]+)"/)?.[1] || '';
    const wv = html.match(/"INNERTUBE_CLIENT_VERSION":"([^"]+)"/)?.[1] || WEB_CLIENT_VERSION_FALLBACK;
    if (vis) saveVisitorCache(vis, wv, storage);
    return { visitor: vis || cached.visitor, webVersion: wv };
  } catch {
    return cached;
  }
}

export function runText(obj) {
  if (!obj) return '';
  if (typeof obj === 'string') return obj;
  if (obj.simpleText) return obj.simpleText;
  if (Array.isArray(obj.runs)) return obj.runs.map((r) => r.text || '').join('');
  return '';
}

export function parseDurationText(str) {
  if (!str) return 0;
  const parts = String(str).trim().split(':').map((x) => Number(x));
  if (!parts.length || parts.some((n) => !Number.isFinite(n))) return 0;
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  return parts[0];
}

export function parseCountDigits(str) {
  if (!str) return 0;
  const digits = String(str).replace(/[^\d]/g, '');
  return digits ? Number(digits) : 0;
}

export function parseChaptersFromDescription(desc) {
  if (!desc) return [];
  const chapters = [];
  let last = -1;
  for (const rawLine of String(desc).split('\n')) {
    const line = rawLine.trim();
    const m = line.match(/^(?:[-•\[]\s*)?(\d{1,2}:\d{2}(?::\d{2})?)\]?\s*[-–—:|)]*\s*(.+)$/);
    if (!m) continue;
    const t = parseDurationText(m[1]);
    const title = m[2].trim();
    if (t >= 0 && t > last && title) {
      chapters.push({ time: t, title: title.slice(0, 72) });
      last = t;
    }
    if (chapters.length >= 48) break;
  }
  if (chapters.length < 3 || chapters[0].time !== 0) return [];
  return chapters;
}

function findAvatarUrl(node, depth = 0) {
  if (!node || depth > 8) return '';
  if (typeof node === 'string') {
    return /(yt3\.|ggpht\.com|googleusercontent\.com)/.test(node) ? node : '';
  }
  if (Array.isArray(node)) {
    for (const item of node) {
      const hit = findAvatarUrl(item, depth + 1);
      if (hit) return hit;
    }
    return '';
  }
  if (typeof node === 'object') {
    for (const val of Object.values(node)) {
      const hit = findAvatarUrl(val, depth + 1);
      if (hit) return hit;
    }
  }
  return '';
}

function normalizeVideoRenderer(v) {
  const id = v?.videoId;
  if (!id || id.length !== 11) return null;
  const title = runText(v.title);
  if (!title) return null;

  const owner = v.ownerText || v.longBylineText || v.shortBylineText;
  const run0 = owner?.runs?.[0];
  const channel = run0?.text || runText(owner) || '';
  const channelId = run0?.navigationEndpoint?.browseEndpoint?.browseId || '';
  const avatar = findAvatarUrl(v.channelThumbnailSupportedRenderers || v.avatar);

  const lenText = runText(v.lengthText);
  const viewText = runText(v.viewCountText || v.shortViewCountText);
  const badges = v.badges || [];
  const isLive = badges.some((b) => /LIVE/i.test(b?.metadataBadgeRenderer?.style || '')) ||
    (!lenText && /(watching|đang xem)/i.test(viewText));

  return {
    id,
    title,
    channel,
    channelId,
    avatar,
    duration: parseDurationText(lenText),
    views: parseCountDigits(viewText),
    live: isLive,
  };
}

function normalizeGridOrPlaylistVideo(v) {
  const id = v?.videoId;
  if (!id || id.length !== 11) return null;
  const title = runText(v.title);
  if (!title) return null;

  const owner = v.shortBylineText || v.longBylineText;
  const run0 = owner?.runs?.[0];
  const channel = run0?.text || runText(owner) || '';
  const channelId = run0?.navigationEndpoint?.browseEndpoint?.browseId || '';
  const lenText = runText(v.lengthText);
  const viewText = runText(v.viewCountText || v.shortViewCountText);
  const badges = v.badges || [];
  const isLive = badges.some((b) => /LIVE/i.test(b?.metadataBadgeRenderer?.style || '')) ||
    (!lenText && /(watching|đang xem)/i.test(viewText));

  return {
    id,
    title,
    channel,
    channelId,
    avatar: '',
    duration: parseDurationText(lenText),
    views: parseCountDigits(viewText),
    live: isLive,
  };
}

function normalizeCompactVideo(v) {
  const id = v?.videoId;
  if (!id || id.length !== 11) return null;
  const title = runText(v.title);
  if (!title) return null;
  const owner = v.longBylineText || v.shortBylineText;
  const run0 = owner?.runs?.[0];
  return {
    id,
    title,
    channel: run0?.text || runText(owner) || '',
    channelId: run0?.navigationEndpoint?.browseEndpoint?.browseId || '',
    avatar: findAvatarUrl(v.channelThumbnail),
    duration: parseDurationText(runText(v.lengthText)),
    views: parseCountDigits(runText(v.viewCountText || v.shortViewCountText)),
    live: (v.badges || []).some((b) => /LIVE/i.test(b?.metadataBadgeRenderer?.style || '')),
  };
}

function walkBrowseItems(node, items, playlists, state, depth = 0) {
  if (!node || depth > 35) return;
  if (Array.isArray(node)) {
    for (const item of node) walkBrowseItems(item, items, playlists, state, depth + 1);
    return;
  }
  if (typeof node !== 'object') return;

  if (node.videoRenderer) {
    const item = normalizeVideoRenderer(node.videoRenderer);
    if (item) items.push(item);
    return;
  }
  if (node.gridVideoRenderer) {
    const item = normalizeGridOrPlaylistVideo(node.gridVideoRenderer);
    if (item) items.push(item);
    return;
  }
  if (node.playlistVideoRenderer) {
    const item = normalizeGridOrPlaylistVideo(node.playlistVideoRenderer);
    if (item) items.push(item);
    return;
  }
  if (node.compactVideoRenderer) {
    const item = normalizeCompactVideo(node.compactVideoRenderer);
    if (item) items.push(item);
    return;
  }
  if (node.gridPlaylistRenderer || node.lockupViewModel) {
    const gp = node.gridPlaylistRenderer;
    if (gp?.playlistId) {
      const title = runText(gp.title);
      const thumb = gp.thumbnail?.thumbnails?.[0]?.url || '';
      const vidMatch = thumb.match(/\/vi(?:_webp)?\/([0-9A-Za-z_-]{11})\//);
      playlists.push({
        id: vidMatch?.[1] || '',
        playlistId: gp.playlistId,
        title,
        count: parseCountDigits(runText(gp.videoCountText)),
      });
      return;
    }
  }
  if (node.continuationItemRenderer) {
    const tok = node.continuationItemRenderer?.continuationEndpoint?.continuationCommand?.token;
    if (tok && !state.continuation) state.continuation = tok;
    return;
  }

  for (const val of Object.values(node)) {
    walkBrowseItems(val, items, playlists, state, depth + 1);
  }
}

export async function searchVideos(query, {
  newest = false,
  filterSp = '',
  continuation = '',
  safetyMode = false,
  request = timedFetch,
  storage = globalThis.localStorage,
} = {}) {
  const { visitor, webVersion } = await warmupVisitorData({ request, storage });
  const body = {
    context: {
      client: {
        clientName: 'WEB',
        clientVersion: webVersion,
        hl: 'vi',
        gl: 'VN',
        ...(visitor ? { visitorData: visitor } : {}),
      },
      ...(safetyMode ? { user: { enableSafetyMode: true } } : {}),
    },
  };
  if (continuation) {
    body.continuation = continuation;
  } else {
    body.query = String(query || '').trim();
    if (filterSp) body.params = filterSp;
    else if (newest) body.params = 'CAISAhAB';
    else body.params = 'EgIQAQ%3D%3D';
  }

  const res = await request('https://www.youtube.com/youtubei/v1/search?prettyPrint=false', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-YouTube-Client-Name': '1',
      'X-YouTube-Client-Version': webVersion,
      ...(visitor ? { 'X-Goog-Visitor-Id': visitor } : {}),
    },
    body: JSON.stringify(body),
  }, 14000);

  if (!res.ok) throw Error(`Tìm kiếm thất bại (HTTP ${res.status})`);
  const data = await res.json();
  const items = [];
  const state = { continuation: '' };
  walkBrowseItems(data, items, [], state);
  const seen = new Set();
  const unique = items.filter((v) => !seen.has(v.id) && seen.add(v.id));
  return { items: unique, continuation: state.continuation };
}

export async function browseChannel(channelId, {
  tab = 'videos',
  continuation = '',
  request = timedFetch,
  storage = globalThis.localStorage,
} = {}) {
  const { visitor, webVersion } = await warmupVisitorData({ request, storage });
  const body = {
    context: {
      client: {
        clientName: 'WEB',
        clientVersion: webVersion,
        hl: 'vi',
        gl: 'VN',
        ...(visitor ? { visitorData: visitor } : {}),
      },
    },
  };
  if (continuation) {
    body.continuation = continuation;
  } else {
    body.browseId = channelId;
    // Standard YouTube params for Videos ("EgZ2aWRlb3PyBgQKAjoA") and Playlists ("EglwbGF5bGlzdHPyBgQKAkIA")
    body.params = tab === 'playlists' ? 'EglwbGF5bGlzdHPyBgQKAkIA' : 'EgZ2aWRlb3PyBgQKAjoA';
  }

  const res = await request('https://www.youtube.com/youtubei/v1/browse?prettyPrint=false', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-YouTube-Client-Name': '1',
      'X-YouTube-Client-Version': webVersion,
      ...(visitor ? { 'X-Goog-Visitor-Id': visitor } : {}),
    },
    body: JSON.stringify(body),
  }, 14000);

  if (!res.ok) throw Error(`Không tải được kênh (HTTP ${res.status})`);
  const data = await res.json();
  const items = [];
  const playlists = [];
  const state = { continuation: '' };
  walkBrowseItems(data, items, playlists, state);
  return { items, playlists, continuation: state.continuation };
}

export async function browsePlaylist(playlistId, {
  continuation = '',
  request = timedFetch,
  storage = globalThis.localStorage,
} = {}) {
  const { visitor, webVersion } = await warmupVisitorData({ request, storage });
  const cleanId = String(playlistId || '').startsWith('VL') ? playlistId : `VL${playlistId}`;
  const body = {
    context: {
      client: {
        clientName: 'WEB',
        clientVersion: webVersion,
        hl: 'vi',
        gl: 'VN',
        ...(visitor ? { visitorData: visitor } : {}),
      },
    },
    ...(continuation ? { continuation } : { browseId: cleanId }),
  };

  const res = await request('https://www.youtube.com/youtubei/v1/browse?prettyPrint=false', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-YouTube-Client-Name': '1',
      'X-YouTube-Client-Version': webVersion,
      ...(visitor ? { 'X-Goog-Visitor-Id': visitor } : {}),
    },
    body: JSON.stringify(body),
  }, 14000);

  if (!res.ok) throw Error(`Không tải được danh sách phát (HTTP ${res.status})`);
  const data = await res.json();
  const items = [];
  const state = { continuation: '' };
  walkBrowseItems(data, items, [], state);
  return { items, continuation: state.continuation };
}

export async function fetchRelated(videoId, {
  request = timedFetch,
  storage = globalThis.localStorage,
} = {}) {
  const { visitor, webVersion } = await warmupVisitorData({ request, storage });
  const body = {
    context: {
      client: {
        clientName: 'WEB',
        clientVersion: webVersion,
        hl: 'vi',
        gl: 'VN',
        ...(visitor ? { visitorData: visitor } : {}),
      },
    },
    videoId,
  };

  const res = await request('https://www.youtube.com/youtubei/v1/next?prettyPrint=false', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-YouTube-Client-Name': '1',
      'X-YouTube-Client-Version': webVersion,
      ...(visitor ? { 'X-Goog-Visitor-Id': visitor } : {}),
    },
    body: JSON.stringify(body),
  }, 12000);

  if (!res.ok) return [];
  const data = await res.json();
  const items = [];
  const state = { continuation: '' };
  walkBrowseItems(data?.contents?.twoColumnWatchNextResults?.secondaryResults || data, items, [], state);
  const seen = new Set([videoId]);
  return items.filter((v) => !seen.has(v.id) && seen.add(v.id)).slice(0, 20);
}

export async function fetchSuggestions(query, { request = timedFetch } = {}) {
  const q = String(query || '').trim();
  if (!q) return [];
  try {
    const url = `https://suggestqueries.google.com/complete/search?client=firefox&ds=yt&hl=vi&q=${encodeURIComponent(q)}`;
    const res = await request(url, {}, 5000);
    if (!res.ok) return [];
    const data = await res.json();
    return Array.isArray(data?.[1]) ? data[1].slice(0, 8) : [];
  } catch {
    return [];
  }
}

export function extractCaptions(playerJson) {
  const tracks = playerJson?.captions?.playerCaptionsTracklistRenderer?.captionTracks || [];
  return tracks.slice(0, 16).map((t) => {
    const base = t.baseUrl || '';
    const url = base.startsWith('/') ? `https://www.youtube.com${base}` : base;
    return {
      lang: t.languageCode || '',
      name: runText(t.name) || t.languageCode || '',
      url,
      asr: t.kind === 'asr',
      translatable: t.isTranslatable !== false,
    };
  }).filter((t) => t.url && t.lang);
}

export function parseStoryboardSpec(spec, durationSec) {
  if (!spec || !durationSec) return null;
  const parts = String(spec).split('|');
  if (parts.length < 2) return null;
  let best = null;
  let bestIdx = -1;
  let bestW = 0;
  for (let i = 1; i < parts.length; i++) {
    const w = parseInt(parts[i], 10);
    if (w <= 220 && w > bestW) {
      bestW = w;
      best = parts[i];
      bestIdx = i - 1;
    }
  }
  if (!best) return null;
  const [w, h, count, cols, rows, ms, name, sigh] = best.split('#');
  const wi = Number(w), hi = Number(h), cnt = Number(count), c = Number(cols), r = Number(rows), intervalMs = Number(ms);
  if (!wi || !hi || !cnt || !c || !r) return null;
  let url = parts[0].replace(/\$L/g, String(bestIdx)).replace(/\$N/g, name || 'M$M');
  if (sigh) url += `&sigh=${sigh}`;
  const intervalSec = intervalMs > 0 ? intervalMs / 1000 : durationSec / cnt;
  return { url, width: wi, height: hi, cols: c, rows: r, count: cnt, intervalSec };
}

async function callVisionOsPlayer(videoId, visitor, request) {
  const payload = {
    context: {
      client: {
        clientName: 'VISIONOS',
        clientVersion: '1.02',
        deviceMake: 'Apple',
        deviceModel: 'RealityDevice17,1',
        userAgent: VISIONOS_UA,
        osName: 'visionOS',
        osVersion: '26.5.23O471',
        hl: 'vi',
        gl: 'VN',
        ...(visitor ? { visitorData: visitor } : {}),
      },
    },
    videoId,
    playbackContext: { contentPlaybackContext: { html5Preference: 'HTML5_PREF_WANTS' } },
    contentCheckOk: true,
    racyCheckOk: true,
  };

  const res = await request('https://www.youtube.com/youtubei/v1/player?prettyPrint=false', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-YouTube-Client-Name': '101',
      'X-YouTube-Client-Version': '1.02',
      ...(visitor ? { 'X-Goog-Visitor-Id': visitor } : {}),
    },
    body: JSON.stringify(payload),
  }, 10000);

  if (!res.ok) throw Error(`VISIONOS player HTTP ${res.status}`);
  return res.json();
}

export async function fastResolvePlayer(videoId, {
  request = timedFetch,
  storage = globalThis.localStorage,
} = {}) {
  if (!/^[\w-]{11}$/.test(videoId)) throw Error('Mã video không hợp lệ.');

  let { visitor } = loadVisitorCache(storage);
  let data = await callVisionOsPlayer(videoId, visitor, request);
  let status = data?.playabilityStatus?.status;

  if (status === 'LOGIN_REQUIRED') {
    const given = data?.responseContext?.visitorData;
    if (!visitor && given) {
      saveVisitorCache(given, '', storage);
      visitor = given;
    } else {
      const warmed = await warmupVisitorData({ force: true, request, storage });
      visitor = warmed.visitor;
    }
    if (visitor) {
      data = await callVisionOsPlayer(videoId, visitor, request);
      status = data?.playabilityStatus?.status;
    }
  }

  if (status !== 'OK') {
    return {
      ok: false,
      needsFallback: true,
      status: status || 'ERROR',
      reason: data?.playabilityStatus?.reason || 'Cần luồng dự phòng TV.',
    };
  }

  const vd = data.videoDetails || {};
  const sd = data.streamingData || {};
  const adaptiveFormats = (sd.adaptiveFormats || []).filter((f) => f.url && !/[?&]n=/.test(f.url));
  const muxedFormats = (sd.formats || []).filter((f) => f.url && !/[?&]n=/.test(f.url));
  const hlsManifestUrl = sd.hlsManifestUrl || '';

  if (!hlsManifestUrl && !adaptiveFormats.length && !muxedFormats.length) {
    return {
      ok: false,
      needsFallback: true,
      status: 'CIPHERED',
      reason: 'Video cần giải mã chữ ký TV.',
    };
  }

  const duration = Number(vd.lengthSeconds || 0);
  return {
    ok: true,
    client: 'VISIONOS',
    id: vd.videoId || videoId,
    title: vd.title || '',
    channel: vd.author || '',
    channelId: vd.channelId || '',
    duration,
    views: Number(vd.viewCount || 0),
    live: !!vd.isLive,
    description: (vd.shortDescription || '').slice(0, 3000),
    chapters: parseChaptersFromDescription(vd.shortDescription || ''),
    storyboard: parseStoryboardSpec(data?.storyboards?.playerStoryboardSpecRenderer?.spec, duration),
    captions: extractCaptions(data),
    hlsManifestUrl,
    adaptiveFormats,
    muxedFormats,
  };
}
