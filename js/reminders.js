// Reminders in view (build 249): every open @remind, listed at the foot of the inspector. While the inspector is closed or hidden, the one that
// matters most sits in the greeting's place at the top left (`#nudge`; the sidebar's foot on phones) and takes turns with the others due by the day after tomorrow.
import { ICON } from './icons.js';

const OPEN = 'npplus.rem-open', HOUR = 36e5, DAY = 864e5, TURN = 8000, TURNS = 5;
const CLOCK = ICON.clock, CHEV = ICON.chevup, PLUS = ICON.plus;
const esc = s => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const $ = id => document.getElementById(id);

let api = null, box, nudge, open = true, picked = 0, shown = '', turned = 0, hold = 0, timer = 0;
try { open = localStorage.getItem(OPEN) !== '0'; } catch {}

const midnight = d => { const t = new Date(); t.setHours(0, 0, 0, 0); t.setDate(t.getDate() + d); return +t; };
const clock = at => new Date(at).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
export function when(at, now = Date.now()) {
  const late = now - at;
  if (late >= 0) return late < 6e4 ? 'Now' : late < HOUR ? `${late / 6e4 | 0}m late` : late < DAY ? `${late / HOUR | 0}h late` : `${late / DAY | 0}d late`;
  if (-late < HOUR) return `in ${Math.ceil(-late / 6e4)}m`;
  if (at < midnight(1)) return clock(at);
  if (at < midnight(2)) return 'Tomorrow';
  return new Date(at).toLocaleDateString('en-US', at < midnight(7) ? { weekday: 'long' } : { month: 'short', day: 'numeric' });
}
// What just came due leads, older ones after it, then what is next: an old backlog can't push today's out of view.
export const order = (list, now = Date.now()) => [...list].sort((a, b) => (b.at <= now) - (a.at <= now) || (a.at <= now ? b.at - a.at : a.at - b.at));

// Who takes turns in the small one: overdue first, but the next upcoming one always has a turn, however many are late. `more` counts the rest.
export function turns(list, now = Date.now()) {
  const due = order(list.filter(t => t.at < midnight(3)), now), late = due.filter(t => t.at <= now), next = due.slice(late.length);
  const show = [...late.slice(0, TURNS - Math.min(next.length, 1)), ...next].slice(0, TURNS);
  return { show, more: due.length - show.length };
}

const keyOf = t => `${t.n.id}|${t.line}|${t.at}`;
const at = t => `data-rid="${t.n.id}" data-rl="${t.line}"${t.also?.length ? ` data-ra="${t.also.map(c => c.n.id + ':' + c.line).join(' ')}"` : ''}`;
const tone = t => t.at <= Date.now() ? ' late' : t.at < midnight(1) ? ' today' : '';
const about = t => esc(`${t.text}\n${new Date(t.at).toLocaleString('en-US', { weekday: 'long', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })} · in “${t.n.title}”${t.space ? ` (${t.space})` : ''}`);
const row = t => `<div class="rem-row${tone(t)}" ${at(t)}><button class="rem-tick" data-do="tick" aria-label="Done: ${esc(t.text)}"></button><button class="rem-text" data-do="open" title="${about(t)}">${esc(t.text)}</button><time>${when(t.at)}</time><button class="rem-later" data-do="later" title="Move to another time" aria-label="Move “${esc(t.text)}” to another time">${CLOCK}</button></div>`;

function hint() {
  const said = api.read(box.querySelector('input').value), v = picked || said || midnight(1) + 9 * HOUR;
  box.querySelector('.rem-when').innerHTML = `${CLOCK}<span>${v > Date.now() && v < midnight(1) ? 'Today' : when(v)} ${clock(v)}</span>`;
  return v;
}

// The add box stays in place across repaints, so typing into it is never cut off.
function paintBox(list) {
  const late = list.filter(t => t.at <= Date.now()).length, up = box.querySelector('.rem-up'), next = list[0];
  up.hidden = !open;
  box.classList.toggle('open', open);
  box.querySelector('.rem-n').textContent = late || '';
  box.querySelector('.rem-list').innerHTML = open ? list.map(row).join('') || '<p class="rem-none">Nothing to remember.</p>' : '';
  box.querySelector('.rem-dock').innerHTML = `${open ? '<button class="rem-text" data-do="toggle">Close reminders</button>' : next ? row(next) : '<button class="rem-text" data-do="toggle">Add a reminder</button>'}<button class="rem-tog" data-do="toggle" aria-expanded="${open}" aria-label="${open ? 'Close reminders' : 'All reminders'}" title="${open ? 'Close' : 'All reminders'}">${!open && list.length > 1 ? `<span>${list.length}</span>` : ''}${open || list.length ? CHEV : PLUS}</button>`;
  if (open) hint();
}

