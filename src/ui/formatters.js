// Shared UI formatting and Retro Video Card HTML helpers

export function escapeHtml(str) {
  return String(str || '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}

export function formatDuration(seconds) {
  const s = Math.max(0, Math.floor(Number(seconds || 0)));
  if (!s) return '';
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  const pad = (n) => (n < 10 ? '0' + n : String(n));
  return h > 0 ? `${h}:${pad(m)}:${pad(rem)}` : `${m}:${pad(rem)}`;
}

export function formatViews(views, live = false) {
  const n = Number(views || 0);
  if (live) return n > 0 ? `${n.toLocaleString('vi-VN')} đang xem` : 'Đang phát trực tiếp';
  if (!n) return '';
  if (n >= 1e9) return `${(n / 1e9).toFixed(1).replace('.0', '')} tỷ lượt xem`;
  if (n >= 1e6) return `${(n / 1e6).toFixed(1).replace('.0', '')} Tr lượt xem`;
  if (n >= 1e3) return `${Math.round(n / 1e3)} N lượt xem`;
  return `${n} lượt xem`;
}

const AVATAR_PALETTE = ['#C0392B', '#D35400', '#16A085', '#2980B9', '#8E44AD', '#27AE60', '#E67E22', '#2C3E50'];

export function avatarColor(name) {
  const s = String(name || 'W');
  let hash = 0;
  for (let i = 0; i < s.length; i++) hash = (hash * 31 + s.charCodeAt(i)) | 0;
  return AVATAR_PALETTE[Math.abs(hash) % AVATAR_PALETTE.length];
}

export function initials(name) {
  const parts = String(name || 'WT').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return 'WT';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export function thumbUrl(videoId) {
  return videoId ? `https://i.ytimg.com/vi/${encodeURIComponent(videoId)}/hqdefault.jpg` : '';
}

export function renderVideoCard(v, { focused = false, progress = 0, metaOverride = '', idx = 0 } = {}) {
  const dur = formatDuration(v.duration);
  const views = formatViews(v.views, v.live);
  const meta = metaOverride || [v.channel, views].filter(Boolean).join(' · ');
  const badge = v.live
    ? '<span class="badge-live">TRỰC TIẾP</span>'
    : (dur ? `<span class="badge-duration">${escapeHtml(dur)}</span>` : '');
  const progBar = progress > 0.02
    ? `<div class="card-progress"><div class="card-progress-fill" style="width:${Math.min(100, Math.round(progress * 100))}%"></div></div>`
    : '';
  const avatarHtml = v.avatar
    ? `<img src="${escapeHtml(v.avatar)}" alt="" loading="lazy">`
    : escapeHtml(initials(v.channel));

  return `
    <article class="video-card${focused ? ' focused' : ''}" data-grid-idx="${idx}">
      <div class="thumb-wrap">
        <img src="${escapeHtml(thumbUrl(v.id))}" alt="" loading="lazy">
        ${badge}
        ${progBar}
      </div>
      <div class="card-body">
        <div class="card-avatar" style="background:${avatarColor(v.channel)}">${avatarHtml}</div>
        <div class="card-text">
          <div class="card-title">${escapeHtml(v.title)}</div>
          <div class="card-meta">${escapeHtml(meta)}</div>
        </div>
      </div>
    </article>`;
}
