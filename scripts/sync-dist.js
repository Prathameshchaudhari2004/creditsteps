'use strict';
/* Synchronises canonical static site in docs/ into dist/ so both GitHub Pages
 * (/docs) and legacy references (require('./dist/engine'), dist/index.html) stay identical.
 */
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const srcDir = path.join(root, 'docs');
const dstDir = path.join(root, 'dist');
const checkOnly = process.argv.includes('--check');

function collectFiles(dir, base = dir) {
  const results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectFiles(full, base));
    } else if (entry.isFile()) {
      results.push(path.relative(base, full));
    }
  }
  return results.sort();
}

const files = collectFiles(srcDir);

if (checkOnly) {
  let drift = false;
  for (const rel of files) {
    const src = path.join(srcDir, rel);
    const dst = path.join(dstDir, rel);
    if (!fs.existsSync(dst) || !fs.readFileSync(src).equals(fs.readFileSync(dst))) {
      console.error('Out of sync:', rel);
      drift = true;
    }
  }
  if (drift) {
    console.error('Run "npm run sync" to update dist/ from docs/.');
    process.exit(1);
  }
  console.log('docs/ and dist/ are in sync (' + files.length + ' files).');
  process.exit(0);
}

// Clean stale files in dist/ before copying canonical docs/
if (fs.existsSync(dstDir)) {
  fs.rmSync(dstDir, { recursive: true, force: true });
}
for (const rel of files) {
  const src = path.join(srcDir, rel);
  const dst = path.join(dstDir, rel);
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  fs.copyFileSync(src, dst);
}
console.log('Synced ' + files.length + ' files from docs/ to dist/.');
