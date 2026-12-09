// Channel Page (Videos & Playlists) and Library Screen (History, Watch Later, Followed Channels, 30 Local Playlists)
import { escapeHtml, avatarColor, initials, renderVideoCard } from '../formatters.js';

export const LIB_TABS = [
  { id: 'history', label: 'Lịch sử xem' },
  { id: 'later', label: 'Xem sau' },
  { id: 'channels', label: 'Kênh theo dõi' },
  { id: 'playlists', label: 'Danh sách phát' },
];

export function renderChannelScreen(state, store) {
  const ch = state.channelInfo || { channelId: '', title: 'Kênh YouTube' };
  const following = store.isChannelFollowed(ch.channelId);
  const inPlaylist = state.channelMode === 'playlist_items';

  const actionsHtml = inPlaylist
    ? `
      <div class="pill-btn${state.focusZone === 'CH_BAR' && state.chBarIdx === 0 ? ' focused' : ''}">Đảo thứ tự</div>
      <div class="pill-btn${state.focusZone === 'CH_BAR' && state.chBarIdx === 1 ? ' focused' : ''}">Phát từ đầu</div>
    `
    : `
      <div class="pill-btn${state.channelTab === 'videos' ? ' active' : ''}${state.focusZone === 'CH_BAR' && state.chBarIdx === 0 ? ' focused' : ''}">Video</div>
      <div class="pill-btn${state.channelTab === 'playlists' ? ' active' : ''}${state.focusZone === 'CH_BAR' && state.chBarIdx === 1 ? ' focused' : ''}">Danh sách phát</div>
      <div class="pill-btn${following ? ' active' : ''}${state.focusZone === 'CH_BAR' && state.chBarIdx === 2 ? ' focused' : ''}">${following ? 'Đang theo dõi' : 'Theo dõi'}</div>
    `;

  const header = `
    <div class="page-header">
      <div class="page-header-left">
        <div class="card-avatar" style="width:60px;height:60px;font-size:22px;background:${avatarColor(ch.title)}">${escapeHtml(initials(ch.title))}</div>
        <div>
          <h2>${escapeHtml(inPlaylist ? (state.channelPlaylistTitle || 'Danh sách phát') : ch.title)}</h2>
          <p>${escapeHtml(inPlaylist ? ch.title : 'Kênh YouTube · Bấm Quay lại để về')}</p>
        </div>
      </div>
      <div class="page-actions">${actionsHtml}</div>
    </div>`;

  let body = '';
  const items = state.channelItems || [];
  if (state.channelLoading && !items.length) {
    body = '<div class="empty-state"><div class="retro-spinner"></div><h3>Đang tải dữ liệu kênh...</h3></div>';
  } else if (!items.length) {
    body = '<div class="empty-state"><h3>Chưa có nội dung</h3><p>Kênh này chưa có video hoặc danh sách phát công khai.</p></div>';
  } else if (state.channelTab === 'playlists' && !inPlaylist) {
    body = `<div class="video-grid">${items.map((pl, idx) => renderVideoCard({
      id: pl.id,
      title: pl.title,
      channel: `${pl.count || 0} video`,
      duration: 0,
      views: 0,
    }, {
      focused: state.focusZone === 'GRID' && state.gridIdx === idx,
      metaOverride: `Bộ danh sách phát · ${pl.count || '?'} tập`,
      idx,
    })).join('')}</div>`;
  } else {
    body = `<div class="video-grid">${items.map((v, idx) => renderVideoCard(v, {
      focused: state.focusZone === 'GRID' && state.gridIdx === idx,
      progress: v.duration > 0 ? store.getResumePosition(v.id) / v.duration : 0,
      idx,
    })).join('')}</div>`;
  }

  return `${header}${body}`;
}

