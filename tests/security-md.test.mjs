import { test } from 'node:test';
import assert from 'node:assert/strict';
import { render, inline, safeUrl, setRemoteImages } from '../js/md.js';


const ATTRS = {
  a: ['class', 'data-link', 'data-tag', 'data-url', 'data-raw', 'data-att', 'href', 'target', 'rel'],
  img: ['class', 'data-att', 'alt', 'src', 'data-src', 'data-raw', 'title', 'loading', 'referrerpolicy'],
  video: ['class', 'data-att', 'title', 'controls', 'preload', 'playsinline', 'contenteditable'],
  pre: ['data-lang'], span: ['class'], ol: ['start'], li: ['class'], input: ['type', 'data-task', 'checked'],
  th: ['style'], td: ['style'], h1: ['id'], h2: ['id'], h3: ['id'], h4: ['id'], h5: ['id'], h6: ['id'],
  code: ['data-fence'], strong: [], em: [], del: [], mark: ['class'], ul: [], table: [], thead: [], tbody: [], tr: [],
  blockquote: [], p: [], br: [], hr: [],
};
const decode = s => s.replace(/&(amp|lt|gt|quot|#39|#10);/g, (_, e) => ({ amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'", '#10': '\n' }[e]));
const SAFE_SRC = /^(data:image\/(svg\+xml|gif)[,;]|https?:|#$|\/(?![/\\]))/i;

function audit(html, { remote = false } = {}) {
  let i = 0;
  while (i < html.length) {
    const lt = html.indexOf('<', i);
    if (lt < 0) break;
    const gt = html.indexOf('>', lt);
    assert.ok(gt > 0, `unterminated tag at ${lt}: ${html.slice(lt, lt + 60)}`);
    const tag = html.slice(lt + 1, gt);
    i = gt + 1;
    if (tag.startsWith('/')) { assert.ok(tag.slice(1) in ATTRS, `closing tag </${tag.slice(1)}>`); continue; }
    const m = /^([a-z][a-z0-9]*)((?:\s+[a-z-]+(?:="[^"<>]*")?)*)$/.exec(tag);
    assert.ok(m, `malformed or injected tag: <${tag.slice(0, 120)}>`);
    const [, name, rest] = m;
    assert.ok(name in ATTRS, `tag <${name}> is not one md.js emits`);
    for (const [, key, raw] of rest.matchAll(/\s+([a-z-]+)(?:="([^"]*)")?/g)) {
      assert.ok(ATTRS[name].includes(key), `<${name} ${key}> is not allowed`);
      const val = decode(raw ?? '');
      if (key === 'href') assert.ok(safeUrl(val) === val || val === '#', `unsafe href ${val}`);
      if (key === 'href') assert.ok(!/^\s*(javascript|data|vbscript|file):/i.test(val), `script href ${val}`);
      if (key === 'src') assert.ok(SAFE_SRC.test(val), `unsafe src ${val.slice(0, 60)}`);
      if (key === 'src' && /^https?:/i.test(val)) assert.ok(remote, 'remote image loads without the setting on');
      if (key === 'data-src') assert.ok(/^https?:/i.test(val), `data-src ${val}`);
      if (key === 'style') assert.match(val, /^text-align:(left|right|center)$/);
      if (key === 'class') assert.match(val, /^[a-z -]*$/);
      if (key === 'data-att') assert.match(val, /^[a-f0-9]{24}\.(png|jpg|gif|webp|avif|mp4|webm|mov|bin)$/);
      if (key === 'start' || key === 'data-task') assert.match(val, /^\d+$/);
      if (key === 'target') assert.equal(val, '_blank');
    }
    if (name === 'a' && /target="_blank"/.test(rest)) assert.match(rest, /rel="noopener noreferrer"/, 'target=_blank without noopener');
  }
}


const XSS = [
  '<script>alert(1)</script>', '<img src=x onerror=alert(1)>', '<svg onload=alert(1)>', '"><script>alert(1)</script>',
  "'><img src=x onerror=alert(1)>", '<iframe src="javascript:alert(1)">', '<a href="javascript:alert(1)">x</a>',
  '<details open ontoggle=alert(1)>', '<math><mi xlink:href="javascript:alert(1)">', '</textarea><script>alert(1)</script>',
  '<!--<img src=x onerror=alert(1)>-->', '<style>*{background:url(javascript:alert(1))}</style>', '&lt;script&gt;',
  '<base href="https://evil.example/">', '<meta http-equiv="refresh" content="0;url=javascript:alert(1)">',
  '<form action="https://evil.example"><input name=pw></form>', '<object data="javascript:alert(1)">',
];
const URLS = [
  'javascript:alert(1)', 'JaVaScRiPt:alert(1)', ' javascript:alert(1)', 'java\tscript:alert(1)', 'java&#x09;script:alert(1)',
  'javascript&colon;alert(1)', 'data:text/html,<script>alert(1)</script>', 'data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg==',
  'vbscript:msgbox(1)', 'file:///etc/passwd', '//evil.example/x.png', '/\\evil.example', '\\\\evil.example\\share',
  'https://ok.example/"onmouseover="alert(1)', "https://ok.example/'onmouseover='alert(1)", 'https://ok.example/<script>',
  '\u0000javascript:alert(1)', '\u200bjavascript:alert(1)', 'javascript\u2028:alert(1)', 'blob:https://x/1', 'filesystem:x',
];
const CONTEXTS = [
  p => p, p => `# ${p}`, p => `###### ${p} ###`, p => `> ${p}`, p => `- ${p}`, p => `1. ${p}`, p => `- [ ] ${p}`,
  p => `**${p}**`, p => `*${p}*`, p => `~~${p}~~`, p => `==${p}==`, p => `\`${p}\``, p => '```' + p + '\n' + p + '\n```',
  p => `[${p}](https://ok.example)`, p => `[x](${p})`, p => `![${p}](https://ok.example/a.png)`, p => `![x](${p})`,
  p => `[[${p}]]`, p => `[[a|${p}]]`, p => `#${p}`, p => `<${p}>`, p => `<https://${p}>`, p => `| ${p} | b |\n|---|:-:|\n| ${p} | c |`,
  p => `![${p}](att:${'a'.repeat(24)}.png)`, p => `[x](${p} "${p}")`, p => `\\${p}`,
];

test('known XSS payloads in every markdown context render inert', () => {
  for (const remote of [false, true]) {
    setRemoteImages(remote);
    for (const p of [...XSS, ...URLS]) for (const ctx of CONTEXTS) {
      const src = ctx(p);
      audit(render(src), { remote });
      audit(inline(src), { remote });
    }
  }
  setRemoteImages(false);
});

test('no link or image ever carries a script-capable URL', () => {
  for (const u of URLS) {
    const html = render(`[x](${u}) ![y](${u}) <${u}>`);
    assert.doesNotMatch(html, /(href|src)="\s*(javascript|vbscript|data:text|file:)/i, u);
  }
  for (const u of ['javascript:x', 'data:text/html,x', 'vbscript:x', '//evil', '/\\evil', 'file:///x', ' JAVASCRIPT:x'])
    assert.equal(safeUrl(u), '#', u);
  for (const u of ['https://a.example', 'http://a.example', 'mailto:a@b.example', 'tel:+100', '#h-x', '/path'])
    assert.equal(safeUrl(u), u.trim(), u);
});

test('remote images stay held until the setting is on (no IP leak by opening a note)', () => {
  setRemoteImages(false);
  const held = inline('![a](https://tracker.example/pixel.gif)');
  assert.match(held, /class="held"/);
  assert.doesNotMatch(held, /\ssrc="https:/);
  setRemoteImages(true);
  assert.match(inline('![a](https://tracker.example/pixel.gif)'), /src="https:\/\/tracker\.example\/pixel\.gif"[^>]*referrerpolicy="no-referrer"/);
  setRemoteImages(false);
});

test('attachment refs cannot smuggle a path or another scheme', () => {
  for (const ref of ['att:../../etc/passwd', `att:${'a'.repeat(24)}.html`, `att:${'A'.repeat(24)}.png`, `att:${'a'.repeat(23)}.png`,
    `att:${'a'.repeat(24)}.png?x=1`, `att:${'a'.repeat(24)}.svg`]) {
    const html = inline(`![x](${ref})`);
    assert.doesNotMatch(html, /data-att=/, ref);
    audit(html);
  }
});


function rng(seed) {
  let s = seed >>> 0;
  return () => ((s = Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x9e3779b9 >>> 0) / 2 ** 32);
}
const PIECES = ['[', ']', '(', ')', '!', '<', '>', '"', "'", '`', '```', '*', '**', '_', '~~', '==', '#', '|', '\n', '\n\n', '- ', '1. ',
  '> ', '\\', ' ', ':', '/', 'javascript:', 'https://x.example/', 'att:', 'a'.repeat(24), '.png', 'onerror=', '<script>', '&', '&#', ';',
  '[[', ']]', '|---|', '- [ ] ', 'x', 'é', '\u0000', '\t', '![', '](', '\u2028', 'data:', '%3C', '</a>', '"><'];

test('20,000 random documents: output always passes the allowlist', () => {
  const r = rng(0xC0FFEE);
  for (let n = 0; n < 20000; n++) {
    let src = '';
    const len = 1 + Math.floor(r() * 40);
    for (let k = 0; k < len; k++) src += PIECES[Math.floor(r() * PIECES.length)];
    setRemoteImages(n % 2 === 1);
    try { audit(render(src), { remote: n % 2 === 1 }); audit(inline(src), { remote: n % 2 === 1 }); }
    catch (err) { err.message += `\n  input: ${JSON.stringify(src)}`; throw err; }
  }
  setRemoteImages(false);
});


const budget = (label, ms, fn) => {
  const t0 = performance.now();
  let err = null;
  try { fn(); } catch (e) { err = e; }
  const took = performance.now() - t0;
  assert.equal(err, null, `${label} threw: ${err?.message}`);
  assert.ok(took < ms, `${label} took ${took.toFixed(0)} ms (budget ${ms} ms)`);
};

const HOSTILE = [
  ['50k unmatched [', '['.repeat(50000)],
  ['25k unmatched ![', '!['.repeat(25000)],
  ['12k unclosed [a](', '[a]('.repeat(12000)],
  ['12k ***a', '***a'.repeat(12000)],
  ['50k backticks', '`'.repeat(50000)],
  ['25k [[', '[['.repeat(25000)],
  ['8k <http:', '<http:'.repeat(8000)],
  ['16k #tags', ' #a'.repeat(16000)],
  ['25k *_', '*_'.repeat(25000)],
];

for (const [label, src] of HOSTILE)
  test(`inline(): ${label} renders in under 250 ms`, () => budget(label, 250, () => inline(src)));

test('render(): 50k nested > does not overflow the stack', () => budget('> x50k', 500, () => render('>'.repeat(50000))));
test('render(): 5,000-deep nested list does not overflow the stack', () =>
  budget('nested list', 500, () => render(Array.from({ length: 5000 }, (_, i) => ' '.repeat(i) + '- x').join('\n'))));
test('render(): a 1 MB plain note renders in under 1 s', () => budget('1MB', 1000, () => render('word '.repeat(200000))));
test('render(): 80k unclosed /* in a code block render in under 500 ms', () => budget('/* x80k', 500, () => render('```js\n' + '/*a'.repeat(80000) + '\n```')));

test('CRLF and Unicode line separators render as the same blocks as LF', () => {
  const lf = '# Title\n\nbody\n\n```js\nx\n```\n\n> quote';
  for (const sep of ['\r\n', '\r', ' ', ' ']) assert.equal(render(lf.replace(/\n/g, sep)), render(lf), JSON.stringify(sep));
  assert.match(render('# Title\r\n'), /^<h1 id="h-title">Title<\/h1>$/);
});

test('a wikilink spanning lines keeps its target inside the attribute', () => {
  const html = render('see [[a\nb]] here');
  assert.match(html, /data-link="a&#10;b"/);
  audit(html);
});
