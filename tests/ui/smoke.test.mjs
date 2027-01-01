// Interface smoke test: `npm run test:ui`. Real Chrome or Edge, headless, real taps and drags. One check: `node --test --test-name-pattern=swip tests/ui/smoke.test.mjs`.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { launch, openPage, sleep } from './browser.mjs';

const PHONE = { name: 'phone', width: 375, height: 812, phone: true }, DESK = { name: 'desktop', width: 1280, height: 800, phone: false };
const errors = [];
let browser, opened = 0;

before(async () => { browser = await launch(); });
after(() => browser?.stop());

// Runs in the page, against the same module the app uses.
async function seed() {
  const store = await import('/js/store.js'), folders = ['', 'Work', 'Work/Plans', 'Recipes', ''], min = 60000;
  for (let i = 0; i < 40; i++) {
    const at = Date.now() - (i + 1) * 47 * min;
    store.create({ body: `# Sample note ${i + 1}\n\nA line of text for note ${i + 1}. #${i % 2 ? 'home' : 'work'}\n${i % 5 ? '' : '\n- [ ] A task to do\n- [x] A task done\n'}`, folder: folders[i % 5], color: i < 36 ? null : 'archived', created: at, updated: at });
  }
  await store.flush();
}

async function app(size) {
  const page = await openPage(browser, { ...size, init: "localStorage.setItem('npplus.onboarded', '1')", onError: e => errors.push(`${size.name}: ${e}`) });
  opened++;
  try {
    const booted = () => page.until('the app to start', () => document.readyState === 'complete' && !document.getElementById('app')?.classList.contains('loading') && navigator.serviceWorker.ready.then(() => true));
    await page.go(browser.origin);
    await booted();
    await page.run(seed);
    await page.reload();
    await booted();
  } catch (e) { await page.close(); throw e; }
  return page;
}

const check = (name, sizes, fn) => {
  for (const size of sizes) test(`${name} (${size.name}, ${size.width}x${size.height})`, { timeout: 60000 }, async () => {
    const page = await app(size);
    try { await fn(page, size); } finally { await page.close(); }
  });
};

const ROW = '#list .row[data-id]';
const note = (page, id) => page.run(async i => { const { pinned, deleted } = (await import('/js/store.js')).notes.get(i); return { pinned, deleted }; }, id);
const notesTab = async page => { await page.tap('#mnav [data-m=notes]'); return page.spot(ROW); };
const openNote = async page => {
  await notesTab(page);
  await page.tap(ROW);
  await page.spot('#live');
};

check('no Settings page is blank with Show advanced off', [PHONE, DESK], async (page, { phone }) => {
  await page.tap(phone ? '#mnav [data-m=settings]' : '#settings-btn');
  await page.spot('#dlg-nav .dnav');
  assert.equal(await page.run(() => document.getElementById('adv-on').getAttribute('aria-checked')), 'false', 'Show advanced starts off');
  const panes = await page.run(() => [...document.querySelectorAll('#dlg-nav .dnav')].filter(b => b.getClientRects().length).map(b => b.dataset.pane));
  assert.ok(panes.length >= 10, `only ${panes.length} pages listed: ${panes}`);
  const blank = [];
  for (const pane of panes) {
    await page.run(p => document.querySelector(`#dlg-nav [data-pane="${p}"]`).click(), pane);
    await sleep(60);
    // A page's title and its group headings alone still count as blank.
    const shown = await page.run(p => [...document.querySelectorAll(`#settings .dlg-pane[data-pane="${p}"] *`)].some(e =>
      !e.closest('.pane-head, .sgroup') && (e.matches('button, input, select, textarea') || [...e.childNodes].some(n => n.nodeType === 3 && n.data.trim()))
      && e.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && e.getBoundingClientRect().height > 0), pane);
    if (!shown) blank.push(pane);
  }
  assert.deepEqual(blank, [], 'blank Settings pages');
});

