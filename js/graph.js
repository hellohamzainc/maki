import * as store from './store.js';
import { has as inSpace } from './spaces.js';

const $ = id => document.getElementById(id);
const CELL = 90;
const R2 = (CELL * 2) ** 2;
let cv, ctx, W = 0, H = 0, dpr = 1, raf = 0, alpha = 0;
let nodes = [], edges = [], byId = new Map();
let view = { x: 0, y: 0, k: 1 };
let hover = null, drag = null, colors = {}, font = 'sans-serif', auto = true;
let hooks = { open: () => {}, tag: () => {}, peek: () => {}, closed: () => {} }, active = null;
const opts = { local: false, tags: false, orphans: true };

export const isOpen = () => !$('graph').hidden;

export function open(activeId, h) {
  active = activeId;
  hooks = h;
  $('graph').hidden = false;
  const cs = getComputedStyle(document.documentElement);
  colors = Object.fromEntries(['ink', 'ink-2', 'ink-3', 'ink-4', 'accent', 'surface', 'line'].map(k => [k, cs.getPropertyValue('--' + k).trim()]));
  font = getComputedStyle(document.body).fontFamily;
  $('g-local').checked = opts.local;
  $('g-tags').checked = opts.tags;
  $('g-orph').checked = opts.orphans;
  build();
  resize();
  settle(1);
  auto = true;
  view = target();
  draw();
  kick(0);
}

export function close() {
  if (!isOpen()) return;
  $('graph').hidden = true;
  cancelAnimationFrame(raf);
  raf = 0;
  hover = null;
  hooks.closed();
}

export const hovered = () => hover?.kind === 'note' ? hover.id : null;

export function refresh() {
  if (!isOpen()) return;
  build();
  kick(.1);
}

function settle(a) {
  alpha = a;
  const t0 = performance.now();
  while (alpha > .04 && performance.now() - t0 < 350) tick();
}

function build() {
  const live = store.live().filter(n => !store.isTemplate(n) && !store.meta(n).todo && inSpace(n));
  const titles = new Map(live.map(n => [n.title.toLowerCase(), n.id]));
  const old = byId;
  nodes = [];
  edges = [];
  byId = new Map();
  const seen = new Set();
  const add = (id, label, kind) => {
    let n = byId.get(id);
    if (n) return n;
    const o = old.get(id);
    n = { id, label, kind, x: o?.x ?? 0, y: o?.y ?? 0, vx: 0, vy: 0, nb: new Set(), fixed: false };
    byId.set(id, n);
    nodes.push(n);
    return n;
  };
  const link = (a, b) => {
    const key = a.id < b.id ? a.id + '|' + b.id : b.id + '|' + a.id;
    if (a === b || seen.has(key)) return;
    seen.add(key);
    edges.push([a, b]);
    a.nb.add(b);
    b.nb.add(a);
  };
  let fresh = 0;
  const place = (id, label, kind) => {
    const had = byId.has(id) || old.has(id), n = add(id, label, kind);
    if (!had) { const r = 12 * Math.sqrt(.5 + fresh), a = fresh++ * Math.PI * (3 - Math.sqrt(5)); n.x = r * Math.cos(a); n.y = r * Math.sin(a); }
    return n;
  };
  const hue = t => [...t].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7), first = new Map();
  for (const n of live) {
    const t = n.tags.find(x => x !== 'test-note') || n.tags[0];
    place(n.id, n.title, 'note').c = t ? `hsl(${hue(t)} 58% 55%)` : '';
    if (t) first.set(t, (first.get(t) || 0) + 1);
  }
  const top = [...first].sort((a, b) => b[1] - a[1]).slice(0, 6), esc = s => s.replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);
  $('g-legend').hidden = !top.length;
  $('g-legend').innerHTML = top.length ? `<b>Colour by tag</b>${top.map(([t]) => `<span><i style="background:hsl(${hue(t)} 58% 55%)"></i>${esc(t)}</span>`).join('')}<span><i></i>No tag</span>` : '';
  for (const n of live) for (const l of n.links) { const t = titles.get(l.toLowerCase()); if (t) link(byId.get(n.id), byId.get(t)); }
  if (opts.tags) for (const n of live) for (const t of n.tags) link(byId.get(n.id), place('#' + t, '#' + t, 'tag'));
  let keep = null;
  if (opts.local && byId.has(active)) {
    keep = new Set([byId.get(active)]);
    for (let depth = 0, edge = [...keep]; depth < 2; depth++) edge = edge.flatMap(n => [...n.nb].filter(m => !keep.has(m) && keep.add(m)));
  } else if (!opts.orphans) keep = new Set(nodes.filter(n => n.nb.size || n.id === active));
  if (keep) {
    nodes = nodes.filter(n => keep.has(n));
    edges = edges.filter(([a, b]) => keep.has(a) && keep.has(b));
    for (const n of nodes) n.nb = new Set([...n.nb].filter(m => keep.has(m)));
  }
  const notes = nodes.filter(n => n.kind === 'note').length;
  $('graph-count').textContent = `${notes.toLocaleString()} note${notes === 1 ? '' : 's'} · ${edges.length.toLocaleString()} link${edges.length === 1 ? '' : 's'}`;
}

