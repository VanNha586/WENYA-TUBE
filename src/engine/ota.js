// Direct In-TV OTA Updater with Semver check, SHA-256 verification & Safe Rollback
import { APP_VERSION, WGT_VERSION, OTA_MANIFEST_URL, OTA_META_KEY } from '../version.js';
import { timedFetch } from './net.js';
import { saveOtaBundle, clearOtaBundle } from './ota-storage.js';

export function compareSemver(a, b) {
  const pa = String(a || '0.0.0').replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  const pb = String(b || '0.0.0').replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  const len = Math.max(pa.length, pb.length, 3);
  for (let i = 0; i < len; i++) {
    const da = pa[i] || 0;
    const db = pb[i] || 0;
    if (da > db) return 1;
    if (da < db) return -1;
  }
  return 0;
}

export async function sha256Hex(text) {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) return null;
  const bytes = new TextEncoder().encode(String(text || ''));
  const digest = await subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function getActiveVersion() {
  return globalThis.__WENYA_ACTIVE_VERSION__ || APP_VERSION;
}

export function isRunningOta() {
  return !!globalThis.__WENYA_IS_OTA__;
}

export async function checkForUpdate({
  currentVersion = getActiveVersion(),
  wgtVersion = WGT_VERSION,
  manifestUrl = OTA_MANIFEST_URL,
  request = timedFetch,
} = {}) {
  const sep = manifestUrl.includes('?') ? '&' : '?';
  const res = await request(`${manifestUrl}${sep}t=${Date.now()}`, {}, 10000);
  if (!res.ok) throw Error(`Không kiểm tra được cập nhật (HTTP ${res.status})`);
  const manifest = await res.json();
  if (!manifest?.version || !manifest?.files?.appJs) {
    throw Error('Tệp manifest cập nhật không hợp lệ.');
  }

  if (compareSemver(manifest.minWgtVersion || '1.0.0', wgtVersion) > 0) {
    return { status: 'wgt_required', remote: manifest, currentVersion };
  }
  if (compareSemver(manifest.version, currentVersion) > 0) {
    return { status: 'available', remote: manifest, currentVersion };
  }
  return { status: 'up_to_date', remote: manifest, currentVersion };
}

async function fetchAndVerify(url, expectedHash, label, request) {
  const sep = url.includes('?') ? '&' : '?';
  const res = await request(`${url}${sep}t=${Date.now()}`, {}, 20000);
  if (!res.ok) throw Error(`Tải ${label} thất bại (HTTP ${res.status})`);
  const text = await res.text();
  if (!text.length) throw Error(`Tệp ${label} bị rỗng.`);

  if (expectedHash) {
    const actual = await sha256Hex(text);
    if (actual && actual !== expectedHash.toLowerCase()) {
      throw Error(`Kiểm tra bảo mật SHA-256 thất bại cho ${label}.`);
    }
  }
  return text;
}

export async function downloadAndInstallUpdate(manifest, {
  request = timedFetch,
  onProgress = () => {},
  saveBundle = saveOtaBundle,
  storage = globalThis.localStorage,
} = {}) {
  if (!manifest?.version || !manifest?.files?.appJs || !manifest?.files?.appCss || !manifest?.files?.workerJs) {
    throw Error('Manifest thiếu thông tin tệp cập nhật.');
  }

  onProgress(10, 'Đang tải mã nguồn ứng dụng...');
  const appJs = await fetchAndVerify(manifest.files.appJs, manifest.sha256?.appJs, 'app.js', request);

  onProgress(45, 'Đang tải giao diện...');
  const appCss = await fetchAndVerify(manifest.files.appCss, manifest.sha256?.appCss, 'app.css', request);

  onProgress(75, 'Đang tải bộ giải mã TV...');
  const workerJs = await fetchAndVerify(manifest.files.workerJs, manifest.sha256?.workerJs, 'decipher-worker.js', request);

  onProgress(90, 'Đang lưu gói cập nhật...');
  await saveBundle({
    version: manifest.version,
    notes: manifest.notes || '',
    appJs,
    appCss,
    workerJs,
    installedAt: Date.now(),
  });

  try {
    storage?.setItem(OTA_META_KEY, JSON.stringify({
      version: manifest.version,
      crashCount: 0,
      enabled: true,
    }));
  } catch { /* ignore */ }

  onProgress(100, `Đã sẵn sàng bản v${manifest.version}`);
  return { ok: true, version: manifest.version };
}

export async function rollbackToBuiltIn({
  clearBundle = clearOtaBundle,
  storage = globalThis.localStorage,
} = {}) {
  try {
    storage?.removeItem(OTA_META_KEY);
  } catch { /* ignore */ }
  try {
    await clearBundle();
  } catch { /* ignore */ }
  return true;
}
