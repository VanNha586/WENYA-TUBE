// YouTube json3 subtitle parser, track selector & auto-translation (&tlang=vi)
import { timedFetch } from './net.js';

export function parseJson3Captions(payload) {
  const events = Array.isArray(payload?.events) ? payload.events : [];
  const cues = [];
  for (const ev of events) {
    const startMs = Number(ev.tStartMs);
    const durMs = Number(ev.dDurationMs || 2500);
    if (!Number.isFinite(startMs) || !Array.isArray(ev.segs)) continue;
    const text = ev.segs
      .map((s) => s.utf8 || '')
      .join('')
      .replace(/\s+/g, ' ')
      .trim();
    if (!text) continue;
    cues.push({
      start: startMs / 1000,
      end: (startMs + durMs) / 1000,
      text,
    });
  }
  return cues;
}

export function selectCaptionTrack(tracks, { mode = 'auto', targetLang = 'vi' } = {}) {
  if (!Array.isArray(tracks) || !tracks.length || mode === 'off') return null;

  const exact = tracks.find((t) => t.lang === targetLang && !t.asr)
    || tracks.find((t) => t.lang === targetLang);

  if (mode === 'original') {
    const orig = tracks.find((t) => !t.asr) || tracks[0];
    return { track: orig, url: ensureJson3Url(orig.url), label: orig.name };
  }

  if (exact) {
    if (mode === 'auto') {
      // Same language as user UI -> auto mode stays quiet unless forced to 'always'
      return null;
    }
    return { track: exact, url: ensureJson3Url(exact.url), label: exact.name };
  }

  // Foreign video: translate the best source track into targetLang via YouTube's &tlang=
  const source = tracks.find((t) => t.translatable !== false && !t.asr)
    || tracks.find((t) => t.translatable !== false)
    || tracks[0];

  if (!source) return null;
  let url = ensureJson3Url(source.url);
  if (source.lang !== targetLang && source.translatable !== false) {
    url += (url.includes('?') ? '&' : '?') + `tlang=${encodeURIComponent(targetLang)}`;
  }
  return {
    track: source,
    url,
    label: `${targetLang.toUpperCase()} (dịch từ ${source.name})`,
  };
}

function ensureJson3Url(rawUrl) {
  const u = new URL(rawUrl);
  u.searchParams.set('fmt', 'json3');
  return u.href;
}

export async function loadSubtitles(tracks, opts = {}, request = timedFetch) {
  const picked = selectCaptionTrack(tracks, opts);
  if (!picked) return { cues: [], label: '' };
  try {
    const res = await request(picked.url, {}, 10000);
    if (!res.ok) return { cues: [], label: '' };
    const json = await res.json();
    return { cues: parseJson3Captions(json), label: picked.label };
  } catch {
    return { cues: [], label: '' };
  }
}

export function getCueAt(cues, timeSec) {
  if (!Array.isArray(cues) || !cues.length) return '';
  let lo = 0;
  let hi = cues.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const c = cues[mid];
    if (timeSec < c.start) hi = mid - 1;
    else if (timeSec > c.end) lo = mid + 1;
    else return c.text;
  }
  return '';
}
