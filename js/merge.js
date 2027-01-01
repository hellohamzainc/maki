
export const MARK = '==⇅ Edited on two devices — keep the version you want, then delete this line==';
const label = s => String(s || '').replace(/[=\r\n]+/g, ' ').replace(/\s+/g, ' ').trim();
export const START = who => `==⇅ Conflict · ${label(who) || 'one device'}==`;
export const MID = who => `==⇅ Other version · ${label(who) || 'the other device'}==`;
export const END = '==⇅ End of conflict==';
const MARKER = /^==⇅ (Conflict|Other version|End of conflict)(?: · ([^=\n]*))?==$/;
export function marker(line) {
  const m = MARKER.exec(line.trim());
  return m && { role: m[1] === 'Conflict' ? 'start' : m[1] === 'Other version' ? 'mid' : 'end', label: m[2] || '' };
}
export const hasConflict = text => /^==⇅ /m.test(text);

function pairs(a, b, limit = 4000) {
  let s = 0, ea = a.length, eb = b.length;
  while (s < ea && s < eb && a[s] === b[s]) s++;
  while (ea > s && eb > s && a[ea - 1] === b[eb - 1]) ea--, eb--;
  const out = [];
  for (let i = 0; i < s; i++) out.push([i, i]);
  const n = ea - s, m = eb - s, max = n + m, off = max + 1;
  const eq = (x, y) => a[s + x] === b[s + y];
  const v = new Int32Array(2 * max + 3), trace = [];
  let found = n === 0 && m === 0;
  for (let d = 0; d <= max && !found; d++) {
    if (d > limit) return null;
    trace.push(v.slice(off - d - 1, off + d + 2));
    for (let k = -d; k <= d; k += 2) {
      let x = k === -d || (k !== d && v[off + k - 1] < v[off + k + 1]) ? v[off + k + 1] : v[off + k - 1] + 1;
      let y = x - k;
      while (x < n && y < m && eq(x, y)) x++, y++;
      v[off + k] = x;
      if (x >= n && y >= m) { found = true; break; }
    }
  }
  const mid = [];
  let x = n, y = m;
  for (let d = trace.length - 1; d >= 0; d--) {
    const t = trace[d], at = k => t[k + d + 1], k = x - y;
    const pk = k === -d || (k !== d && at(k - 1) < at(k + 1)) ? k + 1 : k - 1;
    const px = at(pk), py = px - pk;
    while (x > px && y > py) mid.push([s + --x, s + --y]);
    x = px;
    y = py;
  }
  out.push(...mid.reverse());
  for (let i = 0; ea + i < a.length; i++) out.push([ea + i, eb + i]);
  return out;
}

export function diff(a, b) {
  const out = [];
  const push = (t, s) => { const l = out[out.length - 1]; l?.t === t ? l.s.push(s) : out.push({ t, s: [s] }); };
  let i = 0, j = 0;
  for (const [x, y] of [...pairs(a, b) || [], [a.length, b.length]]) {
    while (i < x) push('-', a[i++]);
    while (j < y) push('+', b[j++]);
    if (x < a.length) { push('=', a[x]); i = x + 1; j = y + 1; }
  }
  return out;
}

function map(o, x) {
  const p = pairs(o, x);
  if (!p) return null;
  const m = new Int32Array(o.length).fill(-1);
  for (const [i, j] of p) m[i] = j;
  return m;
}

const same = (x, y) => x.length === y.length && x.every((v, i) => v === y[i]);

function diff3(o, a, b) {
  const ma = map(o, a), mb = map(o, b);
  if (!ma || !mb) return same(a, b) ? [{ ok: a }] : [{ o, a, b }];
  const out = [];
  let i = 0, j = 0, k = 0;
  for (;;) {
    const run = [];
    while (i < o.length && ma[i] === j && mb[i] === k) run.push(o[i++]), j++, k++;
    if (run.length) out.push({ ok: run });
    if (i >= o.length && j >= a.length && k >= b.length) break;
    let ni = i;
    while (ni < o.length && !(ma[ni] >= j && mb[ni] >= k)) ni++;
    const nj = ni < o.length ? ma[ni] : a.length, nk = ni < o.length ? mb[ni] : b.length;
    const O = o.slice(i, ni), A = a.slice(j, nj), B = b.slice(k, nk);
    if (same(A, O)) out.push({ ok: B, from: 'b' });
    else if (same(B, O)) out.push({ ok: A, from: 'a' });
    else if (same(A, B)) out.push({ ok: A });
    else out.push({ o: O, a: A, b: B });
    i = ni;
    j = nj;
    k = nk;
  }
  return out;
}

