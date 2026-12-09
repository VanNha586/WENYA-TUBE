// SponsorBlock API integration
import { timedFetch } from './net.js';

export const SPONSOR_CATEGORIES = ['sponsor', 'selfpromo', 'interaction', 'intro', 'outro', 'music_offtopic'];

export function normalizeSponsorSegments(rawList, duration = Infinity) {
  if (!Array.isArray(rawList)) return [];
  return rawList
    .map((item) => {
      const [start, end] = item?.segment || [];
      if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start || start >= duration) return null;
      return {
        uuid: item.UUID || `${start}-${end}`,
        category: item.category || 'sponsor',
        start: Math.max(0, start),
        end: Math.min(duration, end),
      };
    })
    .filter(Boolean)
    .sort((a, b) => a.start - b.start);
}

export async function fetchSponsorSegments(videoId, duration = Infinity, categories = ['sponsor', 'selfpromo'], request = timedFetch) {
  if (!/^[\w-]{11}$/.test(videoId)) return [];
  try {
    const url = `https://sponsor.ajay.app/api/skipSegments?videoID=${encodeURIComponent(videoId)}&categories=${encodeURIComponent(JSON.stringify(categories))}`;
    const res = await request(url, {}, 5000);
    if (!res.ok) return [];
    const data = await res.json();
    return normalizeSponsorSegments(data, duration);
  } catch {
    return [];
  }
}

export function findActiveSponsorSegment(segments, currentTime, skippedSet) {
  for (const seg of segments || []) {
    if (skippedSet?.has(seg.uuid)) continue;
    if (currentTime >= seg.start && currentTime < seg.end - 0.5) {
      return seg;
    }
  }
  return null;
}