// Compares what is painted, so it doesn't matter how the highlight is drawn. The spot is inside the row's padding, clear of its text and outline;
// it is found again each time, since the list moves up when the selection bar opens.
async function highlights(page, sel, pick) {
  const { id } = await page.spot(sel), row = `${sel}:is([data-id="${id}"], [data-note="${id}"])`;
  const paint = async () => { const { left, y } = await page.spot(row); return page.pixel(left + 5, y); };
  const plain = await paint();
  await pick(row);
  await page.until('the row to be selected', s => document.querySelector(s)?.classList.contains('picked'), row);
  let now;
  for (const end = Date.now() + 3000; Date.now() < end; await sleep(60)) {
    now = await paint();
    if (Math.max(...now.map((c, i) => Math.abs(c - plain[i]))) >= 6) return;
  }
  assert.fail(`a selected row looks like any other: rgb(${plain}) before, rgb(${now}) selected`);
}

check('selected notes in the list stand out', [PHONE, DESK], async (page, { phone }) => {
  if (phone) await notesTab(page);
  else await page.tap('[data-nav=archive]');
  await highlights(page, ROW, async row => {
    if (phone) {
      await page.tap(row, { hold: 650 });
      const at = await page.until('Select in the long-press menu', () => {
        const b = [...document.querySelectorAll('#ctxmenu button')].find(x => x.textContent.trim() === 'Select');
        if (!b) return;
        b.scrollIntoView({ block: 'nearest' });
        return (b.id = 'pick-this');
      });
      await sleep(300);
      await page.tap('#' + at);
    } else { await page.tap(row, { ctrl: true }); await page.hover(900, 400); }
  });
});

check('selected notes in the folder tree stand out', [DESK], async page => {
  await highlights(page, '#nav-folders .nt', async row => {
    await page.tap(row, { ctrl: true });
    await page.hover(900, 400);
  });
});

check('swiping a note right pins it and left trashes it', [PHONE], async page => {
  const first = await notesTab(page);
  assert.equal((await note(page, first.id)).pinned, false);
  await page.drag({ x: 120, y: first.y }, 170, 4);
  await page.until('the note swiped right to be pinned', async id => (await import('/js/store.js')).notes.get(id).pinned, first.id);
  const other = await page.spot(`${ROW}:not([data-id="${first.id}"])`);
  await page.drag({ x: 300, y: other.y }, -170, 4);
  await page.until('the note swiped left to be trashed', async id => (await import('/js/store.js')).notes.get(id).deleted, other.id);
  await page.until('the trashed note to leave the list', id => ![...document.querySelectorAll('#list .row')].some(r => r.dataset.id === id && r.getClientRects().length), other.id);
  assert.equal((await note(page, first.id)).deleted, false);
});

check('pulling the list down opens the palette', [PHONE], async page => {
  const { x, y } = await notesTab(page);
  await page.drag({ x, y }, 4, 180);
  await page.spot('#p-input');
});

check('the note menu fits the screen and drags away', [PHONE], async (page, { width, height }) => {
  await openNote(page);
  await page.tap('#m-more');
  const box = await page.spot('#ctxmenu');
  assert.ok(box.left >= 0 && box.top >= 0 && box.right <= width && box.bottom <= height, `the menu is off the screen: ${JSON.stringify(box)}`);
  const cut = await page.run(() => { const m = document.getElementById('ctxmenu'); return m.scrollHeight - m.clientHeight; });
  assert.ok(cut <= 1, `the menu needs ${cut}px of scrolling`);
  await page.drag({ x: width / 2, y: box.top + 40 }, 2, 220);
  await page.until('the menu to close', () => document.getElementById('ctxmenu').hidden);
});

check('Back from a note returns to the notes list', [PHONE], async page => {
  await openNote(page);
  await page.run(() => history.back());
  await page.spot(ROW);
  await page.tap(ROW);
  await page.spot('#live');
  await page.tap('#m-back');
  await page.spot(ROW);
});

check('+ over Tasks opens a new note ready to type in', [PHONE], async page => {
  const had = await page.run(async () => (await import('/js/store.js')).live().map(n => n.id));
  await page.tap('#mnav [data-m=due]');
  await page.spot('#todos h3');
  await page.tap('#mnav [data-m=new]');
  await page.until('the editor to be focused', () => document.getElementById('todos').hidden && document.activeElement?.matches('#live, #live *, #editor'));
  await page.spot('#live');
  await page.type('Typed at once');
  await page.until('the typed text to reach a new note', async ids => (await import('/js/store.js')).live().some(n => !ids.includes(n.id) && n.body.includes('Typed at once')), had);
});

