import { readFile, writeFile, copyFile, mkdir, readdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const CONF = join(ROOT, 'src-tauri', 'tauri.conf.json');
const KEY = process.env.TAURI_SIGNING_PRIVATE_KEY_PATH || join(homedir(), '.tauri', 'natino.key');
const REPO = 'hellohamzainc/natino-releases';
const run = (cmd, env = {}) => execSync(cmd, { cwd: ROOT, stdio: 'inherit', env: { ...process.env, ...env } });

if (process.platform !== 'win32') throw new Error('Release builds the Windows installer; run it on Windows.');

const OLD_PASS = join(homedir(), '.tauri', 'natino.password');
if (existsSync(OLD_PASS)) console.warn(`Warning: ${OLD_PASS} still holds the signing password in plain text. Delete it; release no longer reads it.`);
const password = process.env.TAURI_SIGNING_PRIVATE_KEY_PASSWORD || await askHidden('Signing key password: ');
if (!password) throw new Error('No signing key password given.');

function askHidden(q) {
  const input = process.stdin;
  if (!input.isTTY) throw new Error('Run release in a terminal, or set TAURI_SIGNING_PRIVATE_KEY_PASSWORD.');
  process.stdout.write(q);
  input.setRawMode(true);
  input.resume();
  input.setEncoding('utf8');
  let text = '';
  return new Promise(resolve => input.on('data', function key(chunk) {
    for (const c of chunk) {
      if (c === '\u0003') { process.stdout.write('\n'); process.exit(130); }
      if (c === '\r' || c === '\n') {
        input.setRawMode(false);
        input.pause();
        input.off('data', key);
        process.stdout.write('\n');
        return resolve(text);
      }
      text = c === '\u0008' || c === '\u007f' ? text.slice(0, -1) : text + c;
    }
  }));
}

const conf = JSON.parse(await readFile(CONF, 'utf8'));
conf.plugins.updater.pubkey = (await readFile(KEY + '.pub', 'utf8')).trim();
const [a, b, c] = conf.version.split('.').map(Number);
const version = process.argv.find(v => /^\d+\.\d+\.\d+$/.test(v)) || `${a}.${b}.${c + 1}`;
conf.version = version;
await writeFile(CONF, JSON.stringify(conf, null, 2) + '\n');
console.log(`Building Natino ${version}`);

run('npx tauri build', {
  TAURI_SIGNING_PRIVATE_KEY: await readFile(KEY, 'utf8'),
  TAURI_SIGNING_PRIVATE_KEY_PASSWORD: password,
});

const NSIS = join(ROOT, 'src-tauri', 'target', 'release', 'bundle', 'nsis');
const exe = (await readdir(NSIS)).find(f => f.includes(`_${version}_`) && f.endsWith('-setup.exe'));
if (!exe) throw new Error(`No installer for ${version} in ${NSIS}`);
const OUT = join(ROOT, 'dist', 'updates');
await mkdir(OUT, { recursive: true });
await copyFile(join(NSIS, exe), join(OUT, exe));
await copyFile(join(NSIS, exe), join(OUT, 'Natino-setup.exe'));
await writeFile(join(OUT, 'latest.json'), JSON.stringify({
  version,
  notes: process.env.NOTES || '',
  pub_date: new Date().toISOString(),
  platforms: { 'windows-x86_64': { signature: (await readFile(join(NSIS, exe + '.sig'), 'utf8')).trim(), url: `https://github.com/${REPO}/releases/download/v${version}/${encodeURIComponent(exe)}` } },
}, null, 2));

if (!process.argv.includes('--publish')) {
  console.log(`\nNatino ${version} built: ${join(NSIS, exe)}\nInstall it over the old one — notes are kept. Add --publish to upload it for auto-updates.`);
  process.exit(0);
}
await writeFile(join(OUT, 'notes.md'), process.env.NOTES || `Natino ${version}`);
const files = [exe, 'Natino-setup.exe', 'latest.json'].map(f => `"${join(OUT, f)}"`).join(' ');
run(`gh release create v${version} ${files} --repo ${REPO} --title "Natino ${version}" --notes-file "${join(OUT, 'notes.md')}" --latest`);
console.log(`\nNatino ${version} is live. Installed apps pick it up on next launch.\nFresh install: https://github.com/${REPO}/releases/latest/download/Natino-setup.exe`);
