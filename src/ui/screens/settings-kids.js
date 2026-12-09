// Settings & Kids Mode Screens
import { escapeHtml } from '../formatters.js';
import { THEME_NAMES } from '../../store.js';
import { getActiveVersion, isRunningOta } from '../../engine/ota.js';

const QUALITY_LABELS = {
  auto: 'Tự động (HLS/ABR)',
  '2160': '4K UHD (2160p)',
  '1440': '2K QHD (1440p)',
  '1080': 'Full HD (1080p)',
  '720': 'HD (720p)',
  '480': 'SD (480p)',
  '360': 'Tiết kiệm (360p)',
};

const SUB_MODE_LABELS = {
  auto: 'Tự động dịch video ngoại ngữ',
  always: 'Luôn bật phụ đề',
  original: 'Chỉ phụ đề gốc',
  off: 'Tắt phụ đề',
};

const SPONSOR_LABELS = {
  skip: 'Tự động bỏ qua quảng cáo tài trợ',
  show: 'Chỉ đánh dấu trên thanh tua',
  off: 'Tắt SponsorBlock',
};

export function getSettingsRows(store) {
  const s = store.getSettings();
  const k = store.getKids();
  return [
    {
      id: 'theme',
      title: 'Bộ màu giao diện (Theme)',
      desc: '6 bảng màu Retro nguyên bản từ NXT-Retro-Tube',
      val: THEME_NAMES[s.theme] || THEME_NAMES[0],
    },
    {
      id: 'appTitle',
      title: 'Tên hiển thị góc trái',
      desc: 'Đặt tên riêng cho ứng dụng trên TV',
      val: s.appTitle || 'Wenya Tube',
    },
    {
      id: 'defaultQuality',
      title: 'Chất lượng phát mặc định tối đa',
      desc: 'Hỗ trợ lên tới 4K UHD trên Samsung UA43U8500H',
      val: QUALITY_LABELS[s.defaultQuality] || s.defaultQuality,
    },
    {
      id: 'autoplay',
      title: 'Tự động phát video tiếp theo',
      desc: 'Chuyển sang bài kế tiếp khi hết video',
      val: s.autoplay ? 'Bật' : 'Tắt',
    },
    {
      id: 'prefetch',
      title: 'Nạp trước luồng phát (Hover Prefetch)',
      desc: 'Âm thầm lấy sẵn link khi dừng chọn video để mở tức thì',
      val: s.prefetch ? 'Bật' : 'Tắt',
    },
    {
      id: 'frameFill',
      title: 'Khung hình toàn màn hình mặc định',
      desc: 'Lấp đầy màn hình (Cover) hoặc Giữ đủ hình (Fit)',
      val: s.frameFill ? 'Lấp đầy' : 'Mặc định',
    },
    {
      id: 'subMode',
      title: 'Phụ đề dịch tự động (Tiếng Việt)',
      desc: 'Dịch phụ đề YouTube sang Tiếng Việt khi xem video nước ngoài',
      val: SUB_MODE_LABELS[s.subMode] || s.subMode,
    },
    {
      id: 'subSize',
      title: 'Cỡ chữ phụ đề',
      desc: 'Điều chỉnh độ lớn chữ phụ đề trên TV 43 inch',
      val: s.subSize === 'large' ? 'Lớn' : s.subSize === 'small' ? 'Nhỏ' : 'Vừa',
    },
    {
      id: 'sponsorMode',
      title: 'SponsorBlock (Bỏ qua đoạn tài trợ)',
      desc: 'Tự động lướt qua đoạn giới thiệu/quảng cáo trong video',
      val: SPONSOR_LABELS[s.sponsorMode] || s.sponsorMode,
    },
    {
      id: 'customTab',
      title: 'Tùy biến tab từ khóa Trang chủ',
      desc: 'Thêm hoặc sửa tối đa 4 tab từ khóa riêng trên Trang chủ',
      val: (s.customChips || []).filter(Boolean).length + ' / 4 tab',
    },
    {
      id: 'kids',
      title: 'Chế độ Trẻ em (Kiểm soát phụ huynh)',
      desc: 'Khóa PIN, giới hạn phút xem/ngày, chặn từ khóa',
      val: k.enabled ? 'ĐANG BẬT' : 'Đang tắt',
    },
    {
      id: 'clearHistory',
      title: 'Xóa lịch sử xem & tìm kiếm',
      desc: 'Dọn dẹp toàn bộ lịch sử đã xem trên TV',
      val: `${store.getHistory().length} video`,
    },
    {
      id: 'remoteHelp',
      title: 'Hướng dẫn dùng Remote Samsung U8500H',
      desc: 'Xem bảng phím tắt điều khiển One Remote / SolarCell',
      val: 'Xem ►',
    },
    {
      id: 'otaUpdate',
      title: 'Cập nhật trực tiếp trên TV (OTA)',
      desc: 'Kiểm tra & tải bản mới trực tiếp từ GitHub VanNha586/WENYA-TUBE',
      val: `v${getActiveVersion()} ►`,
    },
    {
      id: 'otaAuto',
      title: 'Tự động báo khi có bản cập nhật',
      desc: 'Kiểm tra phiên bản mới ở chế độ nền khi mở ứng dụng',
      val: s.otaAuto ? 'Bật' : 'Tắt',
    },
  ];
}

