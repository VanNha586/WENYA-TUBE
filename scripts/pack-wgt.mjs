import { execFileSync } from 'node:child_process';
import { mkdirSync, existsSync, unlinkSync } from 'node:fs';

execFileSync(process.execPath, ['scripts/build.mjs'], { stdio: 'inherit' });
mkdirSync('release', { recursive: true });

const legacyWgt = 'release/WenyaTube-1.0.0-unsigned.wgt';
if (existsSync(legacyWgt)) unlinkSync(legacyWgt);

const pyScript = `
import os, zipfile

out_path = os.path.join('release', 'WenyaTube.wgt')
include_files = ['config.xml', 'index.html', 'icon.png']
include_dirs = ['dist', 'assets', 'licenses']

with zipfile.ZipFile(out_path, 'w', compression=zipfile.ZIP_DEFLATED) as zf:
    for f in include_files:
        if os.path.isfile(f):
            zf.write(f, f.replace('\\\\', '/'))
    for d in include_dirs:
        for root, _, files in os.walk(d):
            for name in sorted(files):
                full = os.path.join(root, name)
                arc = full.replace('\\\\', '/')
                zf.write(full, arc)

size_kb = os.path.getsize(out_path) / 1024.0
print(f'Packaged {out_path} ({size_kb:.1f} KB)')
`;

execFileSync('python', ['-c', pyScript], { stdio: 'inherit' });