// Four filed recipes, two loose notes like them, one loose note like nothing, and one tag spelled two ways.
const mess = page => page.run(async () => {
  const store = await import('/js/store.js'), at = Date.now() - 3 * 864e5;
  const add = (title, text, folder = '') => store.create({ body: `# ${title}\n\n${text}`, folder, created: at, updated: at }).id;
  add('Tomato soup', 'Fry garlic and onion, add basil, simmer. #cooking', 'Recipes');
  add('Garlic bread', 'Butter, garlic, basil, a hot oven. #cooking', 'Recipes');
  add('Onion tart', 'Onion, butter and flour, bake in the oven. #cook', 'Recipes');
  add('Risotto', 'Onion, butter, simmer and stir. #cooks', 'Recipes');
  return { like: [add('Pasta bake', 'Garlic, onion and basil, then the oven.'), add('Focaccia', 'Flour, garlic and butter, a hot oven.')], odd: add('Router', 'Upstairs box blinks amber, unplug it.') };
});
const folderOf = (page, id) => page.run(async i => (await import('/js/store.js')).notes.get(i).folder, id);

check('Tidy up files loose notes where they belong, and Undo puts them back', [PHONE, DESK], async (page, { phone }) => {
  const { like, odd } = await mess(page);
  if (phone) { await notesTab(page); await page.tap('#fchips [data-view=folders]'); }
  await page.tap('#nav [data-nav=tidy]');
  await page.spot('#ty-list h4');
  const plan = await page.run(() => [...document.querySelectorAll('.ty-grp')].map(g => [g.querySelector('b').textContent, [...g.querySelectorAll('[data-id]')].map(r => r.dataset.id)]));
  const recipes = plan.find(([f]) => f === 'Recipes');
  assert.ok(like.every(id => recipes?.[1].includes(id)), `suggested: ${JSON.stringify(plan)}`);
  assert.ok(!plan.some(([, ids]) => ids.includes(odd)), 'a note like nothing else got a folder');
  assert.ok(await page.run(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('#ty-list *')].every(e => e.getBoundingClientRect().right <= innerWidth + 1)), 'Tidy up is wider than the screen');
  await page.run(id => document.querySelector(`.ty-row[data-id="${id}"]`).scrollIntoView({ block: 'center' }), like[0]);
  await page.tap(`.ty-row[data-id="${like[0]}"] [data-do=look]`);
  await page.spot('#peek-title');
  await page.tap('#peek-close');
  await page.until('the preview to close and Tidy up to stay', () => document.getElementById('peek').hidden && !document.getElementById('tidy').hidden);
  await page.run(() => [...document.querySelectorAll('.ty-grp')].find(g => g.querySelector('b').textContent === 'Recipes').querySelector('[data-do=file]').click());
  await page.until('the notes to be filed', async ids => { const { notes } = await import('/js/store.js'); return ids.every(i => notes.get(i).folder === 'Recipes'); }, like);
  await page.tap('#toast button');
  await page.until('Undo to put them back', async ids => { const { notes } = await import('/js/store.js'); return ids.every(i => notes.get(i).folder === ''); }, like);
  assert.equal(await folderOf(page, odd), '');
});

check('a chip under a search leaves the notes it counts', [PHONE, DESK], async (page, { phone }) => {
  await mess(page);
  if (phone) { await notesTab(page); await page.tap('#q'); } else await page.tap('#find-btn');
  await page.type('garlic');
  const box = phone ? '#q-narrow' : '#p-narrow', chip = `${box} [data-more="in:Recipes"]`;
  await page.spot(chip);
  const n = await page.run(s => +document.querySelector(s + ' i').textContent, chip);
  await page.tap(chip);
  await page.spot(`${box} [data-drop="in:Recipes"]`);
  assert.equal(n, 2);
  const shown = () => page.run(p => p ? document.getElementById('count').textContent : [...document.querySelectorAll('#p-list .pal-grp')].map(e => e.textContent).join(), phone);
  assert.match(await shown(), phone ? /^2 found/ : /Notes · 2/);
  await page.tap(`${box} [data-drop]`);
  await page.spot(chip);
});

