// Home Screen Renderer (Chips, Followed Channels Strip, 4-Column Video Grid)
import { escapeHtml, avatarColor, initials, renderVideoCard } from '../formatters.js';

export function renderHomeScreen(state, store) {
  const kids = store.getKids();
  const lockReason = store.getKidsLockReason();
  if (lockReason) {
    const msg = lockReason === 'time_up'
      ? 'Đã hết thời gian xem YouTube hôm nay của bé.'
      : `Hiện đang ngoài giờ được phép xem (${kids.fromH}:00 – ${kids.toH}:00).`;
    return `
      <div class="empty-state">
        <h3>Chế độ Trẻ em đang khóa</h3>
        <p>${escapeHtml(msg)}</p>
        <p>Bấm OK hoặc sang tab Cài đặt để nhập mã PIN phụ huynh.</p>
      </div>`;
  }

  const chips = store.getVisibleChips();
  const activeChip = chips[state.homeChipIdx] || chips[0];
  const isSubsTab = activeChip?.id === 1;
  const channels = store.getChannels();

  const chipsHtml = chips.map((c, idx) => {
    const isActive = idx === state.homeChipIdx;
    const isFocused = state.focusZone === 'CHIPS' && isActive;
    return `<div class="chip${isActive ? ' active' : ''}${isFocused ? ' focused' : ''}" data-chip-idx="${idx}">${escapeHtml(c.label)}</div>`;
  }).join('');

  let stripHtml = '';
  if (isSubsTab && channels.length) {
    stripHtml = `<div class="channel-strip">${channels.map((ch, idx) => {
      const isFocused = state.focusZone === 'STRIP' && state.stripIdx === idx;
      const av = ch.avatar
        ? `<img src="${escapeHtml(ch.avatar)}" alt="">`
        : escapeHtml(initials(ch.title));
      return `
        <div class="strip-item${isFocused ? ' focused' : ''}" data-strip-idx="${idx}">
          <div class="strip-avatar" style="background:${avatarColor(ch.title)}">${av}</div>
          <div class="strip-name">${escapeHtml(ch.title)}</div>
        </div>`;
    }).join('')}</div>`;
  }

  const feed = state.homeItems || [];
  let gridHtml = '';
  if (state.homeLoading && !feed.length) {
    gridHtml = `
      <div class="empty-state">
        <div class="retro-spinner"></div>
        <h3>Đang tải video nhanh...</h3>
        <p>${escapeHtml(activeChip?.label || '')}</p>
      </div>`;
  } else if (state.homeError && !feed.length) {
    gridHtml = `
      <div class="empty-state">
        <h3>Không tải được danh sách</h3>
        <p>${escapeHtml(state.homeError)}</p>
        <p>Bấm phím Xanh lá hoặc OK để thử lại.</p>
      </div>`;
  } else if (!feed.length) {
    gridHtml = `
      <div class="empty-state">
        <h3>Chưa có video nào ở mục "${escapeHtml(activeChip?.label || '')}"</h3>
        <p>${isSubsTab ? 'Hãy bấm Theo dõi kênh yêu thích khi xem video để hiện ở đây.' : 'Hãy chọn mục khác hoặc thử Tìm kiếm.'}</p>
      </div>`;
  } else {
    const cards = feed.map((v, idx) => {
      const dur = v.duration || 0;
      const pos = store.getResumePosition(v.id);
      const progress = dur > 0 && pos > 0 ? pos / dur : 0;
      return renderVideoCard(v, {
        focused: state.focusZone === 'GRID' && state.gridIdx === idx,
        progress,
        idx,
      });
    }).join('');
    gridHtml = `<div class="video-grid" id="home-grid">${cards}</div>`;
  }

  return `
    <div class="chips-row" id="home-chips">${chipsHtml}</div>
    ${stripHtml}
    ${gridHtml}
  `;
}
