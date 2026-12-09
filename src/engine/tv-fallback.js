// TV Fallback Resolver: TVHTML5 (with Web Worker decipher), ANDROID_VR, and IOS
// Handles "Made for Kids" cartoons and ciphered streams rejected by VISIONOS.

import { timedFetch } from './net.js';
import { warmupVisitorData, extractCaptions, parseChaptersFromDescription, parseStoryboardSpec } from './innertube-fast.js';

const TV_CLIENT_VERSION = '5.20260707';
const TV_CLIENT = {
  clientName: 'TVHTML5',
  clientVersion: TV_CLIENT_VERSION,
  deviceMake: 'Samsung',
  deviceModel: 'UA43U8500H',
  osName: 'Tizen',
  osVersion: '8.0.0',
  userAgent: 'Mozilla/5.0 (SMART-TV; Linux; Tizen 8.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/108.0.5359.125 TV Safari/537.36',
};

let tvInitPromise = null;

function createWorkerClient({
  workerFactory = () => new Worker(globalThis.__WENYA_WORKER_URL__ || 'dist/decipher-worker.js'),
  loadTimeout = 35000,
  solveTimeout = 8000,
} = {}) {
  const worker = workerFactory();
  const pending = new Map();
  const cache = new Map();
  let nextId = 0;
  let stopped = false;
  let preparation = null;

  const stop = (message = 'Decipher worker stopped') => {
    if (stopped) return;
    stopped = true;
    try { worker.terminate(); } catch { /* ignore */ }
    for (const p of pending.values()) {
      clearTimeout(p.timer);
      p.reject(Error(message));
    }
    pending.clear();
    cache.clear();
  };

  worker.addEventListener('message', (event) => {
    const p = pending.get(event.data?.id);
    if (!p) return;
    pending.delete(event.data.id);
    clearTimeout(p.timer);
    if (event.data.error) p.reject(Error('Decipher failed'));
    else p.resolve(event.data.result);
  });

  worker.addEventListener('error', () => stop('Decipher worker error'));

  const request = (type, data, timeout) => new Promise((resolve, reject) => {
    if (stopped) { reject(Error('Worker stopped')); return; }
    const id = ++nextId;
    const timer = setTimeout(() => stop('Worker timed out'), timeout);
    pending.set(id, { resolve, reject, timer });
    try {
      worker.postMessage({ id, type, ...data });
    } catch {
      stop('Worker postMessage failed');
    }
  });

  const solve = async (operation, value) => {
    const key = `${operation}:${value}`;
    if (cache.has(key)) return cache.get(key);
    const result = await request('solve', { operation, value }, solveTimeout);
    cache.set(key, result);
    return result;
  };

  return {
    prepare(source) {
      preparation ??= request('prepare', { source }, loadTimeout).catch((e) => {
        stop();
        throw e;
      });
      return preparation;
    },
    async decipher(rawUrl, cipher) {
      await preparation;
      const params = cipher ? new URLSearchParams(cipher) : null;
      const url = new URL(params?.get('url') || rawUrl);
      if (params?.get('s')) {
        const field = params.get('sp') || 'signature';
        url.searchParams.set(field, await solve('sig', params.get('s')));
      }
      if (url.searchParams.has('n')) {
        url.searchParams.set('n', await solve('n', url.searchParams.get('n')));
      }
      return url.href;
    },
    destroy: () => stop(),
  };
}

async function initTvPlayerScript(request, storage) {
  if (!tvInitPromise) {
    tvInitPromise = (async () => {
      const { visitor } = await warmupVisitorData({ request, storage });
      const tvRes = await request('https://www.youtube.com/tv', {}, 12000);
      if (!tvRes.ok) throw Error(`TV page HTTP ${tvRes.status}`);
      const tvHtml = await tvRes.text();
      const playerPath = tvHtml.match(/\/s\/player\/[A-Za-z0-9_-]+\/[A-Za-z0-9_./-]+\.js/)?.[0];
      if (!playerPath) throw Error('Không tìm thấy script YouTube TV.');
      const jsRes = await request(`https://www.youtube.com${playerPath}`, {}, 18000);
      if (!jsRes.ok) throw Error(`TV script HTTP ${jsRes.status}`);
      const script = await jsRes.text();
      const timestamp = Number(script.match(/(?:signatureTimestamp|sts)\s*:\s*(\d{5,8})/)?.[1]);
      if (!Number.isSafeInteger(timestamp) || timestamp <= 0) {
        throw Error('Không tìm thấy signatureTimestamp của TV.');
      }
      return { visitor, timestamp, script };
    })().catch((err) => {
      tvInitPromise = null;
      throw err;
    });
  }
  return tvInitPromise;
}