check('the tag and folder pickers open under their button from the first frame', [DESK], async page => {
  await page.calm();
  for (const kind of ['tag', 'folder']) for (const typed of [false, true]) {
    await page.spot(`#props [data-p=${kind}]`);
    if (typed) {
      await page.run(() => { document.getElementById('live').focus(); getSelection().selectAllChildren(document.querySelector('#live .blk:last-child')); getSelection().collapseToEnd(); });
      await page.type(' typed');
    }
    // Read in the same task as the click, so this is what the first frame paints.
    const [btn, pal] = await page.run(k => {
      const b = document.querySelector(`#props [data-p=${k}]`), at = b.getBoundingClientRect().toJSON();
      b.click();
      return [at, document.querySelector('#palette .pal').getBoundingClientRect().toJSON()];
    }, kind);
    const what = `${kind} picker${typed ? ' after typing' : ''}: ${JSON.stringify(pal)}`;
    assert.equal(Math.round(pal.width), 264, what);
    assert.ok(Math.abs(pal.left - btn.left) < 2 && pal.top > btn.bottom && pal.top < btn.bottom + 20, what);
    await page.run(() => document.querySelector('#palette .dim').click());
    await page.until('the picker to close', () => document.getElementById('palette').hidden);
  }
});

check('nothing half set up shows while the app starts', [PHONE, DESK], async page => {
  const seen = await page.run(() => {
    const app = document.getElementById('app');
    app.classList.add('booting', 'loading');
    return [...app.querySelectorAll('.capbar *, .side *, .rail *, .etools *, .status *')].filter(e => e.matches('button, input, h2, h3, h4') && e.checkVisibility({ visibilityProperty: true })).map(e => e.id || e.className || e.textContent);
  });
  assert.deepEqual(seen, []);
});

// A desktop window narrower than 900px used to swap to the tablet's floating sidebar with big buttons (build 248).
check('a small window keeps the main layout', [DESK], async page => {
  const look = () => page.run(() => {
    const box = s => document.querySelector(s).getBoundingClientRect(), side = getComputedStyle(document.querySelector('.side')), row = getComputedStyle(document.querySelector('#nav .nv.nt'));
    return {
      style: [side.position, side.borderRadius, side.boxShadow, row.fontSize, row.minHeight, ...['.side-new', '#side-new', '.side .search'].map(s => box(s).height), getComputedStyle(document.querySelector('#side-new')).backgroundColor].join(' | '),
      covers: Math.round(box('.side').right - box('#main').left), page: Math.round(box('#main').width), spill: document.documentElement.scrollWidth - innerWidth,
      scrim: getComputedStyle(document.querySelector('.scrim')).display,
    };
  });
  const shown = () => page.run(() => ['.side', '.rail'].map(s => document.querySelector(s).getClientRects().length > 0));
  await page.tap('#nav .nv.nt');
  await page.spot('#live');
  await page.tap('#rail-btn');
  assert.deepEqual(await shown(), [true, true], 'both panes fit at full size');
  const full = await look();
  for (const [w, h] of [[900, 700], [773, 422], [720, 480]]) {
    await page.resize(w, h);
    await page.until(`the inspector to give way at ${w}px`, () => !document.querySelector('.rail').getClientRects().length);
    const now = await look();
    assert.equal(now.style, full.style, `sidebar at ${w}x${h}`);
    assert.ok(now.covers <= 1 && now.page >= 400 && now.spill <= 0 && now.scrim === 'none', `${w}x${h}: ${JSON.stringify(now)}`);
  }
  const cut = where => page.run(w => {
    const m = document.getElementById('main').getBoundingClientRect(), out = r => r.width && r.height && (r.left < m.left - 1 || r.right > m.right + 1);
    return [...document.querySelectorAll(w)].filter(e => out(e.getBoundingClientRect())).map(e => e.id || e.className);
  }, where);
  await page.tap('#nav [data-nav=tasks]');
  await page.spot('#todos.page #td-new');
  assert.deepEqual(await cut('#todos .tdlg :is(div, h3, form, button, input)'), [], 'Tasks fits beside the sidebar');
  await page.run(() => document.querySelector('#nav .nv.nt').click());
  await page.until('Tasks to close', () => document.getElementById('todos').hidden);
  assert.ok(await page.run(() => { const s = document.getElementById('tabs').getBoundingClientRect(), t = document.querySelector('#tabs .tab.on').getBoundingClientRect(); return t.left >= s.left - 1 && t.right <= s.right + 1; }), 'the open note\'s tab shows whole');
  await page.tap('#rail-btn');
  assert.deepEqual(await shown(), [false, true], 'the inspector takes the sidebar\'s place');
  await page.tap('#side-btn');
  assert.deepEqual(await shown(), [true, false], 'and the sidebar takes it back');
  await page.tap('#rail-btn');
  await page.resize(1280, 800);
  await page.until('both panes to come back', () => ['.side', '.rail'].every(s => document.querySelector(s).getClientRects().length));
});

