// Search Screen with Vietnamese Telex On-Screen Keyboard, Suggestions & Results
import { escapeHtml, renderVideoCard } from '../formatters.js';
import { telexCompose } from '../telex.js';

export const KB_ROWS = [
  ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'],
  ['q', 'w', 'e', 'r', 't', 'y', 'u', 'i', 'o', 'p'],
  ['a', 's', 'd', 'f', 'g', 'h', 'j', 'k', 'l', '⌫'],
  ['z', 'x', 'c', 'v', 'b', 'n', 'm', 'TELEX', 'LỌC'],
  ['SPACE', 'XÓA', 'NÓI', 'TÌM KIẾM'],
];

export function renderSearchScreen(state, store) {
  const telexOn = store.getSettings().telex;
  const composed = telexCompose(state.searchRaw, telexOn);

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
          <div class="pill-btn${state.focusZone === 'SEARCH_BAR' && state.searchBarIdx === 1 ? ' focused' : ''}">Bộ lọc</div>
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

  const kbHtml = KB_ROWS.map((row, rIdx) => `
    <div class="kb-row">
      ${row.map((key, cIdx) => {
        const isFocused = state.focusZone === 'KB' && state.kbRow === rIdx && state.kbCol === cIdx;
        let cls = 'kb-key';
        let label = key;
        if (key === 'SPACE') { cls += ' space'; label = 'Khoảng trắng'; }
        else if (key === 'TELEX') { cls += ` wide telex${telexOn ? ' on' : ''}`; label = telexOn ? 'Telex: BẬT' : 'Telex: TẮT'; }
        else if (key === 'LỌC') { cls += ' wide util'; label = 'Bộ lọc'; }
        else if (key === 'XÓA') { cls += ' wide util'; label = 'Xóa hết'; }
        else if (key === 'NÓI') {
          cls += ` wide mic${state.voiceListening ? ' listening' : ''}`;
          label = state.voiceListening ? '● Đang nghe' : '🎤 Nói';
        }
        else if (key === '⌫') { cls += ' util'; }
        else if (key === 'TÌM KIẾM') { cls += ' wide accent'; label = 'Tìm kiếm'; }
        return `<div class="${cls}${isFocused ? ' focused' : ''}" data-kb-r="${rIdx}" data-kb-c="${cIdx}">${escapeHtml(label)}</div>`;
      }).join('')}
    </div>
  `).join('');

  const recents = store.getSearches();
  const recentHtml = recents.length
    ? recents.slice(0, 8).map((q, idx) => `
        <div class="recent-item${state.focusZone === 'RECENT' && state.recentIdx === idx ? ' focused' : ''}" data-recent-idx="${idx}">${escapeHtml(q)}</div>
      `).join('')
    : '<p style="color:var(--muted);font-size:18px;">Chưa có lịch sử tìm kiếm.</p>';

  const displayInput = state.voiceListening
    ? (state.voiceInterim || 'Đang nghe... Hãy nói từ khóa cần tìm')
    : composed;

  const inputInner = state.nativeInputActive
    ? `<input id="native-search-input" class="native-search-input" type="text" value="${escapeHtml(state.nativeInputValue || '')}" placeholder="Nhập từ khóa hoặc bấm Mic trên bàn phím TV..." autocomplete="off">`
    : (displayInput ? escapeHtml(displayInput) : '<span class="search-placeholder">Nhập từ khóa tìm kiếm YouTube...</span>');

  return `
    <div class="search-layout">
      <div class="search-top-bar">
        <div class="search-input-box${state.voiceListening ? ' listening' : ''}" data-native-input-wrap="1">${inputInner}</div>
        <div class="search-telex-pill${telexOn ? '' : ' off'}">${telexOn ? 'Gõ Telex: BẬT' : 'Telex: TẮT'}</div>
      </div>
      <div class="search-suggest-row">${suggests || `<span style="color:var(--dim);font-size:18px;">${state.voiceListening ? 'Đang thu âm từ Micro trên remote · Bấm Back để dừng' : 'Gợi ý từ khóa sẽ hiện ở đây khi bạn gõ...'}</span>`}</div>
      <div class="search-body">
        <div class="kb-panel">${kbHtml}</div>
        <div class="recent-panel">
          <h3>Tìm kiếm gần đây</h3>
          ${recentHtml}
        </div>
      </div>
    </div>
  `;
}
