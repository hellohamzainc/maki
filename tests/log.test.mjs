import { test } from 'node:test';
import assert from 'node:assert/strict';
const mem = new Map(); let quota = Infinity; const native = [];
globalThis.localStorage = { getItem: k => mem.get(k) ?? null, setItem: (k, v) => { if (v.length > quota) throw new Error('quota'); mem.set(k, v); }, removeItem: k => mem.delete(k) };
globalThis.window = { __TAURI__: { core: { invoke: async (name, args) => { native.push([name, args]); if (name === 'save_file') throw 'changed'; if (name === 'vault_write') throw 'No space left on device'; } } } };
const log = await import('../js/log.js');
const last = () => log.entries().at(-1);

test('private things never reach the log', () => {
  const secret = { 'see “My divorce notes” again': 'divorce', 'at /Users/jane/Maki/Salary 2027.md now': 'Salary|jane', 'me@home.example failed': 'me@home',
    'https://x.example/a?token=abc#frag bad': 'abc|frag', 'MAKI-R1-FE52B446-FB9BA6ED': 'FE52', 'np3:AAAABBBB:CCCCDDDD= x': 'AAAA', 'key AIzaSyA1234567890abcdefghijklmnop bad': '4567890',
    'bad value "my long private sentence"': 'private' };
  for (const [s, bad] of Object.entries(secret)) assert.doesNotMatch(log.scrub(s), new RegExp(bad), s);
  let json; try { JSON.parse('{"body": private words in a note'); } catch (e) { json = e; }
  log.error('test', json);
  assert.doesNotMatch(JSON.stringify(last()), /private words/);
});

test('an entry says what, where and what came before', () => {
  log.setContext(() => ({ notes: 3 }));
  log.crumb('command export-md');
  log.error('export', Object.assign(new TypeError("Cannot read properties of undefined (reading 'length')"), { code: 'E1' }), { step: 2 });
  const text = log.format(last());
  for (const part of [/ERROR \[export\] TypeError: \(E1\) Cannot read/, /'length'/, /log\.test\.mjs:\d+/, /command export-md/, /notes=3/, /step=2/, /build \d+/]) assert.match(text, part);
});

test('repeats are counted, floods are capped, and nothing thrown breaks it', () => {
  for (let i = 0; i < 1000; i++) log.warn('loop', new Error('same'));
  assert.equal(last().times, 1000);
  for (const v of [null, undefined, 5, {}, Symbol.iterator.description, Object.create(null), { get message() { throw 1; } }]) log.error('odd', v);
  for (let i = 0; i < 5000; i++) log.warn('flood', new Error('no ' + i));
  assert.ok(log.entries().length < 100);
});

test('a full or damaged store is survived', t => {
  const now = Date.now(); t.mock.method(Date, 'now', () => now + 30000);
  quota = 2000;
  log.info('x', 'y'.repeat(50));
  log.entries();
  assert.ok((mem.get('npplus.log') || '').length <= 2000);
  quota = Infinity;
  mem.set('npplus.log', '{broken');
  assert.deepEqual(log.entries(), []);
});

test('a refused native call is logged and still fails for the caller; expected answers are not logged', async t => {
  const now = Date.now(); t.mock.method(Date, 'now', () => now + 60000);
  await assert.rejects(log.native('vault_write', { path: 'Private name.md', text: 'private text' }), e => e === 'No space left on device');
  assert.match(log.format(last()), /native vault_write\] No space left/);
  const n = log.entries().length;
  await assert.rejects(log.native('save_file', {}), e => e === 'changed');
  assert.equal(log.entries().length, n);
  assert.doesNotMatch(mem.get('npplus.log'), /Private name|private text/);
  assert.ok(native.some(([c, a]) => c === 'log_write' && /No space left/.test(a.text)), 'the Mac app also gets it in its log file');
});
