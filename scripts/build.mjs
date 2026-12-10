import { build } from 'esbuild';
import { mkdir, copyFile, readFile, writeFile, rm } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { APP_VERSION, WGT_VERSION, OTA_REPO } from '../src/version.js';

await rm('dist', { recursive: true, force: true });
await mkdir('dist', { recursive: true });
await mkdir('ota', { recursive: true });

await build({
  entryPoints: ['src/boot.js'],
  outfile: 'dist/boot.js',
  bundle: true,
  format: 'iife',
  platform: 'browser',
  target: ['chrome85'],
  minify: true,
  legalComments: 'eof',
});

await build({
  entryPoints: ['src/app.js'],
  outfile: 'dist/app.js',
  bundle: true,
  format: 'iife',
  platform: 'browser',
  target: ['chrome85'],
  minify: true,
  legalComments: 'eof',
});

await build({
  entryPoints: ['src/engine/decipher-worker.js'],
  outfile: 'dist/decipher-worker.js',
  bundle: true,
  format: 'iife',
  platform: 'browser',
  target: ['chrome85'],
  loader: { '.txt': 'text' },
  minify: true,
  legalComments: 'eof',
});

await copyFile('src/ui/themes.css', 'dist/app.css');

async function fileMeta(path) {
  const buf = await readFile(path);
  return {
    hash: createHash('sha256').update(buf).digest('hex'),
    size: buf.length,
  };
}

const [appJs, appCss, workerJs] = await Promise.all([
  fileMeta('dist/app.js'),
  fileMeta('dist/app.css'),
  fileMeta('dist/decipher-worker.js'),
]);

const manifest = {
  version: APP_VERSION,
  minWgtVersion: WGT_VERSION,
  publishedAt: new Date().toISOString(),
  notes: 'Trang chủ giữ D-pad trong danh sách video; bấm CH_UP lên thanh Dành cho bạn/Đăng ký, CH_DOWN xuống mini-player/thanh điều hướng và dùng Trái/Phải để chọn.',
  wgtUrl: `https://github.com/${OTA_REPO}/raw/main/release/WenyaTube.wgt`,
  files: {
    appJs: `https://raw.githubusercontent.com/${OTA_REPO}/main/dist/app.js`,
    appCss: `https://raw.githubusercontent.com/${OTA_REPO}/main/dist/app.css`,
    workerJs: `https://raw.githubusercontent.com/${OTA_REPO}/main/dist/decipher-worker.js`,
  },
  sha256: {
    appJs: appJs.hash,
    appCss: appCss.hash,
    workerJs: workerJs.hash,
  },
  sizes: {
    appJs: appJs.size,
    appCss: appCss.size,
    workerJs: workerJs.size,
  },
};

await writeFile('ota/manifest.json', JSON.stringify(manifest, null, 2) + '\n');
console.log(`Built Wenya-Tube v${APP_VERSION} assets in dist/ and updated ota/manifest.json`);
