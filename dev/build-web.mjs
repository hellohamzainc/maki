import { cp, rm, mkdir } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'dist');
const SHIP = ['index.html', 'quick.html', 'manifest.webmanifest', 'sw.js', 'css', 'fonts', 'js', 'icons'];

await rm(OUT, { recursive: true, force: true });
await mkdir(OUT);
for (const p of SHIP) await cp(join(ROOT, p), join(OUT, p), { recursive: true });
console.log(`web -> dist/ (${SHIP.join(', ')})`);