export function renderLibraryScreen(state, store) {
  const tabsHtml = LIB_TABS.map((t, idx) => {
    const active = state.libTab === t.id;
    const focused = state.focusZone === 'CHIPS' && state.libTabIdx === idx;
    return `<div class="chip${active ? ' active' : ''}${focused ? ' focused' : ''}">${escapeHtml(t.label)}</div>`;
  }).join('');

  let body = '';
  if (state.libTab === 'history') {
    const list = store.getHistory();
    body = list.length
      ? `<div class="video-grid">${list.map((v, idx) => renderVideoCard(v, {
          focused: state.focusZone === 'GRID' && state.gridIdx === idx,
          progress: v.duration > 0 ? (v.position || 0) / v.duration : 0,
          idx,
        })).join('')}</div>`
      : '<div class="empty-state"><h3>Chưa có lịch sử xem</h3><p>Các video bạn xem trực tuyến sẽ lưu vị trí đang xem dở tại đây.</p></div>';
  } else if (state.libTab === 'later') {
    const list = store.getWatchLater();
    body = list.length
      ? `<div class="video-grid">${list.map((v, idx) => renderVideoCard(v, {
          focused: state.focusZone === 'GRID' && state.gridIdx === idx,
          idx,
        })).join('')}</div>`
      : '<div class="empty-state"><h3>Danh sách Xem sau trống</h3><p>Nhấn giữ OK trên video hoặc bấm Xem sau trong trình phát để lưu.</p></div>';
  } else if (state.libTab === 'channels') {
    const list = store.getChannels();
    body = list.length
      ? `<div class="video-grid">${list.map((ch, idx) => {
          const focused = state.focusZone === 'GRID' && state.gridIdx === idx;
          const av = ch.avatar ? `<img src="${escapeHtml(ch.avatar)}" alt="">` : escapeHtml(initials(ch.title));
          return `
            <div class="channel-card${focused ? ' focused' : ''}">
              <div class="big-avatar" style="background:${avatarColor(ch.title)}">${av}</div>
              <div class="ch-title">${escapeHtml(ch.title)}</div>
              <span style="color:var(--muted);font-size:17px;">OK để mở kênh</span>
            </div>`;
        }).join('')}</div>`
      : '<div class="empty-state"><h3>Chưa theo dõi kênh nào</h3><p>Mở bất kỳ video nào và bấm Theo dõi kênh.</p></div>';
  } else if (state.libTab === 'playlists') {
    if (state.libPlaylistIdx !== null && state.libPlaylistIdx >= 0) {
      const pl = store.getPlaylists()[state.libPlaylistIdx];
      const items = pl?.items || [];
      body = `
        <div class="page-header">
          <div class="page-header-left">
            <div><h2>${escapeHtml(pl?.name || 'Danh sách phát')}</h2><p>${items.length} video · Quay lại để xem tất cả bộ</p></div>
          </div>
          <div class="page-actions">
            <div class="pill-btn${state.focusZone === 'CH_BAR' ? ' focused' : ''}">Phát tất cả</div>
          </div>
        </div>
        ${items.length
          ? `<div class="video-grid">${items.map((v, idx) => renderVideoCard(v, {
              focused: state.focusZone === 'GRID' && state.gridIdx === idx,
              idx,
            })).join('')}</div>`
          : '<div class="empty-state"><h3>Danh sách phát này đang trống</h3></div>'}`;
    } else {
      const pls = store.getPlaylists();
      body = `
        <div class="settings-wrap">
          <div class="setting-row${state.focusZone === 'GRID' && state.gridIdx === 0 ? ' focused' : ''}">
            <div><div>+ Tạo danh sách phát mới</div><div class="setting-desc">Tối đa 30 danh sách phát cá nhân</div></div>
            <span class="setting-val">${pls.length - 1} / 30</span>
          </div>
          ${pls.map((pl, idx) => `
            <div class="setting-row${state.focusZone === 'GRID' && state.gridIdx === idx + 1 ? ' focused' : ''}">
              <div><div>${escapeHtml(pl.name)}</div><div class="setting-desc">${pl.items.length} video · Giữ OK để xóa</div></div>
              <span class="setting-val">Mở ►</span>
            </div>
          `).join('')}
        </div>`;
    }
  }

  return `<div class="chips-row">${tabsHtml}</div>${body}`;
}