function tick() {
  const grid = new Map();
  for (const n of nodes) {
    const key = Math.floor(n.x / CELL) + ',' + Math.floor(n.y / CELL);
    (grid.get(key) || grid.set(key, []).get(key)).push(n);
  }
  for (const n of nodes) {
    const gx = Math.floor(n.x / CELL), gy = Math.floor(n.y / CELL);
    for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) {
      const cell = grid.get(gx + i + ',' + (gy + j));
      if (cell) for (const m of cell) {
        if (m === n) continue;
        const dx = n.x - m.x || (n.id < m.id ? .1 : -.1), dy = n.y - m.y, d2 = Math.max(dx * dx + dy * dy, 64);
        if (d2 >= R2) continue;
        const f = 900 * alpha * (1 / d2 - 1 / R2);
        n.vx += dx * f;
        n.vy += dy * f;
      }
    }
    const g = n.nb.size ? .004 : .02;
    n.vx -= n.x * g * alpha;
    n.vy -= n.y * g * alpha;
  }
  for (const [a, b] of edges) {
    const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || .01, f = (d - 60) * .05 * alpha / d;
    a.vx += dx * f; a.vy += dy * f;
    b.vx -= dx * f; b.vy -= dy * f;
  }
  for (const n of nodes) {
    if (n.fixed) { n.vx = n.vy = 0; continue; }
    n.vx *= .55; n.vy *= .55;
    const v = Math.hypot(n.vx, n.vy);
    if (v > 12) { n.vx *= 12 / v; n.vy *= 12 / v; }
    n.x += n.vx; n.y += n.vy;
  }
  alpha *= .975;
}

function frame() {
  raf = 0;
  let moving = alpha > .008;
  if (moving) tick();
  if (auto) {
    const t = target(), e = .18;
    view = { k: view.k + (t.k - view.k) * e, x: view.x + (t.x - view.x) * e, y: view.y + (t.y - view.y) * e };
    moving ||= Math.abs(t.k - view.k) > view.k * .002 || Math.abs(t.x - view.x) + Math.abs(t.y - view.y) > .5;
  }
  if (moving) raf = requestAnimationFrame(frame);
  draw();
}

function kick(a) {
  alpha = Math.max(alpha, a);
  if (!raf) raf = requestAnimationFrame(frame);
}

const radius = n => (n.kind === 'tag' ? 2.5 : 3) + Math.sqrt(n.nb.size) * 1.6;

