
const CHECK = '<svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
const VALUE = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value');
const phone = () => matchMedia('(max-width: 700px)').matches;
let cur = null;
let layer = { open() {}, closed() {} };
export const setLayer = (open, closed) => (layer = { open, closed });

export function enhance(root = document) {
  root.querySelectorAll('.spick select').forEach(wrap);
}

function wrap(sel) {
  if (sel.dataset.pick) return;
  sel.dataset.pick = '1';
  const name = sel.getAttribute('aria-label') || sel.closest('.srow')?.querySelector('.sinfo h3')?.textContent || '';
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'pick-btn';
  btn.dataset.name = name;
  btn.setAttribute('aria-haspopup', 'listbox');
  btn.setAttribute('aria-expanded', 'false');
  sel.before(btn);
  sel.hidden = true;
  sel.tabIndex = -1;
  const label = () => {
    const o = sel.selectedOptions[0];
    btn.textContent = o ? o.textContent : '';
    btn.setAttribute('aria-label', name + (o ? ': ' + o.textContent : ''));
  };
  Object.defineProperty(sel, 'value', { configurable: true, get() { return VALUE.get.call(this); }, set(v) { VALUE.set.call(this, v); label(); } });
  new MutationObserver(label).observe(sel, { childList: true, subtree: true, characterData: true });
  sel.addEventListener('change', label);
  btn.addEventListener('click', e => { e.preventDefault(); cur?.sel === sel ? close() : open(sel, btn); });
  btn.addEventListener('keydown', e => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (!cur) open(sel, btn); }
  });
  label();
}

function open(sel, btn) {
  close();
  const touch = phone();
  const opts = [...sel.options].filter(o => !o.hidden && !o.disabled);
  const pop = document.createElement('div');
  pop.className = 'pick' + (touch ? ' pick-touch' : '');
  pop.setAttribute('role', 'listbox');
  pop.setAttribute('aria-label', btn.dataset.name);
  opts.forEach((o, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.dataset.i = i;
    b.setAttribute('role', 'option');
    b.setAttribute('aria-selected', String(o.selected));
    b.innerHTML = CHECK;
    b.append(Object.assign(document.createElement('span'), { textContent: o.textContent }));
    pop.append(b);
  });
  let scrim = null;
  if (touch) {
    scrim = Object.assign(document.createElement('div'), { className: 'pick-scrim' });
    scrim.addEventListener('click', close);
    document.body.append(scrim);
  }
  document.body.append(pop);
  place(pop, btn.closest('.spick') || btn);
  btn.setAttribute('aria-expanded', 'true');
  cur = { sel, btn, pop, scrim };
  if (touch) layer.open();
  pop.addEventListener('click', e => { const b = e.target.closest('[data-i]'); if (b) choose(opts[+b.dataset.i].value); });
  pop.addEventListener('keydown', keys);
  const on = pop.querySelector('[aria-selected="true"]') || pop.querySelector('[data-i]');
  on?.focus({ preventScroll: true });
  on?.scrollIntoView({ block: 'nearest' });
}

function place(pop, anchor) {
  const r = anchor.getBoundingClientRect();
  const vv = window.visualViewport;
  const top0 = vv ? vv.offsetTop : 0, bottom = vv ? vv.offsetTop + vv.height : innerHeight;
  const width = vv ? vv.offsetLeft + vv.width : innerWidth;
  pop.style.minWidth = r.width + 'px';
  const w = pop.offsetWidth, h = pop.offsetHeight;
  const below = bottom - r.bottom - 8;
  const top = below >= h || below >= r.top - top0 - 8 ? r.bottom + 6 : r.top - 6 - h;
  pop.style.left = Math.max(8, Math.min(r.right - w, width - w - 8)) + 'px';
  pop.style.top = Math.max(top0 + 8, Math.min(top, bottom - h - 8)) + 'px';
  pop.toggleAttribute('data-up', top < r.top);
}

function choose(v) {
  const { sel, btn } = cur;
  close();
  btn.focus({ preventScroll: true });
  if (v === sel.value) return;
  sel.value = v;
  sel.dispatchEvent(new Event('change', { bubbles: true }));
}

function keys(e) {
  e.stopPropagation();
  const items = [...cur.pop.querySelectorAll('[data-i]')];
  const i = items.indexOf(document.activeElement);
  const go = k => { e.preventDefault(); items[(k + items.length) % items.length].focus(); };
  if (e.key === 'Escape') { e.preventDefault(); const b = cur.btn; close(); b.focus({ preventScroll: true }); }
  else if (e.key === 'ArrowDown') go(i + 1);
  else if (e.key === 'ArrowUp') go(i - 1);
  else if (e.key === 'Home') go(0);
  else if (e.key === 'End') go(items.length - 1);
  else if (e.key === 'Tab') close();
}

export function close() {
  if (!cur) return;
  const { pop, scrim, btn } = cur;
  cur = null;
  pop.remove();
  scrim?.remove();
  btn.setAttribute('aria-expanded', 'false');
  if (scrim) layer.closed();
}

addEventListener('pointerdown', e => {
  if (cur && !cur.scrim && !cur.pop.contains(e.target) && !cur.btn.contains(e.target)) close();
}, true);
addEventListener('scroll', e => { if (cur && !cur.scrim && !cur.pop.contains(e.target)) close(); }, true);
addEventListener('resize', () => cur && !cur.scrim && close());