async function resolveWithTvHtml5(videoId, { request, storage, workerFactory }) {
  const { visitor, timestamp, script } = await initTvPlayerScript(request, storage);
  const res = await request('https://www.youtube.com/youtubei/v1/player?prettyPrint=false', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-YouTube-Client-Name': '7',
      'X-YouTube-Client-Version': TV_CLIENT_VERSION,
      ...(visitor ? { 'X-Goog-Visitor-Id': visitor } : {}),
    },
    body: JSON.stringify({
      context: {
        client: {
          ...TV_CLIENT,
          hl: 'vi',
          gl: 'VN',
          ...(visitor ? { visitorData: visitor } : {}),
        },
      },
      videoId,
      contentCheckOk: true,
      racyCheckOk: true,
      playbackContext: {
        contentPlaybackContext: {
          html5Preference: 'HTML5_PREF_WANTS',
          signatureTimestamp: timestamp,
        },
      },
    }),
  }, 12000);

  if (!res.ok) throw Error(`TVHTML5 HTTP ${res.status}`);
  const data = await res.json();
  if (data?.playabilityStatus?.status !== 'OK') {
    throw Error(data?.playabilityStatus?.reason || 'TVHTML5 bị từ chối.');
  }

  let worker = null;
  const adaptiveFormats = [];
  const muxedFormats = [];

  try {
    const processList = async (list, target) => {
      for (const fmt of list || []) {
        if (fmt.drmFamilies?.length || fmt.drmTrackType) continue;
        const cipher = fmt.signatureCipher || fmt.cipher;
        const raw = fmt.url || '';
        if (!cipher && !raw) continue;
        const needsSolver = !!cipher || /[?&]n=/.test(raw);
        let url = raw;
        if (needsSolver) {
          if (!worker) {
            worker = createWorkerClient({ workerFactory });
            await worker.prepare(script);
          }
          url = await worker.decipher(raw, cipher);
        }
        target.push({ ...fmt, url });
      }
    };
    await processList(data?.streamingData?.adaptiveFormats, adaptiveFormats);
    await processList(data?.streamingData?.formats, muxedFormats);
  } finally {
    worker?.destroy();
  }

  return normalizeFallbackResult('TVHTML5', videoId, data, adaptiveFormats, muxedFormats);
}

async function resolveWithMobileClient(clientProfile, videoId, request, storage) {
  const { visitor } = await warmupVisitorData({ request, storage });
  const res = await request('https://www.youtube.com/youtubei/v1/player?prettyPrint=false', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-YouTube-Client-Name': clientProfile.headerId,
      'X-YouTube-Client-Version': clientProfile.client.clientVersion,
      ...(visitor ? { 'X-Goog-Visitor-Id': visitor } : {}),
    },
    body: JSON.stringify({
      context: {
        client: {
          ...clientProfile.client,
          hl: 'vi',
          gl: 'VN',
          ...(visitor ? { visitorData: visitor } : {}),
        },
      },
      videoId,
      contentCheckOk: true,
      racyCheckOk: true,
    }),
  }, 10000);

  if (!res.ok) throw Error(`${clientProfile.client.clientName} HTTP ${res.status}`);
  const data = await res.json();
  if (data?.playabilityStatus?.status !== 'OK') {
    throw Error(data?.playabilityStatus?.reason || `${clientProfile.client.clientName} bị từ chối.`);
  }
  const adaptiveFormats = (data?.streamingData?.adaptiveFormats || []).filter((f) => f.url);
  const muxedFormats = (data?.streamingData?.formats || []).filter((f) => f.url);
  return normalizeFallbackResult(clientProfile.client.clientName, videoId, data, adaptiveFormats, muxedFormats);
}

const MOBILE_CLIENTS = [
  {
    headerId: '5',
    client: {
      clientName: 'IOS',
      clientVersion: '20.10.4',
      deviceMake: 'Apple',
      deviceModel: 'iPhone16,2',
      osName: 'iPhone',
      osVersion: '18.3.2.22D82',
    },
  },
  {
    headerId: '28',
    client: {
      clientName: 'ANDROID_VR',
      clientVersion: '1.62.27',
      deviceMake: 'Oculus',
      deviceModel: 'Quest 3',
      osName: 'Android',
      osVersion: '12L',
      androidSdkVersion: 32,
    },
  },
];

function normalizeFallbackResult(clientName, videoId, data, adaptiveFormats, muxedFormats) {
  const vd = data.videoDetails || {};
  const sd = data.streamingData || {};
  const hlsManifestUrl = sd.hlsManifestUrl || '';
  if (!hlsManifestUrl && !adaptiveFormats.length && !muxedFormats.length) {
    throw Error(`${clientName} không có luồng phát.`);
  }
  const duration = Number(vd.lengthSeconds || 0);
  return {
    ok: true,
    client: clientName,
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

export async function tvFallbackResolve(videoId, {
  request = timedFetch,
  storage = globalThis.localStorage,
  workerFactory,
} = {}) {
  const errors = [];
  for (const profile of MOBILE_CLIENTS) {
    try {
      return await resolveWithMobileClient(profile, videoId, request, storage);
    } catch (e) {
      errors.push(e.message);
    }
  }
  try {
    return await resolveWithTvHtml5(videoId, { request, storage, workerFactory });
  } catch (e) {
    errors.push(e.message);
  }
  throw Error(errors[errors.length - 1] || 'Không thể lấy luồng phát cho video này.');
}
