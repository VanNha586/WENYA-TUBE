// Persistent online-only metadata store for Wenya-Tube (no offline video files)

export const HOME_CHIPS = [
  { id: 0, label: 'Dành cho bạn', query: 'video thịnh hành việt nam' },
  { id: 1, label: 'Đăng ký', query: '' },
  { id: 2, label: 'Xem tiếp', query: '' },
  { id: 3, label: 'Âm nhạc', query: 'nhạc việt mới nhất' },
  { id: 4, label: 'Game retro', query: 'retro game handheld' },
  { id: 5, label: 'Chill & Lofi', query: 'lofi chill' },
  { id: 6, label: 'Hoạt hình', query: 'phim hoạt hình' },
  { id: 7, label: 'Trực tiếp', query: 'radio 24/7 live' },
  { id: 8, label: 'Bóng đá', query: 'bóng đá highlights' },
  { id: 9, label: 'Mới tải lên', query: 'việt nam', newest: true },
];

export const KIDS_CHIPS = [
  { id: 'k0', label: 'Cho bé', query: 'phim hoạt hình cho bé' },
  { id: 'k1', label: 'Bài hát cho bé', query: 'bài hát thiếu nhi hay nhất' },
  { id: 'k2', label: 'Hoạt hình', query: 'phim hoạt hình thiếu nhi' },
  { id: 'k3', label: 'Nhạc thiếu nhi', query: 'nhạc thiếu nhi vui nhộn' },
  { id: 'k4', label: 'Học tiếng Anh', query: 'học tiếng anh cho bé' },
  { id: 'k5', label: 'Truyện cổ tích', query: 'truyện cổ tích việt nam' },
  { id: 'k6', label: 'Khoa học vui', query: 'khoa học vui cho bé' },
  { id: 'k7', label: 'Kênh đã duyệt', query: '' },
];

export const THEME_NAMES = [
  'Retro cam',
  'YouTube đỏ',
  'Đại dương',
  'Rừng xanh',
  'Neon hồng',
  'Đen tuyền',
];

export const PL_LIMIT = 31; // "Yêu thích" + 30 custom playlists

const KEY_PREFIX = 'wenya_tube_v1_';

function defaultSettings() {
  return {
    theme: 0,
    appTitle: 'Wenya Tube',
    defaultQuality: '1080', // 'auto', '2160', '1440', '1080', '720', '480', '360'
    autoplay: true,
    prefetch: true,
    telex: true,
    subMode: 'auto', // 'auto' | 'always' | 'original' | 'off'
    subLang: 'vi',
    subSize: 'medium', // 'small' | 'medium' | 'large'
    sponsorMode: 'skip', // 'off' | 'skip' | 'show'
    frameFill: false,
    otaAuto: true,
    hideClock: false,
    hideNet: false,
    chipOrder: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13],
    chipHidden: [],
    customChips: ['', '', '', ''],
  };
}

function defaultKids() {
  return {
    enabled: false,
    pin: '',
    dailyMin: 0, // 0 = unlimited
    fromH: 0,
    toH: 0, // equal = always allowed
    approvedOnly: false,
    approved: [], // [{ id, name }]
    words: [], // string[]
    days: {}, // { 'YYYY-MM-DD': { secs: number, extraMin: number } }
    log: [], // [{ day, at, id, title, channel, secs }]
  };
}

