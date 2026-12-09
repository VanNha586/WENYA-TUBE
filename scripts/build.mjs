import { build } from 'esbuild';
import { mkdir, copyFile, rm } from 'node:fs/promises';

await rm('dist', { recursive: true, force: true });
await mkdir('dist', { recursive: true });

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
console.log('Built Wenya-Tube assets in dist/');
