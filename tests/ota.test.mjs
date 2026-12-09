import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import {
  compareSemver,
  sha256Hex,
  checkForUpdate,
  downloadAndInstallUpdate,
  rollbackToBuiltIn,
} from '../src/engine/ota.js';
import { rewriteOtaCssPaths } from '../src/engine/ota-storage.js';
import { OTA_META_KEY } from '../src/version.js';

function memStorage() {
  const m = new Map();
  return {
    getItem: (k) => m.get(k) ?? null,
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
  };
}

test('compareSemver compares major.minor.patch numerically', () => {
  assert.equal(compareSemver('1.2.0', '1.1.0'), 1);
  assert.equal(compareSemver('1.10.0', '1.2.0'), 1);
  assert.equal(compareSemver('1.1.0', '1.1.0'), 0);
  assert.equal(compareSemver('1.0.9', '1.1.0'), -1);
});

test('sha256Hex matches Node crypto sha256 digest', async () => {
  const sample = 'wenya-tube-ota-check-123';
  const expected = createHash('sha256').update(sample).digest('hex');
  const actual = await sha256Hex(sample);
  assert.equal(actual, expected);
});

test('rewriteOtaCssPaths rewrites relative dist font paths for inline root style', () => {
  const css = "@font-face { src: url('../assets/fonts/VT323-Regular.ttf') format('truetype'); }";
  const out = rewriteOtaCssPaths(css);
  assert.equal(out, "@font-face { src: url('assets/fonts/VT323-Regular.ttf') format('truetype'); }");
});

test('checkForUpdate detects available, up_to_date, and wgt_required', async () => {
  const mockManifest = (version, minWgtVersion = '1.0.0') => async () => Response.json({
    version,
    minWgtVersion,
    files: { appJs: 'https://raw.githubusercontent.com/VanNha586/WENYA-TUBE/main/dist/app.js' },
  });

  const avail = await checkForUpdate({ currentVersion: '1.1.0', wgtVersion: '1.1.0', request: mockManifest('1.2.0', '1.1.0') });
  assert.equal(avail.status, 'available');

  const same = await checkForUpdate({ currentVersion: '1.1.0', wgtVersion: '1.1.0', request: mockManifest('1.1.0', '1.1.0') });
  assert.equal(same.status, 'up_to_date');

  const needWgt = await checkForUpdate({ currentVersion: '1.1.0', wgtVersion: '1.1.0', request: mockManifest('2.0.0', '2.0.0') });
  assert.equal(needWgt.status, 'wgt_required');
});

test('downloadAndInstallUpdate verifies SHA-256, saves bundle, and rejects mismatches', async () => {
  const appJs = 'console.log("ota-app");';
  const appCss = 'body{color:#fff}';
  const workerJs = 'self.onmessage=()=>{}';
  const hash = (s) => createHash('sha256').update(s).digest('hex');

  const manifest = {
    version: '1.2.0',
    notes: 'Bản thử OTA',
    files: {
      appJs: 'https://raw.githubusercontent.com/VanNha586/WENYA-TUBE/main/dist/app.js',
      appCss: 'https://raw.githubusercontent.com/VanNha586/WENYA-TUBE/main/dist/app.css',
      workerJs: 'https://raw.githubusercontent.com/VanNha586/WENYA-TUBE/main/dist/decipher-worker.js',
    },
    sha256: {
      appJs: hash(appJs),
      appCss: hash(appCss),
      workerJs: hash(workerJs),
    },
  };

  const mockReq = async (url) => {
    if (url.includes('app.js')) return new Response(appJs, { status: 200 });
    if (url.includes('app.css')) return new Response(appCss, { status: 200 });
    if (url.includes('decipher-worker.js')) return new Response(workerJs, { status: 200 });
    return new Response('', { status: 404 });
  };

  let saved = null;
  const storage = memStorage();
  const res = await downloadAndInstallUpdate(manifest, {
    request: mockReq,
    saveBundle: async (b) => { saved = b; },
    storage,
  });

  assert.equal(res.ok, true);
  assert.equal(saved.version, '1.2.0');
  assert.equal(JSON.parse(storage.getItem(OTA_META_KEY)).version, '1.2.0');

  // Tampered hash must reject without saving
  let savedBad = false;
  await assert.rejects(
    downloadAndInstallUpdate({ ...manifest, sha256: { ...manifest.sha256, appJs: '0'.repeat(64) } }, {
      request: mockReq,
      saveBundle: async () => { savedBad = true; },
      storage: memStorage(),
    }),
    /SHA-256/,
  );
  assert.equal(savedBad, false);

  // Rollback clears metadata & bundle
  let cleared = false;
  await rollbackToBuiltIn({ clearBundle: async () => { cleared = true; }, storage });
  assert.equal(cleared, true);
  assert.equal(storage.getItem(OTA_META_KEY), null);
});