export function createStore(storage = globalThis.localStorage) {
  const readJson = (name, fallback) => {
    try {
      const raw = storage?.getItem(KEY_PREFIX + name);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  };

  const writeJson = (name, value) => {
    try {
      storage?.setItem(KEY_PREFIX + name, JSON.stringify(value));
    } catch {
      // Ignore quota exceeded on constrained storage
    }
  };

  let settings = { ...defaultSettings(), ...readJson('settings', {}) };
  if (settings.appTitle === 'WENYA TUBE') settings.appTitle = 'Wenya Tube';
  let history = readJson('history', []);
  let watchLater = readJson('later', []);
  let channels = readJson('channels', []);
  let playlists = readJson('playlists', [{ name: 'Yêu thích', items: [] }]);
  let searches = readJson('searches', []);
  let kids = { ...defaultKids(), ...readJson('kids', {}) };
  let feeds = readJson('feeds', {});

  if (!Array.isArray(playlists) || !playlists.length) {
    playlists = [{ name: 'Yêu thích', items: [] }];
  }

  return {
    getSettings: () => settings,
    updateSettings(patch) {
      settings = { ...settings, ...patch };
      writeJson('settings', settings);
      return settings;
    },

    getVisibleChips() {
      if (kids.enabled) return KIDS_CHIPS;
      const hidden = new Set(settings.chipHidden || []);
      const out = [];
      for (const id of settings.chipOrder || []) {
        if (hidden.has(id)) continue;
        if (id < HOME_CHIPS.length) {
          out.push(HOME_CHIPS[id]);
        } else {
          const idx = id - HOME_CHIPS.length;
          const kw = (settings.customChips?.[idx] || '').trim();
          if (kw) out.push({ id, label: kw, query: kw, custom: true });
        }
      }
      return out.length ? out : [HOME_CHIPS[0]];
    },

    // History with resume position (no local video files)
    getHistory: () => history,
    addHistory(video, position = 0, duration = 0) {
      if (!video?.id) return;
      const dur = duration || video.duration || 0;
      const pos = dur > 0 && position >= dur - 8 ? 0 : Math.max(0, position);
      const entry = {
        id: video.id,
        title: video.title || '',
        channel: video.channel || '',
        channelId: video.channelId || '',
        duration: dur,
        views: video.views || 0,
        live: !!video.live,
        position: pos,
        when: Date.now(),
      };
      history = [entry, ...history.filter((x) => x.id !== video.id)].slice(0, 100);
      writeJson('history', history);
    },
    getResumePosition(videoId) {
      const found = history.find((x) => x.id === videoId);
      return found ? Number(found.position || 0) : 0;
    },
    clearHistory() {
      history = [];
      writeJson('history', history);
    },

    // Watch Later
    getWatchLater: () => watchLater,
    isWatchLater: (id) => watchLater.some((x) => x.id === id),
    toggleWatchLater(video) {
      if (!video?.id) return false;
      if (watchLater.some((x) => x.id === video.id)) {
        watchLater = watchLater.filter((x) => x.id !== video.id);
        writeJson('later', watchLater);
        return false;
      }
      watchLater = [video, ...watchLater].slice(0, 200);
      writeJson('later', watchLater);
      return true;
    },

    // Followed Channels
    getChannels: () => channels,
    isChannelFollowed: (channelId) => !!channelId && channels.some((c) => c.channelId === channelId),
    toggleChannelFollow(channel) {
      if (!channel?.channelId) return false;
      if (channels.some((c) => c.channelId === channel.channelId)) {
        channels = channels.filter((c) => c.channelId !== channel.channelId);
        writeJson('channels', channels);
        return false;
      }
      channels = [{
        channelId: channel.channelId,
        title: channel.channel || channel.title || 'Kênh',
        avatar: channel.avatar || '',
      }, ...channels].slice(0, 100);
      writeJson('channels', channels);
      return true;
    },

    // Local Playlists ("Yêu thích" + up to 30 custom)
    getPlaylists: () => playlists,
    createPlaylist(name) {
      const clean = String(name || '').trim();
      if (!clean || playlists.length >= PL_LIMIT) return -1;
      playlists = [...playlists, { name: clean.slice(0, 48), items: [] }];
      writeJson('playlists', playlists);
      return playlists.length - 1;
    },
    deletePlaylist(index) {
      if (index <= 0 || index >= playlists.length) return false;
      playlists = playlists.filter((_, i) => i !== index);
      writeJson('playlists', playlists);
      return true;
    },
    hasInPlaylist: (index, videoId) => !!playlists[index]?.items.some((v) => v.id === videoId),
    toggleInPlaylist(index, video) {
      const pl = playlists[index];
      if (!pl || !video?.id) return false;
      if (pl.items.some((v) => v.id === video.id)) {
        pl.items = pl.items.filter((v) => v.id !== video.id);
        writeJson('playlists', playlists);
        return false;
      }
      pl.items = [video, ...pl.items].slice(0, 200);
      writeJson('playlists', playlists);
      return true;
    },

    // Recent searches
    getSearches: () => searches,
    addSearch(query) {
      const q = String(query || '').trim();
      if (!q) return;
      searches = [q, ...searches.filter((x) => x !== q)].slice(0, 20);
      writeJson('searches', searches);
    },
    clearSearches() {
      searches = [];
      writeJson('searches', searches);
    },

    // Lightweight JSON Feed Cache for 0ms startup
    saveFeed(key, items) {
      if (!Array.isArray(items) || !items.length) return;
      feeds[key] = { at: Date.now(), items: items.slice(0, 32) };
      const keys = Object.keys(feeds);
      if (keys.length > 14) {
        keys.sort((a, b) => (feeds[a]?.at || 0) - (feeds[b]?.at || 0));
        delete feeds[keys[0]];
      }
      writeJson('feeds', feeds);
    },
    loadFeed(key, maxAgeMs = 15 * 60 * 1000) {
      const entry = feeds[key];
      if (!entry || !Array.isArray(entry.items)) return null;
      return {
        items: entry.items,
        stale: Date.now() - (entry.at || 0) > maxAgeMs,
      };
    },

    // Kids Mode
    getKids: () => kids,
    updateKids(patch) {
      kids = { ...kids, ...patch };
      writeJson('kids', kids);
      return kids;
    },
    recordKidsWatch(video, addSecs = 5) {
      if (!kids.enabled || !video?.id) return;
      const now = new Date();
      const day = now.toISOString().slice(0, 10);
      const cur = kids.days[day] || { secs: 0, extraMin: 0 };
      cur.secs += addSecs;
      kids.days[day] = cur;
      const last = kids.log[0];
      if (last && last.id === video.id && last.day === day) {
        last.secs += addSecs;
      } else {
        kids.log = [{
          day,
          at: now.toTimeString().slice(0, 5),
          id: video.id,
          title: video.title || '',
          channel: video.channel || '',
          secs: addSecs,
        }, ...kids.log].slice(0, 100);
      }
      writeJson('kids', kids);
    },
    getKidsLockReason(now = new Date()) {
      if (!kids.enabled) return null;
      if (kids.fromH !== kids.toH) {
        const h = now.getHours();
        const allowed = kids.fromH < kids.toH
          ? (h >= kids.fromH && h < kids.toH)
          : (h >= kids.fromH || h < kids.toH);
        if (!allowed) return 'outside_hours';
      }
      if (kids.dailyMin > 0) {
        const day = now.toISOString().slice(0, 10);
        const rec = kids.days[day] || { secs: 0, extraMin: 0 };
        const limitSecs = (kids.dailyMin + (rec.extraMin || 0)) * 60;
        if (rec.secs >= limitSecs) return 'time_up';
      }
      return null;
    },
  };
}
