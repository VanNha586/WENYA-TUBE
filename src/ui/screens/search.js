// Search Screen with Native TV/IME Input (supports Tizen Voice Mic), Suggestions & History
import { escapeHtml, renderVideoCard } from '../formatters.js';

export const KB_ROWS = [
  ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'],
  ['q', 'w', 'e', 'r', 't', 'y', 'u', 'i', 'o', 'p'],
  ['a', 's', 'd', 'f', 'g', 'h', 'j', 'k', 'l', '⌫'],
  ['z', 'x', 'c', 'v', 'b', 'n', 'm', 'TELEX', 'LỌC'],
  ['SPACE', 'XÓA', 'TÌM KIẾM'],
];

export function renderSearchScreen(state, store) {
  if (state.searchShowResults) {
    const items = state.searchResults || [];
    const header = `
      <div class="page-header">
        <div class="page-header-left">
          <div>
            <h2>Kết quả: "${escapeHtml(state.searchQuery)}"</h2>
            <p>${items.length} video · Bấm Quay lại để sửa từ khóa</p>
          </div>
        </div>
        <div class="page-actions">
          <div class="pill-btn${state.focusZone === 'SEARCH_BAR' && state.searchBarIdx === 0 ? ' focused' : ''}" data-search-edit="1">Sửa từ khóa</div>
          <div class="pill-btn${state.focusZone === 'SEARCH_BAR' && state.searchBarIdx === 1 ? ' focused' : ''}" data-search-filter="1">Bộ lọc</div>
        </div>
      </div>`;

    let body = '';
    if (state.searchLoading && !items.length) {
      body = '<div class="empty-state"><div class="retro-spinner"></div><h3>Đang tìm trên YouTube...</h3></div>';
    } else if (!items.length) {
      body = `<div class="empty-state"><h3>Không tìm thấy kết quả</h3><p>${escapeHtml(state.searchError || 'Hãy thử từ khóa khác.')}</p></div>`;
    } else {
      body = `<div class="video-grid" id="search-grid">${items.map((v, idx) => renderVideoCard(v, {
        focused: state.focusZone === 'GRID' && state.gridIdx === idx,
        progress: v.duration > 0 ? store.getResumePosition(v.id) / v.duration : 0,
        idx,
      })).join('')}</div>`;
    }
    return `<div class="search-layout">${header}${body}</div>`;
  }

  const suggests = (state.searchSuggests || []).map((s, idx) => `
    <div class="suggest-chip${state.focusZone === 'SUGGEST' && state.suggestIdx === idx ? ' focused' : ''}" data-suggest-idx="${idx}">${escapeHtml(s)}</div>
  `).join('');

  const recents = store.getSearches();
  const recentHtml = recents.length
    ? recents.slice(0, 8).map((q, idx) => `
        <div class="recent-item${state.focusZone === 'RECENT' && state.recentIdx === idx ? ' focused' : ''}" data-recent-idx="${idx}">${escapeHtml(q)}</div>
      `).join('')
    : '<p style="color:var(--muted);font-size:18px;">Chưa có lịch sử tìm kiếm.</p>';

  const inputFocused = state.focusZone === 'SEARCH_INPUT' && (state.searchInputBtn || 0) === 0;
  const goFocused = state.focusZone === 'SEARCH_INPUT' && state.searchInputBtn === 1;
  const filterFocused = state.focusZone === 'SEARCH_INPUT' && state.searchInputBtn === 2;
  const val = state.searchInputText ?? state.searchRaw ?? '';

  return `
    <div class="search-layout">
      <div class="search-top-bar">
        <div class="search-input-box${inputFocused ? ' focused' : ''}" data-native-input-wrap="1">
          <input id="native-search-input" class="native-search-input" type="search" enterkeyhint="search" value="${escapeHtml(val)}" placeholder="Nhập từ khóa hoặc bấm Mic trên bàn phím Tivi..." autocomplete="off">
        </div>
        <button type="button" class="pill-btn accent${goFocused ? ' focused' : ''}" data-search-go="1">Tìm kiếm</button>
        <button type="button" class="pill-btn${filterFocused ? ' focused' : ''}" data-search-filter="1">Bộ lọc</button>
      </div>
      <div class="search-suggest-row">${suggests || '<span style="color:var(--dim);font-size:18px;">Gợi ý từ khóa sẽ hiện ở đây khi bạn nhập hoặc nói...</span>'}</div>
      <div class="recent-panel search-recent-full">
        <div class="search-recent-head">
          <h3>Tìm kiếm gần đây</h3>
          <span class="search-ime-hint">Bấm OK vào ô nhập để mở bàn phím Tivi (có Mic) · Bấm Xong/Tìm để tìm kiếm</span>
        </div>
        <div class="recent-grid">${recentHtml}</div>
      </div>
    </div>
  `;
}
