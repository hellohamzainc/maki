import { readFile, writeFile } from 'node:fs/promises';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const [pkg, style = 'nova'] = process.argv.slice(2);
if (!pkg) {
  console.error('Usage: node dev/basecoat.mjs <unpacked basecoat-css package dir> [style]\n  npm pack basecoat-css && tar -xzf basecoat-css-*.tgz, then pass the package folder.');
  process.exit(1);
}
const OUT = join(resolve(dirname(fileURLToPath(import.meta.url)), '..'), 'css', 'basecoat.css');
const SCOPE = '@scope (html:not(.classic) .bc) {';
const KEEP = /\.(btn|item|item-group)\b/;
const SLOW = /:has\(> svg:only-child\) svg/;
const TOKEN = /^\s*--(background|foreground|card|popover|primary|secondary|muted|accent|destructive|border|input|ring|chart-\d|sidebar)[\w-]*:/;

const blocks = s => {
  const out = [];
  let d = 0, start = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '/' && s[i + 1] === '*') { i = s.indexOf('*/', i) + 1; continue; }
    if (c === "'" || c === '"') { i = s.indexOf(c, i + 1); continue; }
    if (c === '{') d++;
    else if (c === '}' && !--d) { out.push(s.slice(start, i + 1)); start = i + 1; }
    else if (c === ';' && !d) { out.push(s.slice(start, i + 1)); start = i + 1; }
  }
  if (s.slice(start).trim()) out.push(s.slice(start));
  return out;
};
const head = b => b.slice(0, b.indexOf('{')).trim();
const body = b => b.slice(b.indexOf('{') + 1, b.lastIndexOf('}'));
const only = b => /^@(media|supports)/.test(head(b))
  ? (k => k.length ? `${head(b)} {\n${k.join('\n')}\n}` : '')(blocks(body(b)).map(only).filter(Boolean))
  : KEEP.test(head(b)) && !SLOW.test(head(b)) ? b.trim() : '';

const [src, license, ver] = await Promise.all([
  readFile(join(pkg, 'dist', `basecoat-${style}.cdn.css`), 'utf8'),
  readFile(join(pkg, 'LICENSE.md'), 'utf8'),
  readFile(join(pkg, 'package.json'), 'utf8').then(j => JSON.parse(j).version),
]);
const css = blocks(src).map(b => {
  const h = head(b);
  if (h === '.dark' || h === '@layer utilities') return '';
  if (h === ':root') return b.split('\n').filter(l => !TOKEN.test(l)).join('\n').trim();
  if (h === '@layer base') return `@layer base {\n${SCOPE}\n${body(b)}\n}\n}`;
  if (h === '@layer components') {
    const kept = blocks(body(b)).map(only).filter(Boolean);
    return kept.length ? `@layer components {\n${SCOPE}\n${kept.join('\n')}\n}\n}` : '';
  }
  return b.trim();
}).filter(Boolean).join('\n');
const copy = license.split('\n').find(l => /copyright/i.test(l)).trim();
await writeFile(OUT, `/*! Basecoat v${ver} (${style}) | MIT License | ${copy} | https://github.com/hunvreus/basecoat */\n${css}\n`);
console.log(`css/basecoat.css: ${src.length} -> ${css.length} bytes`);