function paintNudge(list) {
  clearTimeout(timer);
  const host = api.small() ? document.querySelector('.side-foot') : document.querySelector('.bar-left');
  if (nudge.parentNode !== host) host.insertBefore(nudge, host.querySelector(':scope > #sync-btn, :scope > #ambient')?.nextSibling || null);
  const { show: soon, more } = turns($('rail').getClientRects().length && !api.small() ? [] : list);
  $('app').classList.toggle('nudging', !!soon.length);
  nudge.hidden = !soon.length;
  if (!soon.length) { nudge.innerHTML = shown = ''; return; }
  // A reminder that has just come due takes the spot at once.
  const top = soon[0], fresh = top.at <= Date.now() && Date.now() - top.at < 6e4;
  const i = fresh ? 0 : Math.max(0, soon.findIndex(t => keyOf(t) === shown)), busy = nudge.matches(':hover, :focus-within') || document.hidden;
  const go = !fresh && !busy && soon.length > 1 && shown && Date.now() - turned >= TURN - 50;
  const t = soon[go ? (i + 1) % soon.length : i], html = `<button class="rem-tick" data-do="tick" aria-label="Done: ${esc(t.text)}"></button><button class="rem-text" data-do="show" title="${about(t)}"><span>${esc(t.text)}</span><time>${when(t.at)}</time>${more ? `<i aria-label="${more} more">+${more}</i>` : ''}</button>`;
  if (keyOf(t) !== shown) {
    shown = keyOf(t);
    turned = Date.now();
    if (!api.calm()) nudge.animate([{ opacity: 0 }, { opacity: 1 }], 220);
  }
  // While it is held (the pointer on it, the window hidden) look again in a second.
  if (soon.length > 1) timer = setTimeout(paint, Math.max(1000, turned + TURN - Date.now()));
  nudge.className = `nudge${tone(t)}`;
  nudge.dataset.rid = t.n.id;
  nudge.dataset.rl = t.line;
  nudge.dataset.ra = t.also?.map(c => c.n.id + ':' + c.line).join(' ') || '';
  if (nudge._html !== html || !nudge.firstChild) nudge.innerHTML = nudge._html = html;
}

export function paint() {
  if (!api) return;
  const list = order(api.rows());
  if ($('rail').getClientRects().length) paintBox(list);
  paintNudge(list);
}

function setOpen(v) {
  open = v;
  try { localStorage.setItem(OPEN, v ? '1' : '0'); } catch {}
  paint();
}

const type = () => matchMedia('(pointer: coarse)').matches || box.querySelector('input').focus({ preventScroll: true });
export function show(add = false) { setOpen(true); if (add) type(); }

async function click(e) {
  const b = e.target.closest('[data-do]'), r = e.target.closest('[data-rid]');
  if (!b) return;
  const id = r?.dataset.rid, line = r && +r.dataset.rl, act = b.dataset.do, also = (r?.dataset.ra || '').split(' ').filter(Boolean).map(c => [c.split(':')[0], +c.split(':')[1]]);
  if (act === 'tick') {
    // The next one slides under the pointer: a double click must not tick that too.
    if (Date.now() < hold) return;
    hold = Date.now() + 700;
    r.classList.add('done');
    setTimeout(() => api.tick(id, line, also), 240);
  } else if (act === 'open') api.open(id, line);
  else if (act === 'show') api.show(id, line);
  else if (act === 'later') api.later(id, line, b.getBoundingClientRect());
  else if (act === 'toggle') { setOpen(!open); if (open) type(); }
  else if (act === 'when') { const v = await api.pick(b.getBoundingClientRect(), hint()); if (typeof v === 'number') { picked = v; hint(); } type(); }
}

// Nothing a locked vault hides may stay on screen.
export function clear() {
  if (!api) return;
  clearTimeout(timer);
  box.querySelector('input').value = shown = '';
  box.querySelector('.rem-list').innerHTML = box.querySelector('.rem-dock').innerHTML = nudge.innerHTML = nudge._html = '';
  nudge.hidden = true;
  $('app').classList.remove('nudging');
}

export function start(given) {
  api = given;
  box = $('reminders');
  nudge = $('nudge');
  for (const e of [box, nudge]) e.addEventListener('click', click);
  const inp = box.querySelector('input');
  inp.oninput = () => { picked = 0; hint(); };
  box.querySelector('form').onsubmit = e => {
    e.preventDefault();
    const text = inp.value.trim(), v = hint();
    if (!text) return;
    inp.value = '';
    picked = 0;
    api.add(text, v);
    paint();
  };
  box.addEventListener('keydown', e => { if (e.key === 'Escape' && open && box.contains(document.activeElement)) { e.preventDefault(); e.stopPropagation(); setOpen(false); box.querySelector('.rem-tog').focus({ preventScroll: true }); } });
  let was = '';
  new MutationObserver(() => { const now = ['no-rail', 'no-side', 'home-page', 'tasks-page', 'tidy-page'].map(c => +$('app').classList.contains(c)).join(''); if (now !== was) { was = now; paint(); } }).observe($('app'), { attributes: true, attributeFilter: ['class'] });
  setInterval(paint, 30000);
  document.addEventListener('visibilitychange', () => document.hidden || paint());
}
