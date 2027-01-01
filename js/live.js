import { inline, esc, safeUrl, bareUrl, urlLabel, urlHref, FENCE, closes } from './md.js';
import * as store from './store.js';
import * as attach from './attach.js';
import { htmlToMd, tsvToMd } from './paste.js';
import { marker } from './merge.js';
import { findNotes } from './search.js';

const ZW = '​';
const LIST = new Set(['li', 'ol', 'task']);
const TEXT = new Set(['p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'quote', 'li', 'ol', 'task']);
const HR = /^\s{0,3}(?:-{3,}|\*{3,}|_{3,})\s*$/;
const HEAD = /^(#{1,6})\s+(.*)$/;
const QUOTE = /^\s*>\s?(.*)$/;
const TASK = /^(\s*)[-*+]\s+\[([ xX])\](?:\s+(.*))?$/;
const LI = /^(\s*)[-*+]\s+(.*)$/;
const OL = /^(\s*)(\d{1,9})[.)]\s+(.*)$/;
const isSep = l => /^\s*\|?[\s:|-]+\|[\s:|-]*$/.test(l);
const indOf = w => w.replace(/\t/g, '  ').length;
const cells = r => r.trim().replace(/^\|/, '').replace(/(?<!\\)\|$/, '').split(/(?<!\\)\|/).map(c => c.trim());
const opens = (l, next) => FENCE.test(l) || HR.test(l) || !!marker(l) || HEAD.test(l) || QUOTE.test(l) || LI.test(l) || OL.test(l)
  || (l.includes('|') && isSep(next || ''));

const I = p => `<svg viewBox="0 0 24 24">${p}</svg>`;
const NOTE = I('<path d="M6 4h8l4 4v12H6z"/><path d="M14 4v4h4"/>');
const PLUS = I('<path d="M12 5v14M5 12h14"/>');
const SLASH = [
  { id: 'p', label: 'Text', hint: '', ico: I('<path d="M5 6.5h14M12 6.5V19"/>'), keys: 'paragraph plain body' },
  { id: 'h1', label: 'Heading 1', hint: '#', ico: 'H1', keys: 'title big' },
  { id: 'h2', label: 'Heading 2', hint: '##', ico: 'H2', keys: 'subtitle section' },
  { id: 'h3', label: 'Heading 3', hint: '###', ico: 'H3', keys: 'small section' },
  { id: 'li', label: 'Bulleted list', hint: '-', ico: I('<path d="M10 6.5h10M10 12h10M10 17.5h10"/><circle cx="5" cy="6.5" r="1" fill="currentColor"/><circle cx="5" cy="12" r="1" fill="currentColor"/><circle cx="5" cy="17.5" r="1" fill="currentColor"/>'), keys: 'bullet unordered ul' },
  { id: 'ol', label: 'Numbered list', hint: '1.', ico: I('<path d="M10 6.5h10M10 12h10M10 17.5h10"/><path d="M4 5l1.5-1v5M3.8 14.2a1.4 1.4 0 012.5.8c0 1.2-2.5 2-2.5 3h2.6"/>'), keys: 'ordered numbers ol' },
  { id: 'task', label: 'To-do list', hint: '[]', ico: I('<rect x="4" y="4" width="16" height="16" rx="3.5"/><path d="M8.5 12l2.5 2.5 4.5-5"/>'), keys: 'checkbox task todo check' },
  { id: 'quote', label: 'Quote', hint: '>', ico: I('<path d="M9 6H4v6h5zM20 6h-5v6h5"/><path d="M9 12c0 4-2 5-5 6M20 12c0 4-2 5-5 6"/>'), keys: 'blockquote cite' },
  { id: 'code', label: 'Code block', hint: '```', ico: I('<path d="M9 7.5L4.5 12 9 16.5M15 7.5L19.5 12 15 16.5"/>'), keys: 'snippet pre program' },
  { id: 'hr', label: 'Divider', hint: '---', ico: I('<path d="M4 12h16"/>'), keys: 'rule line separator hr' },
  { id: 'table', label: 'Table', hint: '| |', ico: I('<rect x="3.5" y="5" width="17" height="14" rx="2"/><path d="M3.5 10h17M12 5v14"/>'), keys: 'grid rows columns' },
  { id: 'link', label: 'Link to note', hint: '[[', ico: I('<path d="M10.5 13.5a4 4 0 006 .5l2.5-2.5a4.2 4.2 0 00-6-6L11.8 6.7"/><path d="M13.5 10.5a4 4 0 00-6-.5L5 12.5a4.2 4.2 0 006 6l1.2-1.2"/>'), keys: 'wiki page mention' },
  { id: 'media', label: 'Image or video', hint: '', ico: I('<rect x="3.5" y="5" width="17" height="14" rx="2.5"/><circle cx="9" cy="10" r="1.6"/><path d="M20.5 15.5l-4.8-4.8L6 19"/>'), keys: 'picture photo image video media upload attach camera' },
  { id: 'file', label: 'File', hint: '', ico: I('<path d="M14 3.5H7.5a2 2 0 00-2 2v13a2 2 0 002 2h9a2 2 0 002-2V8z"/><path d="M14 3.5V8h4.5"/>'), keys: 'file attach zip pdf document upload' },
  { id: 'template', label: 'Template', hint: '', ico: I('<rect x="4" y="3.5" width="16" height="17" rx="2.5"/><path d="M8 8h8M8 12h8M8 16h5"/>'), keys: 'template snippet boilerplate insert' },
  { id: 'date', label: 'Today’s date', hint: '', ico: I('<rect x="4" y="5" width="16" height="15" rx="2.5"/><path d="M4 10h16M9 3v4M15 3v4"/>'), keys: 'day now today' },
  { id: 'time', label: 'Current time', hint: '', ico: I('<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>'), keys: 'clock now' },
];
let snippets = () => [];
export const setSnippets = fn => (snippets = fn);
const TPL = I('<rect x="4" y="3.5" width="16" height="17" rx="2.5"/><path d="M8 8h8M8 12h8M8 16h5"/>');
const CAL = I('<rect x="4" y="5" width="16" height="15" rx="2.5"/><path d="M4 10h16M9 3v4M15 3v4"/>');
const dayFmt = d => d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });

function dates() {
  const t = new Date(), at = i => new Date(t.getFullYear(), t.getMonth(), t.getDate() + i);
  const out = [['Today', dayFmt(at(0))], ['Tomorrow', dayFmt(at(1))], ['Yesterday', dayFmt(at(-1))]];
  for (let i = 2; i < 9; i++) out.push([(i > 6 ? 'Next ' : '') + at(i).toLocaleDateString('en-US', { weekday: 'long' }), dayFmt(at(i))]);
  out.push(['Next week', dayFmt(at(7))], ['Now', t.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })], ['Remind me…', '@remind ', 'reminder'], ['Repeat every…', '@every ', 'repeating']);
  return out.map(([l, v, k]) => [l, v, k || v]);
}
const TRIG = { slash: '/', link: '[[', tag: '#', emoji: ':', snip: ';', date: '@' };
const EMOJI = 'smile:😄 grin:😁 joy:😂 rofl:🤣 laugh:😆 sweat_smile:😅 wink:😉 blush:😊 innocent:😇 slight_smile:🙂 upside_down:🙃 heart_eyes:😍 star_struck:🤩 kiss:😘 yum:😋 tongue:😛 zany:🤪 thinking:🤔 shush:🤫 hug:🤗 neutral:😐 expressionless:😑 no_mouth:😶 smirk:😏 unamused:😒 eyeroll:🙄 grimace:😬 relieved:😌 pensive:😔 sleepy:😪 sleeping:😴 mask:😷 sick:🤢 hot:🥵 cold:🥶 dizzy:😵 exploding_head:🤯 cowboy:🤠 party:🥳 sunglasses:😎 nerd:🤓 monocle:🧐 confused:😕 worried:😟 frown:🙁 open_mouth:😮 astonished:😲 flushed:😳 pleading:🥺 cry:😢 sob:😭 scream:😱 angry:😠 rage:😡 skull:💀 poop:💩 clown:🤡 ghost:👻 alien:👽 robot:🤖 cat:🐱 dog:🐶 fox:🦊 bear:🐻 panda:🐼 lion:🦁 tiger:🐯 unicorn:🦄 bee:🐝 bug:🐛 butterfly:🦋 snail:🐌 turtle:🐢 snake:🐍 octopus:🐙 fish:🐟 whale:🐳 bird:🐦 penguin:🐧 chicken:🐔 monkey:🐒 thumbsup:👍 +1:👍 thumbsdown:👎 -1:👎 ok_hand:👌 wave:👋 clap:👏 raised_hands:🙌 pray:🙏 handshake:🤝 muscle:💪 point_up:☝️ point_right:👉 point_left:👈 point_down:👇 fingers_crossed:🤞 v:✌️ metal:🤘 call_me:🤙 fist:✊ punch:👊 writing_hand:✍️ eyes:👀 brain:🧠 heart:❤️ orange_heart:🧡 yellow_heart:💛 green_heart:💚 blue_heart:💙 purple_heart:💜 black_heart:🖤 broken_heart:💔 sparkling_heart:💖 fire:🔥 sparkles:✨ star:⭐ glowing_star:🌟 zap:⚡ boom:💥 100:💯 check:✅ white_check_mark:✅ x:❌ heavy_check:✔️ warning:⚠️ no_entry:⛔ question:❓ exclamation:❗ bangbang:‼️ red_circle:🔴 orange_circle:🟠 yellow_circle:🟡 green_circle:🟢 blue_circle:🔵 purple_circle:🟣 white_circle:⚪ black_circle:⚫ arrow_right:➡️ arrow_left:⬅️ arrow_up:⬆️ arrow_down:⬇️ repeat:🔁 hourglass:⏳ alarm:⏰ stopwatch:⏱️ calendar:📅 date:📆 memo:📝 pencil:✏️ pen:🖊️ book:📖 books:📚 notebook:📓 bookmark:🔖 pushpin:📌 paperclip:📎 link:🔗 scissors:✂️ clipboard:📋 file:📄 folder:📁 inbox:📥 outbox:📤 package:📦 email:📧 envelope:✉️ phone:📱 computer:💻 keyboard:⌨️ printer:🖨️ camera:📷 video:📹 tv:📺 headphones:🎧 microphone:🎤 musical_note:🎵 bell:🔔 mute:🔕 mag:🔍 bulb:💡 lock:🔒 unlock:🔓 key:🔑 hammer:🔨 wrench:🔧 gear:⚙️ tools:🛠️ shield:🛡️ chart:📈 chart_down:📉 bar_chart:📊 money:💰 dollar:💵 credit_card:💳 gem:💎 gift:🎁 tada:🎉 confetti:🎊 balloon:🎈 trophy:🏆 medal:🏅 first_place:🥇 dart:🎯 rocket:🚀 airplane:✈️ car:🚗 bike:🚲 train:🚆 ship:🚢 house:🏠 office:🏢 school:🏫 hospital:🏥 globe:🌍 map:🗺️ mountain:⛰️ beach:🏖️ sun:☀️ moon:🌙 cloud:☁️ rain:🌧️ snow:❄️ rainbow:🌈 umbrella:☂️ ocean:🌊 tree:🌳 seedling:🌱 leaf:🍃 flower:🌸 rose:🌹 sunflower:🌻 cactus:🌵 apple:🍎 banana:🍌 lemon:🍋 cherries:🍒 grapes:🍇 strawberry:🍓 avocado:🥑 pizza:🍕 burger:🍔 fries:🍟 taco:🌮 sushi:🍣 ramen:🍜 bread:🍞 cheese:🧀 egg:🥚 cake:🍰 cookie:🍪 chocolate:🍫 coffee:☕ tea:🍵 beer:🍺 wine:🍷 cocktail:🍸 soccer:⚽ basketball:🏀 tennis:🎾 running:🏃 walking:🚶 swimming:🏊 dumbbell:🏋️ yoga:🧘 game:🎮 dice:🎲 puzzle:🧩 art:🎨 guitar:🎸 movie:🎬 crown:👑 ring:💍 baby:👶 family:👪 man:👨 woman:👩 person:🧑 zzz:💤 speech:💬 thought:💭 hundred:💯 infinity:♾️ recycle:♻️ pin:📍 flag:🚩 checkered_flag:🏁 construction:🚧 stop:🛑 sos:🆘 new:🆕 free:🆓 cool:🆒 up:🆙 soon:🔜 top:🔝 ok:🆗'.split(' ').map(e => { const i = e.indexOf(':', 1); return [e.slice(0, i), e.slice(i + 1)]; });
const BLOCK_RULES = [
  [/^#$/, 'h1'], [/^##$/, 'h2'], [/^###$/, 'h3'], [/^[-*+]$/, 'li'], [/^\d{1,9}[.)]$/, 'ol'],
  [/^\[ ?\]$/, 'task'], [/^\[[xX]\]$/, 'task'], [/^>$/, 'quote'],
];
const INL = [
  [/\*\*([^*\s](?:[^*]*[^*\s])?)\*\*$/, 'strong'], [/__([^_\s](?:[^_]*[^_\s])?)__$/, 'strong'],
  [/(?<![*\\])\*([^*\s](?:[^*]*[^*\s])?)\*$/, 'em'], [/(?<![_\\\p{L}\p{N}])_([^_\s](?:[^_]*[^_\s])?)_$/u, 'em'],
  [/~~([^~\s](?:[^~]*[^~\s])?)~~$/, 'del'], [/==([^=\s](?:[^=]*[^=\s])?)==$/, 'mark'],
  [/`([^`]+)`$/, 'code'], [/\[\[([^\][]+)\]\]$/, 'wikilink'], [/\[([^\]]+)\]\(([^)\s]+)\)$/, 'a'], [/\[\^([\w-]{1,24})\]$/, 'fn'],
  [/(^|[\s(​])\/?#((?=[\p{L}\p{N}_/-]*\p{L})[\p{L}\p{N}][\p{L}\p{N}_/-]*)([\s.,;:!?)])$/u, 'tag'],
  [/(^|[\s(​])((?:https?:\/\/|www\.)[^\s<>"'`\]]+)(\s)$/i, 'url'],
];
const WR = { STRONG: '**', B: '**', EM: '*', I: '*', DEL: '~~', S: '~~', STRIKE: '~~', MARK: '==' };

let host = null;
let hooks = {};
let current = null;
let starts = [];
let cache = new WeakMap();
let ac = null;
let acs = null;
let primary = null;
const insts = new Map();

function use(node) {
  if (!node || node === host || !insts.has(node)) return;
  if (acs) closeAc();
  if (host) insts.set(host, { hooks, current, starts, cache });
  host = node;
  ({ hooks, current, starts, cache } = insts.get(node));
}

const focused = () => [...insts.keys()].find(h => h.contains(document.activeElement)) || primary;

export function mount(node, h) {
  if (host) insts.set(host, { hooks, current, starts, cache });
  insts.set(node, { hooks: h, current: null, starts: [], cache: new WeakMap() });
  primary ||= node;
  host = null;
  use(node);
  const on = (type, fn, opt) => node.addEventListener(type, e => { use(node); fn(e); }, opt);
  on('beforeinput', beforeInput);
  on('input', onInput);
  on('keydown', keys);
  on('paste', onPaste);
  on('copy', onCopy);
  on('cut', onCopy);
  on('mousedown', onDown);
  on('pointerdown', press);
  on('touchstart', e => {
    const t = e.touches[0], d = e.touches.length === 1 && blockOf(e.target);
    swipe = d && LIST.has(d.dataset.k) && host.isContentEditable ? { d, x: t.clientX, y: t.clientY, at: Date.now() } : null;
    two = e.touches.length === 2 && host.isContentEditable ? { at: Date.now(), pts: [...e.touches].map(t => [t.identifier, t.clientX, t.clientY]) } : null;
  }, { passive: true });
  on('touchmove', e => two && [...e.changedTouches].some(t => { const p = two.pts.find(p => p[0] === t.identifier); return !p || Math.hypot(t.clientX - p[1], t.clientY - p[2]) > 12; }) && (two = null), { passive: true });
  on('touchcancel', () => two = null, { passive: true });
  node.addEventListener('touchmove', e => drag && e.preventDefault(), { passive: false });
  on('touchend', e => {
    if (two) {
      if (e.touches.length) return;
      const { at, pts } = two;
      two = null;
      if (Date.now() - at > 450) return;
      e.preventDefault();
      const y = (pts[0][2] + pts[1][2]) / 2;
      navigator.vibrate?.(10);
      return slashIn([...host.children].find(b => !b.classList.contains('hid') && b.getBoundingClientRect().bottom >= y));
    }
    const s = swipe, t = e.changedTouches[0];
    swipe = null;
    if (!s || drag || held || Date.now() - s.at > 600) return;
    const dx = t.clientX - s.x, dy = t.clientY - s.y;
    if (Math.abs(dx) > 60 && Math.abs(dy) < 30 && s.d.isConnected) { indent(s.d, dx > 0 ? 2 : -2); navigator.vibrate?.(8); }
  });
  on('compositionend', () => {
    const r = caretRange(), d = r && blockOf(r.startContainer), ch = r?.startContainer.data?.[r.startOffset - 1];
    if (d && !regrow(r) && ch && ' .,;:!?)'.includes(ch)) shortcut(d, r, ch);
  });
  on('contextmenu', e => held && e.preventDefault());
  on('click', onClick);
  on('drop', e => e.preventDefault());
  on('mouseover', e => { const f = e.target.closest?.('.fn'); if (f) f.title = (fnDef(f.dataset.fn)?.textContent.replace(/​/g, '').replace(FNDEF, '') || 'No footnote text yet: add a line [^' + f.dataset.fn + ']: …').trim(); });
  on('blur', e => { if (ac?.contains(e.relatedTarget)) return; settle(); closeAc(); endBsel(); current?.classList.remove('cur'); current = null; });
  on('mousemove', e => !drag && !matchMedia('(pointer: coarse)').matches && showGrip(e.target === node ? [...node.children].find(b => b.getBoundingClientRect().bottom >= e.clientY) : blockOf(e.target)));
  node.addEventListener('mouseleave', e => { if (!drag) gripOff = setTimeout(hideGrip, 300); if (e.relatedTarget !== copyBtn) showCopy(null); });
  on('mousemove', e => showCopy(blockOf(e.target)));
  if (ac) return;
  document.addEventListener('selectionchange', () => { if (sweeping) { snapChip(); holdSweep(); } });
  addEventListener('mouseup', () => { sweeping = false; want = null; }, true);
  addEventListener('mousemove', sweepOut, true);
  copyBtn = document.createElement('button');
  copyBtn.className = 'code-copy';
  copyBtn.type = 'button';
  copyBtn.hidden = true;
  copyBtn.textContent = 'Copy';
  copyBtn.addEventListener('mousedown', e => e.preventDefault());
  copyBtn.addEventListener('click', () => copyFor?.isConnected && navigator.clipboard?.writeText(codeText(copyFor)).then(() => { copyBtn.textContent = 'Copied'; setTimeout(() => (copyBtn.textContent = 'Copy'), 1200); }));
  document.body.append(copyBtn);
  addEventListener('scroll', () => showCopy(null), true);
  grip = document.createElement('div');
  grip.className = 'grip';
  grip.hidden = true;
  grip.title = 'Click for options · Drag to move';
  grip.innerHTML = I('<circle cx="9" cy="6" r="1.4"/><circle cx="15" cy="6" r="1.4"/><circle cx="9" cy="12" r="1.4"/><circle cx="15" cy="12" r="1.4"/><circle cx="9" cy="18" r="1.4"/><circle cx="15" cy="18" r="1.4"/>');
  grip.addEventListener('pointerdown', startDrag);
  grip.addEventListener('mouseenter', () => clearTimeout(gripOff));
  grip.addEventListener('mouseleave', e => !drag && !gripFor?.h.contains(e.relatedTarget) && hideGrip());
  document.body.append(grip);
  addEventListener('scroll', () => !drag && hideGrip(), true);
  document.addEventListener('selectionchange', () => {
    const n = getSelection().anchorNode;
    use([...insts.keys()].find(h => h.contains(n)));
    track();
    markChips();
  });
  ac = document.createElement('div');
  ac.className = 'ac';
  ac.hidden = true;
  document.body.append(ac);
  ac.addEventListener('mousedown', e => e.target.closest('input') || e.preventDefault());
  ac.addEventListener('click', e => { const r = e.target.closest('[data-i]'); if (r && acs) { acs.i = +r.dataset.i; pickAc(); } });
  ac.addEventListener('mousemove', e => { const r = e.target.closest('[data-i]'); if (r && acs && acs.i !== +r.dataset.i) { acs.i = +r.dataset.i; paintAc(); } });
  addEventListener('scroll', e => { if (acs && !ac.contains(e.target)) placeAc(); }, true);
  window.visualViewport?.addEventListener('resize', () => acs && placeAc());
  window.visualViewport?.addEventListener('scroll', () => acs && placeAc());
}