// Last on purpose: it covers everything the checks above did.
// Overdue, due soon and far off, each in its own note, with a note open behind them.
const remind = page => page.run(async () => {
  const store = await import('/js/store.js'), ui = await import('/js/ui.js'), { stamp } = await import('/js/remind.js'), H = 36e5;
  const mk = (title, text, at) => store.create({ body: `# ${title}\n\n- [ ] ${text} @remind ${stamp(Date.now() + at)}`, folder: '' });
  mk('House', 'Pay rent', -3 * H);
  mk('Trips', 'Book the train', 26 * H);
  mk('Papers', 'Renew passport', 20 * 24 * H);
  await store.flush();
  ui.openNote(store.create({ body: '# Page behind\n\nWords.', folder: '' }).id);
});
const nudge = page => page.run(() => { const n = document.getElementById('nudge'); return n.checkVisibility() ? n.querySelector('.rem-text span').textContent : ''; });
// Each has the spot for eight seconds, longer than `until` waits.
const turn = async (page, text) => { for (const end = Date.now() + 12000; await nudge(page) !== text; await sleep(100)) assert.ok(Date.now() < end, `"${text}" never took its turn`); };
const railOpen = page => page.run(() => document.getElementById('rail').getClientRects().length > 0);

check('the next reminder takes the greeting\'s place while the right panel is closed', [DESK], async page => {
  const width = () => page.run(() => document.querySelector('.bar-left').offsetWidth + document.querySelector('.capbar').offsetHeight);
  assert.equal(await nudge(page), '', 'nothing due, nothing shown');
  const before = await width();
  await remind(page);
  await page.until('the overdue reminder', () => document.querySelector('#nudge .rem-text span')?.textContent === 'Pay rent');
  assert.equal(await width(), before, 'the bar must not grow');
  assert.equal(await page.run(() => document.getElementById('hello').checkVisibility()), false, 'the greeting steps aside');
  assert.ok(await page.run(() => { const r = document.getElementById('nudge').getBoundingClientRect(), g = document.getElementById('greet').getBoundingClientRect(), e = document.querySelector('#nudge .rem-text').getBoundingClientRect(); return e.width > 40 && r.right <= g.left + 1 && document.elementFromPoint(e.left + 8, e.top + 14)?.closest('#nudge'); }), 'readable, clickable, clear of the clock');
  await turn(page, 'Book the train');
  // Back to the first: the one three weeks off never shows here.
  const seen = new Set();
  for (const end = Date.now() + 9000; Date.now() < end && !seen.has('Pay rent'); await sleep(100)) seen.add(await nudge(page));
  assert.deepEqual([...seen], ['Book the train', 'Pay rent']);
  await page.tap('#side-btn');
  await page.until('the sidebar to close', () => document.getElementById('app').classList.contains('no-side'));
  const tabs = () => page.run(() => document.getElementById('tabs').getBoundingClientRect().left);
  const left = await tabs();
  await turn(page, 'Book the train');
  assert.equal(await tabs(), left, 'the tabs must not shift at a turn');
  await page.tap('#side-btn');
  await page.tap('#nudge .rem-text');
  await page.until('the right panel', () => document.getElementById('rail').getClientRects().length && document.querySelectorAll('.rem-list .rem-row').length === 3);
  assert.equal(await nudge(page), '', 'the panel lists them, so the small one goes');
  assert.ok(await page.run(() => document.getElementById('hello').checkVisibility()), 'the greeting is back');
  await page.tap('#rail-btn');
  await page.until('the small one again', () => document.getElementById('nudge').checkVisibility());
  await page.tap('#nudge .rem-tick');
  await page.until('the tick to be saved', async () => (await import('/js/store.js')).live().some(n => /\[x\] Pay rent/.test(n.body)));
  await page.until('the next one', () => document.querySelector('#nudge .rem-text span')?.textContent === 'Book the train');
});

