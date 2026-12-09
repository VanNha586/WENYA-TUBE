// Safe OTA Bootloader with 2-Crash Auto-Rollback to built-in .wgt assets
import { APP_VERSION, WGT_VERSION, OTA_META_KEY } from './version.js';
import { compareSemver } from './engine/ota.js';
import { loadOtaBundle, clearOtaBundle, rewriteOtaCssPaths } from './engine/ota-storage.js';

function loadScript(src) {
  const s = document.createElement('script');
  s.src = src;
  s.async = false;
  document.body.appendChild(s);
}

function readMeta() {
  try {
    const raw = localStorage.getItem(OTA_META_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function writeMeta(meta) {
  try {
    if (!meta) localStorage.removeItem(OTA_META_KEY);
    else localStorage.setItem(OTA_META_KEY, JSON.stringify(meta));
  } catch { /* ignore */ }
}

globalThis.__WENYA_BOOT_OK__ = () => {
  const meta = readMeta();
  if (meta && meta.crashCount) {
    writeMeta({ ...meta, crashCount: 0 });
  }
};

async function boot() {
  const meta = readMeta();
  if (!meta || !meta.enabled || compareSemver(meta.version, WGT_VERSION) <= 0) {
    if (meta && compareSemver(meta.version, WGT_VERSION) <= 0) {
      writeMeta(null);
      clearOtaBundle().catch(() => {});
    }
    globalThis.__WENYA_ACTIVE_VERSION__ = APP_VERSION;
    globalThis.__WENYA_IS_OTA__ = false;
    loadScript('dist/app.js');
    return;
  }

  if ((meta.crashCount || 0) >= 2) {
    writeMeta(null);
    await clearOtaBundle().catch(() => {});
    globalThis.__WENYA_ROLLBACK_NOTICE__ = true;
    globalThis.__WENYA_ACTIVE_VERSION__ = APP_VERSION;
    globalThis.__WENYA_IS_OTA__ = false;
    loadScript('dist/app.js');
    return;
  }

  // Increment crashCount before booting OTA; app.js resets it via __WENYA_BOOT_OK__()
  writeMeta({ ...meta, crashCount: (meta.crashCount || 0) + 1 });

  try {
    const bundle = await loadOtaBundle();
    if (!bundle?.appJs || !bundle?.appCss) throw Error('Missing OTA bundle');

    const style = document.createElement('style');
    style.id = 'ota-css';
    style.textContent = rewriteOtaCssPaths(bundle.appCss);
    document.head.appendChild(style);
    const builtInCss = document.getElementById('app-css');
    if (builtInCss) builtInCss.disabled = true;

    if (bundle.workerJs) {
      globalThis.__WENYA_WORKER_URL__ = URL.createObjectURL(
        new Blob([bundle.workerJs], { type: 'application/javascript' }),
      );
    }

    globalThis.__WENYA_ACTIVE_VERSION__ = bundle.version;
    globalThis.__WENYA_IS_OTA__ = true;

    const appBlobUrl = URL.createObjectURL(
      new Blob([bundle.appJs], { type: 'application/javascript' }),
    );
    loadScript(appBlobUrl);
  } catch {
    writeMeta(null);
    await clearOtaBundle().catch(() => {});
    globalThis.__WENYA_ACTIVE_VERSION__ = APP_VERSION;
    globalThis.__WENYA_IS_OTA__ = false;
    loadScript('dist/app.js');
  }
}

boot();