function parse(src) {
  const L = src.split('\n');
  const out = [];
  let skip = false;
  for (let i = 0; i < L.length; i++) {
    const l = L[i];
    const at = i;
    let m;
    if (!l.trim()) {
      if (skip) skip = false;
      else out.push({ k: 'p', text: '', at });
      continue;
    }
    skip = true;
    if ((m = marker(l))) out.push({ k: 'conf', role: m.role, label: m.label, raw: l.trim(), at });
    else if ((m = FENCE.exec(l))) {
      const buf = [];
      while (++i < L.length && !closes(L[i], m[1])) {
        if (marker(L[i])) { i--; break; }
        buf.push(L[i]);
      }
      out.push({ k: 'code', lang: m[2].trim(), text: buf.join('\n'), at });
    } else if (HR.test(l)) out.push({ k: 'hr', at });
    else if ((m = HEAD.exec(l))) out.push({ k: 'h' + m[1].length, text: m[2].replace(/\s+#+\s*$/, ''), at });
    else if (QUOTE.test(l)) {
      const buf = [QUOTE.exec(l)[1]];
      while (i + 1 < L.length && QUOTE.test(L[i + 1])) buf.push(QUOTE.exec(L[++i])[1]);
      out.push({ k: 'quote', text: buf.join('\n'), at });
    } else if ((m = TASK.exec(l))) out.push({ k: 'task', ind: indOf(m[1]), checked: m[2] !== ' ', text: m[3] || '', at });
    else if ((m = LI.exec(l))) out.push({ k: 'li', ind: indOf(m[1]), text: m[2], at });
    else if ((m = OL.exec(l))) out.push({ k: 'ol', ind: indOf(m[1]), n: +m[2], text: m[3], at });
    else if (l.includes('|') && isSep(L[i + 1] || '')) {
      const rows = [l];
      const sep = L[++i];
      while (i + 1 < L.length && L[i + 1].includes('|') && L[i + 1].trim()) rows.push(L[++i]);
      out.push({ k: 'table', rows: rows.map(cells), sep, at });
    } else {
      const buf = [l];
      while (i + 1 < L.length && L[i + 1].trim() && !opens(L[i + 1], L[i + 2])) buf.push(L[++i]);
      out.push({ k: 'p', text: buf.join('\n'), at });
    }
  }
  return out.length ? out : [{ k: 'p', text: '', at: 0 }];
}

const inlineHtml = t => inline(t).replace(/\n/g, '<br>').replace(/<a class="(wikilink|tag|url|att-file)"/g, '<a contenteditable="false" class="$1"').replace(/(<a contenteditable="false" class="url" href="[^"]*" data-url="([^"]*)")/g, '$1 title="$2"');

function tableHtml(rows) {
  const cell = (tag, c) => `<${tag}>${inlineHtml(c || '') || '<br>'}</${tag}>`;
  const cols = [...Array(rows.reduce((n, r) => Math.max(n, r.length), 1))];
  return '<table><thead><tr>' + cols.map((_, j) => cell('th', rows[0][j])).join('') + '</tr></thead><tbody>'
    + rows.slice(1).map(r => '<tr>' + cols.map((_, j) => cell('td', r[j])).join('') + '</tr>').join('') + '</tbody></table>';
}

function make(b) {
  const d = document.createElement('div');
  d.className = 'blk';
  d.dataset.k = b.k;
  if (b.ind) d.dataset.ind = b.ind;
  if (b.checked) d.dataset.checked = '1';
  if (b.n) d.dataset.n = b.n;
  if (b.k === 'code') { d.dataset.lang = b.lang || ''; d.textContent = b.text; d.spellcheck = false; }
  else if (b.k === 'hr') { d.contentEditable = 'false'; d.innerHTML = '<hr>'; }
  else if (b.k === 'conf') { d.contentEditable = 'false'; d.dataset.role = b.role; d.dataset.raw = b.raw; d.innerHTML = confHtml(b); }
  else if (b.k === 'table') { d.dataset.sep = b.sep; d.innerHTML = tableHtml(b.rows); }
  else if (b.lit != null) d.innerHTML = esc(b.lit).replace(/\n/g, '<br>');
  else d.innerHTML = inlineHtml(b.text || '');
  decorate(d);
  return d;
}

function confHtml(b) {
  const keep = (v, t) => `<button type="button" data-conf="${v}">${t}</button>`;
  const drop = keep('x', 'Remove');
  if (b.role === 'end') return `<span class="conf-t">End of a conflict</span><span class="conf-acts">${drop}</span>`;
  return (b.role === 'start' ? '<span class="conf-t">⇅ Changed in the same place on two devices</span>' : '')
    + `<span class="conf-who">${esc(b.label)}</span><span class="conf-acts">${
      b.role === 'start' ? keep('a', 'Keep this') + keep('both', 'Keep both') : keep('b', 'Keep this')}${drop}</span>`;
}

function cards() {
  const all = new Map(), open = [], loose = new Set();
  for (const n of host.children) {
    const top = open[open.length - 1];
    if (n.dataset.k !== 'conf') { if (top) (top.mid ? top.b : top.a).push(n); continue; }
    const role = n.dataset.role;
    if (role === 'start') open.push({ start: n, mid: null, end: null, a: [], b: [] });
    else if (role === 'mid' && top && !top.mid) top.mid = n;
    else if (role === 'end' && top?.mid) {
      open.pop();
      top.end = n;
      all.set(top.start, top);
      const up = open[open.length - 1];
      if (up) (up.mid ? up.b : up.a).push(top.start, ...top.a, top.mid, ...top.b, n);
    } else loose.add(n);
  }
  for (const c of open) {
    loose.add(c.start);
    if (c.mid) loose.add(c.mid);
    const up = open[open.indexOf(c) - 1];
    if (up) (up.mid ? up.b : up.a).push(...c.a, ...c.b);
  }
  return { all, loose };
}

function shade() {
  const { all, loose } = cards();
  for (const b of host.children) { delete b.dataset.side; delete b.dataset.loose; }
  for (const c of [...all.values()].reverse()) {
    for (const n of c.a) n.dataset.side = 'a';
    for (const n of c.b) n.dataset.side = 'b';
  }
  for (const n of loose) n.dataset.loose = '1';
}

function resolveConf(d, which) {
  if (!host.isContentEditable || !d) return;
  const { all } = cards();
  const c = which === 'x' ? null : [...all.values()].find(c => c.start === d || c.mid === d);
  if (which === 'x') d.remove();
  else if (!c) return;
  else {
    const keep = which === 'a' ? c.a : which === 'b' ? c.b : [...c.a, ...c.b];
    for (const n of [c.start, c.mid, c.end, ...(which === 'a' ? c.b : which === 'b' ? c.a : [])]) n.remove();
    const top = host.firstElementChild;
    if (top?.dataset.k === 'h1' && blank(top) && keep[0] === top.nextElementSibling && keep[0].dataset.k === 'h1') top.remove();
    (keep[0] || host.lastElementChild)?.scrollIntoView?.({ block: 'nearest' });
  }
  ensureTitle();
  renumber();
  shade();
  syncAll();
}

const blank = d => !d.textContent.replace(/[​\s]/g, '') && !d.querySelector('img, video, a, hr, table');

function fill(d) {
  if (d.dataset.k === 'table' || d.dataset.k === 'hr' || d.dataset.k === 'conf') return;
  const e = blank(d) && !d.textContent.replace(/​/g, '');
  if (e && !d.querySelector('br')) d.innerHTML = '<br>';
  d.classList.toggle('empty', e);
}

const CO = /^\[!([a-z]{2,12})\]([+-]?)(?:[ \t]|$)/i;
const TONE = { note: 'blue', info: 'blue', todo: 'blue', tip: 'green', hint: 'green', success: 'green', check: 'green', done: 'green', warning: 'orange', caution: 'orange', attention: 'orange', danger: 'red', error: 'red', bug: 'red', failure: 'red', question: 'purple', faq: 'purple', help: 'purple', example: 'purple', important: 'purple', abstract: 'teal', summary: 'teal', tldr: 'teal', quote: 'gray', cite: 'gray' };

const coChip = (type, fold) => {
  const s = document.createElement('span');
  s.className = 'co';
  s.contentEditable = 'false';
  s.dataset.co = `[!${type}]${fold}`;
  s.dataset.type = type;
  if (fold) s.dataset.fold = fold;
  s.textContent = type[0].toUpperCase() + type.slice(1);
  return s;
};

function callout(d) {
  if (d.dataset.k !== 'quote') { d.querySelector(':scope > .co')?.remove(); delete d.dataset.tone; delete d.dataset.fold; return; }
  let c = d.querySelector(':scope > .co');
  const t = d.firstChild;
  if (!c && t?.nodeType === 3) {
    const m = CO.exec(t.data.replace(/^​/, ''));
    if (m) {
      t.data = t.data.replace(/^​/, '').slice(m[0].length);
      c = coChip(m[1].toLowerCase(), m[2]);
      d.prepend(c, ' ');
      if (m[2] === '+') d.classList.add('open');
    }
  }
  if (c) { d.dataset.tone = TONE[c.dataset.type] || 'blue'; c.dataset.fold ? (d.dataset.fold = c.dataset.fold) : delete d.dataset.fold; }
  else { delete d.dataset.tone; delete d.dataset.fold; }
}

const FN = /\[\^([\w-]{1,24})\](?!:)/g;
const FNDEF = /^\[\^([\w-]{1,24})\]:\s?/;

const fnChip = id => {
  const s = document.createElement('span');
  s.className = 'fn';
  s.contentEditable = 'false';
  s.dataset.fn = id;
  s.textContent = id;
  return s;
};

const fnDef = id => [...host.children].find(b => FNDEF.exec(b.textContent.replace(/​/g, ''))?.[1] === id);

function footnotes(d) {
  if (d.dataset.k === 'code' || d.dataset.k === 'conf') return;
  const def = d.dataset.k === 'p' && FNDEF.exec(d.textContent.replace(/​/g, ''));
  def ? (d.dataset.fndef = def[1]) : delete d.dataset.fndef;
  if (!d.textContent.includes('[^')) return;
  const w = document.createTreeWalker(d, NodeFilter.SHOW_TEXT, { acceptNode: n => n.parentElement.closest('code, a, .fn, .co, [contenteditable="false"]') ? 2 : 1 });
  const hits = [];
  for (let n; (n = w.nextNode());) if ((FN.lastIndex = 0, FN.test(n.data))) hits.push(n);
  for (const n of hits) {
    const frag = document.createDocumentFragment();
    let at = 0;
    for (const m of n.data.matchAll(FN)) {
      if (def && n === d.firstChild && m.index === 0) continue;
      frag.append(n.data.slice(at, m.index), fnChip(m[1]));
      at = m.index + m[0].length;
    }
    frag.append(n.data.slice(at));
    n.replaceWith(frag);
  }
}

function sizeImg(img) {
  const m = /\|(\d{2,4})\s*$/.exec(img.getAttribute('alt') || '');
  img.style.width = m ? Math.min(+m[1], 2400) + 'px' : '';
}

export function setMediaWidth(img, w) {
  const node = [...insts.keys()].find(h => h.contains(img));
  if (!node) return;
  use(node);
  if (!host.isContentEditable) return;
  img.setAttribute('alt', (img.getAttribute('alt') || img.title || '').replace(/\|\d+\s*$/, '') + (w ? '|' + w : ''));
  sizeImg(img);
  sync(blockOf(img));
}

export const mediaWidth = img => +(/\|(\d{2,4})\s*$/.exec(img.getAttribute('alt') || '')?.[1] || 0);

function decorate(d) {
  callout(d);
  footnotes(d);
  for (const img of d.querySelectorAll('img')) sizeImg(img);
  d.dataset.ind ? d.style.setProperty('--ind', d.dataset.ind) : d.style.removeProperty('--ind');
  for (const a of d.querySelectorAll('a.tag')) a.style.setProperty('--h', store.hue(a.dataset.tag));
  for (const a of d.querySelectorAll('a.wikilink')) a.classList.toggle('missing', !store.byTitle(a.dataset.link));
  d.classList.toggle('att-only', !!d.querySelector('a.att-file') && ![...d.childNodes].some(n => n.nodeType === 3 ? n.data.replace(/[\s​]/g, '') : n.nodeType === 1 && !n.matches('a.att-file, br')));
  fill(d);
}

const escText = s => s
  .replace(/ /g, ' ')
  .replace(/\\(?=[!-/:-@[-`{-~]|$)/g, '\\\\')
  .replace(/[`*]|~~|==|!\[|\[(?=\[)|\[(?=[^\]]*\]\()/g, m => '\\' + m)
  .replace(/(?<![\p{L}\p{N}])_|_(?![\p{L}\p{N}])/gu, '\\_')
  .replace(/(^|[\s(])(\/?)#(?=[\p{L}\p{N}])(?=[\p{L}\p{N}_/-]*\p{L})/gu, '$1$2\\#');

const escLead = l => l.replace(/^(\s*)(?=#{1,6}(?:\s|$)|>|[-+]\s|```|~~~|(?:-{3,}|_{3,})\s*$|\|)/, '$1\\').replace(/^(\s*\d{1,9})(?=[.)]\s)/, '$1\\');

function inlineMd(root) {
  let out = '';
  const kids = [...root.childNodes];
  while (kids.length && kids[kids.length - 1].nodeName === 'BR') kids.pop();
  for (const n of kids) {
    if (n.nodeType === 3) { out += escText(n.data.replace(/​/g, '')); continue; }
    if (n.nodeType !== 1) continue;
    const t = n.tagName;
    if (t === 'BR') out += '\n';
    else if (n.classList.contains('wikilink')) {
      const l = n.dataset.link;
      const x = n.textContent;
      out += '[[' + (x && x !== l ? l + '|' + x : l) + ']]';
    } else if (n.classList.contains('tag')) out += '#' + n.dataset.tag;
    else if (n.classList.contains('url')) out += n.dataset.url;
    else if (n.classList.contains('co')) out += n.dataset.co;
    else if (n.classList.contains('fn')) out += '[^' + n.dataset.fn + ']';
    else if (t === 'MARK' && /^hl-[a-z]+$/.test(n.className) && n.textContent.trim()) out += '=={' + n.className.slice(3) + '}' + inlineMd(n) + '==';
    else if (t === 'A' && n.dataset.att) out += '[' + n.textContent + '](att:' + n.dataset.att + ')';
    else if (t === 'A') out += '[' + inlineMd(n) + '](' + (n.dataset.raw ?? n.getAttribute('href')) + ')';
    else if (n.dataset.att) out += '![' + (n.getAttribute('alt') || n.title || '') + '](att:' + n.dataset.att + ')';
    else if (t === 'IMG') out += '![' + (n.getAttribute('alt') || '') + '](' + (n.dataset.raw || n.dataset.src || n.getAttribute('src')) + ')';
    else if (t === 'CODE') {
      const x = [...n.childNodes].map(c => c.nodeName === 'BR' ? '\n' : c.textContent).join('').replace(/​/g, '');
      const f = x.includes('`') ? '``' : '`';
      if (n.dataset.fence != null) out += '```' + n.dataset.fence + '\n' + x + '\n```';
      else if (x) out += f + (f.length > 1 ? ' ' + x + ' ' : x) + f;
    } else {
      const inner = inlineMd(n);
      const w = WR[t] === '*' && inner.includes('*') ? '_' : WR[t];
      const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(inner);
      out += w && m[2] ? m[1] + w + m[2] + w + m[3] : inner;
    }
  }
  return out;
}

const codeText = d => [...d.childNodes].map(n => n.nodeName === 'BR' ? '\n' : n.textContent).join('')
  .replace(/​/g, '').replace(/\n$/, '');

function tableMd(d) {
  const rows = [...d.querySelectorAll('tr')].map(tr => [...tr.children].map(c => inlineMd(c).replace(/\n/g, ' ').replace(/(?<!\\)\|/g, '\\|')));
  const n = rows[0]?.length || 1;
  const lines = rows.map(r => '| ' + r.join(' | ') + ' |');
  lines.splice(1, 0, d.dataset.sep && cells(d.dataset.sep).length === n ? d.dataset.sep : '|' + ' --- |'.repeat(n));
  return lines.join('\n');
}

function blockMd(d) {
  const k = d.dataset.k;
  const ind = ' '.repeat(+d.dataset.ind || 0);
  if (k === 'code') {
    const t = codeText(d), f = '`'.repeat(t.split('\n').reduce((n, l) => Math.max(n, (/^\s*(`{3,})/.exec(l)?.[1].length ?? 2) + 1), 3));
    return f + (d.dataset.lang || '') + '\n' + (t ? t + '\n' : '') + f;
  }
  if (k === 'hr') return '---';
  if (k === 'conf') return d.dataset.raw;
  if (k === 'table') return tableMd(d);
  const t = inlineMd(d);
  const one = t.replace(/\n/g, ' ');
  if (k[0] === 'h') return '#'.repeat(+k[1]) + ' ' + one;
  if (k === 'quote') return '> ' + t.replace(/\n/g, '\n> ');
  if (k === 'li') return ind + '- ' + one;
  if (k === 'ol') return ind + (d.dataset.n || 1) + '. ' + one;
  if (k === 'task') return ind + '- [' + (d.dataset.checked ? 'x' : ' ') + '] ' + one;
  return t.split('\n').map(escLead).join('\n');
}

function sync(d) {
  if (d) cache.delete(d);
  if (host.querySelector(':scope > [data-k="conf"]')) shade();
  let out = '';
  let line = 0;
  let prev = null;
  starts = [];
  for (const b of host.children) {
    let md = cache.get(b);
    if (md === undefined) cache.set(b, (md = blockMd(b)));
    if (prev) {
      const s = prev.md === '' || (LIST.has(prev.k) && LIST.has(b.dataset.k)) ? '\n' : '\n\n';
      out += s;
      line += s.length;
    }
    starts.push(line);
    out += md;
    line += (md.match(/\n/g) || []).length;
    prev = { md, k: b.dataset.k };
  }
  tuck();
  refold();
  codeSoon();
  hooks.change(out);
}

function syncAll() {
  cache = new WeakMap();
  sync();
}

function renumber() {
  let c = {};
  for (const d of host.children) {
    const k = d.dataset.k;
    const i = +d.dataset.ind || 0;
    if (!LIST.has(k)) { c = {}; continue; }
    for (const j in c) if (+j > i) delete c[j];
    if (k === 'ol') d.dataset.n = c[i] = c[i] ? c[i] + 1 : +d.dataset.n || 1;
    else delete c[i];
  }
}

const blockOf = n => {
  let e = n && (n.nodeType === 1 ? n : n.parentNode);
  while (e && e.parentNode !== host) e = e.parentNode;
  return e && e.nodeType === 1 && e.classList.contains('blk') ? e : null;
};

const cellOf = (n, d) => {
  const e = n.nodeType === 1 ? n : n.parentElement;
  const c = e && e.closest('td, th');
  return c && d.contains(c) ? c : null;
};

function caretRange() {
  const s = getSelection();
  return s.rangeCount && host.contains(s.getRangeAt(0).startContainer) ? s.getRangeAt(0) : null;
}

function select(r) {
  const s = getSelection();
  s.removeAllRanges();
  s.addRange(r);
}

function setCaret(node, off) {
  const r = document.createRange();
  r.setStart(node, off);
  r.collapse(true);
  select(r);
}

function atomNear(r, back) {
  let n = r.startContainer, o = r.startOffset;
  if (n.nodeType === 3) {
    if ((back ? n.data.slice(0, o) : n.data.slice(o)).replace(/​/g, '')) return null;
  } else {
    n = n.childNodes[back ? o - 1 : o];
    if (!n) return null;
    if (n.nodeType === 1 && n.getAttribute('contenteditable') === 'false') return n;
    if (n.nodeType !== 3 || n.data.replace(/​/g, '')) return null;
  }
  for (;;) {
    let s = back ? n.previousSibling : n.nextSibling;
    while (s && s.nodeType === 3 && !s.data.replace(/​/g, '')) s = back ? s.previousSibling : s.nextSibling;
    if (s) return s.nodeType === 1 && s.getAttribute('contenteditable') === 'false' ? s : null;
    n = n.parentNode;
    if (!n || n === host || n.classList?.contains('blk')) return null;
  }
}

function dropAtom(a) {
  const d = blockOf(a), t = document.createTextNode(ZW);
  a.replaceWith(t);
  setCaret(t, 0);
  sync(d);
}

function untag(a, text, at = 0) {
  const d = blockOf(a), n = a.nextSibling?.nodeType === 3 ? a.nextSibling : null, z = n ? /^​*/.exec(n.data)[0].length : 0;
  const t = document.createTextNode(text + (n ? n.data.slice(z) : ''));
  n?.remove();
  a.replaceWith(t);
  setCaret(t, text.length + Math.max(0, at - z));
  sync(d);
}

function regrow(r) {
  const n = r?.startContainer, a = n?.nodeType === 3 && n.previousSibling;
  if (a?.matches?.('a.tag') && /^​*[\p{L}\p{N}_/-]/u.test(n.data)) return untag(a, '#' + a.dataset.tag, r.startOffset), true;
}

let pend = null;

function settle() {
  const p = pend;
  pend = null;
  if (!p?.node.isConnected || p.node.parentElement.closest('code, a') || p.off > p.node.data.length) return;
  const d = blockOf(p.node), text = p.node.data.slice(0, p.off), m = /(^|[\s(​])\/?#((?=[\p{L}\p{N}_/-]*\p{L})[\p{L}\p{N}][\p{L}\p{N}_/-]*)$/u.exec(text);
  if (!d || !m || d.dataset.k === 'code' || /^[\p{L}\p{N}_/-]/u.test(p.node.data.slice(p.off))) return;
  const s = getSelection(), at = s.isCollapsed && s.anchorNode === p.node && s.anchorOffset >= p.off ? s.anchorOffset - p.off : -1;
  const after = p.node.splitText(p.off);
  p.node.data = text.slice(0, m.index + m[1].length);
  p.node.after(tagChip(m[2]));
  if (!after.data) after.data = ZW;
  if (at >= 0) setCaret(after, after.data === ZW ? 1 : at);
  sync(d);
}

function zwBack(r) {
  const n = r.startContainer, o = r.startOffset, p = n.previousSibling;
  if (n.nodeType !== 3) return false;
  let i = o;
  while (i && n.data[i - 1] === ZW) i--;
  if (i === o || !i && !(p?.nodeType === 3 && p.data.replace(/​/g, ''))) return false;
  n.deleteData(i, o - i);
  i ? setCaret(n, i) : setCaret(p, p.data.length);
  if (!n.data) n.remove();
  return true;
}

function mend(d) {
  const a = [...d.querySelectorAll('a.tag')].find(a => a.textContent !== '#' + a.dataset.tag);
  if (!a) return false;
  const t = document.createTextNode(a.textContent.replace(/​/g, ''));
  a.replaceWith(t);
  setCaret(t, t.data.length);
  sync(d);
  return true;
}

function place(el, end) {
  if (!el) return;
  if (el.dataset?.k === 'table') el = el.querySelector(end ? 'tr:last-child > :last-child' : 'th, td');
  if (el.dataset?.k === 'hr' || el.dataset?.k === 'conf') el = end ? el.previousElementSibling || el : tucked(el.nextElementSibling) ? el : el.nextElementSibling || el;
  if (tucked(el)) el.classList.remove('tucked');
  const r = document.createRange();
  r.selectNodeContents(el);
  if (end && el.lastChild && el.lastChild.nodeName === 'BR') r.setEndBefore(el.lastChild);
  r.collapse(!end);
  select(r);
  (el.closest?.('.blk') || el).scrollIntoView?.({ block: 'nearest' });
}

function span(el, r, toEnd) {
  const x = document.createRange();
  x.selectNodeContents(el);
  toEnd ? x.setStart(r.endContainer, r.endOffset) : x.setEnd(r.startContainer, r.startOffset);
  return x;
}

const atStart = (el, r) => {
  const f = span(el, r, false).cloneContents();
  return !f.textContent.replace(/​/g, '') && !f.querySelector('img, video, a, br');
};

const atEnd = (el, r) => {
  const f = span(el, r, true).cloneContents();
  return !f.textContent.replace(/​/g, '') && !f.querySelector('img, video, a');
};

function insertText(t) {
  const r = caretRange();
  if (!r) return;
  r.deleteContents();
  const d = blockOf(r.startContainer);
  const tail = t.endsWith('\n') && d && atEnd(d, r);
  const n = document.createTextNode(tail ? t + ZW : t);
  r.insertNode(n);
  setCaret(n, t.length);
  if (d?.dataset.k === 'code' && d.lastChild?.nodeName === 'BR') d.lastChild.remove();
  if (d) d.classList.toggle('empty', blank(d));
}

function insertNodes(el, trail) {
  const r = caretRange();
  if (!r) return;
  const t = document.createTextNode(trail || ZW);
  r.insertNode(t);
  r.insertNode(el);
  setCaret(t, trail ? trail.length : 1);
  autoSpace = trail === ' ';
}

const urlChip = u => {
  const a = document.createElement('a');
  a.className = 'url';
  a.contentEditable = 'false';
  a.href = urlHref(u);
  a.dataset.url = u;
  a.title = u;
  a.target = '_blank';
  a.rel = 'noopener noreferrer';
  a.textContent = urlLabel(u);
  return a;
};

const wikilink = (title, label) => {
  const a = document.createElement('a');
  a.className = 'wikilink' + (store.byTitle(title) ? '' : ' missing');
  a.contentEditable = 'false';
  a.dataset.link = title;
  a.href = '#';
  a.textContent = label || title;
  return a;
};

const tagChip = tag => {
  const a = document.createElement('a');
  a.className = 'tag';
  a.contentEditable = 'false';
  a.dataset.tag = tag;
  a.style.setProperty('--h', store.hue(tag));
  a.href = '#';
  a.textContent = '#' + tag;
  return a;
};

function setType(d, k) {
  const from = d.dataset.k;
  if (from === k || !d || isTitle(d)) return;
  if (k === 'code') {
    const c = d.cloneNode(true);
    for (const br of c.querySelectorAll('br')) br.replaceWith('\n');
    for (const n of c.querySelectorAll('a, img, [data-att], .fn, .co')) {
      if (!c.contains(n)) continue;
      const w = document.createElement('div');
      w.append(n.cloneNode(true));
      n.replaceWith(inlineMd(w));
    }
    d.textContent = c.textContent.replace(/​/g, '').replace(/\n$/, '');
    d.dataset.lang = '';
    d.spellcheck = false;
  }
  else if (from === 'code') { d.textContent = codeText(d); d.spellcheck = true; delete d.dataset.lang; }
  d.dataset.k = k;
  if (!LIST.has(k)) delete d.dataset.ind;
  if (k !== 'task') delete d.dataset.checked;
  if (k !== 'ol') delete d.dataset.n;
  decorate(d);
  renumber();
  syncAll();
}

function split(d) {
  settle();
  const r = caretRange();
  const k = d.dataset.k;
  if (isTitle(d) && (blank(d) || atStart(d, r))) {
    const nb = make({ k: 'p' });
    d.after(nb);
    place(nb, false);
    return syncAll();
  }
  if (blank(d) && k !== 'p') {
    if (LIST.has(k) && +d.dataset.ind) return indent(d, -2);
    return setType(d, 'p');
  }
  const opts = { k: LIST.has(k) ? k : 'p', text: '', ind: +d.dataset.ind || 0 };
  if (atStart(d, r) && !blank(d)) {
    d.before(make(k[0] === 'h' ? { k: 'p' } : opts));
    renumber();
    return syncAll();
  }
  const tail = document.createRange();
  tail.setStart(r.startContainer, r.startOffset);
  tail.setEnd(d, d.childNodes.length);
  const frag = tail.extractContents();
  const nb = make(opts);
  if (frag.textContent.replace(/​/g, '') || frag.querySelector('img, video, a')) { nb.innerHTML = ''; nb.append(frag); }
  d.after(nb);
  fill(d);
  decorate(nb);
  renumber();
  place(nb, false);
  syncAll();
}

const isTitle = d => d === host.firstElementChild && d.dataset.k === 'h1';

// A last line holding only tags is drawn as the chips under the title instead (`#props`, main editor only). The text keeps it,
// and a caret inside brings it back. Hidden blocks measure 0, so anything after "the last block" asks for `tail()`.
const tucked = d => !!d?.classList.contains('tucked');
const tagsOnly = d => d.dataset.k === 'p' && !!d.querySelector(':scope > a.tag') && [...d.childNodes].every(n => n.nodeType === 3 ? !n.data.replace(/[\s\u200b]/g, '') : n.nodeName === 'BR' || (n.nodeType === 1 && n.matches('a.tag')));
export function tail(h = host) {
  let d = h.lastElementChild;
  while (tucked(d)) d = d.previousElementSibling;
  return d;
}
function tuck() {
  if (host !== primary) return;
  const r = document.activeElement === host && caretRange(), at = r ? [blockOf(r.startContainer), blockOf(r.endContainer)] : [];
  let on = true;
  for (const b of [...host.children].reverse()) {
    on &&= !isTitle(b) && tagsOnly(b) && !at.includes(b);
    if (on !== tucked(b)) b.classList.toggle('tucked', on);
    if (on) b.classList.remove('hid');
  }
}

const FOLDS = 'npplus.folds';
const level = d => d.dataset.k[0] === 'h' && !isTitle(d) && !blank(d) ? +d.dataset.k[1] : 0;
const foldKey = d => d.dataset.k + ':' + d.textContent.replace(/​/g, '').trim();
const folds = () => { try { return JSON.parse(localStorage.getItem(FOLDS)) || {}; } catch { return {}; } };

function refold() {
  if (!host.querySelector(':scope > :is(.fold, .hid)')) return;
  let cut = 0, top = null, n = 0;
  for (const b of host.children) {
    if (tucked(b)) { b.classList.remove('hid'); continue; }
    const l = level(b);
    if (cut && l && l <= cut) { top.dataset.hid = n; cut = 0; }
    if (cut) { b.classList.add('hid'); n++; continue; }
    b.classList.remove('hid');
    if (!l) b.classList.remove('fold');
    else if (b.classList.contains('fold')) { cut = l; top = b; n = 0; }
  }
  if (cut) top.dataset.hid = n;
  const r = caretRange(), d = r && blockOf(r.startContainer);
  if (d?.classList.contains('hid')) {
    let h = d.previousElementSibling;
    while (h && !(h.classList.contains('fold') && !h.classList.contains('hid'))) h = h.previousElementSibling;
    if (h) { h.classList.remove('fold'); saveFolds(); refold(); }
  }
}

function saveFolds() {
  const id = hooks.key?.();
  if (!id) return;
  const all = folds(), list = [...host.querySelectorAll(':scope > .fold')].map(foldKey);
  list.length ? (all[id] = list) : delete all[id];
  try { localStorage.setItem(FOLDS, JSON.stringify(all)); } catch {}
}

function loadFolds() {
  const id = hooks.key?.(), list = id && folds()[id];
  if (!list) return;
  const want = new Set(list);
  for (const b of host.children) if (level(b) && want.has(foldKey(b))) b.classList.add('fold');
}

function toggleFold(d, on = !d.classList.contains('fold')) {
  if (!level(d)) return false;
  d.classList.toggle('fold', on);
  refold();
  saveFolds();
  return true;
}

export function foldAll(on, node = primary) {
  use(node);
  for (const b of host.children) if (level(b)) b.classList.toggle('fold', on);
  refold();
  saveFolds();
}

function ensureTitle() {
  if (host.firstElementChild?.dataset.k !== 'h1') host.prepend(make({ k: 'h1' }));
}

function merge(a, b) {
  if (blank(a) && TEXT.has(b.dataset.k) && !isTitle(a)) {
    a.remove();
    place(b, false);
    renumber();
    return syncAll();
  }
  const last = a.lastChild;
  if (last?.nodeName === 'BR' && last.previousSibling?.nodeName !== 'BR') last.remove();
  const at = document.createRange();
  at.setStart(a, a.childNodes.length);
  if (a.dataset.k === 'code') a.append(b.textContent.replace(/​/g, ''));
  else if (!blank(b)) a.append(...b.childNodes);
  b.remove();
  if (blank(a)) { fill(a); place(a, false); } else { a.classList.remove('empty'); select(at); }
  renumber();
  syncAll();
}

function backspace(d) {
  const k = d.dataset.k;
  if (k === 'code') { if (blank(d)) { setType(d, 'p'); place(d, false); } return; }
  if (k !== 'p') {
    if (isTitle(d)) return;
    if (LIST.has(k) && +d.dataset.ind) return indent(d, -2);
    return setType(d, 'p');
  }
  const prev = d.previousElementSibling;
  if (!prev) return;
  if (prev.dataset.k === 'hr') { prev.remove(); return syncAll(); }
  if (prev.dataset.k === 'conf') return;
  if (prev.dataset.k === 'table') {
    if (blank(d)) { d.remove(); syncAll(); }
    return place(prev, true);
  }
  merge(prev, d);
}

function forwardDelete(d) {
  const next = d.nextElementSibling;
  if (!next || tucked(next) || d.dataset.k === 'code') return;
  if (next.dataset.k === 'hr') { next.remove(); return syncAll(); }
  if (next.dataset.k === 'conf') return;
  if (next.dataset.k === 'table' || next.dataset.k === 'code') return;
  merge(d, next);
}

function indent(d, delta) {
  const prev = d.previousElementSibling;
  const max = prev && LIST.has(prev.dataset.k) ? (+prev.dataset.ind || 0) + 2 : 0;
  const v = Math.max(0, Math.min(max, (+d.dataset.ind || 0) + delta));
  if (v) d.dataset.ind = v; else delete d.dataset.ind;
  decorate(d);
  renumber();
  syncAll();
}

let sinkOn = false;
export const setSink = on => (sinkOn = !!on);
export const LEAD_MD = /^\s*(?:[-*+]\s+(?:\[[ xX]\]\s+)?|\d{1,9}[.)]\s+|#{1,6}\s+|>\s?)/;

function withKids(d) {
  const out = [d], ind = +d.dataset.ind || 0;
  for (let n = d.nextElementSibling; n && LIST.has(n.dataset.k) && (+n.dataset.ind || 0) > ind; n = n.nextElementSibling) out.push(n);
  return out;
}

function toggleTask(d) {
  if (d.dataset.checked) delete d.dataset.checked; else d.dataset.checked = '1';
  if (d.dataset.checked) { d.classList.add('ticked'); setTimeout(() => d.classList.remove('ticked'), 450); }
  if (matchMedia('(pointer: coarse)').matches) navigator.vibrate?.(d.dataset.checked ? 12 : 6);
  if (sinkOn && d.dataset.checked) {
    const ind = +d.dataset.ind || 0, mine = withKids(d);
    let end = mine[mine.length - 1];
    for (let n = end.nextElementSibling; n && n.dataset.k === 'task' && (+n.dataset.ind || 0) >= ind; n = n.nextElementSibling) end = n;
    if (end !== mine[mine.length - 1]) end.after(...mine);
  }
  syncAll();
}

function runOf(d) {
  if (!LIST.has(d.dataset.k)) return [d];
  let a = d, b = d;
  while (a.previousElementSibling && LIST.has(a.previousElementSibling.dataset.k)) a = a.previousElementSibling;
  while (b.nextElementSibling && LIST.has(b.nextElementSibling.dataset.k)) b = b.nextElementSibling;
  const out = [];
  for (let n = a; n; n = n === b ? null : n.nextElementSibling) out.push(n);
  return out;
}

export function sortBlocks(mode, node = focused()) {
  use(node);
  if (!host.isContentEditable) return null;
  let list;
  if (bsel?.h === host) list = picked();
  else {
    const r = caretRange(), a = r && blockOf(r.startContainer), b = r && blockOf(r.endContainer);
    if (!a) return null;
    if (a === b) list = runOf(a);
    else { list = []; for (let n = a; n; n = n === b ? null : n.nextElementSibling) list.push(n); }
  }
  list = list.filter(b => !isTitle(b) && b.dataset.k !== 'conf' && !(b.dataset.k === 'p' && blank(b)));
  if (list.length < 2) return null;
  const key = b => blockMd(b).replace(LEAD_MD, '').trim().toLowerCase();
  let out = list;
  if (mode === 'az' || mode === 'za') {
    out = [...list].sort((x, y) => key(x).localeCompare(key(y), undefined, { numeric: true, sensitivity: 'base' }));
    if (mode === 'za') out.reverse();
  } else if (mode === 'dedupe') {
    const seen = new Set();
    out = list.filter(b => { const k = key(b); if (seen.has(k)) return false; seen.add(k); return true; });
  } else if (mode === 'done') out = [...list.filter(b => !b.dataset.checked), ...list.filter(b => b.dataset.checked)];
  const removed = list.filter(b => !out.includes(b));
  const at = list[list.length - 1].nextElementSibling, cr = caretRange(), keep = cr && blockOf(cr.startContainer);
  removed.forEach(b => b.remove());
  out.forEach(b => host.insertBefore(b, at));
  renumber();
  syncAll();
  if (bsel?.h === host) { bsel.a = out[0]; bsel.b = out[out.length - 1]; paintBsel(); }
  else place(keep?.isConnected ? keep : out[0], true);
  return { count: list.length, removed: removed.length };
}

function cellMove(d, cell, dir, down) {
  const row = cell.parentElement;
  const col = [...row.children].indexOf(cell);
  const cols = row.children.length;
  const rows = [...d.querySelectorAll('tr')];
  const ri = rows.indexOf(row);
  if (down && dir > 0 && ri > 1 && ri === rows.length - 1 && [...row.children].every(c => !c.textContent.replace(/​/g, '').trim())) {
    row.remove();
    const next = d.nextElementSibling, p = next?.dataset.k === 'p' && next.classList.contains('empty') ? next : make({ k: 'p' });
    if (p !== next) d.after(p);
    place(p, false);
    return syncAll();
  }
  let target = down ? rows[ri + dir]?.children[col] : (cell[dir > 0 ? 'nextElementSibling' : 'previousElementSibling']
    || rows[ri + dir]?.children[dir > 0 ? 0 : cols - 1]);
  if (!target && dir > 0) {
    const tr = document.createElement('tr');
    tr.innerHTML = '<td><br></td>'.repeat(cols);
    d.querySelector('tbody').append(tr);
    target = tr.children[down ? col : 0];
    syncAll();
  }
  if (target) place(target, true);
}

function deleteSel(r) {
  const a = blockOf(r.startContainer) || host.firstElementChild;
  const b = blockOf(r.endContainer) || tail();
  if (a === b && r.startContainer !== host) {
    r.deleteContents();
    if (blank(a)) { a.innerHTML = '<br>'; a.classList.add('empty'); place(a, false); }
    return a;
  }
  let frag = null;
  const partEnd = r.endContainer !== host && (b.dataset.k === 'code' || b.dataset.k === 'table');
  const partStart = r.startContainer !== host && a.dataset.k === 'table';
  if (r.endContainer !== host && TEXT.has(b.dataset.k)) {
    const t = document.createRange();
    t.setStart(r.endContainer, r.endOffset);
    t.setEnd(b, b.childNodes.length);
    frag = t.extractContents();
  } else if (partEnd && b.dataset.k === 'code') {
    const t = document.createRange();
    t.setStart(b, 0);
    t.setEnd(r.endContainer, r.endOffset);
    t.deleteContents();
    if (!b.textContent) b.append(document.createTextNode(''));
  }
  let keep = a;
  if (r.startContainer === host || !(TEXT.has(a.dataset.k) || a.dataset.k === 'code')) {
    keep = make({ k: isTitle(a) ? 'h1' : 'p', text: '' });
    keep.innerHTML = '';
    if (partStart) a.after(keep);
    else a.before(keep);
  } else {
    const h = document.createRange();
    h.setStart(r.startContainer, r.startOffset);
    h.setEnd(a, a.childNodes.length);
    h.deleteContents();
  }
  for (let n = keep.nextElementSibling; n && !(partEnd && n === b);) {
    const nx = n.nextElementSibling;
    const stop = n === b;
    n.remove();
    if (stop) break;
    n = nx;
  }
  const last = keep.lastChild;
  if (last?.nodeName === 'BR' && last.previousSibling?.nodeName !== 'BR') last.remove();
  const at = document.createRange();
  at.setStart(keep, keep.childNodes.length);
  if (frag) keep.append(frag);
  if (blank(keep)) { keep.innerHTML = '<br>'; keep.classList.add('empty'); place(keep, false); }
  else { keep.classList.remove('empty'); select(at); }
  if (!host.children.length) host.append(make({ k: 'p' }));
  ensureTitle();
  renumber();
  return keep;
}

function normalize() {
  for (const n of [...host.childNodes]) {
    if (n.nodeType === 1 && n.classList.contains('blk')) continue;
    if (n.nodeType === 3 && !n.data.trim()) { n.remove(); continue; }
    const p = make({ k: 'p' });
    p.innerHTML = '';
    n.replaceWith(p);
    p.append(n);
    fill(p);
    place(p, true);
  }
  if (!host.children.length) { const p = make({ k: 'p' }); host.append(p); place(p, false); }
  ensureTitle();
}

function beforeInput(e) {
  const r = caretRange();
  if (!r) return;
  const t = e.inputType;
  if (t === 'insertFromDrop' || t === 'deleteByDrag' || t === 'historyUndo' || t === 'historyRedo') return e.preventDefault();
  if (t === 'insertParagraph') {
    e.preventDefault();
    const d = blockOf(r.startContainer);
    if (!d || cellOf(r.startContainer, d)) return;
    if (d.dataset.k === 'code') { insertText('\n'); return sync(d); }
    split(d);
    return;
  }
  if (r.startContainer === host && r.collapsed) {
    e.preventDefault();
    const d = host.children[Math.min(r.startOffset, host.children.length - 1)];
    place(d, r.startOffset >= host.children.length);
    if (t === 'insertText' && e.data) insertText(e.data);
    return syncAll();
  }
  const atom = r.collapsed && (t === 'deleteContentBackward' || t === 'deleteContentForward') && atomNear(r, t === 'deleteContentBackward');
  if (atom && e.cancelable) { e.preventDefault(); return t === 'deleteContentBackward' && atom.matches('a.tag') ? untag(atom, '#' + atom.dataset.tag.slice(0, -1)) : dropAtom(atom); }
  if (r.collapsed && t === 'deleteContentBackward' && e.cancelable && zwBack(r)) { e.preventDefault(); return document.execCommand('delete'); }
  const auto = autoSpace, n = r.startContainer;
  autoSpace = false;
  if (auto && r.collapsed && t === 'insertText' && e.data === ' ' && n.nodeType === 3 && n.data.slice(0, r.startOffset).replace(/​/g, '') === ' ') {
    let p = n.previousSibling;
    while (p?.nodeType === 3 && !p.data.replace(/​/g, '')) p = p.previousSibling;
    if (p?.matches?.('a.wikilink, a.tag')) return e.preventDefault();
  }
  if (r.collapsed && t === 'insertText' && smartOn && (e.data === '"' || e.data === "'")) {
    const d = blockOf(r.startContainer);
    if (d && !inCode(r.startContainer, d)) { e.preventDefault(); return smartQuote(r, d, e.data); }
  }
  if (r.collapsed) return;
  const a = blockOf(r.startContainer);
  const b = blockOf(r.endContainer);
  if (a && a === b && t === 'insertText' && PAIRS[e.data] && a.dataset.k !== 'code' && !isTitle(a)) { e.preventDefault(); return pair(e.data, r, a); }
  if (a && a === b) return;
  e.preventDefault();
  deleteSel(r);
  if (t === 'insertText' && e.data) insertText(e.data);
  syncAll();
}

let smartOn = true, lastSmart = null, autoSpace = false;
export const setSmart = on => (smartOn = !!on);
const inCode = (n, d) => d.dataset.k === 'code' || !!(n.nodeType === 3 ? n.parentElement : n).closest('code');

function smartQuote(r, d, ch) {
  const n = r.startContainer, before = n.nodeType === 3 ? n.data.slice(0, r.startOffset).replace(/​/g, '') : '';
  const open = !before || /[\s(\[{“‘—–-]$/.test(before);
  const out = ch === '"' ? (open ? '“' : '”') : (open ? '‘' : '’');
  insertText(out);
  lastSmart = { node: caretRange()?.startContainer, from: ch, to: out };
  d.classList.remove('empty');
  sync(d);
}

let fixOn = true;
export const setAutofix = on => (fixOn = !!on);
const TYPOS = Object.fromEntries(('teh:the hte:the taht:that thta:that tihs:this thier:their theyre:they\'re recieve:receive recieved:received reciept:receipt beleive:believe belive:believe acheive:achieve wierd:weird freind:friend frist:first becuase:because becasue:because beacuse:because adn:and nad:and wiht:with whit:with wtih:with jsut:just juts:just knwo:know konw:know nkow:know waht:what whta:what wehn:when wnat:want woudl:would wouldnt:wouldn\'t coudl:could couldnt:couldn\'t shoudl:should shouldnt:shouldn\'t dont:don\'t didnt:didn\'t doesnt:doesn\'t isnt:isn\'t wasnt:wasn\'t werent:weren\'t arent:aren\'t havent:haven\'t hasnt:hasn\'t hadnt:hadn\'t im:I\'m ive:I\'ve youre:you\'re youve:you\'ve youll:you\'ll theyve:they\'ve thats:that\'s whats:what\'s theres:there\'s heres:here\'s wheres:where\'s whos:who\'s i:I '
  + 'alot:a_lot occured:occurred occurence:occurrence occuring:occurring untill:until tommorow:tomorrow tomorow:tomorrow tommorrow:tomorrow seperate:separate seperately:separately definately:definitely definatly:definitely defintely:definitely goverment:government enviroment:environment accomodate:accommodate adress:address aquire:acquire arguement:argument begining:beginning calender:calendar collegue:colleague comming:coming commited:committed concious:conscious existance:existence experiance:experience familar:familiar finaly:finally foward:forward fourty:forty gaurd:guard happend:happened harrass:harass immediatly:immediately independant:independent interupt:interrupt knowlege:knowledge liason:liaison libary:library lisence:license maintainance:maintenance millenium:millennium neccessary:necessary necesary:necessary noticable:noticeable occassion:occasion persistant:persistent posession:possession prefered:preferred priviledge:privilege probaly:probably probly:probably publically:publicly realy:really reccomend:recommend recomend:recommend refered:referred relevent:relevant remeber:remember resturant:restaurant rythm:rhythm sieze:seize similiar:similar sincerly:sincerely suprise:surprise suprised:surprised tendancy:tendency truely:truly usualy:usually wich:which whcih:which writting:writing yeild:yield thnak:thank thnaks:thanks sombody:somebody somthing:something someting:something everthing:everything evrything:everything anythign:anything nothign:nothing becomeing:becoming lenght:length widht:width heigth:height strenght:strength peopel:people poeple:people porblem:problem probelm:problem questoin:question qeustion:question rigth:right rihgt:right shcool:school soem:some smae:same saem:same tiem:time thign:thing thigns:things thikn:think thnik:think tehy:they tehm:them thme:them tehn:then fiel:file ahve:have hvae:have mroe:more mkae:make amke:make abotu:about aobut:about baout:about agian:again agin:again alos:also alwasy:always anohter:another aroudn:around atleast:at_least befor:before beign:being bulid:build chnage:change cheif:chief copmuter:computer coudnt:couldn\'t dosent:doesn\'t exmaple:example exampel:example ofcourse:of_course oppurtunity:opportunity paralell:parallel').split(' ').map(p => { const i = p.indexOf(':'); return [p.slice(0, i), p.slice(i + 1).replace(/_/g, ' ')]; }));

function autofix(n, o, d) {
  if (!fixOn) return false;
  const before = n.data.slice(0, o);
  const m = /(^|[\s(“"‘'—–])([A-Za-z]+)([ .,;:!?)])$/.exec(before);
  if (!m || n.parentElement.closest('a, .nospell') || ignored && (ignored.lastIndex = 0, ignored.test(m[2]))) return false;
  const low = m[2].toLowerCase();
  let rep = TYPOS[low];
  if (!rep || rep === m[2] || (low === 'i' && m[3] === '.')) return false;
  if (low === 'i' && m[2] === 'i') rep = 'I';
  else if (m[2] === m[2].toUpperCase() && m[2].length > 1) rep = rep.toUpperCase();
  else if (m[2][0] !== low[0]) rep = rep[0].toUpperCase() + rep.slice(1);
  if (smartOn) rep = rep.replace(/'/g, '’');
  const at = o - m[2].length - m[3].length;
  n.replaceData(at, m[2].length, rep);
  setCaret(n, at + rep.length + m[3].length);
  lastSmart = { node: n, from: m[2] + m[3], to: rep + m[3] };
  return true;
}

function smartAfter(d, r) {
  const n = r.startContainer;
  if (n.nodeType !== 3 || inCode(n, d)) return;
  if (autofix(n, r.startOffset, d) || !smartOn) return;
  const o = r.startOffset, before = n.data.slice(0, o);
  const [from, to] = before.endsWith('...') ? ['...', '…'] : /[^\s-]\s?--\s$/.test(before) ? ['-- ', '— '] : [];
  if (!from) return;
  n.replaceData(o - from.length, from.length, to);
  setCaret(n, o - from.length + to.length);
  lastSmart = { node: n, from, to };
}

function smartUndo(r) {
  const s = lastSmart;
  lastSmart = null;
  if (!s || !r.collapsed || r.startContainer !== s.node || !s.node.isConnected) return false;
  const start = r.startOffset - s.to.length;
  if (start < 0 || s.node.data.slice(start, r.startOffset) !== s.to) return false;
  s.node.replaceData(start, s.to.length, s.from);
  setCaret(s.node, start + s.from.length);
  return true;
}

const PAIRS = { '*': 'italic', _: 'italic', '~': 'strike', '`': 'code', '=': 'mark', '(': ')', '[': ']', '"': '"', '“': '”' };
let lastPair = { ch: '', at: 0 };

function pair(ch, r, d) {
  const how = PAIRS[ch], again = lastPair.ch === ch && Date.now() - lastPair.at < 1500 && how.length > 1;
  lastPair = { ch: again ? '' : ch, at: Date.now() };
  if (again) {
    if (how === 'italic') { document.execCommand('italic'); document.execCommand('bold'); }
  } else if (how === 'bold' || how === 'italic' || how === 'strike') document.execCommand(how === 'strike' ? 'strikeThrough' : how);
  else if (how === 'code' || how === 'mark') toggleWrap(how);
  else {
    const open = document.createTextNode(ch), close = document.createTextNode(how);
    const end = r.cloneRange();
    end.collapse(false);
    end.insertNode(close);
    r.insertNode(open);
    const x = document.createRange();
    x.setStartAfter(open);
    x.setEndBefore(close);
    select(x);
  }
  decorate(d);
  sync(d);
}

function onInput(e) {
  if ([...host.childNodes].some(n => !(n.nodeType === 1 && n.classList.contains('blk')))) { normalize(); return syncAll(); }
  const r = caretRange();
  const d = r && blockOf(r.startContainer);
  if (!d) return syncAll();
  if (e.inputType?.startsWith('delete') && mend(d)) return;
  if (!e.isComposing && e.inputType === 'insertText' && regrow(r)) return;
  if (!e.isComposing && e.inputType === 'insertText' && e.data && shortcut(d, r, e.data)) { closeAc(); return; }
  if (!e.isComposing && e.inputType === 'insertText' && ' .,;:!?)'.includes(e.data || '#')) smartAfter(d, caretRange() || r);
  d.classList.toggle('empty', blank(d));
  if (d.dataset.k === 'p') { const m = FNDEF.exec(d.textContent.replace(/​/g, '')); m ? (d.dataset.fndef = m[1]) : delete d.dataset.fndef; }
  if (d.dataset.k === 'quote' && e.data === ' ' && !d.querySelector(':scope > .co') && CO.test((d.firstChild?.data || '').replace(/^​/, ''))) {
    callout(d);
    const sp = d.childNodes[1];
    if (sp?.nodeType === 3) setCaret(sp, sp.data.length);
    return sync(d);
  }
  if (!e.isComposing && e.inputType === 'insertText' && e.data && !acs) trigger(d, r, e.data);
  if (!e.isComposing && !acs && (e.inputType === 'insertText' || e.inputType === 'deleteContentBackward')) retrigger(d, caretRange());
  if (acs) updateAc();
  const c = caretRange();
  pend = c?.collapsed && c.startContainer.nodeType === 3 ? { node: c.startContainer, off: c.startOffset } : null;
  sync(d);
}

function shortcut(d, r, data) {
  const node = r.startContainer;
  if (node.nodeType !== 3) return false;
  const k = d.dataset.k;
  if (k === 'code') return false;
  const cell = cellOf(node, d);
  const ch = data[data.length - 1];
  if (!cell && (k === 'p' || LIST.has(k))) {
    const head = span(d, r, false).toString().replace(/​/g, '');
    const m = /^(\S{1,10}) /.exec(head);
    const typed = m && head === m[0];
    const rule = m && (typed || (data.length > 1 && head === data)) && BLOCK_RULES.find(([re, type]) => re.test(m[1]) && type !== k);
    if (rule) {
      const at = r.startOffset - (typed ? m[0].length : data.length);
      if (at >= 0 && node.data.slice(at, at + m[0].length) === m[0]) {
        node.deleteData(at, m[0].length);
        if (/[xX]/.test(m[1])) d.dataset.checked = '1';
        if (rule[1] === 'ol') d.dataset.n = parseInt(m[1]) || 1;
        setType(d, rule[1]);
        if (!typed) bulk(d, node);
        place(d, !typed);
        return true;
      }
    }
    if (k === 'p' && ch === '`' && head === '```') {
      span(d, r, false).deleteContents();
      setType(d, 'code');
      place(d, true);
      return true;
    }
    if (k === 'p' && ch === '-' && head === '---' && atEnd(d, r)) {
      d.innerHTML = '<br>';
      const hr = make({ k: 'hr' });
      d.before(hr);
      fill(d);
      place(d, false);
      syncAll();
      return true;
    }
  }
  if (node.parentElement.closest('code')) return false;
  if (data.length > 1 && r.startOffset === node.data.length && /[*_~=`[\]#!<>\\]/.test(data)) {
    const from = node.data.length - data.length;
    return bulk(d, from > 0 ? node.splitText(from) : node);
  }
  const text = node.data.slice(0, r.startOffset);
  const rest = node.data.slice(r.startOffset);
  for (const [re, tag] of INL) {
    const m = re.exec(text);
    if (!m) continue;
    let start = m.index;
    let trail = '';
    let el;
    if (tag === 'tag') { start += m[1].length; el = tagChip(m[2]); trail = m[3]; }
    else if (tag === 'url') {
      const u = bareUrl(m[2]);
      if (!u || node.parentElement.closest('a')) continue;
      start += m[1].length;
      el = urlChip(u);
      trail = m[2].slice(u.length) + m[3];
    }
    else if (tag === 'wikilink') { const [t, l] = m[1].split(/\\?\|/); el = wikilink(t.trim(), l?.trim()); }
    else if (tag === 'fn') { if (!start && node === d.firstChild && d.dataset.k === 'p') continue; el = fnChip(m[1]); }
    else if (tag === 'a') {
      el = document.createElement('a');
      el.href = safeUrl(m[2]);
      if (el.getAttribute('href') !== m[2]) el.dataset.raw = m[2];
      el.target = '_blank';
      el.rel = 'noopener noreferrer';
      el.textContent = m[1];
    } else { el = document.createElement(tag); el.textContent = m[1]; }
    node.data = text.slice(0, start);
    const after = document.createTextNode(trail + (rest || (trail ? '' : ZW)));
    node.after(el, after);
    setCaret(after, trail.length || (rest ? 0 : 1));
    d.classList.toggle('empty', blank(d));
    sync(d);
    return true;
  }
  return false;
}

function bulk(d, node) {
  if (!node.isConnected || node.parentElement.closest('code, a')) return false;
  const html = inlineHtml(node.data);
  if (html === esc(node.data).replace(/\n/g, '<br>')) return false;
  const tmp = document.createElement('div');
  tmp.innerHTML = html;
  const tail = document.createTextNode(ZW);
  node.replaceWith(...tmp.childNodes, tail);
  setCaret(tail, 1);
  decorate(d);
  sync(d);
  return true;
}

let warn = () => {};
export const setWarn = fn => (warn = fn);
let onMedia = () => {};
export const setMediaHandler = fn => (onMedia = fn);
let onFiles = () => {};
export const setFilesHandler = fn => (onFiles = fn);
let onTemplate = () => {};
let onWhen = null;
export const setWhenHandler = fn => (onWhen = fn);
let readAt = () => null;
export const setDateReader = fn => (readAt = fn);
const DATED = /@remind[^\S\n]+\d{4}-\d\d-\d\d(?:[^\S\n]+\d\d?:\d\d)?/gi;
function when(rect, cur, apply) {
  const h = host, keep = caretRange()?.cloneRange();
  onWhen(rect, cur).then(v => {
    if (v == null || !h.isConnected) return;
    use(h);
    h.focus({ preventScroll: true });
    if (keep && h.contains(keep.startContainer)) select(keep);
    apply(v);
  });
}
function stampHit() {
  const c = caretRange();
  if (!c?.collapsed || c.startContainer.nodeType !== 3 || c.startContainer.parentElement.closest('code, a, [data-k=code]')) return null;
  const n = c.startContainer, o = c.startOffset;
  for (const m of n.data.matchAll(DATED)) if (o >= m.index && o <= m.index + m[0].length) {
    const r = new Range();
    r.setStart(n, m.index);
    r.setEnd(n, m.index + m[0].length);
    return { r, text: m[0] };
  }
  return null;
}
export const setTemplateHandler = fn => (onTemplate = fn);

export function chooseMedia(done, camera = false, any = false) {
  const input = Object.assign(document.createElement('input'), { type: 'file', accept: any ? '' : camera ? 'image/*' : attach.ACCEPT, multiple: !camera });
  if (camera) input.capture = 'environment';
  input.onchange = () => input.files.length && done([...input.files]);
  input.click();
}
export const clipFiles = cd => cd && !cd.getData('text/plain') ? [...cd.files] : [];

export function attachFiles(list, node = focused()) {
  const out = [], files = [];
  for (const f of list) {
    try { (attach.accepts(f) ? out : files).push(attach.add(f)); } catch (err) { warn(err.message); }
  }
  if (files.length) queueMicrotask(() => onFiles(files.join('\n\n'), node));
  return out.join('\n\n');
}

let plainAt = 0;
export const pastePlain = () => (plainAt = Date.now());

function onPaste(e) {
  e.preventDefault();
  if (!host.isContentEditable) return;
  const cd = e.clipboardData || window.clipboardData, lit = Date.now() - plainAt < 1500;
  plainAt = 0;
  const files = lit ? [] : clipFiles(cd);
  if (files.length) return pasteText(attachFiles(files), true);
  const plain = cd.getData('text/plain').replace(/\r\n?/g, '\n'), r = caretRange(), d = r && blockOf(r.startContainer);
  if (lit) return pasteText(plain, false, true);
  pasteText(d?.dataset.k === 'code' || (d && cellOf(r.startContainer, d)) ? plain : linkOver(smart(cd.getData('text/html'), plain)));
}

export const smart = (html, plain) => (html && !/class="?blk\b/.test(html) && htmlToMd(html)) || tsvToMd(plain) || plain;

function linkOver(text) {
  const r = caretRange(), url = text.trim(), d = r && !r.collapsed && blockOf(r.startContainer);
  if (!d || !URL_RE.test(url) || d !== blockOf(r.endContainer) || d.dataset.k === 'code' || cellOf(r.startContainer, d)
    || [r.startContainer, r.endContainer].some(n => (n.nodeType === 3 ? n.parentElement : n).closest('a, code, [contenteditable="false"]'))) return text;
  const sel = r.toString().replace(/​/g, '').trim();
  return sel && !sel.includes('\n') && !URL_RE.test(sel) ? `[${sel.replace(/[[\]\\]/g, '\\$&')}](${url})` : text;
}

export const URL_RE = /^https?:\/\/[^\s<>()]+$/i;

export function insertMarkdown(text, node = focused()) {
  use(node);
  if (!host.isContentEditable) return;
  pasteText(text, true);
}

function pasteText(text, block = false, lit = false) {
  let r = caretRange();
  if (!text || !r) return;
  if (!r.collapsed) { deleteSel(r); r = caretRange(); }
  const d = blockOf(r.startContainer);
  if (!d) return;
  const cell = cellOf(r.startContainer, d);
  if (d.dataset.k === 'code' || cell) { insertText(cell ? text.replace(/\n/g, ' ') : text); return syncAll(); }
  let blocks = lit ? text.replace(/^\n+|\n+$/g, '').split(/\n{2,}/).map(t => ({ k: 'p', lit: t })) : parse(text.replace(/\n+$/, ''));
  const lk = d.dataset.k, ind = +d.dataset.ind || 0;
  if (!lit && LIST.has(lk) && text.trim().includes('\n') && blocks.every(b => b.k === 'p' || LIST.has(b.k)))
    blocks = blocks.flatMap(b => b.k === 'p' ? b.text.split('\n').filter(l => l.trim()).map(t => ({ k: lk, text: t.trim(), ind })) : [{ ...b, k: b.k === 'task' ? 'task' : lk, ind: (b.ind || 0) + ind }]);
  if (blocks.length === 1 && blocks[0].k === 'p' && !(block && !blank(d))) {
    const tmp = document.createElement('div');
    tmp.innerHTML = lit ? esc(blocks[0].lit).replace(/\n/g, '<br>') : inlineHtml(blocks[0].text);
    const nodes = [...tmp.childNodes];
    if (!nodes.length) return;
    const frag = document.createDocumentFragment();
    frag.append(...nodes);
    r.deleteContents();
    r.insertNode(frag);
    const x = document.createRange();
    x.setStartAfter(nodes[nodes.length - 1]);
    x.collapse(true);
    select(x);
    decorate(d);
    d.classList.toggle('empty', blank(d));
    return syncAll();
  }
  if (isTitle(d) && blank(d) && blocks[0]?.k === 'h1') {
    d.replaceChildren(...make(blocks.shift()).childNodes);
    d.classList.remove('empty');
    decorate(d);
    if (!blocks.length) { place(d, true); return syncAll(); }
    r = document.createRange();
    r.setStart(d, d.childNodes.length);
  }
  const tail = document.createRange();
  tail.setStart(r.startContainer, r.startOffset);
  tail.setEnd(d, d.childNodes.length);
  const frag = tail.extractContents();
  const nodes = blocks.map(make);
  if (blank(d) && (d.dataset.k === 'p' || LIST.has(d.dataset.k)) && !isTitle(d)) d.replaceWith(...nodes);
  else { fill(d); d.after(...nodes); }
  let last = nodes[nodes.length - 1];
  if (frag.textContent.replace(/​/g, '') || frag.querySelector('img, video, a')) {
    if (!TEXT.has(last.dataset.k)) { const p = make({ k: 'p' }); last.after(p); last = p; }
    const lb = last.lastChild;
    if (lb?.nodeName === 'BR') lb.remove();
    const at = document.createRange();
    at.setStart(last, last.childNodes.length);
    last.append(frag);
    decorate(last);
    select(at);
  } else place(last, true);
  renumber();
  syncAll();
}

function onCopy(e) {
  const r = caretRange();
  if (!r || r.collapsed) return;
  const frag = r.cloneContents();
  const wrap = document.createElement('div');
  wrap.append(frag);
  const blocks = [...wrap.children].filter(n => n.classList.contains('blk'));
  const at = r.commonAncestorContainer, code = !blocks.length && (blockOf(at)?.dataset.k === 'code' || (at.nodeType === 1 ? at : at.parentElement).closest('code'));
  const md = blocks.length ? blocks.map(blockMd).join('\n\n') : code ? codeText(wrap) : inlineMd(wrap);
  e.preventDefault();
  e.clipboardData.setData('text/plain', md);
  e.clipboardData.setData('text/html', wrap.innerHTML);
  if (e.type === 'cut') { deleteSel(r); syncAll(); }
}

const CHIP = 'a.wikilink, a.tag, a.url, a.att-file';
const chipAt = n => (n?.nodeType === 3 ? n.parentElement : n)?.closest?.(CHIP);
const sides = c => { const i = [...c.parentNode.childNodes].indexOf(c); return [[c.parentNode, i], [c.parentNode, i + 1]]; };
const caretAt = (x, y) => document.caretPositionFromPoint?.(x, y) ?? (q => q && { offsetNode: q.startContainer, offset: q.startOffset })(document.caretRangeFromPoint?.(x, y));
let chipped = false, sweeping = false, sweepHost = null, want = null;

function sweepOut(e) {
  const h = sweepHost;
  want = null;
  if (!sweeping || chipped || !(e.buttons & 1) || !h?.isConnected || (h.contains(e.target) && e.target !== h)) return;
  const s = getSelection(), pane = (h.closest('.panes, .peek-body') || h).getBoundingClientRect();
  if (!s.rangeCount || !h.contains(s.anchorNode) || e.clientY < pane.top || e.clientY > pane.bottom) return;
  const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), hi);
  const far = el => { const q = el.getBoundingClientRect(); return Math.max(q.top - e.clientY, e.clientY - q.bottom, 0); };
  const d = [...h.children].filter(d => d.offsetHeight).reduce((a, b) => (a && far(a) <= far(b) ? a : b), null);
  if (!d) return;
  const g = document.createRange();
  g.selectNodeContents(d);
  const dist = q => Math.max(q.top - e.clientY, e.clientY - q.bottom, 0);
  const qs = [...g.getClientRects()].filter(q => q.width && q.height), near = Math.min(...qs.map(dist));
  const line = qs.filter(q => dist(q) - near < 2);
  const r = line.length ? { left: Math.min(...line.map(q => q.left)), right: Math.max(...line.map(q => q.right)), top: Math.max(...line.map(q => q.top)), bottom: Math.min(...line.map(q => q.bottom)) } : d.getBoundingClientRect();
  const p = caretAt(clamp(e.clientX, r.left + 1, r.right - 1), clamp(e.clientY, r.top + 1, Math.max(r.top + 1, r.bottom - 1)));
  if (!p || p.offsetNode === h || !h.contains(p.offsetNode)) return;
  want = { node: p.offsetNode, offset: p.offset };
  holdSweep();
}

function holdSweep() {
  const s = getSelection();
  if (!want || !want.node.isConnected || !s.rangeCount || (s.focusNode === want.node && s.focusOffset === want.offset)) return;
  s.setBaseAndExtent(s.anchorNode, s.anchorOffset, want.node, want.offset);
}

const INSEL = 'a.wikilink, a.tag, a.url, a.att-file, .fn, .co, img, video';
let marked = [];
function markChips() {
  for (const c of marked) c.classList.remove('insel');
  marked = [];
  const s = getSelection();
  if (!s.rangeCount || s.isCollapsed) return;
  const r = s.getRangeAt(0), a = r.commonAncestorContainer, root = a.nodeType === 1 ? a : a.parentElement;
  if (![...insts.keys()].some(h => h.contains(root))) return;
  for (const c of [root.closest(INSEL), ...root.querySelectorAll(INSEL)]) if (c && r.intersectsNode(c)) { c.classList.add('insel'); marked.push(c); }
}

function chipDrag(e, chip) {
  const h = host, x0 = e.clientX, y0 = e.clientY;
  const move = m => {
    if (!chipped && Math.hypot(m.clientX - x0, m.clientY - y0) < 5) return;
    const p = caretAt(m.clientX, m.clientY);
    if (!p || !h.contains(p.offsetNode) || p.offsetNode === h) return;
    if (!chipped) { chipped = true; h.focus({ preventScroll: true }); }
    const over = chipAt(p.offsetNode);
    const [at, off] = over ? sides(over)[+(m.clientX > over.getBoundingClientRect().left + over.offsetWidth / 2)] : [p.offsetNode, p.offset];
    const [a, b] = sides(chip), r = document.createRange();
    r.setStart(...a);
    getSelection().setBaseAndExtent(...(over === chip ? [...a, ...b] : r.comparePoint(at, off) < 0 ? [...b, at, off] : [...a, at, off]));
  };
  const up = () => { removeEventListener('mousemove', move); removeEventListener('mouseup', up); };
  addEventListener('mousemove', move);
  addEventListener('mouseup', up);
}

function snapChip() {
  const s = getSelection(), c = s.rangeCount && !s.isCollapsed && chipAt(s.focusNode);
  if (!c || !host?.contains(c) || chipAt(s.anchorNode) === c) return;
  const [a, b] = sides(c), r = document.createRange();
  r.setStart(s.anchorNode, s.anchorOffset);
  s.extend(...(r.comparePoint(...a) > 0 ? b : a));
}

function onDown(e) {
  if (bsel) endBsel();
  chipped = false;
  const chip = e.target.closest(CHIP);
  if (chip) { e.preventDefault(); if (e.button === 0 && !e.shiftKey && !matchMedia('(pointer: coarse)').matches) chipDrag(e, chip); return; }
  if (e.target.closest('[data-conf], .co, .fn')) return e.preventDefault();
  sweeping = e.button === 0;
  sweepHost = host;
  if (e.target.matches('img') && matchMedia('(pointer: coarse)').matches) return e.preventDefault();
  const d = blockOf(e.target);
  if (d && e.target === d && level(d) && e.clientX < d.getBoundingClientRect().left) { e.preventDefault(); return toggleFold(d); }
  if (d?.dataset.k === 'task' && e.target === d && host.isContentEditable) {
    const x = e.clientX - d.getBoundingClientRect().left - (+d.dataset.ind || 0) * 11;
    if (x >= -2 && x < 20) { e.preventDefault(); toggleTask(d); }
  }
}

let hold = 0, held = false, swipe = null, two = null;

function press(e) {
  clearTimeout(hold);
  held = false;
  if (e.pointerType !== 'touch' || !host.isContentEditable) return;
  const dd = e.target === host ? null : blockOf(e.target);
  if (dd && !isTitle(dd) && !dd.classList.contains('hid') && !(dd.dataset.k === 'p' && blank(dd)) && e.clientX < dd.getBoundingClientRect().left + 22) {
    const x = e.clientX, y = e.clientY, me = host;
    const move = m => Math.hypot(m.clientX - x, m.clientY - y) > 10 && stop();
    const stop = () => { clearTimeout(hold); removeEventListener('pointermove', move, true); removeEventListener('pointerup', stop, true); removeEventListener('pointercancel', stop, true); };
    addEventListener('pointermove', move, true);
    addEventListener('pointerup', stop, true);
    addEventListener('pointercancel', stop, true);
    hold = setTimeout(() => { stop(); use(me); held = true; navigator.vibrate?.(15); getSelection().removeAllRanges(); gripFor = { d: dd, h: me }; startDrag({ button: 0, clientX: x, clientY: y, preventDefault() {} }); }, 420);
  }
}

function slashIn(d) {
  const last = tail();
  let made = null;
  if (d && (d.dataset.k !== 'p' || !blank(d) || isTitle(d))) {
    while (d.nextElementSibling?.classList.contains('hid')) d = d.nextElementSibling;
    d.after(made = make({ k: 'p' }));
    d = made;
  }
  if (!d) {
    d = last?.dataset.k === 'p' && blank(last) && !isTitle(last) ? last : made = make({ k: 'p' });
    if (d !== last) last ? last.after(d) : host.append(d);
  }
  host.focus({ preventScroll: true });
  place(d, false);
  insertText('/');
  fill(d);
  const r = caretRange();
  if (r) openAc('slash', r.startContainer, r.startOffset - 1);
  if (acs) Object.assign(acs, { tap: true, made });
  sync(d);
}

function onClick(e) {
  if (held) { held = false; return e.preventDefault(); }
  if (chipped) { chipped = false; return e.preventDefault(); }
  const keep = e.target.closest('[data-conf]');
  if (keep) { e.preventDefault(); return resolveConf(blockOf(keep), keep.dataset.conf); }
  const fn = e.target.closest('.fn');
  if (fn) { e.preventDefault(); const def = fnDef(fn.dataset.fn); if (def) { host.focus({ preventScroll: true }); place(def, true); def.scrollIntoView({ block: 'center' }); } return; }
  const co = e.target.closest('.co');
  if (co) { e.preventDefault(); return blockOf(co)?.classList.toggle('open'); }
  if (e.target.matches('img.held')) {
    const img = e.target;
    e.preventDefault();
    img.referrerPolicy = 'no-referrer';
    img.src = img.dataset.src;
    delete img.dataset.src;
    img.classList.remove('held');
    img.removeAttribute('title');
    return;
  }
  const a = e.target.closest('a');
  if (a?.classList.contains('wikilink')) { e.preventDefault(); return hooks.link(a.dataset.link, e.ctrlKey || e.metaKey); }
  if (a?.classList.contains('tag')) { e.preventDefault(); return hooks.tag(a.dataset.tag); }
  if (a?.classList.contains('url')) { e.preventDefault(); return window.open(a.href, '_blank', 'noopener'); }
  if (a) { e.preventDefault(); if (e.ctrlKey || e.metaKey) window.open(a.href, '_blank', 'noopener'); return; }
  const hit = onWhen && host.isContentEditable && !e.shiftKey && !e.altKey && stampHit();
  if (hit) return when(hit.r.getBoundingClientRect(), hit.text.replace(/^@remind\s+/i, ''), v => {
    const { r, text } = hit, n = r.startContainer;
    if (!n.isConnected || r.toString() !== text) return;
    if (v === 'clear' && r.startOffset > 0 && n.data[r.startOffset - 1] === ' ') r.setStart(n, r.startOffset - 1);
    select(r);
    insertText(v === 'clear' ? '' : '@remind ' + v);
    sync(blockOf(n));
  });
  if (e.target !== host) return;
  const last = tail();
  if (!last || e.clientY <= last.getBoundingClientRect().bottom) return;
  if (last.dataset.k === 'p' && blank(last)) return place(last, false);
  const p = make({ k: 'p' });
  last.after(p);
  place(p, false);
  syncAll();
}

let bsel = null;
const visible = b => b && !b.classList.contains('hid') && !tucked(b) && !isTitle(b);
const step = (b, dir) => { let n = b[dir > 0 ? 'nextElementSibling' : 'previousElementSibling']; while (n && !visible(n)) n = n[dir > 0 ? 'nextElementSibling' : 'previousElementSibling']; return n; };

function picked() {
  if (!bsel) return [];
  const kids = [...host.children];
  let i = kids.indexOf(bsel.a), j = kids.indexOf(bsel.b);
  if (i > j) [i, j] = [j, i];
  return kids.slice(i, j + 1).filter(b => !isTitle(b));
}

function paintBsel() {
  const set = new Set(picked());
  for (const b of host.children) b.classList.toggle('bsel', set.has(b));
  bsel?.b.scrollIntoView({ block: 'nearest' });
}

function startBsel(d) {
  if (!visible(d)) return false;
  closeAc();
  bsel = { a: d, b: d, h: host };
  getSelection().removeAllRanges();
  paintBsel();
  return true;
}

function endBsel(at) {
  if (!bsel) return;
  const h = bsel.h;
  bsel = null;
  for (const b of h.querySelectorAll(':scope > .bsel')) b.classList.remove('bsel');
  if (at?.isConnected) { h.focus({ preventScroll: true }); place(at, true); }
}

function copyBlocks(list) {
  const r = document.createRange();
  r.setStartBefore(list[0]);
  r.setEndAfter(list[list.length - 1]);
  select(r);
  document.execCommand('copy');
  getSelection().removeAllRanges();
}

function dropBlocks(list) {
  const next = step(list[list.length - 1], 1) || step(list[0], -1);
  list.forEach(b => b.remove());
  if (!next && (!tail() || isTitle(tail()))) tail() ? tail().after(make({ k: 'p' })) : host.prepend(make({ k: 'p' }));
  ensureTitle();
  renumber();
  syncAll();
  endBsel(next || tail());
}

function bselKeys(e) {
  const mod = e.ctrlKey || e.metaKey, key = e.key.toLowerCase(), list = bsel.a.isConnected && bsel.b.isConnected ? picked() : [];
  if (!list.length) return endBsel();
  const editable = host.isContentEditable;
  if (e.key === 'Escape') { endBsel(); host.blur(); return; }
  const mine = ['ArrowUp', 'ArrowDown', 'Delete', 'Backspace', 'Tab', 'Enter'].includes(e.key) || (mod && ['l', 'a', 'c', 'x', 'd'].includes(key)) || (e.key.length === 1 && !mod && !e.altKey);
  if (!mine) return;
  e.preventDefault();
  if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && e.altKey && editable) {
    const dir = e.key === 'ArrowUp' ? -1 : 1, by = step(dir < 0 ? list[0] : list[list.length - 1], dir);
    if (!by) return;
    if (dir < 0) by.before(...list); else by.after(...list);
    renumber();
    syncAll();
    return paintBsel();
  }
  if (e.key === 'ArrowUp' || e.key === 'ArrowDown' || (mod && key === 'l')) {
    const n = step(bsel.b, e.key === 'ArrowUp' ? -1 : 1);
    if (n) { bsel.b = n; if (!e.shiftKey && !(mod && key === 'l')) bsel.a = n; }
    return paintBsel();
  }
  if (mod && key === 'a') { bsel.a = step(host.firstElementChild, 1) || bsel.a; bsel.b = tail(); return paintBsel(); }
  if (mod && (key === 'c' || key === 'x')) { copyBlocks(list); if (key === 'x' && editable) dropBlocks(list); else paintBsel(); return; }
  if (!editable) return;
  if (e.key === 'Delete' || e.key === 'Backspace') return dropBlocks(list);
  if (mod && key === 'd') {
    const copy = list.map(b => { const c = b.cloneNode(true); c.classList.remove('cur', 'bsel', 'fold'); return c; });
    list[list.length - 1].after(...copy);
    bsel = { a: copy[0], b: copy[copy.length - 1], h: host };
    renumber();
    syncAll();
    return paintBsel();
  }
  if (e.key === 'Tab') { list.filter(b => LIST.has(b.dataset.k)).forEach(b => indent(b, e.shiftKey ? -2 : 2)); return paintBsel(); }
  if (e.key === 'Enter') return endBsel(bsel.b);
  if (e.key.length === 1 && !mod) { const at = bsel.b; endBsel(at); insertText(e.key); return sync(at); }
}

function keys(e) {
  if (acs && acKeys(e)) return;
  if (bsel) return bsel.h === host ? bselKeys(e) : endBsel();
  if ((e.key === 'Escape' && !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey) || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'l' && !e.shiftKey && !e.altKey)) {
    const d = blockOf(caretRange()?.startContainer);
    if (startBsel(d)) return e.preventDefault();
    if (e.key !== 'Escape') return e.preventDefault();
  }
  let r = caretRange();
  if (!r) return;
  let d = blockOf(r.startContainer);
  if (!d) return;
  const mod = e.ctrlKey || e.metaKey;
  const k = d.dataset.k;
  const cell = cellOf(r.startContainer, d);
  const key = e.key.toLowerCase();
  if (e.key === 'Backspace' && lastSmart && smartUndo(r)) { e.preventDefault(); return sync(d); }
  if (!['Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) lastSmart = null;
  if (e.key !== ' ' && !['Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) autoSpace = false;
  if (mod && key === 'a' && !e.altKey && !e.shiftKey && !cell) {
    const top = host.firstElementChild, head = isTitle(d) && blockOf(r.endContainer) === d, start = head ? d : isTitle(top) ? top.nextElementSibling : top, end = head ? d : tail();
    if (start && end && !tucked(start)) {
      const b = document.createRange();
      b.setStart(start, 0);
      b.setEnd(end, end.childNodes.length);
      if (r.compareBoundaryPoints(Range.START_TO_START, b) || r.compareBoundaryPoints(Range.END_TO_END, b)) {
        e.preventDefault();
        const s = getSelection();
        s.removeAllRanges();
        return s.addRange(b);
      }
    }
  }

  if (!cell && !isTitle(d) && ((e.altKey && !mod && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) || (mod && !e.altKey && !e.shiftKey && key === 'd'))) {
    e.preventDefault();
    let last = blockOf(r.endContainer) || d;
    while (last.nextElementSibling?.classList.contains('hid')) last = last.nextElementSibling;
    if (key === 'd') {
      const copy = [];
      for (let b = d; b; b = b === last ? null : b.nextElementSibling) copy.push(b.cloneNode(true));
      copy.forEach(c => c.classList.remove('cur', 'fold'));
      last.after(...copy);
      place(copy[copy.length - 1], true);
    } else if (e.key === 'ArrowUp') {
      let prev = d.previousElementSibling;
      while (prev?.classList.contains('hid')) prev = prev.previousElementSibling;
      if (!prev || isTitle(prev)) return;
      const move = [prev];
      for (let n = prev.nextElementSibling; n !== d; n = n.nextElementSibling) move.push(n);
      last.after(...move);
    } else {
      const next = last.nextElementSibling;
      if (!next) return;
      const move = [next];
      for (let n = next.nextElementSibling; n?.classList.contains('hid'); n = n.nextElementSibling) move.push(n);
      d.before(...move);
    }
    (e.key === 'ArrowUp' ? d : last).scrollIntoView({ block: 'nearest' });
    renumber();
    return syncAll();
  }
  if (e.key === 'Enter' && mod && k === 'task') { e.preventDefault(); return toggleTask(d); }
  if (e.key === 'Enter' && mod && !e.shiftKey && level(d)) { e.preventDefault(); return toggleFold(d); }
  if (e.key === 'Enter' && !mod) {
    e.preventDefault();
    let at = cell;
    if (!r.collapsed) { deleteSel(r); r = caretRange(); d = blockOf(r.startContainer); at = cellOf(r.startContainer, d); }
    if (at) return cellMove(d, at, e.shiftKey ? -1 : 1, true);
    if (d.dataset.k === 'code') {
      const raw = d.textContent.replace(/​/g, '');
      if (!e.shiftKey && atEnd(d, r) && raw.endsWith('\n')) {
        d.textContent = raw.replace(/\n+$/, '');
        const p = make({ k: 'p' });
        d.after(p);
        place(p, false);
        return syncAll();
      }
      insertText('\n');
      return sync(d);
    }
    if (e.shiftKey) return softBreak(d);
    return split(d);
  }
  if (e.key === 'Tab') {
    e.preventDefault();
    if (cell) return cellMove(d, cell, e.shiftKey ? -1 : 1, false);
    if (k === 'code') { insertText('  '); return sync(d); }
    if (k === 'h1' && d === host.firstElementChild && !e.shiftKey) {
      const n = d.nextElementSibling;
      if (n) return place(n, false);
      const p = make({ k: 'p' });
      d.after(p);
      place(p, false);
      return syncAll();
    }
    if (LIST.has(k)) return indent(d, e.shiftKey ? -2 : 2);
    return;
  }
  if (e.key === 'Backspace' && r.collapsed && atStart(cell || d, r)) {
    e.preventDefault();
    if (!cell) backspace(d);
    return;
  }
  if (e.key === 'Delete' && r.collapsed && atEnd(cell || d, r)) {
    e.preventDefault();
    if (!cell) forwardDelete(d);
    return;
  }
  if (e.key === 'ArrowDown' && !e.shiftKey && d === tail()
    && (k === 'code' ? atEnd(d, r) : k === 'table' && cell?.parentElement === d.querySelector('tr:last-child'))) {
    e.preventDefault();
    const p = make({ k: 'p' });
    d.after(p);
    place(p, false);
    return syncAll();
  }
  if (!mod) return;
  if (key === 'v' && e.shiftKey && !e.altKey) return pastePlain();
  if (key === 'u' && !e.shiftKey) return e.preventDefault();
  if (key === '`' && !e.shiftKey) { e.preventDefault(); return format('code'); }
  if (key === 'k' && e.shiftKey) { e.preventDefault(); return format('link'); }
  if (key === 'x' && e.shiftKey) { e.preventDefault(); return format('strike'); }
  if (key === 'h' && e.shiftKey) { e.preventDefault(); return format('mark'); }
  if (e.altKey && /^[0-3]$/.test(e.key)) { e.preventDefault(); return format(e.key === '0' ? 'p' : 'h' + e.key); }
  if (e.shiftKey && /^Digit[789]$/.test(e.code)) { e.preventDefault(); return format({ Digit7: 'ol', Digit8: 'ul', Digit9: 'task' }[e.code]); }
  if ((key === 'b' || key === 'i') && !e.shiftKey) setTimeout(() => sync(d), 0);
}

function track() {
  if (!host) return;
  const s = getSelection();
  const d = s.rangeCount && document.activeElement === host && host.contains(s.anchorNode) ? blockOf(s.anchorNode) : null;
  if (d !== current) {
    settle();
    current?.classList.remove('cur');
    if (current?.isConnected) nospell(current);
    current = d || null;
    current?.classList.add('cur');
    if (current?.dataset.fold === '-') current.classList.add('open');
    tuck();
    hooks.move?.();
  }
  if (acs) updateAc();
}

function trigger(d, r, data) {
  const n = r.startContainer;
  const ch = data[data.length - 1];
  if (n.nodeType !== 3 || d.dataset.k === 'code' || n.parentElement.closest('code')) return;
  const o = r.startOffset;
  const prev = n.data[o - 2] ?? '';
  const open = !prev || /[\s(​]/.test(prev);
  if (ch === '/' && open && !cellOf(n, d)) openAc('slash', n, o - 1);
  else if (ch === '[' && prev === '[') openAc('link', n, o - 2);
  else if (ch === '#' && open && store.tagCounts().length) openAc('tag', n, o - 1);
  else if (ch === ':' && open && !cellOf(n, d)) openAc('emoji', n, o - 1);
  else if (ch === ';' && open && snippets().length) openAc('snip', n, o - 1);
  else if (ch === '@' && open) openAc('date', n, o - 1);
}

function retrigger(d, r) {
  const n = r?.startContainer;
  if (!r?.collapsed || n.nodeType !== 3 || d.dataset.k === 'code' || n.parentElement.closest('code, a')) return;
  const m = /(?:^|[\s(\u200b])@([a-z]{1,16})$/i.exec(n.data.slice(0, r.startOffset));
  if (m) openAc('date', n, r.startOffset - m[1].length - 1);
}

function openAc(mode, node, start) {
  if (mode === 'link') return openLink(node, start);
  acs = { mode, node, start, i: 0, items: [] };
  updateAc();
}

function closeAc() {
  const was = acs;
  acs = null;
  const d = was?.tap && was.node.isConnected && blockOf(was.node);
  if (d && d.textContent.replace(/​/g, '') === '/') {
    const p = d.previousElementSibling, on = document.activeElement === host;
    if (d === was.made && p) { d.remove(); if (on) place(p, true); }
    else { d.innerHTML = ''; fill(d); if (on) place(d, false); }
    sync(d);
  }
  if (!ac) return;
  ac.hidden = true;
  if (was?.field && ac.contains(document.activeElement)) document.activeElement.blur();
}

const FIND = I('<circle cx="11" cy="11" r="6.5"/><path d="M19.5 19.5l-3.6-3.6"/>');
function openLink(node, start) {
  acs = { mode: 'link', node, start, i: 0, items: [], q: '', field: true, h: host };
  ac.dataset.mode = 'link';
  ac.innerHTML = `<div class="ac-q">${FIND}<input type="text" placeholder="Search notes to link…" aria-label="Search notes to link" spellcheck="false" autocomplete="off" enterkeyhint="go"></div><div class="ac-items"></div>`;
  ac.hidden = false;
  const box = ac.querySelector('input');
  box.addEventListener('input', () => {
    if (!acs?.field) return;
    if (box.value.includes(']]')) { acs.q = box.value.split(']]')[0]; paintLink(); acs.i = Math.max(0, acs.items.findIndex(it => it.exact)); return pickAc(); }
    acs.q = box.value;
    acs.i = 0;
    paintLink();
  });
  box.addEventListener('keydown', e => {
    if (!acs?.field || e.isComposing) return;
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); return leaveLink(box.value); }
    if (e.key === 'Backspace' && !box.value) { e.preventDefault(); const { node: n, start: at } = acs; closeAc(); back(); n.deleteData(at + 1, 1); return setCaret(n, at + 1); }
    acKeys(e);
  });
  box.addEventListener('blur', e => { if (acs?.field && !ac.contains(e.relatedTarget)) closeAc(); });
  paintLink();
  box.focus({ preventScroll: true });
  if (!acs) return;
  if (document.activeElement !== box) { acs.field = false; box.readOnly = true; box.tabIndex = -1; }
  placeAc();
}

function back() {
  const h = acs?.h || host;
  use(h);
  h.focus({ preventScroll: true });
}

function leaveLink(typed) {
  const { node, start } = acs;
  closeAc();
  back();
  if (!node.isConnected) return;
  node.insertData(start + 2, typed);
  setCaret(node, start + 2 + typed.length);
}

function paintLink() {
  const [target, alias] = acs.q.split('|');
  const q = target.trim();
  const self = store.byTitle((acs.h?.firstElementChild?.textContent || '').replace(/\u200b/g, '').trim());
  const found = findNotes(q, store.notes, { limit: 12, not: self?.id });
  const items = found.map(({ note, why }) => ({
    label: note.title, value: note.title, alias: alias?.trim(), ico: NOTE,
    hint: why === 'text' ? 'in text' : why === 'typo' ? 'close match' : note.folder || '', exact: note.title.toLowerCase() === q.toLowerCase(),
  }));
  if (q && !items.some(it => it.exact)) items.push({ label: `Link to a new note “${q}”`, value: q, alias: alias?.trim(), ico: PLUS, hint: '', exact: true });
  acs.items = items;
  acs.i = Math.max(0, Math.min(acs.i, items.length - 1));
  const list = ac.querySelector('.ac-items');
  list.innerHTML = (items.length ? `<div class="ac-grp">${q ? 'Notes' : 'Recent notes'}</div>` : '<div class="ac-none">No notes yet. Type a title to make one.</div>')
    + items.map((it, i) => `<div class="ac-row${i === acs.i ? ' on' : ''}" data-i="${i}"><span class="pi">${it.ico}</span><span class="pt">${esc(it.label)}</span>${it.hint ? `<span class="ph">${esc(it.hint)}</span>` : ''}</div>`).join('');
  ac.querySelector('.ac-items').scrollTop = 0;
  placeAc();
}

const matches = (q, it) => {
  const s = (it.label + ' ' + it.keys + ' ' + it.hint).toLowerCase();
  return q.toLowerCase().split(/\s+/).every(w => s.includes(w));
};

function updateAc() {
  if (acs.mode === 'link' && acs.field) return;
  const r = caretRange();
  const tl = TRIG[acs.mode].length;
  if (!r || !acs.node.isConnected || r.startContainer !== acs.node || r.startOffset < acs.start + tl
    || acs.node.data.slice(acs.start, acs.start + tl) !== TRIG[acs.mode]) return closeAc();
  const q = acs.node.data.slice(acs.start + tl, r.startOffset).replace(/​/g, '');
  const { mode } = acs;
  if ((mode === 'tag' && /\s/.test(q)) || (mode === 'slash' && (q.length > 20 || /^\s/.test(q))) || (mode === 'link' && /\]\]/.test(q))
    || (mode === 'emoji' && (/[^\w:+-]/.test(q) || q.length > 24 || /:./.test(q))) || (mode === 'snip' && (q.length > 30 || /^\s/.test(q)))
    || (mode === 'date' && (q.length > 16 || /^\s|^(remind|every)\s/i.test(q)))) return closeAc();
  let items;
  if (mode === 'emoji' && q.endsWith(':')) {
    const hit = EMOJI.find(([k]) => k === q.slice(0, -1).toLowerCase());
    if (!hit) return closeAc();
    acs.items = [{ value: hit[1] }];
    acs.i = 0;
    return pickAc();
  }
  if (mode === 'emoji') {
    const lq = q.toLowerCase();
    items = lq.length < 2 ? [] : EMOJI.filter(([k]) => k.includes(lq))
      .sort(([a], [b]) => (b.startsWith(lq) - a.startsWith(lq)) || a.length - b.length)
      .filter(([, e], i, all) => all.findIndex(x => x[1] === e) === i)
      .slice(0, 8)
      .map(([k, e]) => ({ label: ':' + k + ':', value: e, ico: e, hint: '' }));
  } else if (mode === 'snip') {
    const lq = q.trim().toLowerCase();
    items = snippets().filter(s => s.label.toLowerCase().includes(lq))
      .sort((a, b) => b.label.toLowerCase().startsWith(lq) - a.label.toLowerCase().startsWith(lq)).slice(0, 8)
      .map(s => ({ ...s, ico: TPL, hint: '' }));
  } else if (mode === 'date') {
    const lq = q.trim().toLowerCase();
    const said = '@' + q.trimEnd(), b = lq && readAt(said);
    const own = b && b.from === 0 && b.to === said.length && b.at > Date.now() ? [{ label: 'Remind me ' + b.nice, value: '@remind ' + b.stamp + ' ', hint: '', ico: CAL }] : [];
    items = [...own, ...dates().filter(([l]) => !lq || l.toLowerCase().split(' ').some(w => w.startsWith(lq)) || l.toLowerCase().startsWith(lq))
      .map(([label, value, hint]) => ({ label, value, hint, ico: CAL }))];
  } else if (mode === 'slash') items = SLASH.filter(it => matches(q, it));
  else if (mode === 'link') {
    const box = ac.querySelector('.ac-q input');
    if (box) box.value = q;
    acs.q = q;
    return paintLink();
  } else {
    items = store.tagCounts()
      .filter(([t]) => t.toLowerCase().startsWith(q.toLowerCase()))
      .slice(0, 8)
      .map(([t, c]) => ({ label: '#' + t, value: t, ico: '#', hint: String(c) }));
  }
  acs.items = items;
  acs.i = Math.max(0, Math.min(acs.i, items.length - 1));
  if (!items.length) { ac.hidden = true; return; }
  ac.innerHTML = `<div class="ac-grp">${{ slash: 'Blocks', link: 'Link to a note', tag: 'Tags', emoji: 'Emoji', snip: 'Snippets · your templates', date: 'Dates' }[mode]}</div>` + items.map((it, i) =>
    `<div class="ac-row${i === acs.i ? ' on' : ''}" data-i="${i}"><span class="pi">${it.ico}</span><span class="pt">${esc(it.label)}</span>${
      it.hint ? `<span class="ph">${esc(it.hint)}</span>` : ''}</div>`).join('');
  ac.dataset.mode = mode;
  ac.hidden = false;
  placeAc();
}

function placeAc() {
  let r = caretRange();
  if (acs?.field && acs.node.isConnected) { r = document.createRange(); r.setStart(acs.node, Math.min(acs.start + 2, acs.node.length)); r.collapse(true); }
  if (!r || ac.hidden) return;
  let rect = r.getBoundingClientRect();
  if (!rect.height) rect = r.getClientRects()[0] || blockOf(r.startContainer)?.getBoundingClientRect();
  if (!rect) return;
  const vv = window.visualViewport;
  const top = vv ? vv.offsetTop : 0, bottom = vv ? vv.offsetTop + vv.height : innerHeight;
  const left = vv ? vv.offsetLeft : 0, right = vv ? vv.offsetLeft + vv.width : innerWidth;
  if (rect.bottom < top || rect.top > bottom) return closeAc();
  ac.style.maxHeight = '';
  const w = ac.offsetWidth, full = ac.offsetHeight;
  const below = bottom - rect.bottom - 14, above = rect.top - top - 14;
  const down = full <= below || below >= above;
  const h = Math.min(full, Math.max(96, down ? below : above));
  ac.style.maxHeight = h + 'px';
  const x = Math.min(right - w - 8, Math.max(left + 8, rect.left - 12));
  const y = down ? rect.bottom + 6 : rect.top - h - 6;
  ac.style.transform = `translate(${x}px,${y}px)`;
}

function paintAc() {
  const rows = ac.querySelectorAll('.ac-row');
  rows.forEach((row, i) => row.classList.toggle('on', i === acs.i));
  rows[acs.i]?.scrollIntoView({ block: 'nearest' });
}

function acKeys(e) {
  if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeAc(); return true; }
  if (ac.hidden || !acs.items.length) return false;
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    acs.i = (acs.i + (e.key === 'ArrowDown' ? 1 : -1) + acs.items.length) % acs.items.length;
    paintAc();
    return true;
  }
  if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); pickAc(); return true; }
  return false;
}

function pickAc() {
  const it = acs.items[acs.i];
  const { node, start, mode, field } = acs;
  if (field) back();
  const r = caretRange();
  const end = field ? start + 2 : r && r.startContainer === node ? r.startOffset : node.data.length;
  node.data = node.data.slice(0, start) + node.data.slice(end);
  setCaret(node, start);
  closeAc();
  const d = blockOf(node);
  if (!it || !d) return;
  if (mode === 'slash') return slash(it.id, d);
  if (mode === 'date' && it.value === '@remind ' && onWhen) {
    const c = caretRange(), rect = c?.getBoundingClientRect();
    return when(rect?.height ? rect : d.getBoundingClientRect(), '', v => { insertText(v === 'clear' ? '' : '@remind ' + v + ' '); d.classList.remove('empty'); sync(d); });
  }
  if (mode === 'emoji' || mode === 'date') { insertText(it.value); d.classList.remove('empty'); return sync(d); }
  if (mode === 'snip') { sync(d); return pasteText(it.get()); }
  insertNodes(mode === 'link' ? wikilink(it.value, it.alias) : tagChip(it.value), ' ');
  d.classList.remove('empty');
  sync(d);
}

function slash(id, d) {
  if (id === 'media' || id === 'file') { sync(d); return onMedia(id === 'file'); }
  if (id === 'template') { sync(d); return onTemplate(); }
  if (id === 'date' || id === 'time') {
    const now = new Date();
    insertText(id === 'date'
      ? now.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })
      : now.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }));
    return sync(d);
  }
  if (id === 'link') {
    insertText('[[');
    const r = caretRange();
    openAc('link', r.startContainer, r.startOffset - 2);
    return sync(d);
  }
  if (id === 'hr' || id === 'table') {
    const empty = blank(d) && d.dataset.k === 'p';
    const nb = id === 'hr' ? make({ k: 'hr' }) : make({ k: 'table', rows: [['', ''], ['', '']], sep: '| --- | --- |' });
    if (id === 'hr') {
      if (empty) { d.before(nb); fill(d); place(d, false); }
      else { const p = make({ k: 'p' }); d.after(nb, p); place(p, false); }
    } else {
      if (empty) d.replaceWith(nb); else d.after(nb);
      place(nb.querySelector('th'), false);
    }
    renumber();
    return syncAll();
  }
  fill(d);
  setType(d, id === d.dataset.k ? 'p' : id);
  place(d, true);
}

const KW = new Set(('abstract and as assert async await break case catch class const continue def default defer del delete do elif else enum except export extends false final finally fn for from func function go if impl import in instanceof interface is lambda let loop match mod mut new nil none not null or package pass private protected pub public raise return self static struct super switch this throw throws true try type typeof undefined use var void while with yield '
  + 'select insert update delete where join left right inner outer on into values create table drop alter index group by order having limit begin end then echo fi done esac local readonly').split(' '));
const PLAIN_LANG = /^(|te?xt|md|markdown|plain|output|log)$/i;
const HASH_LANG = /^(py|python|sh|bash|zsh|shell|console|yaml|yml|rb|ruby|toml|r|perl|ps1|powershell|make|makefile|dockerfile|conf|ini|nix|elixir|ex)$/i;
const tokRe = lang => new RegExp(String.raw`(\/\*[\s\S]*?(?:\*\/|(?![\s\S]))|` + (HASH_LANG.test(lang) ? '#' : /^(sql|lua|hs|haskell)$/i.test(lang) ? '--' : '//') + String.raw`[^\n]*)|("(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|` + '`(?:\\\\.|[^`\\\\])*`' + String.raw`)|(\b\d+(?:\.\d+)?\b)|(\b[A-Za-z_]\w*\b)`, 'g');
let codeT = 0;
const codeSoon = () => { clearTimeout(codeT); codeT = setTimeout(paintCode, 120); };

function paintCode() {
  if (!window.CSS?.highlights || typeof Highlight === 'undefined') return;
  const sets = { k: [], s: [], c: [], n: [] }, stamps = [], late = [];
  for (const h of insts.keys()) {
    for (const d of h.querySelectorAll(':scope > [data-k="code"]')) codeTokens(d, sets);
    if (h.textContent.includes('@')) for (const d of h.children) if (d.dataset.k !== 'code' && d.dataset.k !== 'conf') stampTokens(d, stamps, d.dataset.checked ? stamps : late);
  }
  for (const [k, list] of Object.entries(sets)) CSS.highlights.set('code-' + k, new Highlight(...list));
  CSS.highlights.set('stamp', new Highlight(...stamps));
  CSS.highlights.set('stamp-late', new Highlight(...late));
}

const STAMP_ANY = /@remind\b/i;
const STAMP = /@remind[^\S\n]+\d{4}-\d\d-\d\d(?:[^\S\n]+\d\d?:\d\d)?|@(?:remind|every)[^\S\n]+[^\n@#]*[^\s@#]/gi;
function stampTokens(d, out, late) {
  const now = Date.now();
  for (const n of d.childNodes) {
    if (n.nodeType !== 3 || !n.data.includes('@')) continue;
    for (const m of n.data.matchAll(STAMP)) {
      const r = new Range();
      r.setStart(n, m.index);
      r.setEnd(n, m.index + m[0].length);
      const at = /(\d{4})-(\d\d)-(\d\d)(?:\s+(\d\d?):(\d\d))?$/.exec(m[0]);
      (at && +new Date(+at[1], at[2] - 1, +at[3], at[4] ? +at[4] : 9, +(at[5] || 0)) < now ? late : out).push(r);
    }
    const b = !STAMP_ANY.test(n.data) && readAt(n.data);
    if (b) { const r = new Range(); r.setStart(n, b.from); r.setEnd(n, b.to); (b.at < now ? late : out).push(r); }
  }
}

function codeTokens(d, sets) {
  const lang = d.dataset.lang || '';
  if (PLAIN_LANG.test(lang)) return;
  const segs = [];
  let text = '';
  for (const n of d.childNodes) {
    if (n.nodeType === 3) { segs.push([n, text.length]); text += n.data; }
    else text += n.nodeName === 'BR' ? '\n' : n.textContent;
  }
  if (!segs.length || text.length > 30000) return;
  const at = i => { let j = segs.length - 1; while (j > 0 && segs[j][1] > i) j--; return [segs[j][0], Math.max(0, Math.min(i - segs[j][1], segs[j][0].data.length))]; };
  for (const m of text.matchAll(tokRe(lang))) {
    const kind = m[1] ? 'c' : m[2] ? 's' : m[3] ? 'n' : KW.has(m[4].toLowerCase()) ? 'k' : null;
    if (!kind) continue;
    const r = new Range();
    r.setStart(...at(m.index));
    r.setEnd(...at(m.index + m[0].length));
    sets[kind].push(r);
  }
}

let copyBtn = null, copyFor = null;

function showCopy(d) {
  if (!copyBtn || d?.dataset.k !== 'code') { if (copyBtn && !copyBtn.hidden) copyBtn.hidden = true; return; }
  copyFor = d;
  const r = d.getBoundingClientRect();
  copyBtn.hidden = false;
  copyBtn.style.transform = `translate(${r.right - copyBtn.offsetWidth - 8}px,${r.top + 6}px)`;
}

let grip = null, gripFor = null, drag = null, gripOff = 0;

function showGrip(d) {
  clearTimeout(gripOff);
  if (!d || isTitle(d) || !host.isContentEditable || d.classList.contains('hid')) return hideGrip();
  gripFor = { d, h: host };
  const r = d.getBoundingClientRect(), lh = parseFloat(getComputedStyle(d).lineHeight) || 24;
  const top = d.dataset.k === 'code' || d.dataset.k === 'table' ? r.top + 6 : r.top + Math.max(0, (lh - 22) / 2);
  grip.style.transform = `translate(${r.left - (d.dataset.k[0] === 'h' ? 46 : 26)}px,${top}px)`;
  grip.hidden = false;
}

function hideGrip() {
  if (grip && !grip.hidden) grip.hidden = true;
  gripFor = null;
}

function startDrag(e) {
  if (!gripFor || e.button) return;
  e.preventDefault();
  const { d, h } = gripFor;
  use(h);
  const blocks = [d];
  for (let n = d.nextElementSibling; n?.classList.contains('hid'); n = n.nextElementSibling) blocks.push(n);
  const line = document.createElement('div');
  line.className = 'drop-line';
  document.body.append(line);
  drag = { h, blocks, ref: undefined, line };
  d.classList.add('dragging');
  let still = true;
  const move = m => {
    still &&= Math.hypot(m.clientX - e.clientX, m.clientY - e.clientY) < 6;
    const vis = [...h.children].filter(b => !b.classList.contains('hid') && !tucked(b) && !isTitle(b));
    let ref = null;
    for (const b of vis) { const r = b.getBoundingClientRect(); if (m.clientY < r.top + r.height / 2) { ref = b; break; } }
    drag.ref = ref;
    const hr = h.getBoundingClientRect(), at = ref ? ref.getBoundingClientRect().top - 7 : (vis.at(-1) || h.firstElementChild).getBoundingClientRect().bottom + 5;
    Object.assign(line.style, { left: hr.left + parseFloat(getComputedStyle(h).paddingLeft) + 'px', width: h.clientWidth - parseFloat(getComputedStyle(h).paddingLeft) * 2 + 'px', top: at + 'px' });
  };
  const end = u => {
    removeEventListener('pointermove', move);
    removeEventListener('pointerup', end);
    removeEventListener('pointercancel', end);
    const { ref } = drag;
    d.classList.remove('dragging');
    line.remove();
    drag = null;
    hideGrip();
    use(h);
    if (still && u.type === 'pointerup') return onBlockMenu(d, e.clientX, e.clientY);
    if (u.type === 'pointercancel' || ref === undefined || blocks.includes(ref) || (ref ? ref.previousElementSibling : tail()) === blocks.at(-1)) return;
    const to = ref || tail().nextElementSibling;
    for (const b of blocks) h.insertBefore(b, to);
    renumber();
    syncAll();
    h.focus({ preventScroll: true });
    place(d, true);
  };
  addEventListener('pointermove', move);
  addEventListener('pointerup', end);
  addEventListener('pointercancel', end);
  move(e);
}

let onBlockMenu = () => {};
export const setBlockMenu = fn => (onBlockMenu = fn);

export function caretBlock(node = focused()) {
  use(node);
  const d = blockOf(caretRange()?.startContainer);
  return d && host.contains(d) && !isTitle(d) ? d : null;
}

export function addBlock(node = focused()) {
  use(node);
  if (!host.isContentEditable) return;
  const d = blockOf(caretRange()?.startContainer);
  slashIn(d && host.contains(d) ? d : null);
}

export function blockOp(d, op) {
  const h = [...insts.keys()].find(n => n.contains(d));
  if (!h || !d.isConnected) return;
  use(h);
  const list = [d];
  for (let n = d.nextElementSibling; n?.classList.contains('hid'); n = n.nextElementSibling) list.push(n);
  h.focus({ preventScroll: true });
  if (op === 'copy') return copyBlocks(list);
  if (!h.isContentEditable) return;
  if (op === 'delete') return dropBlocks(list);
  if (op === 'dup') {
    const copy = list.map(b => { const c = b.cloneNode(true); c.classList.remove('cur', 'bsel', 'dragging'); return c; });
    list.at(-1).after(...copy);
    d = copy[0];
  } else if (op === 'up' || op === 'down') {
    let by = step(op === 'up' ? list[0] : list.at(-1), op === 'up' ? -1 : 1);
    if (!by) return;
    if (op === 'up') by.before(...list);
    else { while (by.nextElementSibling?.classList.contains('hid')) by = by.nextElementSibling; by.after(...list); }
  } else return setType(d, op), place(d, true);
  renumber();
  syncAll();
  place(d, true);
  d.scrollIntoView({ block: 'nearest' });
}
export function dropMedia(m) {
  const node = [...insts.keys()].find(h => h.contains(m));
  if (!node) return;
  use(node);
  const d = blockOf(m);
  m.remove();
  if (d && blank(d) && host.children.length > 1 && !isTitle(d)) d.remove();
  else if (d) fill(d);
  syncAll();
}

function caretSpot() {
  const s = getSelection();
  if (!s.rangeCount || !host.contains(s.focusNode)) return null;
  const d = blockOf(s.focusNode);
  if (!d) return { i: -1 };
  const r = document.createRange();
  r.selectNodeContents(d);
  r.setEnd(s.focusNode, s.focusOffset);
  return { i: [...host.children].indexOf(d), md: blockMd(d), off: r.toString().length };
}

function putSpot(at) {
  const kids = [...host.children];
  let d = null;
  for (let k = 0; k < 40 && !d; k++) d = [kids[at.i - k], kids[at.i + k]].find(b => b && blockMd(b) === at.md);
  d ||= kids[Math.min(Math.max(at.i, 0), kids.length - 1)];
  if (!d) return;
  const w = document.createTreeWalker(d, NodeFilter.SHOW_TEXT);
  for (let n, left = at.off; (n = w.nextNode()); left -= n.length) {
    if (left > n.length) continue;
    const atom = n.parentElement.closest('[contenteditable="false"]');
    if (atom && d.contains(atom)) { const r = document.createRange(); r.setStartAfter(atom); r.collapse(true); return select(r); }
    return setCaret(n, left);
  }
  place(d, true);
}

export function setSource(src, node = primary, keep = false) {
  if (!node) return;
  use(node);
  closeAc();
  hideGrip();
  if (bsel?.h === host) bsel = null;
  const had = caretSpot(), at = keep && had && had.i >= 0 && document.activeElement === host ? had : null;
  const bl = parse(src);
  while (bl.length > 1 && bl[0].k === 'p' && !bl[0].text) bl.shift();
  if (bl[0].k === 'h1') host.replaceChildren(...bl.map(make));
  else if (bl.length === 1 && bl[0].k === 'p' && !bl[0].text) host.replaceChildren(make({ k: 'h1' }));
  else { host.replaceChildren(make({ k: 'h1' }), ...bl.map(make)); bl.unshift({ at: 0 }); }
  renumber();
  shade();
  starts = bl.map(b => b.at);
  cache = new WeakMap();
  current = null;
  loadFolds();
  refold();
  codeSoon();
  if (ignored) for (const d of host.children) nospell(d);
  if (at) putSpot(at);
  else if (had && document.activeElement === host) place(host.firstElementChild, true);
  else if (had) getSelection().removeAllRanges();
  tuck();
}

let ignored = null;
export function setIgnored(words) {
  const re = words.length ? new RegExp(String.raw`(?<![\p{L}\p{N}])(?:${words.join('|')})(?![\p{L}\p{N}])`, 'giu') : null;
  if (String(re) === String(ignored)) return false;
  ignored = re;
  return true;
}

function nospell(d) {
  if (!ignored || d.dataset.k === 'code') return;
  const w = document.createTreeWalker(d, NodeFilter.SHOW_TEXT, { acceptNode: n => n.parentElement.closest('code, a, .nospell, [contenteditable="false"]') ? 2 : 1 });
  const hits = [];
  for (let n; (n = w.nextNode());) if ((ignored.lastIndex = 0, ignored.test(n.data))) hits.push(n);
  for (const n of hits) {
    const frag = document.createDocumentFragment();
    let at = 0;
    ignored.lastIndex = 0;
    for (const m of n.data.matchAll(ignored)) {
      frag.append(n.data.slice(at, m.index), Object.assign(document.createElement('span'), { className: 'nospell', spellcheck: false, textContent: m[0] }));
      at = m.index + m[0].length;
    }
    frag.append(n.data.slice(at));
    n.replaceWith(frag);
  }
}

export function restore(src, node = primary) {
  use(node);
  // A menu that took the focus cleared `current`; the caret it put back still says which block to return to.
  const at = current || blockOf(caretRange()?.startContainer), i = at ? [...host.children].indexOf(at) : 0;
  setSource(src, node);
  host.focus();
  place(host.children[Math.min(Math.max(i, 0), host.children.length - 1)], true);
}

export function focus(end, node = primary) {
  use(node);
  if (!host.children.length) return;
  host.focus();
  place(end ? tail() : host.firstElementChild, end);
}

export function gotoLine(line, node = primary) {
  use(node);
  let i = 0;
  while (i + 1 < starts.length && starts[i + 1] <= line) i++;
  const d = host.children[i];
  if (!d) return;
  d.scrollIntoView({ block: 'center' });
  host.focus();
  place(d, true);
}

export function lineAt(y, node = primary) {
  use(node);
  const i = [...host.children].findIndex(b => b.getBoundingClientRect().bottom > y);
  return i < 0 ? -1 : starts[i] ?? -1;
}

export function placeLine(line, node = primary) {
  use(node);
  let i = 0;
  while (i + 1 < starts.length && starts[i + 1] <= line) i++;
  place(host.children[i], true);
}

export const hasCaret =(node = focused()) => (use(node), !!caretRange() && document.activeElement === host);

export function caretLine(node = primary) {
  use(node);
  const i = current ? [...host.children].indexOf(current) : -1;
  return i < 0 ? -1 : starts[i] ?? -1;
}

export const blockCount = src => parse(src).filter(b => b.k !== 'p' || b.text.trim()).length;

export function selectionRect(node = focused()) {
  use(node);
  const s = getSelection();
  if (!s.rangeCount || s.isCollapsed || !host.contains(s.anchorNode)) return null;
  if ([s.anchorNode, s.focusNode].some(n => isTitle(blockOf(n)))) return null;
  const r = s.getRangeAt(0).getBoundingClientRect();
  return r.width || r.height ? r : null;
}

function softBreak(d) {
  if (d.dataset.k === 'p' || d.dataset.k === 'quote') document.execCommand('insertLineBreak');
  sync(d);
}

export const caretKind = () => current?.dataset.k || '';
export const charBefore = (node = focused()) => { use(node); const r = caretRange(), n = r?.startContainer; return n?.nodeType === 3 ? n.data.slice(0, r.startOffset).replace(/​/g, '').slice(-1) : ''; };

export function nudge(op, node = focused()) {
  use(node);
  if (!host.isContentEditable || (!caretRange() && bsel?.h !== host)) return;
  host.dispatchEvent(new KeyboardEvent('keydown', { key: op === 'up' ? 'ArrowUp' : op === 'down' ? 'ArrowDown' : 'Tab', shiftKey: op === 'outdent', altKey: op === 'up' || op === 'down', bubbles: true, cancelable: true }));
}

export function lineBreak(node = focused()) {
  use(node);
  if (!host.isContentEditable) return;
  let r = caretRange();
  if (!r) return;
  if (!r.collapsed) { deleteSel(r); r = caretRange(); }
  const d = blockOf(r.startContainer);
  if (!d || cellOf(r.startContainer, d)) return;
  if (d.dataset.k === 'code') { insertText('\n'); return sync(d); }
  softBreak(d);
}

export function insert(text, node = focused()) {
  use(node);
  if (!host.isContentEditable) return;
  if (!caretRange()) return;
  insertText(text);
  const r = caretRange();
  const d = blockOf(r.startContainer);
  if (text === '#' && d && store.tagCounts().length) openAc('tag', r.startContainer, r.startOffset - 1);
  if (d) sync(d);
}

export function active(node = focused()) {
  use(node);
  const on = new Set();
  const r = caretRange();
  if (!r) return on;
  if (document.queryCommandState('bold')) on.add('bold');
  if (document.queryCommandState('italic')) on.add('italic');
  if (document.queryCommandState('strikeThrough')) on.add('strike');
  const n = r.commonAncestorContainer;
  const e = n.nodeType === 3 ? n.parentElement : n;
  if (e.closest('code')) on.add('code');
  if (e.closest('mark')) on.add('mark');
  const d = blockOf(r.startContainer);
  if (d && ['h1', 'h2', 'quote'].includes(d.dataset.k)) on.add(d.dataset.k);
  return on;
}

function toggleWrap(tag, cls = '') {
  const r = caretRange();
  if (!r || r.collapsed || blockOf(r.startContainer) !== blockOf(r.endContainer)) return;
  const n = r.commonAncestorContainer;
  const hit = (n.nodeType === 3 ? n.parentElement : n).closest(tag);
  if (hit && host.contains(hit)) {
    if (hit.className !== cls) { hit.className = cls; return; }
    hit.replaceWith(...hit.childNodes);
    return;
  }
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  el.append(r.extractContents());
  r.insertNode(el);
  const x = document.createRange();
  x.selectNodeContents(el);
  select(x);
}

const FMT = 'strong, b, em, i, del, s, strike, mark, code, u';
const fmtUp = (r, d) => { const n = r.commonAncestorContainer, a = (n.nodeType === 3 ? n.parentElement : n).closest(FMT); return a && a !== d && d.contains(a) ? a : null; };

function clearIn(r, d) {
  for (let a; (a = fmtUp(r, d));) {
    const lead = document.createRange(), tail = document.createRange();
    lead.setStartBefore(a);
    lead.setEnd(r.startContainer, r.startOffset);
    tail.setStart(r.endContainer, r.endOffset);
    tail.setEndAfter(a);
    const fl = lead.extractContents(), ft = tail.extractContents();
    a.before(fl);
    a.after(ft);
    const kids = [...a.childNodes];
    a.replaceWith(...kids);
    if (!kids.length) return;
    r.setStartBefore(kids[0]);
    r.setEndAfter(kids[kids.length - 1]);
  }
  const frag = r.extractContents();
  for (const f of [...frag.querySelectorAll(FMT)].reverse()) f.replaceWith(...f.childNodes);
  const nodes = [...frag.childNodes];
  r.insertNode(frag);
  for (const f of d.querySelectorAll(FMT)) if (!f.textContent.replace(/​/g, '')) f.remove();
  if (nodes.length) { r.setStartBefore(nodes[0]); r.setEndAfter(nodes[nodes.length - 1]); }
  return r;
}

function clearFormat(r) {
  const a = blockOf(r.startContainer), b = blockOf(r.endContainer) || a;
  if (!a) return;
  const list = [];
  for (let n = a; n; n = n === b ? null : n.nextElementSibling) if (TEXT.has(n.dataset.k)) list.push(n);
  let first = null, last = null;
  for (const d of list) {
    const x = document.createRange();
    x.selectNodeContents(d);
    if (d === a) x.setStart(r.startContainer, r.startOffset);
    if (d === b) x.setEnd(r.endContainer, r.endOffset);
    if (!x.collapsed) { const y = clearIn(x, d); if (y) { first ||= [y.startContainer, y.startOffset]; last = [y.endContainer, y.endOffset]; } }
    if (/^h[1-6]$/.test(d.dataset.k) && !isTitle(d) || d.dataset.k === 'quote') setType(d, 'p');
    cache.delete(d);
  }
  if (first && last?.[0].isConnected && first[0].isConnected) { const s = document.createRange(); s.setStart(...first); s.setEnd(...last); select(s); }
}

export function format(cmd, node = focused()) {
  use(node);
  if (!host.isContentEditable) return;
  const r = caretRange();
  if (!r) return;
  const d = blockOf(r.startContainer);
  if (cmd === 'clear') {
    if (r.collapsed) { const w = fmtUp(r, d); if (w) { const x = document.createRange(); x.selectNodeContents(w); clearFormat(x); } else if (d && (/^h[1-6]$/.test(d.dataset.k) && !isTitle(d) || d.dataset.k === 'quote')) setType(d, 'p'); }
    else clearFormat(r);
  } else if (cmd === 'bold' || cmd === 'italic' || cmd === 'strike') document.execCommand(cmd === 'strike' ? 'strikeThrough' : cmd);
  else if (cmd === 'code' || cmd === 'mark') toggleWrap(cmd);
  else if (cmd.startsWith('mark:')) toggleWrap('mark', 'hl-' + cmd.slice(5));
  else if (cmd === 'link') {
    if (r.collapsed) {
      insertText('[[');
      const c = caretRange();
      openAc('link', c.startContainer, c.startOffset - 2);
    } else if (d === blockOf(r.endContainer)) {
      const t = r.toString().trim();
      r.deleteContents();
      if (t) insertNodes(wikilink(t), ' ');
    }
  } else {
    const type = { ul: 'li', ol: 'ol', task: 'task', quote: 'quote', h1: 'h1', h2: 'h2', h3: 'h3', p: 'p' }[cmd];
    if (!type) return;
    const end = blockOf(r.endContainer) || d;
    const list = [];
    for (let b = d; b; b = b === end ? null : b.nextElementSibling) if (TEXT.has(b.dataset.k)) list.push(b);
    const to = list.every(b => b.dataset.k === type) ? 'p' : type;
    list.forEach(b => setType(b, to));
  }
  if (d) { decorate(d); d.classList.toggle('empty', blank(d)); }
  syncAll();
}

export const inTable = (node = focused()) => {
  use(node);
  const r = caretRange(), d = r && blockOf(r.startContainer);
  return !!(d && cellOf(r.startContainer, d));
};

const retag = (c, tag) => {
  const n = document.createElement(tag);
  n.append(...c.childNodes);
  c.replaceWith(n);
  return n;
};

export function tableOp(op, node = focused()) {
  use(node);
  if (!host.isContentEditable) return;
  const r = caretRange(), d = r && blockOf(r.startContainer), cell = d && cellOf(r.startContainer, d);
  if (!cell) return;
  const row = cell.parentElement, col = [...row.children].indexOf(cell), cols = row.children.length;
  const head = row.parentElement.tagName === 'THEAD', body = d.querySelector('tbody');
  const fresh = tag => Object.assign(document.createElement(tag), { innerHTML: '<br>' });
  const line = tag => { const tr = document.createElement('tr'); for (let i = 0; i < cols; i++) tr.append(fresh(tag)); return tr; };
  const seps = cells(d.dataset.sep || ''), fix = f => { if (seps.length === cols) { f(seps); d.dataset.sep = '| ' + seps.join(' | ') + ' |'; } };
  let to = cell;
  if (op === 'table') {
    const p = make({ k: 'p' });
    d.replaceWith(p);
    renumber();
    syncAll();
    return place(p, false);
  }
  if (op === 'row-above' && head) {
    const tr = line('th');
    body.prepend(row);
    [...row.children].forEach(c => retag(c, 'td'));
    d.querySelector('thead').append(tr);
    to = tr.children[col];
  } else if (op === 'row-above' || op === 'row-below') {
    const tr = line('td');
    head ? body.prepend(tr) : op === 'row-above' ? row.before(tr) : row.after(tr);
    to = tr.children[col];
  } else if (op === 'col-left' || op === 'col-right') {
    const at = op === 'col-left' ? col : col + 1;
    for (const tr of d.querySelectorAll('tr')) {
      const c = fresh(tr.parentElement.tagName === 'THEAD' ? 'th' : 'td');
      tr.insertBefore(c, tr.children[at] || null);
      if (tr === row) to = c;
    }
    fix(x => x.splice(at, 0, '---'));
  } else if (op === 'del-row') {
    const next = row.nextElementSibling || row.previousElementSibling;
    if (head) {
      const first = body.firstElementChild;
      if (!first) return tableOp('table', node);
      row.remove();
      [...first.children].forEach(c => retag(c, 'th'));
      d.querySelector('thead').append(first);
      to = first.children[col];
    } else {
      row.remove();
      to = (next?.parentElement ? next : d.querySelector('tr:last-child')).children[col];
    }
  } else if (op === 'del-col') {
    if (cols < 2) return tableOp('table', node);
    for (const tr of d.querySelectorAll('tr')) tr.children[col]?.remove();
    to = row.children[Math.min(col, cols - 2)];
    fix(x => x.splice(col, 1));
  } else return;
  syncAll();
  place(to, true);
}

export function caretPos(node = focused()) {
  use(node);
  const r = caretRange();
  const d = r && blockOf(r.startContainer);
  if (!d) return null;
  const pre = document.createRange();
  pre.setStart(d, 0);
  pre.setEnd(r.startContainer, r.startOffset);
  const lines = pre.toString().replace(/​/g, '').split('\n');
  const s = getSelection();
  return { line: (starts[[...host.children].indexOf(d)] ?? 0) + lines.length, col: lines[lines.length - 1].length + 1, sel: s.isCollapsed ? 0 : s.toString().length };
}

export function replaceRange(r, text) {
  const node = [...insts.keys()].find(h => h.contains(r.startContainer));
  if (!node?.isContentEditable) return;
  use(node);
  select(r);
  insertText(text);
  const d = blockOf(getSelection().anchorNode);
  d ? sync(d) : syncAll();
}
