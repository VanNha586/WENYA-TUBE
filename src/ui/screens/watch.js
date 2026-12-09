// Intermediate Watch Screen (Phương án B — matching NXT-Retro-Tube layout, online-only)
import { escapeHtml, formatDuration, formatViews, avatarColor, initials, thumbUrl } from '../formatters.js';

export const WATCH_ACTIONS = [
  { id: 'fullscreen', label: 'Toàn màn hình' },
  { id: 'playpause', label: 'Phát / Dừng' },
  { id: 'later', label: 'Xem sau' },
  { id: 'playlist', label: 'Playlist' },
  { id: 'quality', label: 'Chất lượng' },
  { id: 'subtitle', label: 'Phụ đề' },
  { id: 'speed', label: 'Tốc độ' },
  { id: 'frame', label: 'Khung hình' },
];

export function renderWatchScreen(state, store, playerCtrl) {
  const v = state.watchVideo;
  if (!v) return '<div class="empty-state"><h3>Chưa chọn video</h3></div>';

  const following = store.isChannelFollowed(v.channelId);
  const later = store.isWatchLater(v.id);
  const choice = playerCtrl?.getCurrentChoice?.();
  const qLabel = choice?.label || 'Tự động';
  const rate = playerCtrl?.getRate?.() || 1;
  const subLabel = state.subLabel || (store.getSettings().subMode === 'off' ? 'Tắt' : 'Tự động');
  const frameFill = playerCtrl?.getTransform?.().frameFill;

  const slotFocused = state.watchZone === 'SLOT';
  const followFocused = state.watchZone === 'FOLLOW';

  const actionButtons = WATCH_ACTIONS.map((act, idx) => {
    const focused = state.watchZone === 'ACTIONS' && state.watchActionIdx === idx;
    let val = '';
    if (act.id === 'later') val = later ? 'Đã lưu' : 'Lưu';
    else if (act.id === 'quality') val = qLabel.replace(' · ', ' ');
    else if (act.id === 'subtitle') val = subLabel.slice(0, 12);
    else if (act.id === 'speed') val = `${rate}x`;
    else if (act.id === 'frame') val = frameFill ? 'Lấp đầy' : 'Vừa khung';

    const label = act.id === 'playpause'
      ? (playerCtrl?.isPaused?.() ? 'Tiếp tục' : 'Tạm dừng')
      : act.label;

    return `
      <div class="action-btn${focused ? ' focused' : ''}" data-watch-act="${idx}">
        <span>${escapeHtml(label)}</span>
        ${val ? `<span class="val">${escapeHtml(val)}</span>` : ''}
      </div>`;
  }).join('');

  const queue = state.upNext || [];
  const start = Math.max(0, Math.min(state.upNextFirst || 0, Math.max(0, queue.length - 5)));
  const visibleNext = queue.slice(start, start + 5);

  const nextHtml = visibleNext.length
    ? visibleNext.map((item, offset) => {
        const realIdx = start + offset;
        const focused = state.watchZone === 'NEXT' && state.upNextIdx === realIdx;
        const dur = formatDuration(item.duration);
        return `
          <div class="next-card${focused ? ' focused' : ''}" data-next-idx="${realIdx}">
            <div class="thumb-wrap">
              <img src="${escapeHtml(thumbUrl(item.id))}" alt="" loading="lazy">
              ${dur ? `<span class="badge-duration">${escapeHtml(dur)}</span>` : ''}
            </div>
            <div class="next-title">${escapeHtml(item.title)}</div>
            <div class="next-ch">${escapeHtml(item.channel)}</div>
          </div>`;
      }).join('')
    : '<p style="color:var(--muted);font-size:19px;">Đang tải danh sách video tiếp theo...</p>';

  const views = formatViews(v.views, v.live);
  const counter = queue.length > 5 ? `<span class="watch-next-count">${(state.upNextIdx || 0) + 1} / ${queue.length}</span>` : '';

  return `
    <div class="watch-layout">
      <div class="watch-top">
        <div id="watch-player-slot" class="watch-player-slot${slotFocused ? ' focused' : ''}">
          <span class="watch-slot-hint">OK: Toàn màn hình · ◄ ► Tua 10s</span>
        </div>
        <div class="watch-info">
          <div>
            <h1 class="watch-title">${escapeHtml(v.title)}</h1>
            <p class="watch-meta">${escapeHtml([views, state.watchClient ? `Luồng ${state.watchClient}` : ''].filter(Boolean).join(' · '))}</p>
            <div class="watch-channel-row">
              <div class="watch-ch-left">
                <div class="card-avatar" style="background:${avatarColor(v.channel)}">${escapeHtml(initials(v.channel))}</div>
                <span class="watch-ch-name">${escapeHtml(v.channel || 'Kênh YouTube')}</span>
              </div>
              <div class="btn-follow${following ? ' following' : ''}${followFocused ? ' focused' : ''}">
                ${following ? 'Đang theo dõi' : 'Theo dõi'}
              </div>
            </div>
          </div>
          <div class="watch-actions-grid">${actionButtons}</div>
        </div>
      </div>
      <div>
        <div class="watch-next-head">
          <div><span class="watch-next-title">Tiếp theo</span>${counter}</div>
          <span style="color:var(--muted);font-size:18px;">▼ Xuống: Tiếp theo · ► Sang phải: Nút điều khiển · CH⌃⌄ Video trước/sau</span>
        </div>
        <div class="watch-next-row">${nextHtml}</div>
      </div>
    </div>
  `;
}