const words = s => s.split(/(\s+)/).filter(Boolean);
const blank = x => !x.join('').trim();
const trim = x => { let s = 0, e = x.length; while (s < e && !x[s].trim()) s++; while (e > s && !x[e - 1].trim()) e--; return x.slice(s, e); };
const LISTY = /^\s*(?:[-*+]|\d{1,9}[.)])\s/, ROW = /^\s*\|/, FENCE = /^\s*(```|~~~)/;
const apart = (x, y) => !!x.trim() && !!y.trim() && !(LISTY.test(x) && LISTY.test(y)) && !(ROW.test(x) && ROW.test(y));

function union(first, second) {
  const out = [], had = new Set(first.filter(l => l.trim()));
  let x = [], y = [];
  const flush = () => {
    if (x.length && y.length && apart(x[x.length - 1], y[0])) x.push('');
    out.push(...x, ...y);
    x = [];
    y = [];
  };
  for (const g of diff(first, second)) {
    if (g.t === '=') { flush(); out.push(...g.s); } else if (g.t === '-') x.push(...g.s); else y.push(...g.s.filter(l => !had.has(l)));
  }
  flush();
  return out;
}

function region(p, opts) {
  const w = diff3(words(p.o.join('\n')), words(p.a.join('\n')), words(p.b.join('\n')));
  if (w.every(x => x.ok)) return { lines: w.flatMap(x => x.ok).join('').split('\n') };
  if (opts.union && blank(p.o)) return { lines: opts.first === 'theirs' ? union(p.b, p.a) : union(p.a, p.b) };
  if (blank(p.a)) return { ...p, keep: 'b', lines: p.b };
  if (blank(p.b)) return { ...p, keep: 'a', lines: p.a };
  return { conflict: p };
}

const find = (hay, needle) => {
  for (let i = 0; i + needle.length <= hay.length; i++) if (needle.every((l, k) => hay[i + k] === l)) return i;
  return -1;
};

function moves(parts) {
  for (const c of parts) {
    if (!c.keep) continue;
    const core = trim(c.o), gone = c.keep === 'b' ? 'a' : 'b';
    if (core.join('\n').trim().length < 12) continue;
    for (const t of parts) {
      if (t.from !== gone) continue;
      const at = find(t.lines, core);
      if (at < 0) continue;
      t.lines = [...t.lines.slice(0, at), ...trim(c.lines), ...t.lines.slice(at + core.length)];
      c.lines = c[gone];
      break;
    }
  }
}

function widen(items) {
  const out = [];
  let run = [], fa = false, fb = false;
  const flush = () => {
    if (run.some(x => typeof x !== 'string')) {
      const a = [], b = [];
      for (const x of run) typeof x === 'string' ? (a.push(x), b.push(x)) : (a.push(...x.a), b.push(...x.b));
      out.push({ a, b });
    } else out.push(...run);
    run = [];
  };
  for (const x of items) {
    if (typeof x !== 'string') {
      run.push(x);
      for (const l of x.a) if (FENCE.test(l)) fa = !fa;
      for (const l of x.b) if (FENCE.test(l)) fb = !fb;
    } else if (!fa && !fb && !x.trim()) {
      flush();
      out.push(x);
    } else {
      if (FENCE.test(x)) { fa = !fa; fb = !fb; }
      run.push(x);
    }
  }
  flush();
  return out;
}

export function merge(base, mine, theirs, opts = {}) {
  if (mine === theirs) return { text: mine, conflicts: 0 };
  opts = { union: true, first: 'mine', ...opts };
  const parts = diff3(base.split('\n'), mine.split('\n'), theirs.split('\n'))
    .map(p => (p.ok ? { lines: p.ok, from: p.from } : region(p, opts)));
  moves(parts);
  const items = parts.flatMap(p => (p.conflict ? [p.conflict] : p.lines));
  const lines = [];
  let conflicts = 0;
  const side = x => (x.length ? [...x, ''] : []);
  for (const x of widen(items)) {
    if (typeof x === 'string') {
      if (x.trim() && lines.length && lines[lines.length - 1] === END) lines.push('');
      lines.push(x);
      continue;
    }
    conflicts++;
    if (lines.length && lines[lines.length - 1].trim()) lines.push('');
    lines.push(START(opts.mine), '', ...side(trim(x.a)), MID(opts.theirs), '', ...side(trim(x.b)), END);
  }
  return { text: lines.join('\n'), conflicts };
}

export function common(a, b) {
  return diff(a.split('\n'), b.split('\n')).filter(g => g.t === '=').flatMap(g => g.s).join('\n');
}