export function renderSettingsScreen(state, store) {
  const rows = getSettingsRows(store);
  const verLabel = `v${getActiveVersion()} (${isRunningOta() ? 'OTA' : 'Gốc'})`;
  return `
    <div class="page-header">
      <div class="page-header-left">
        <div>
          <h2>Cài đặt Wenya Tube</h2>
          <p>Phiên bản ${escapeHtml(verLabel)} · Tối ưu cho Samsung UA43U8500H (One UI Tizen 4K)</p>
        </div>
      </div>
    </div>
    <div class="settings-wrap" id="settings-list">
      ${rows.map((r, idx) => `
        <div class="setting-row${state.focusZone === 'GRID' && state.gridIdx === idx ? ' focused' : ''}" data-set-idx="${idx}">
          <div>
            <div>${escapeHtml(r.title)}</div>
            <div class="setting-desc">${escapeHtml(r.desc)}</div>
          </div>
          <span class="setting-val">${escapeHtml(r.val)}</span>
        </div>
      `).join('')}
    </div>
  `;
}

export function getKidsRows(store) {
  const k = store.getKids();
  const today = new Date().toISOString().slice(0, 10);
  const usedMin = Math.round(((k.days?.[today]?.secs || 0) / 60));
  return [
    { id: 'enabled', title: 'Bật Chế độ Trẻ em', desc: 'Lọc nội dung, đổi Trang chủ sang mục thiếu nhi', val: k.enabled ? 'BẬT' : 'TẮT' },
    { id: 'pin', title: 'Mã PIN phụ huynh (4 số)', desc: 'Yêu cầu nhập PIN khi tắt chế độ hoặc vào Cài đặt', val: k.pin ? '•••• (Đã đặt)' : 'Chưa đặt' },
    { id: 'dailyMin', title: 'Giới hạn thời gian xem mỗi ngày', desc: `Đã xem hôm nay: ${usedMin} phút`, val: k.dailyMin ? `${k.dailyMin} phút` : 'Không giới hạn' },
    { id: 'hours', title: 'Khung giờ cho phép xem', desc: 'Ngoài khung giờ này ứng dụng sẽ khóa', val: k.fromH === k.toH ? 'Cả ngày' : `${k.fromH}:00 – ${k.toH}:00` },
    { id: 'approvedOnly', title: 'Chỉ cho xem kênh đã duyệt', desc: `Đang duyệt ${k.approved?.length || 0} kênh`, val: k.approvedOnly ? 'Bật' : 'Tắt' },
    { id: 'addWord', title: 'Thêm từ khóa cấm', desc: `Đang chặn ${k.words?.length || 0} từ (không phân biệt dấu)`, val: '+ Thêm' },
    { id: 'back', title: 'Quay lại Cài đặt', desc: '', val: '◄ Trở về' },
  ];
}

export function renderKidsScreen(state, store) {
  const rows = getKidsRows(store);
  return `
    <div class="page-header">
      <div class="page-header-left">
        <div>
          <h2>Chế độ Trẻ em</h2>
          <p>An toàn cho bé xem trên Tivi phòng khách</p>
        </div>
      </div>
    </div>
    <div class="settings-wrap">
      ${rows.map((r, idx) => `
        <div class="setting-row${state.focusZone === 'GRID' && state.gridIdx === idx ? ' focused' : ''}">
          <div>
            <div>${escapeHtml(r.title)}</div>
            ${r.desc ? `<div class="setting-desc">${escapeHtml(r.desc)}</div>` : ''}
          </div>
          <span class="setting-val">${escapeHtml(r.val)}</span>
        </div>
      `).join('')}
    </div>
  `;
}