function draw() {
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, W, H);
  ctx.translate(W / 2 + view.x, H / 2 + view.y);
  ctx.scale(view.k, view.k);
  const focus = hover || byId.get(active);
  const lit = n => !hover || n === hover || hover.nb.has(n);
  ctx.lineWidth = 1 / view.k;
  for (const [a, b] of edges) {
    const on = hover && (a === hover || b === hover);
    ctx.globalAlpha = hover && !on ? .12 : on ? .9 : .45;
    ctx.strokeStyle = on ? colors.accent : colors['ink-4'];
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  }
  for (const n of nodes) {
    ctx.globalAlpha = lit(n) ? 1 : .18;
    ctx.fillStyle = n.id === active || n === hover ? colors.accent : n.c || colors['ink-4'];
    ctx.beginPath();
    ctx.arc(n.x, n.y, radius(n), 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = 1.5 / view.k;
    ctx.strokeStyle = colors.surface;
    ctx.stroke();
  }
  ctx.font = `${11.5 / view.k}px ${font}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  for (const n of nodes) {
    const show = n === focus || (hover && hover.nb.has(n)) || view.k > 1.4 || (view.k > .7 && n.nb.size > 4);
    if (!show) continue;
    ctx.globalAlpha = lit(n) ? 1 : .25;
    ctx.fillStyle = n === focus ? colors.ink : colors['ink-2'];
    ctx.fillText(n.label.length > 40 ? n.label.slice(0, 38) + '…' : n.label, n.x, n.y + radius(n) + 3 / view.k);
  }
  ctx.globalAlpha = 1;
}

function resize() {
  dpr = devicePixelRatio || 1;
  W = cv.clientWidth;
  H = cv.clientHeight;
  cv.width = W * dpr;
  cv.height = H * dpr;
  draw();
}

function target() {
  if (!nodes.length) return { x: 0, y: 0, k: 1 };
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const n of nodes) { x0 = Math.min(x0, n.x); y0 = Math.min(y0, n.y); x1 = Math.max(x1, n.x); y1 = Math.max(y1, n.y); }
  const k = Math.min(3, Math.max(.08, Math.min(W / (x1 - x0 + 120), H / (y1 - y0 + 120))));
  return { k, x: -(x0 + x1) / 2 * k, y: -(y0 + y1) / 2 * k };
}

const fit = () => { auto = true; kick(0); };

const world = e => {
  const r = cv.getBoundingClientRect();
  return [(e.clientX - r.left - W / 2 - view.x) / view.k, (e.clientY - r.top - H / 2 - view.y) / view.k];
};

function hit(e) {
  const [x, y] = world(e);
  let best = null, bd = Infinity;
  for (const n of nodes) {
    const d = Math.hypot(n.x - x, n.y - y);
    if (d < radius(n) + (e.pointerType === 'touch' ? 22 : 5) / view.k && d < bd) { best = n; bd = d; }
  }
  return best;
}

export function bind() {
  cv = $('graph-cv');
  ctx = cv.getContext('2d');
  $('graph').querySelector('.dimall').onclick = close;
  $('g-close').onclick = close;
  $('g-fit').onclick = fit;
  for (const [id, k] of [['g-local', 'local'], ['g-tags', 'tags'], ['g-orph', 'orphans']])
    $(id).onchange = e => { opts[k] = e.target.checked; build(); settle(.6); auto = true; kick(0); };
  addEventListener('resize', () => isOpen() && resize());
  const pts = new Map();
  let pinch = null;
  const mid = () => {
    const [a, b] = [...pts.values()], r = cv.getBoundingClientRect();
    return { x: (a.x + b.x) / 2 - r.left - W / 2, y: (a.y + b.y) / 2 - r.top - H / 2, d: Math.hypot(a.x - b.x, a.y - b.y) || 1 };
  };
  const lift = e => {
    pts.delete(e.pointerId);
    if (!pinch) return false;
    if (pts.size < 2) pinch = null;
    return true;
  };
  cv.addEventListener('pointerdown', e => {
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.size > 1) {
      if (drag?.n) drag.n.fixed = false;
      drag = null;
      auto = false;
      if (pts.size === 2) pinch = { ...mid(), k: view.k, vx: view.x, vy: view.y };
      try { cv.setPointerCapture(e.pointerId); } catch {}
      return;
    }
    const n = hit(e);
    drag = { n, sx: e.clientX, sy: e.clientY, vx: view.x, vy: view.y, moved: false };
    auto = false;
    if (n) n.fixed = true;
    cv.setPointerCapture(e.pointerId);
  });
  cv.addEventListener('pointermove', e => {
    if (pts.has(e.pointerId)) pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch) {
      if (pts.size < 2) return;
      const m = mid(), k = Math.min(6, Math.max(.05, pinch.k * m.d / pinch.d));
      view.x = m.x - (pinch.x - pinch.vx) * k / pinch.k;
      view.y = m.y - (pinch.y - pinch.vy) * k / pinch.k;
      view.k = k;
      return draw();
    }
    if (!drag) {
      const n = hit(e);
      if (n !== hover) { hover = n; cv.style.cursor = n ? 'pointer' : 'grab'; draw(); }
      return;
    }
    drag.moved ||= Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) > 4;
    if (drag.n) { [drag.n.x, drag.n.y] = world(e); kick(.12); }
    else { view.x = drag.vx + e.clientX - drag.sx; view.y = drag.vy + e.clientY - drag.sy; draw(); }
  });
  cv.addEventListener('pointercancel', e => { lift(e); if (drag?.n) drag.n.fixed = false; drag = null; });
  cv.addEventListener('pointerup', e => {
    if (lift(e)) return (drag = null);
    const d = drag;
    drag = null;
    if (!d?.n) { if (e.pointerType === 'touch' && hover && !d?.moved) { hover = null; draw(); } return; }
    d.n.fixed = false;
    if (d.moved) return;
    if (e.pointerType === 'touch' && hover !== d.n) { hover = d.n; return draw(); }
    if (d.n.kind === 'tag') { close(); return hooks.tag(d.n.id.slice(1)); }
    hooks.peek(d.n.id);
  });
  cv.addEventListener('dblclick', e => {
    const n = hit(e);
    if (!n) return fit();
    if (n.kind === 'note') { close(); hooks.open(n.id); }
  });
  cv.addEventListener('wheel', e => {
    e.preventDefault();
    auto = false;
    const r = cv.getBoundingClientRect(), sx = e.clientX - r.left - W / 2, sy = e.clientY - r.top - H / 2;
    const k = Math.min(6, Math.max(.05, view.k * Math.exp(-e.deltaY * .0015)));
    view.x = sx - (sx - view.x) * k / view.k;
    view.y = sy - (sy - view.y) * k / view.k;
    view.k = k;
    draw();
  }, { passive: false });
}
