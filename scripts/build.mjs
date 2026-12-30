// يجمع ملفات النشر فقط في dist (متوافق مع Node.js 18 و20 و22).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'dist');
fs.rmSync(dist, { recursive: true, force: true });

const keep = (src) => !/\.test\.mjs$|README\.md$|package\.json$|manifest\.webmanifest$/.test(src);
for (const dir of ['apps', 'packages']) {
  fs.cpSync(path.join(root, dir), path.join(dist, dir), { recursive: true, filter: keep });
}
for (const f of ['manifest.webmanifest', 'register-sw.mjs', 'icon-192.png', 'icon-512.png', '_headers']) {
  fs.copyFileSync(path.join(root, 'web', f), path.join(dist, f));
}
fs.writeFileSync(
  path.join(dist, 'index.html'),
  '<!DOCTYPE html>\n<html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta http-equiv="refresh" content="0; url=apps/mahfazati/index.html"><title>محفظتي</title></head><body><a href="apps/mahfazati/index.html">محفظتي</a></body></html>\n'
);

const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
fs.writeFileSync(
  path.join(dist, 'packages', 'ui-kit', 'src', 'version.mjs'),
  `export const APP_VERSION = 'v${pkg.version}';\n`
);

function walkFiles(dir, baseDir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walkFiles(full, baseDir));
    else if (entry.isFile() && entry.name !== '_headers') {
      out.push(path.relative(baseDir, full).split(path.sep).join('/'));
    }
  }
  return out;
}

const files = walkFiles(dist, dist).sort();
const hash = crypto.createHash('sha256');
const template = fs.readFileSync(path.join(root, 'web', 'sw.template.js'), 'utf8');
hash.update(template);
for (const f of files) hash.update(f).update(fs.readFileSync(path.join(dist, f)));
fs.writeFileSync(
  path.join(dist, 'sw.js'),
  template
    .replace('__VERSION__', hash.digest('hex').slice(0, 12))
    .replace('__FILES__', JSON.stringify(files.map((f) => `./${f}`), null, 1))
);
console.log(`dist: ${files.length} files`);