check('the right panel lists every reminder, adds, moves and folds', [DESK], async page => {
  await remind(page);
  await page.tap('#rail-btn');
  await page.until('three rows', () => document.querySelectorAll('.rem-list .rem-row').length === 3);
  assert.deepEqual(await page.run(() => [...document.querySelectorAll('.rem-list .rem-text')].map(e => e.textContent)), ['Pay rent', 'Book the train', 'Renew passport']);
  assert.equal(await page.run(() => document.querySelector('.rem-n').textContent), '1');
  await page.tap('.rem-add input');
  await page.type('Call mum tomorrow 5pm');
  assert.equal(await page.run(() => document.querySelector('.rem-when').textContent), 'Tomorrow 5:00 PM');
  await page.run(() => document.querySelector('.rem-add').requestSubmit());
  await page.until('the new one in the list', () => [...document.querySelectorAll('.rem-list .rem-text')].some(e => e.textContent === 'Call mum'));
  assert.ok(await page.run(async () => (await import('/js/store.js')).live().some(n => /- \[ \] Call mum @remind \d{4}-\d\d-\d\d 17:00/.test(n.body))), 'saved as an ordinary @remind to-do');
  const foot = () => page.run(() => Math.abs(document.getElementById('reminders').getBoundingClientRect().bottom - document.getElementById('rail').getBoundingClientRect().bottom));
  assert.ok(await foot() < 2, 'sits at the foot of the panel');
  await page.tap('.rem-tog');
  await page.until('one line', () => !document.querySelector('.rem-up').checkVisibility() && document.querySelectorAll('.rem .rem-row').length === 1);
  assert.ok(await foot() < 2);
  await page.run(async () => (await import('/js/store.js')).flush());
  await page.reload();
  await page.until('the fold to be remembered', () => !document.getElementById('app').classList.contains('loading') && document.querySelectorAll('.rem .rem-row').length === 1);
  await page.tap('.rem-dock .rem-text');
  await page.until('its note', () => /House/.test(document.querySelector('#tabs .tab.on')?.textContent || ''));
});

check('Home and Tasks have no right panel, so the reminder opens its note', [DESK], async page => {
  await remind(page);
  await page.run(async () => { const { stamp } = await import('/js/remind.js'); (await import('/js/store.js')).create({ body: `# Older\n\n- [ ] Three days late @remind ${stamp(Date.now() - 72 * 36e5)}`, folder: '' }); });
  await page.run(async () => { const { stamp } = await import('/js/remind.js'); (await import('/js/store.js')).create({ body: '# Backlog\n\n' + [4, 5, 6, 7].map(d => `- [ ] Old job ${d} @remind ${stamp(Date.now() - d * 864e5)}`).join('\n'), folder: '' }); });
  await page.until('how many more are waiting', () => document.querySelector('#nudge .rem-text i')?.textContent === '+2');
  await page.tap('#home-tab');
  await page.until('it on Home', () => document.getElementById('app').classList.contains('home-page') && document.getElementById('nudge').checkVisibility());
  await page.tap('#nudge .rem-text');
  await page.until('its note', () => /House/.test(document.querySelector('#tabs .tab.on')?.textContent || ''));
  assert.equal(await railOpen(page), false);
});

check('the next reminder sits at the foot of the notes list', [PHONE], async page => {
  await remind(page);
  await notesTab(page);
  await page.until('it', () => document.querySelector('#nudge .rem-text span')?.textContent === 'Pay rent' && document.getElementById('nudge').checkVisibility());
  assert.ok(await page.run(() => { const e = document.querySelector('#nudge .rem-text').getBoundingClientRect(); return e.width > 60 && e.right <= innerWidth && document.elementFromPoint(e.left + 20, e.top + e.height / 2)?.closest('#nudge'); }), 'on screen and not covered');
  await page.tap('#nudge .rem-text');
  await page.until('the list', () => document.getElementById('rail').getClientRects().length && document.querySelectorAll('.rem-list .rem-row').length === 3);
});

test('no uncaught errors in the console', async () => {
  if (!opened) for (const size of [PHONE, DESK]) await (await app(size)).close();
  assert.deepEqual([...new Set(errors)], []);
});
