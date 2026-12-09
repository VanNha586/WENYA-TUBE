// Pure UI Navigation & Kids Content Filtering Helpers
import { foldVietnamese } from './telex.js';

export function moveGridIndex(current, dir, total, cols = 4) {
  if (total <= 0) return { index: 0, edge: dir };
  const idx = Math.max(0, Math.min(total - 1, current));
  if (dir === 'LEFT') {
    return idx > 0 ? { index: idx - 1, edge: null } : { index: idx, edge: 'LEFT' };
  }
  if (dir === 'RIGHT') {
    return idx + 1 < total ? { index: idx + 1, edge: null } : { index: idx, edge: 'RIGHT' };
  }
  if (dir === 'UP') {
    return idx - cols >= 0 ? { index: idx - cols, edge: null } : { index: idx, edge: 'UP' };
  }
  if (dir === 'DOWN') {
    return idx + cols < total ? { index: idx + cols, edge: null } : { index: idx, edge: 'DOWN' };
  }
  return { index: idx, edge: null };
}

export function isKidsQueryBlocked(query, kids) {
  if (!kids?.enabled || !kids.words?.length) return false;
  const q = foldVietnamese(query);
  return kids.words.some((w) => {
    const fw = foldVietnamese(w);
    return fw && q.includes(fw);
  });
}

export function filterVideosForKids(items, kids) {
  if (!kids?.enabled) return items || [];
  const approvedSet = new Set((kids.approved || []).map((c) => c.id));
  const words = (kids.words || []).map(foldVietnamese).filter(Boolean);

  return (items || []).filter((v) => {
    if (kids.approvedOnly && approvedSet.size > 0 && !approvedSet.has(v.channelId)) {
      return false;
    }
    if (words.length) {
      const hay = foldVietnamese(`${v.title || ''} ${v.channel || ''}`);
      if (words.some((w) => hay.includes(w))) return false;
    }
    return true;
  });
}
