import { bindClaude } from './claude-folder.js';
import * as session from './browser-session.js';
import { allNotes, wipeLocal, wipeOld } from './idb.js';
import * as spaces from './spaces.js';
import * as store from './store.js';
import * as ui from './ui.js';
import { ICON } from './icons.js';
import * as sync from './sync.js';
import * as vault from './crypto.js';
import * as desktop from './desktop.js';
import * as update from './update.js';
import * as remind from './remind.js';
import * as history from './history.js';
import * as files from './files.js';
import * as attach from './attach.js';
import * as peer from './peer.js';
import * as live from './live.js';
import * as mirror from './mirror.js';
import { pool, titled as fileText, sameName, fold, adopt, copySets, combine } from './match.js';
import { render, setRemoteImages } from './md.js';
import { BUILD, CHANGE } from './build.js';

let claude = null;
const $ = id => document.getElementById(id);

const SEED = (k = id => (ui.keymap()[id] || '').replace(/\+(?!$)/g, ' '), touch = matchMedia('(pointer: coarse)').matches) => [
  `# Welcome to Natino

Jot anything. Notes save themselves, and every note is plain Markdown underneath.

## Write without syntax
- Type / on an empty line for headings, lists, to-dos, code, tables and more
- Or type Markdown shortcuts: # for a heading, - for a list, [] for a to-do, > for a quote
- **Bold**, *italic*, \`code\` and ==highlight== format as soon as you close them
- Type [[ to link a note, like [[${touch ? 'Touch tips' : 'Keyboard shortcuts'}]], and # to tag one, like #welcome

## Try it
- [ ] ${touch ? 'Tap +' : `Press ${k('new')}`} and jot something down
- [ ] Select some text to see the format bar
- [x] Open this note

> Want the Markdown? Switch to Markdown ${touch ? 'from the ⋯ menu' : `with ${k('mode')}`}, or export the note as .md from the ⋯ menu.
`,
  touch ? `# Touch tips

#reference

## Notes list
- Swipe a note right to pin it, left to move it to the trash
- Long press a note for its menu, and Select to pick several
- Pull the list down from the top to search notes and commands
- Tap Folders above the list for your folders, tags, Archive and Trash

## In a note
- Tap the text to type: the toolbar sits above the keyboard, and the keyboard button on its right hides it again
- The toolbar's + adds a block, and its dotted grip turns, moves or deletes the one you are in
- Tap with two fingers for the / menu at that line
- Swipe a list item sideways to indent or outdent it
- Pull the note down from the top to search
- ⋯ at the top right has everything else: share, move, history, export

## Moving around
- Swipe the title bar sideways to switch between open notes, tap it to see them all
- Your phone's back gesture closes whatever is on top

Back to [[Welcome to Natino]].
` : `# Keyboard shortcuts

#reference

- [ ] Learn these
- [x] Open this note

| Keys | Action |
|:--|:--|
| ${k('palette')} | Command palette / quick switch |
| ${k('new')} | New note |
| ${k('search')} | Focus search |
| ${k('mode')} | Toggle Live / Source |
| ${k('close-tab')} | Close tab |
| ${k('next-tab')} | Next tab |
| Alt 1-9 | Jump to tab |
| ${k('pin')} | Pin note |
| Ctrl B / Ctrl I | Bold / italic |
| Ctrl Shift K | Wrap in [[link]] |
| ${k('save')} | Force save |
| / in a note | Block menu |
| ${k('today')} | Today's note |

Back to [[Welcome to Natino]].
`,
  `# Scratchpad

#ideas

Anything goes here. Search finds it instantly.
`,
];

let repaint = 0;
function scheduleRepaint() {
  cancelAnimationFrame(repaint);
  repaint = requestAnimationFrame(() => ui.refreshList());
}

const macApp = desktop.on && /Mac/i.test(navigator.userAgent);
async function download(name, text, type = 'text/markdown') {
  if (macApp) {
    try {
      const bytes = text instanceof Blob ? new Uint8Array(await text.arrayBuffer()) : new TextEncoder().encode(text);
      const filename = name.replace(/[^a-zA-Z0-9._ -]/g, '_');
      return await window.__TAURI__.core.invoke('export_document', bytes, { headers: { 'x-natino-name': filename } });
    } catch (e) { ui.toast('Export failed. ' + (e?.message || e), 7000); return false; }
  }
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return true;
}

const CRC = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xEDB88320 ^ n >>> 1 : n >>> 1; return n >>> 0; });
const le = (...f) => {
  const v = new DataView(new ArrayBuffer(f.reduce((s, [, w]) => s + w, 0)));
  f.reduce((i, [x, w]) => (w === 4 ? v.setUint32(i, x, true) : v.setUint16(i, x, true), i + w), 0);
  return new Uint8Array(v.buffer);
};
function zip(entries) {
  const enc = new TextEncoder(), d = new Date(), parts = [], dir = [];
  const time = d.getHours() << 11 | d.getMinutes() << 5 | d.getSeconds() >> 1, date = d.getFullYear() - 1980 << 9 | d.getMonth() + 1 << 5 | d.getDate();
  let off = 0;
  for (const [path, text] of entries) {
    const name = enc.encode(path), data = enc.encode(text), crc = (data.reduce((c, b) => CRC[(c ^ b) & 255] ^ c >>> 8, -1) ^ -1) >>> 0;
    const meta = [[0x800, 2], [0, 2], [time, 2], [date, 2], [crc, 4], [data.length, 4], [data.length, 4], [name.length, 2], [0, 2]];
    parts.push(le([0x04034b50, 4], [20, 2], ...meta), name, data);
    dir.push(le([0x02014b50, 4], [20, 2], [20, 2], ...meta, [0, 2], [0, 2], [0, 2], [0, 4], [off, 4]), name);
    off += 30 + name.length + data.length;
  }
  const size = dir.reduce((s, p) => s + p.length, 0);
  return new Blob([...parts, ...dir, le([0x06054b50, 4], [0, 2], [0, 2], [entries.length, 2], [entries.length, 2], [size, 4], [off, 4], [0, 2])], { type: 'application/zip' });
}

async function protect(ask) {
  if (desktop.on || !navigator.storage?.persist) return true;
  if (await navigator.storage.persisted()) return true;
  return (ask || !/firefox/i.test(navigator.userAgent)) && navigator.storage.persist().catch(() => false);
}

async function paintPersist() {
  const row = $('persist-row');
  row.hidden = desktop.on || !navigator.storage?.persisted;
  if (row.hidden) return;
  const kept = await navigator.storage.persisted();
  $('persist-state').textContent = kept ? 'On · this browser won’t clear your notes to free up space.'
    : 'Off · this browser may clear your notes when the disk fills up (Safari also clears sites you haven’t opened in 7 days). Keep a backup or a Markdown folder too.';
  $('persist-btn').hidden = kept;
}

const slug = s => s.replace(/[^\p{L}\p{N} _-]/gu, '').trim().replace(/\s+/g, '-').slice(0, 60) || 'note';

const choose = opts => new Promise(res => {
  const input = document.createElement('input');
  input.type = 'file';
  Object.assign(input, opts);
  input.onchange = () => res([...input.files]);
  input.click();
});

// Puts a file's text into the notes: into the note it is a copy of when there is one, else a new note.
async function place(free, name, text, { body: ready, folder } = {}) {
  let { head, body } = ready ? { head: false, body: ready } : fileText(name, text);
  const whole = body.length <= files.MAX;
  body = body.slice(0, files.MAX);
  const exact = free.file(name, text, body, folder || ''), note = exact || free.similar(body, folder || '');
  if (!note) return { note: store.create({ body, folder }), head, whole, kind: 'new', conflicts: 0 };
  free.drop(note);
  const was = note.body, doubled = `# ${name}\n\n${text}`.trimEnd();
  let conflicts = 0;
  if (was.trimEnd() === text.trimEnd()) head = false;
  else if (exact && was.trimEnd() === doubled) { if (!head && was.trimEnd() !== body.trimEnd()) adopt(note, { body }); }
  else {
    const top = head && sameName(name, note.title) && /^# [^\n]*\n?\n?/.exec(was)?.[0];
    if (head && !top && !/^# /.test(was)) { head = false; body = text; }
    conflicts = await fold(note, top ? top + text : body, name);
  }
  return { note, head, whole, was, kind: note.body === was ? 'same' : 'merged', conflicts };
}

// A file opened before goes back to its note: with the file's text if only the file changed, merged if both did.
async function reopen(id, f, text) {
  const lk = files.of(id), note = store.notes.get(id), was = note.body, head = lk.head;
  const got = { note, head, whole: true, was, conflicts: 0 };
  if (f.stamp && lk.stamp && f.stamp[0] === lk.stamp[0] && f.stamp[1] === lk.stamp[1]) return { ...got, kind: 'same' };
  const theirs = (head ? /^# [^\n]*\n\n?/.exec(was)?.[0] || '' : '') + text;
  if (theirs.length > files.MAX) return { ...got, whole: false, kind: 'same' };
  if (!files.pending(id)) { if (theirs !== was) adopt(note, { body: theirs }); return { ...got, kind: 'same' }; }
  const conflicts = await fold(note, theirs, f.name);
  return { ...got, conflicts, kind: note.body === was ? 'same' : 'merged' };
}

async function openFiles(list) {
  ui.commit();
  const free = pool(store.live());
  let last = null, count = 0, linked = 0, merged = 0, clash = null;
  for (const f of list) {
    const text = f instanceof File ? f.size <= 20e6 && await f.text() : f.text;
    if (!files.EXT.test(f.name) || typeof text !== 'string' || text.includes('\0')) continue;
    const clean = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
    const id = await files.linked(f);
    if (id) free.drop(store.notes.get(id));
    const { note, head, whole, kind, conflicts } = id ? await reopen(id, f, clean) : await place(free, f.name.replace(/\.[^.]+$/, ''), clean);
    if (kind === 'merged') merged++;
    if (conflicts) clash = note.id;
    if ((f.path || f.handle) && whole) { files.link(note.id, f, head); linked++; }
    last = note;
    count++;
  }
  if (!last) return list.length && ui.toast('Could not open that file. Choose a regular UTF-8 Markdown or text file up to 20 MB.', 6000);
  ui.refreshList();
  ui.openNote(last.id, { focus: true });
  const save = ui.keyText(ui.keymap().save || '');
  if (clash) return ui.toast(`“${store.notes.get(clash).title}” is different here and in the file — pick a version in the note`, 8000, { label: 'Review', run: () => ui.reviewConflict(clash) });
  if (merged) return ui.toast(count === 1 ? `Opened “${last.title}” — the file’s changes joined the note you already had` : `Opened ${count} files — ${merged} joined ${merged === 1 ? 'a note' : 'notes'} you already had`, 5000);
  ui.toast(!linked ? (count === 1 ? `Opened “${last.title}” — it’s saved in Natino now` : `Opened ${count} files — saved in Natino`)
    : `Opened ${count === 1 ? `“${last.title}”` : `${count} files`} — saved in Natino${save ? ` · ${save} writes back to the file` : ''}`, 4000);
}

async function saveFile(id) {
  const lk = files.of(id);
  if (!lk) return;
  ui.commit();
  try {
    await files.save(id).catch(async e => {
      if (!/changed/.test(e?.message || e)) throw e;
      if (!(await ui.modal({ title: `${lk.name} changed on disk`, note: 'Another app edited this file since Natino last read or saved it. Overwriting replaces those edits with this note.', ok: 'Overwrite', danger: true }))) throw 'not overwritten';
      await files.save(id, true);
    });
    ui.paintTabs();
    ui.toast(`Saved to ${lk.name}`);
  } catch (e) {
    ui.toast(`Could not save ${lk.name}: ${e?.message || e}`, 6000);
  }
}

const MEDIA = /\.(png|jpe?g|gif|svg|webp|bmp|pdf|mp3|mp4|m4a|mov|wav|webm|ogg|canvas|excalidraw)$/i;

function fromObsidian(name, text) {
  let body = text.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n'), tags = [], props = '';
  const fm = /^---\n([\s\S]*?)\n---(?:\n|$)/.exec(body);
  if (fm) {
    body = body.slice(fm[0].length);
    const m = /^tags?:[ \t]*(.*)((?:\n[ \t]*-[ \t]*.+)*)/m.exec(fm[1]);
    if (m) tags = (m[1].replace(/^\[|\]$/g, '') + ',' + m[2].replace(/\n[ \t]*-[ \t]*/g, ','))
      .split(/[,\s]+/).map(t => t.replace(/^['"#]+|['"]+$/g, '')).filter(t => /^[\p{L}\p{N}]/u.test(t));
    props = (m ? fm[1].replace(m[0], '') : fm[1]).trim();
  }
  body = body
    .replace(/!\[\[([^\]|#]+)(#[^\]|]*)?(\|[^\]]*)?\]\]/g, (_, t) => MEDIA.test(t.trim()) ? '`' + t.trim() + '`' : `[[${t.trim()}]]`)
    .replace(/\[\[(?:[^\]|]*\/)?([^\]|/#]+?)(?:\.md)?(?:#[^\]|]*)?(\|[^\]]*)?\]\]/g, '[[$1$2]]')
    .replace(/^\s*\n/, '');
  body = fileText(name, body, true).body;
  if (tags.length) body = body.replace(/^([^\n]*)\n?/, (_, top) => `${top}\n\n${[...new Set(tags)].map(t => '#' + t.replace(/\s+/g, '-')).join(' ')}\n`);
  if (props) body = body.replace(/\s*$/, '') + '\n\n```yaml\n' + props + '\n```\n';
  return body.slice(0, 900000);
}

async function beforeImport(n) {
  if (!store.live().length) return false;
  ui.commit();
  return history.snapshot('safety', `Before importing ${n.toLocaleString()} file${n === 1 ? '' : 's'}`).then(() => true, e => { console.error(e); return false; });
}

function imported(msg, ids, snap, merged = [], clash = 0) {
  ui.refreshList();
  if (clash) msg += ` · ${clash} need${clash === 1 ? 's' : ''} you to pick a version`;
  if (!ids.length && !merged.length) return ui.toast(msg, 5000);
  ui.toast(msg + (snap ? ' · snapshot saved first' : ''), 8000, {
    label: 'Undo', run: () => {
      ids.filter(i => store.notes.get(i) && !store.notes.get(i).deleted).forEach(i => { store.remove(i); ui.closeTab(i); });
      ui.refreshList();
      ui.commit();
      merged.filter(m => m.note.body === m.text).forEach(m => adopt(m.note, { body: m.was }));
      ui.toast(ids.length ? `Import undone · ${ids.length.toLocaleString()} note${ids.length === 1 ? '' : 's'} moved to the trash` : 'Import undone', 4000);
    },
  });
}

const tally = (merged, skipped) => (merged ? ` · ${merged} joined ${merged === 1 ? 'a note' : 'notes'} you already had` : '') + (skipped ? ` · ${skipped} already here` : '');

async function importObsidian() {
  const files = await choose({ webkitdirectory: true, multiple: true });
  const md = files.filter(f => /\.md$/i.test(f.name) && !f.webkitRelativePath.split('/').some(p => p.startsWith('.')));
  if (!md.length) return files.length && ui.toast('No Markdown notes in that folder');
  const snap = await beforeImport(md.length);
  ui.toast(`Importing ${md.length} notes…`, 60000);
  const free = pool(store.live()), ids = [], merged = [];
  let skipped = 0, clash = 0;
  for (const f of md) {
    const name = f.name.replace(/\.md$/i, ''), text = await f.text();
    const got = await place(free, name, text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n'), { body: fromObsidian(name, text), folder: store.folderOf(f.webkitRelativePath.split('/').slice(1, -1).join('/')) });
    if (got.kind === 'new') ids.push(got.note.id);
    else if (got.kind === 'merged') merged.push({ ...got, text: got.note.body });
    else skipped++;
    if (got.conflicts) clash++;
  }
  imported(`Imported ${ids.length} note${ids.length === 1 ? '' : 's'} from Obsidian${tally(merged.length, skipped)}`, ids, snap, merged, clash);
}

function importFiles() {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = '.md,.markdown,.txt,.json';
  input.multiple = true;
  input.onchange = async () => {
    if (!input.files.length) return;
    const snap = await beforeImport(input.files.length);
    const ids = [], merged = [], free = pool(store.live()), have = new Set(store.live().map(n => n.body));
    let skipped = 0, files = 0, clash = 0;
    for (const file of input.files) {
      const json = file.name.endsWith('.json');
      if (file.size > (json ? 5e8 : 20e6)) { ui.toast('Too large: ' + file.name); continue; }
      const text = await file.text();
      if (json) {
        let rows;
        try { rows = JSON.parse(text); } catch { ui.toast('Bad JSON in ' + file.name); continue; }
        for (const [aid, a] of Object.entries(rows?.attachments && typeof rows.attachments === 'object' ? rows.attachments : {})) {
          if (typeof a?.data !== 'string') continue;
          try { if (await attach.restore(aid, new Blob([Uint8Array.from(atob(a.data), c => c.charCodeAt(0))]), a.name)) files++; } catch {}
        }
        for (const r of Array.isArray(rows) ? rows : rows?.notes || []) {
          const note = store.clean({ ...r, id: store.uid(), updated: Math.min(+r?.updated > 0 ? +r.updated : Date.now(), Date.now()) });
          if (!note || note.deleted) continue;
          if (have.has(note.body)) { skipped++; continue; }
          have.add(note.body);
          ids.push(store.create(note).id);
        }
      } else {
        const clean = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
        const got = await place(free, file.name.replace(/\.[^.]+$/, ''), clean);
        if (got.kind === 'new') ids.push(got.note.id);
        else if (got.kind === 'merged') merged.push({ ...got, text: got.note.body });
        else skipped++;
        if (got.conflicts) clash++;
      }
    }
    imported(`Imported ${ids.length} note${ids.length === 1 ? '' : 's'}${files ? ` · ${files} attachment${files === 1 ? '' : 's'}` : ''}${tally(merged.length, skipped)}`, ids, snap, merged, clash);
  };
  input.click();
}

async function mergeCopies() {
  ui.commit();
  const found = copySets();
  if (!found.length) return ui.toast('No duplicate notes found', 4000);
  const places = g => [...new Set([g.into, ...g.rest].map(n => n.folder || 'No folder'))].join(', ');
  const chosen = await ui.modal({
    title: `${found.length.toLocaleString()} note${found.length === 1 ? ' has' : 's have'} copies`, ok: 'Merge',
    note: 'Each one becomes a single note with the text of all its copies. The extra copies go to the trash. Untick any that should stay apart.',
    list: found.map(g => ({ label: g.into.title, sub: `${g.rest.length + 1} copies · ${g.same ? 'same text' : 'text differs'} · ${places(g)}` })),
  });
  if (!chosen?.length) return;
  ui.commit();
  const snap = await history.snapshot('safety', 'Before merging duplicate notes').catch(e => (console.error(e), null));
  if (!snap) return ui.toast('Nothing was merged: the safety snapshot could not be saved', 6000);
  const done = [], here = ui.state.active;
  let clash = null, clashes = 0;
  for (const g of chosen.map(i => found[i])) {
    const live = n => store.notes.get(n.id) === n && !n.deleted;
    const rest = g.rest.filter(live);
    if (!live(g.into) || !rest.length) continue;
    const { body, folder, pinned } = g.into, { gone, conflicts } = await combine({ into: g.into, rest });
    done.push({ into: g.into, gone, was: { body, folder, pinned }, now: g.into.body });
    if (conflicts) { clashes++; clash ||= g.into.id; }
  }
  const total = done.reduce((s, d) => s + d.gone.length, 0);
  const home = done.find(d => d.gone.some(n => n.id === here));
  ui.refreshList();
  if (home) ui.openNote(home.into.id);
  const undo = () => {
    ui.commit();
    for (const d of done) {
      if (d.into.body === d.now) adopt(d.into, d.was);
      d.gone.filter(n => store.notes.get(n.id)?.deleted).forEach(n => store.restore(n.id));
    }
    ui.refreshList();
    ui.toast('The copies are back', 4000);
  };
  const said = `Merged ${total.toLocaleString()} extra cop${total === 1 ? 'y' : 'ies'} into ${done.length.toLocaleString()} note${done.length === 1 ? '' : 's'}`;
  ui.toast(said + (clashes ? ` · ${clashes} need${clashes === 1 ? 's' : ''} you to pick a version` : ''), 12000, { label: 'Undo', run: undo });
  if (!clash) return;
  ui.closeSettings();
  ui.reviewConflict(clash);
}

async function handle(cmd, id) {
  const active = store.notes.get(id || ui.state.active);
  switch (cmd) {
    case 'new': {
      const t = store.notes.get(ui.state.newTpl), { tags, pinned } = ui.scopeExtras();
      const note = store.create({ body: (usable(t) ? fillTemplate(t.body) : '# ') + (tags.length ? `\n\n${tags.map(x => '#' + x).join(' ')}` : ''), pinned, folder: ui.newFolder() });
      if (tags.length) ui.stub(note.id, note.body);
      ui.openNote(note.id, { focus: true });
      break;
    }
    case 'today': {
      const note = todayNote();
      ui.openNote(note.id);
      ui.focusEnd();
      break;
    }
    case 'prev-day':
    case 'next-day': {
      const step = cmd === 'next-day' ? 1 : -1, from = dailyAt(active) ?? new Date().setHours(0, 0, 0, 0);
      const days = store.live().filter(n => spaces.has(n) && !store.isTemplate(n) && !store.meta(n).archived && dailyAt(n) !== null)
        .filter(n => (dailyAt(n) - from) * step > 0).sort((a, b) => (dailyAt(a) - dailyAt(b)) * step || b.updated - a.updated);
      if (days[0]) ui.openNote(days[0].id);
      else ui.toast(step > 0 ? 'No later daily note' : 'No earlier daily note');
      break;
    }
    case 'pin':
      if (!active) break;
      store.update(active.id, { pinned: !active.pinned }, { keep: true });
      ui.openNote(active.id);
      ui.toast(active.pinned ? 'Pinned' : 'Unpinned');
      break;
    case 'delete': {
      if (!active) break;
      if (ui.state.scope === 'trash') break;
      if (!ui.lockedOut([active.id]).length) break;
      const id = active.id;
      const title = active.title, next = ui.nextInList(id);
      store.remove(id);
      ui.closeTab(id);
      ui.refreshList();
      ui.afterTrash(next);
      trashed(`Moved “${title}” to the trash`, id);
      break;
    }
    case 'export-note':
      if (active && await confirmExport()) download(slug(active.title) + '.md', active.body);
      break;
    case 'export-pdf': {
      if (!active) break;
      const box = $('print'), title = document.title;
      box.innerHTML = render(active.body);
      document.title = active.title;
      document.body.classList.add('printing');
      addEventListener('afterprint', () => { document.body.classList.remove('printing'); box.innerHTML = ''; document.title = title; }, { once: true });
      setTimeout(print, 50);
      break;
    }
    case 'media':
      insertMedia();
      break;
    case 'attach-file':
      insertMedia(true);
      break;
    case 'open-file':
      try {
        openFiles(files.canPick() ? await files.pick() : await choose({ accept: '.md,.markdown,.mdown,.txt', multiple: true }));
      } catch (e) { ui.toast('Could not open the file: ' + (e?.message || e), 5000); }
      break;
    case 'save-file':
      await saveFile(active?.id);
      break;
    case 'unlink-file':
      if (!active || !files.of(active.id)) break;
      ui.toast(`Unlinked from ${files.of(active.id).name} — the note stays in Natino`);
      files.unlink(active.id);
      ui.paintTabs();
      break;
    case 'import-obsidian':
      await importObsidian();
      break;
    case 'empty-trash':
      await purge(store.trashed().map(n => n.id), 'Empty trash');
      break;
    case 'purge-many':
      await purge(id.filter(i => store.notes.get(i)?.deleted), 'Delete forever');
      break;
    case 'delete-many': {
      const ids = ui.lockedOut(id.filter(i => store.notes.get(i) && !store.notes.get(i).deleted));
      if (!ids.length) break;
      if (ids.length > 20 && !(await ui.modal({
        title: `Move ${ids.length.toLocaleString()} notes to the trash?`, ok: 'Move to trash', danger: true,
        note: 'You can undo straight after, or restore them from the trash later. A snapshot is taken first.',
      }))) break;
      if (ids.length > 20) await ui.bulkSnapshot(`Before moving ${ids.length.toLocaleString()} notes to the trash`);
      ids.forEach(i => store.remove(i));
      ui.refreshList();
      trashed(`Moved ${ids.length.toLocaleString()} note${ids.length === 1 ? '' : 's'} to the trash`, ids);
      break;
    }
    case 'merge-copies':
      await mergeCopies();
      break;
    case 'merge-notes': {
      const list = id.map(i => store.notes.get(i)).filter(n => n && !n.deleted);
      if (list.length < 2) break;
      if (list.some(n => store.meta(n).locked)) { ui.lockedOut(list.map(n => n.id)); break; }
      const [into, ...rest] = list;
      if (!(await ui.modal({ title: `Merge ${list.length} notes?`, ok: 'Merge', note: `Into “${into.title}”, in list order, each under its own heading. The others move to the trash, and Undo puts everything back.` }))) break;
      ui.commit();
      const before = into.body;
      const body = [before.trimEnd(), ...rest.map(n => `## ${n.title}\n\n${n.body.replace(/^# [^\n]*\n*/, '').trim()}`.trimEnd())].join('\n\n');
      store.update(into.id, { body });
      rest.forEach(n => store.remove(n.id));
      ui.refreshList();
      into.id === ui.state.active ? ui.reload() : ui.openNote(into.id);
      ui.toast(`Merged ${list.length} notes into “${into.title}”`, 8000, { label: 'Undo', run: () => {
        if (store.notes.get(into.id)?.body === body) store.update(into.id, { body: before });
        rest.forEach(n => store.restore(n.id));
        ui.refreshList();
        ui.reload();
      } });
      break;
    }
    case 'snapshot': {
      const label = await ui.modal({ title: 'Take a snapshot', note: 'A copy of every note, kept on this device until you delete it.', value: '', placeholder: 'Name it (optional)', ok: 'Take snapshot' });
      if (label === null) break;
      ui.commit();
      const snap = await history.snapshot('manual', label.trim()).catch(e => (ui.toast(e.message), null));
      if (snap) ui.toast(`Snapshot saved · ${snap.count.toLocaleString()} notes`);
      break;
    }
    case 'backups':
      ui.openSettings('backups');
      break;
    case 'export-md': {
      if (!(await confirmExport())) break;
      const taken = new Set();
      if (!await download('natino-notes.zip', zip(store.live().map(n => {
        const base = (n.folder ? n.folder.split('/').map(mirror.safe).join('/') + '/' : '') + mirror.safe(n.title);
        let p = base + '.md';
        for (let i = 2; taken.has(p.toLowerCase()); i++) p = `${base} ${i}.md`;
        taken.add(p.toLowerCase());
        return [p, n.body];
      })), 'application/zip')) break;
      localStorage.setItem('npplus.last-export', Date.now());
      ui.repaintSync();
      break;
    }
    case 'export-all': {
      if (!(await confirmExport())) break;
      const notes = store.live().map(store.plain), attachments = {};
      let room = 4e8, left = 0;
      for (const aid of new Set(notes.flatMap(n => attach.refs(n.body)))) {
        const got = await attach.bytes(aid).catch(() => null);
        if (!got || got.blob.size * 1.34 > room) { left++; continue; }
        const data = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result.slice(r.result.indexOf(',') + 1)); r.onerror = () => rej(r.error); r.readAsDataURL(got.blob); });
        room -= data.length;
        attachments[aid] = { name: got.name, data };
      }
      if (!await download('natino-export.json', JSON.stringify({ notes, attachments }, null, 2), 'application/json')) break;
      if (left) ui.toast(`${left} attachment${left === 1 ? ' isn’t' : 's aren’t'} in the backup: not on this device, or too large for one file`, 8000);
      localStorage.setItem('npplus.last-export', Date.now());
      ui.repaintSync();
      break;
    }
    case 'lock':
      await lockNow();
      break;
    case 'import':
      importFiles();
      break;
    case 'settings':
      openSettings();
      break;
    case 'onboard':
      await onboarding();
      sync.start();
      obToasted();
      break;
    case 'update':
      desktop.on ? ui.toast('This app doesn’t update itself yet. Install a new build.') : update.update();
      break;
    case 'update-fresh':
      if (!desktop.on) update.update(true);
      break;
    case 'seed-test':
      seedTest(100);
      break;
    case 'sync-now': {
      const run = sync.now();
      if (!run) { ui.toast('Sync is off — notes stay on this device', 3000, { label: 'Settings', run: () => ui.openSettings('sync') }); break; }
      await run.catch(e => console.error(e));
      const { signedIn, pending, at } = sync.info();
      ui.toast(!signedIn ? 'Not signed in' : pending ? `${pending} change${pending === 1 ? '' : 's'} waiting to upload` : at ? 'Synced · ' + ui.ago(at) : 'Connecting…', 2500);
      break;
    }
    case 'open-window': {
      if (!active) break;
      ui.commit();
      await store.flush();
      if (desktop.on) desktop.openNoteWindow(active.id);
      else if (!window.open(`${location.pathname}?solo=${encodeURIComponent(active.id)}`, 'natino-' + active.id, 'popup,width=760,height=860')) ui.toast('The browser blocked the new window — allow pop-ups for Natino');
      break;
    }
    case 'from-template': {
      const t = await pickTemplate();
      if (t) handle('use-template', t.id);
      break;
    }
    case 'save-template': {
      if (!active) break;
      ui.commit();
      const copy = store.create({ body: store.notes.get(active.id).body, folder: TEMPLATES });
      ui.refreshList();
      ui.toast(`Saved “${copy.title}” as a template`, 4000, { label: 'Show templates', run: () => { ui.showTemplates(); ui.openNote(copy.id); } });
      break;
    }
    case 'templates':
      ui.showTemplates();
      break;
    case 'use-template': {
      const t = store.notes.get(id);
      if (!t) break;
      ui.commit();
      if (ui.state.scope === 'templates') ui.showAllNotes();
      const note = store.create({ body: fillTemplate(t.body), folder: ui.fixedDir() });
      ui.openNote(note.id, { focus: true });
      break;
    }
    case 'daily-folder':
      await ui.moveToFolder(ui.looseDaily().map(n => n.id), ui.dailyDir());
      ui.paintSettings();
      break;
    case 'starter-templates':
      starterTemplates();
      break;
    case 'new-template': {
      const note = store.create({ body: '# New template\n\n', folder: TEMPLATES });
      ui.showTemplates();
      ui.openNote(note.id, { focus: true });
      ui.toast('{{date}}, {{time}}, {{weekday}} and {{today}} fill in when the template is used. Pick it for new notes or Today’s note in Settings › New notes.', 7000);
      break;
    }
    case 'reminders': {
      const soon = remind.list().filter(r => r.at > Date.now() - 36e5);
      if (!soon.length) { ui.toast('No reminders. Type @remind tomorrow 9am (or in 2 hours, friday 5pm, oct 3) in any note.', 7000); break; }
      const id = await ui.chooseFrom(soon.slice(0, 15).map(r => [`${remind.nice(r.at)} · ${r.text}`, r.id, 'restore']));
      if (id) ui.openNote(id);
      break;
    }
    case 'zoom-in': case 'zoom-out': case 'zoom-reset':
      desktop.zoom(cmd === 'zoom-in' ? 1 : cmd === 'zoom-out' ? -1 : 0);
      break;
    case 'clear-test': {
      const ids = store.live().filter(isTest).map(n => n.id);
      if (!ids.length) { ui.toast('No test notes to remove'); break; }
      ids.forEach(i => { store.remove(i); ui.closeTab(i); });
      ui.refreshList();
      trashed(`Moved ${ids.length.toLocaleString()} test note${ids.length === 1 ? '' : 's'} to the trash`, ids);
      break;
    }
  }
}

async function purge(ids, title) {
  const n = ids.length;
  if (!n || !(await ui.modal({
    title, ok: 'Delete forever', danger: true,
    note: `Permanently delete ${n.toLocaleString()} note${n === 1 ? '' : 's'}? A snapshot is taken first, so Settings › Backups can still bring ${n === 1 ? 'it' : 'them'} back.`,
  }))) return;
  ui.commit();
  await history.snapshot('safety', `Before deleting ${n.toLocaleString()} note${n === 1 ? '' : 's'} forever`).catch(e => console.error(e));
  ids.forEach(id => store.purge(id));
  ui.refreshList();
  ui.toast(n === 1 ? 'Deleted forever' : `Deleted ${n.toLocaleString()} notes forever`);
}

const undoStack = [];
const UNDO_FOR = 60000;
function undoDelete() {
  while (undoStack.length && Date.now() - undoStack.at(-1).at > UNDO_FOR) undoStack.pop();
  const entry = undoStack.pop();
  if (!entry) return false;
  const { id } = entry, ids = [].concat(id).filter(i => store.notes.get(i)?.deleted);
  if (!ids.length) return false;
  ids.forEach(i => store.restore(i));
  ui.refreshList();
  if (!Array.isArray(id)) ui.openNote(id);
  ui.toast(ids.length === 1 ? 'Restored' : `Restored ${ids.length.toLocaleString()} notes`);
  return true;
}
const trashed = (msg, id) => {
  const entry = { id, at: Date.now() };
  undoStack.push(entry);
  if (undoStack.length > 20) undoStack.shift();
  ui.toast(msg, 10000, { label: 'Undo', key: 'Ctrl+Z', run: () => undoStack.at(-1) === entry && undoDelete() });
};
addEventListener('keydown', e => {
  if ((e.ctrlKey || e.metaKey) && e.key === 'z' && !e.shiftKey && !ui.state.reading && !/^(INPUT|TEXTAREA)$/.test(document.activeElement.tagName) && !document.activeElement.isContentEditable && undoDelete()) e.preventDefault();
});


const WORDS = ('aurora balance canyon drift ember fathom glimmer harbor ignite jasper kindle lantern marrow nebula '
  + 'orchid pivot quarry ripple summit tangent umbra vessel window xenon yonder zephyr cascade lattice pendulum '
  + 'quotient resonance threshold undertow vantage wavelength anchor bramble cipher dossier entropy filament '
  + 'granite horizon isthmus junction keystone lucid mosaic nocturne obelisk parallax quiver reverie sextant '
  + 'trellis upshot velvet whetstone archive bandwidth circuit dataset endpoint fragment gateway heuristic '
  + 'iterator kernel latency manifest namespace operand payload queue registry schema token upstream vector').split(' ');
const TOPICS = ['Research', 'Meeting', 'Draft', 'Journal', 'Spec', 'Recipe', 'Review', 'Roadmap', 'Retro', 'Reading',
  'Interview', 'Experiment', 'Backlog', 'Field notes', 'Postmortem', 'Brainstorm', 'Checklist', 'Summary'];
const TAGS = ['ideas', 'work', 'research', 'personal', 'archive', 'draft', 'reading', 'todo', 'meeting', 'design',
  'code', 'health', 'travel', 'finance', 'reference'];

const pick = a => a[Math.floor(Math.random() * a.length)];
const rint = (lo, hi) => lo + Math.floor(Math.random() * (hi - lo + 1));
const words = n => Array.from({ length: n }, () => pick(WORDS)).join(' ');
const sentence = () => {
  const t = words(rint(6, 16));
  return t[0].toUpperCase() + t.slice(1) + pick(['.', '.', '.', '?', '!']);
};
const para = () => Array.from({ length: rint(3, 7) }, sentence).join(' ');

function testNote(i) {
  const title = pick(TOPICS) + ' ' + i + ': ' + words(rint(2, 4));
  const out = ['# ' + title, '', Array.from(new Set([pick(TAGS), pick(TAGS)])).map(t => '#' + t).join(' '), '', para(), ''];
  for (let s = 0; s < rint(3, 6); s++) {
    out.push('## ' + words(rint(2, 4)), '');
    out.push(para(), '');
    const kind = rint(0, 3);
    if (kind === 0) {
      for (let k = 0; k < rint(3, 6); k++) out.push('- ' + sentence());
      out.push('');
    } else if (kind === 1) {
      for (let k = 0; k < rint(3, 5); k++) out.push('- [' + (Math.random() < 0.4 ? 'x' : ' ') + '] ' + sentence());
      out.push('');
    } else if (kind === 2) {
      out.push('> ' + sentence(), '');
      out.push(para(), '');
    } else {
      out.push('| ' + words(1) + ' | ' + words(1) + ' |', '|:--|:--|');
      for (let k = 0; k < rint(2, 4); k++) out.push('| ' + words(2) + ' | ' + words(2) + ' |');
      out.push('');
    }
    if (Math.random() < 0.4) out.push('See [[' + pick(TOPICS) + ' ' + rint(1, 100) + ']] for context.', '');
    if (Math.random() < 0.25) out.push('Key terms: **' + words(2) + '**, *' + words(2) + '*, `' + words(1) + '`.', '');
  }
  return out.join('\n').replace('\n\n', '\n\n#test-note ');
}

const TEST_FOLDER = 'Test notes';
const isTest = n => n.folder === TEST_FOLDER && n.tags.includes('test-note');

function seedTest(count) {
  const now = Date.now();
  for (let i = 1; i <= count; i++) {
    const updated = now - rint(0, 90 * 86400) * 1000;
    store.create({ body: testNote(i), folder: TEST_FOLDER, updated, created: updated - rint(0, 120 * 86400) * 1000, pinned: Math.random() < 0.05 });
  }
  ui.refreshList();
  ui.toast(`Added ${count} test notes to the “${TEST_FOLDER}” folder`, 5000, { label: 'Remove them', run: () => handle('clear-test') });
}


function askPass({ title, note = '', confirm = false, okLabel = 'OK' }) {
  return new Promise(resolve => {
    const box = $('askpass'), a = $('ask-1'), b = $('ask-2'), err = $('ask-err');
    $('ask-title').textContent = title;
    $('ask-note').textContent = note;
    $('ask-note').hidden = !note;
    a.value = b.value = '';
    a.placeholder = confirm ? 'New passphrase' : 'Passphrase';
    b.placeholder = 'Repeat passphrase';
    b.hidden = !confirm;
    err.hidden = true;
    $('ask-ok').textContent = okLabel;
    box.hidden = false;
    requestAnimationFrame(() => a.focus());

    const fail = m => { err.textContent = m; err.hidden = false; };
    const done = v => {
      box.hidden = true;
      a.value = b.value = '';
      box.removeEventListener('keydown', keys);
      $('ask-ok').onclick = $('ask-cancel').onclick = null;
      resolve(v);
    };
    const submit = () => {
      if (!a.value) return fail('Enter a passphrase.');
      if (confirm && a.value.length < 12) return fail('Use at least 12 characters — a few random words works well.');
      if (confirm && a.value !== b.value) return fail('The two passphrases do not match.');
      done(a.value);
    };
    function keys(e) {
      if (e.key === 'Enter') { e.preventDefault(); submit(); }
      if (e.key === 'Escape') { e.preventDefault(); done(null); }
    }
    box.addEventListener('keydown', keys);
    $('ask-ok').onclick = submit;
    $('ask-cancel').onclick = () => done(null);
  });
}

const CODES_HEADER = 'Natino recovery codes\n'
  + 'Each code opens your vault once if you forget your passphrase.\n'
  + 'Keep them somewhere other than this device.\n\n';

function showCodes(codes) {
  return new Promise(resolve => {
    const box = $('codes');
    $('codes-list').textContent = codes.join('\n');
    box.hidden = false;
    $('codes-copy').onclick = () => navigator.clipboard.writeText(codes.join('\n'))
      .then(() => ui.toast('Copied'), () => ui.toast('Could not copy'));
    $('codes-save').onclick = () =>
      download('natino-recovery-codes.txt', CODES_HEADER + codes.join('\n') + '\n', 'text/plain');
    $('codes-done').onclick = () => { box.hidden = true; resolve(); };
  });
}

let unlockResolve = null;
let lockWait = null;
let lockBoot = false;
let heldTabs = null;

const touchy = () => matchMedia('(pointer: coarse)').matches;
const passkeyReady = () => vault.passkeysSupported() && vault.passkeyCount() > 0;

// The app behind the full-screen onboarding and lock screens goes inert, or Tab walked into controls nobody could see.
const shield = () => { $('app').inert = !$('onboard').hidden || !$('lockscreen').hidden; };

function showLock(msg) {
  const box = $('lockscreen'), pk = passkeyReady();
  $('lock-msg').textContent = msg || (pk ? 'Use your passkey, or enter your passphrase, to open your notes.' : 'Enter your passphrase to open your notes.');
  $('lock-err').hidden = true;
  $('lock-pass').value = '';
  $('lock-recovery').hidden = true;
  $('lock-passkey').hidden = !pk;
  $('lock-go').classList.toggle('pri', !pk);
  $('lock-passkey').textContent = touchy() ? 'Unlock with fingerprint or face' : 'Unlock with passkey';
  box.hidden = false;
  shield();
  requestAnimationFrame(() => (pk ? $('lock-passkey') : $('lock-pass')).focus());
  if (pk && touchy()) setTimeout(() => !box.hidden && $('lock-passkey').click(), 350);
  return (lockWait ||= new Promise(res => (unlockResolve = res)));
}

function hideLock() {
  $('lockscreen').hidden = true;
  shield();
  $('lock-pass').value = $('lock-code').value = $('lock-newpass').value = $('lock-newpass2').value = '';
  const done = unlockResolve;
  unlockResolve = lockWait = null;
  if (done) done();
}

async function lockNow(before) {
  if (!before && (!vault.isEnabled() || !vault.isUnlocked())) return;
  claude?.revoke();
  ui.commit();
  await store.flush();
  await claude?.suspend();
  heldTabs ||= { tabs: [...ui.state.tabs], active: ui.state.active };
  ui.clearView();
  peer.stop(false);
  attach.forget();
  store.clear();
  if (before) await before();
  vault.lock();
  $('settings').hidden = true;
  await showLock(claude?.error ? 'Locked. Some readable Claude copies may remain. Check Settings → Files after unlocking.' : passkeyReady() ? 'Locked. Use your passkey or passphrase to open your notes.' : 'Locked. Enter your passphrase to open your notes.');
}

function bindLock() {
  const err = m => { $('lock-err').textContent = m; $('lock-err').hidden = false; };
  const opened = async () => {
    const boot = lockBoot;
    lockBoot = false;
    hideLock();
    if (!boot) await hydrate();
  };
  const go = async () => {
    const pass = $('lock-pass').value;
    if ($('lock-go').disabled) return;
    if (!pass) return err('Enter your passphrase.');
    $('lock-go').disabled = true;
    $('lock-msg').textContent = 'Unlocking…';
    const ok = await vault.unlock(pass);
    $('lock-go').disabled = false;
    $('lock-msg').textContent = 'Enter your passphrase to open your notes.';
    if (!ok) return err('That passphrase isn’t right.');
    await opened();
  };
  $('lock-go').onclick = go;
  $('lock-pass').onkeydown = e => { if (e.key === 'Enter') go(); };
  $('lock-passkey').onclick = async () => {
    const b = $('lock-passkey');
    if (b.disabled) return;
    b.disabled = true;
    $('lock-err').hidden = true;
    const r = await vault.unlockWithPasskey().catch(e => ({ ok: false, error: e.message || 'That didn’t work.' }));
    b.disabled = false;
    if (!r.ok) return r.error ? err(r.error) : $('lock-pass').focus();
    await opened();
  };
  $('lock-recover').onclick = () => { $('lock-recovery').hidden = false; $('lock-code').focus(); };
  $('lock-recover-cancel').onclick = () => ($('lock-recovery').hidden = true);
  $('lock-recover-go').onclick = async () => {
    const b = $('lock-recover-go'), pass = $('lock-newpass').value;
    if (b.disabled) return;
    if (pass.length < 12) return err('Choose a passphrase of at least 12 characters.');
    if (pass !== $('lock-newpass2').value) return err('The two passphrases don’t match.');
    b.disabled = true;
    b.textContent = 'Recovering…';
    const r = await vault.recoverWithCode($('lock-code').value, pass).catch(e => ({ ok: false, error: e.message || 'That didn’t work.' }));
    b.disabled = false;
    b.textContent = 'Recover';
    if (!r.ok) return err(r.error);
    await opened();
    sync.reconcileVault().catch(e => console.error(e));
    ui.toast(`Recovered · ${r.remaining} code${r.remaining === 1 ? '' : 's'} left`);
  };
}

const IDLE_MS = 15 * 60 * 1000;
let idleTimer = 0;
function idleReset() {
  clearTimeout(idleTimer);
  if (!vault.isEnabled() || !vault.isUnlocked() || vault.isRemembered()) return;
  idleTimer = setTimeout(() => { lockNow(); }, IDLE_MS);
}

async function confirmExport() {
  if (!vault.isEnabled()) return true;
  const pass = await askPass({
    title: 'Export as plain text',
    note: 'The file will not be encrypted. Anyone who opens it can read these notes.',
    okLabel: 'Export',
  });
  if (!pass) return false;
  if (await vault.verifyPassphrase(pass)) return true;
  ui.toast('That passphrase isn’t right.');
  return false;
}

const MIGRATION = 'npplus.enc-migration';
async function sealLocalData() {
  localStorage.setItem(MIGRATION, '1');
  if (!await store.rewriteAll()) throw new Error('Could not encrypt every local note.');
  await history.reseal(true);
  await attach.reseal(true);
  await Promise.all([wipeOld(), wipeLocal()]).catch(e => {
    console.error(e);
    ui.toast('Notes are encrypted, but old readable text may still be on this disk. Quit and reopen Natino.', 9000);
  });
  localStorage.removeItem(MIGRATION);
}

function paintVault() {
  const on = vault.isEnabled();
  const n = vault.recoveryCount();
  const incomplete = on && !!localStorage.getItem(MIGRATION);
  $('enc-retry').hidden = !incomplete;
  $('enc-off-row').hidden = on && !incomplete;
  $('enc-on').hidden = on;
  for (const r of document.querySelectorAll('#settings .enc-on')) r.hidden = !on;
  $('enc-remember').classList.toggle('off', !vault.isRemembered());
  $('enc-remember').setAttribute('aria-checked', vault.isRemembered());
  $('enc-on').disabled = !vault.available();
  $('enc-state').textContent = !vault.available()
    ? 'No Web Crypto in this browser — serve the app over https or localhost to encrypt.'
    : incomplete ? 'Encryption setup is incomplete. Some local data may still be readable. Retry before sharing this device.'
    : on
      ? `On · ${n} recovery code${n === 1 ? '' : 's'} left. Natino encrypts notes before saving or syncing. Exported Markdown files stay readable.`
      : sync.enabled() ? 'Off · your notes are stored readable on this device and on the sync server.' : 'Off · only needed if you sync or share this device. Notes stay readable on this device.';
  $('enc-on').classList.toggle('pri', sync.enabled());
  const pk = vault.passkeysSupported(), keys = vault.passkeyCount(), touch = touchy();
  $('enc-pk-title').textContent = touch ? 'Unlock with fingerprint or face' : 'Unlock with a passkey';
  $('enc-pk-state').textContent = !pk ? 'Passkeys aren’t available in this app or browser. Your passphrase still works.'
    : keys ? `On · this device unlocks with ${touch ? 'your fingerprint or face' : 'a passkey'}${keys > 1 ? ` (${keys} set up)` : ''}. Your passphrase still works, and other devices set up their own.`
    : touch ? 'Open your notes with this phone’s fingerprint or face instead of typing your passphrase. Set it up once on each device; the passphrase keeps working.'
    : 'Open your notes with Windows Hello, Touch ID, your phone or a security key instead of typing your passphrase. Set it up once on each device; the passphrase keeps working.';
  $('enc-pk-add').hidden = !pk;
  $('enc-pk-add').textContent = keys ? 'Add another' : touch ? 'Use fingerprint' : 'Set up passkey';
  $('enc-pk-alt').hidden = !pk || !touch || !!keys;
  $('enc-pk-remove').hidden = !keys;
}

async function addPasskey(platform) {
  const pass = await askPass({ title: platform ? 'Unlock with fingerprint or face' : 'Set up a passkey', note: 'Enter your passphrase once to link it. Then your device asks for your fingerprint, face, PIN or passkey.' });
  if (!pass) return;
  const r = await vault.addPasskey(pass, { platform });
  if (!r.ok) return r.error && ui.toast(r.error, 8000);
  paintVault();
  ui.toast(platform ? 'Fingerprint or face unlock is on for this device' : 'Passkey set up for this device');
}

function stopClaudeFirst() {
  if (!claude?.state && !claude?.error) return false;
  ui.toast('Stop the Claude folder in Settings → Files first. Choose Remove copies for privacy.', 8000);
  return true;
}

async function enableEncryption() {
  if (stopClaudeFirst()) return false;
  const pass = await askPass({
    title: 'Turn on encryption',
    note: 'Every note body is encrypted with this passphrase. Lose it and your recovery codes and the notes are gone — nobody can reset it.',
    confirm: true, okLabel: 'Turn on',
  });
  if (!pass) return false;
  try {
    localStorage.setItem(MIGRATION, '1');
    const { codes } = await vault.setup(pass);
    try { await sealLocalData(); }
    finally {
      await showCodes(codes);
      paintVault();
      idleReset();
      sync.reconcileVault().catch(() => ui.toast('Encryption key sync incomplete. Stay signed in and retry sync.', 9000));
    }
    if (mirror.status().on && await ui.modal({ title: 'Stop the Markdown folder?', note: `Encryption is on, but the files in ${mirror.status().name} are plain Markdown that anyone using this computer can read. Stopping leaves the files there for you to delete.`, ok: 'Stop the folder' })) await mirror.stop();
    return true;
  } catch (e) { ui.toast(e.message); return false; }
}

function bindVault() {
  $('enc-retry').onclick = async () => {
    $('enc-retry').disabled = true;
    try {
      await sealLocalData();
      paintVault();
      await sync.reconcileVault();
    } catch (e) { ui.toast(e.message, 8000); }
    finally { $('enc-retry').disabled = false; }
  };
  vault.onWarning(msg => ui.toast(msg, 6000));

  // The crash journal's old text sits in WebKit's localStorage log, which only the next launch empties.
  const finishSealing = async () => {
    if (desktop.quit && await ui.modal({ title: 'Quit Natino to finish?', note: 'Encryption is on. Text you typed earlier may still be readable in a temporary file until Natino is next opened. Quit now, then open it again.', ok: 'Quit Natino' })) return desktop.quit();
    ui.toast('Encryption on');
  };
  $('enc-on').onclick = async () => { if (await enableEncryption()) finishSealing(); };

  $('enc-lock').onclick = () => lockNow();
  $('enc-pk-add').onclick = () => addPasskey(touchy());
  $('enc-pk-alt').onclick = () => addPasskey(false);
  $('enc-pk-remove').onclick = async () => {
    if (!(await ui.modal({ title: 'Remove passkey unlock?', note: 'This device will ask for your passphrase again. Notes and the passphrase are not touched.', ok: 'Remove', danger: true }))) return;
    vault.removePasskeys();
    paintVault();
    ui.toast('Passkey unlock removed on this device');
  };

  $('enc-change').onclick = async () => {
    const oldPass = await askPass({ title: 'Change passphrase', note: 'Enter your current passphrase.' });
    if (!oldPass) return;
    if (!(await vault.verifyPassphrase(oldPass))) return ui.toast('That passphrase isn\u2019t right.');
    const next = await askPass({ title: 'Change passphrase', note: 'Choose the new one.', confirm: true, okLabel: 'Change' });
    if (!next) return;
    const r = await vault.changePassphrase(oldPass, next);
    if (!r.ok) return ui.toast(r.error);
    paintVault();
    sync.reconcileVault().catch(e => console.error(e));
    ui.toast('Passphrase changed');
  };

  $('enc-codes').onclick = async () => {
    const pass = await askPass({ title: 'New recovery codes', note: 'This replaces any codes you still hold.' });
    if (!pass) return;
    const r = await vault.newRecoveryCodes(pass);
    if (!r.ok) return ui.toast(r.error);
    await showCodes(r.codes);
    paintVault();
    sync.reconcileVault().catch(e => console.error(e));
  };

  $('enc-off').onclick = async () => {
    if (stopClaudeFirst()) return;
    const pass = await askPass({
      title: 'Turn off encryption',
      note: 'Your notes go back to being stored readable on this device and on the sync server.',
      okLabel: 'Turn off',
    });
    if (!pass) return;
    if (!(await vault.verifyPassphrase(pass))) return ui.toast('That passphrase isn\u2019t right.');
    try {
      localStorage.setItem(MIGRATION, '1');
      await vault.disable(async () => {
        await history.reseal(false);
        await attach.reseal(false);
        if (!(await store.rewriteAll())) throw new Error('Your notes could not be rewritten, so encryption is still on.');
      });
      localStorage.removeItem(MIGRATION);
      sync.dropVault().catch(e => console.error(e));
      if (sync.enabled()) sync.pushAll();
      paintVault();
      ui.toast('Encryption off');
    } catch (e) { paintVault(); ui.toast(e.message); }
  };

  $('enc-remember').onclick = async () => {
    const on = !vault.isRemembered();
    try {
      await vault.setRemember(on);
      idleReset();
      ui.toast(on ? 'This device stays unlocked' : 'This device will ask each time');
    } catch (err) { ui.toast(err.message); }
    paintVault();
  };

  ['pointerdown', 'keydown'].forEach(t => addEventListener(t, idleReset, true));
}

const KIND = { manual: 'Manual', auto: 'Automatic', safety: 'Safety' };
const mb = b => b < 1e6 ? Math.max(1, Math.round(b / 1e3)) + ' KB' : (b / 1e6).toFixed(1) + ' MB';
const when = at => new Date(at).toLocaleString('en-US', { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
const esc = t => t.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

async function paintSnaps() {
  if ($('settings').hidden || $('snap-list').closest('.dlg-pane').hidden) return;
  $('snap-every').value = String(history.every());
  const list = await history.list().catch(() => []);
  $('snap-list').innerHTML = list.length ? list.map(s => `<div class="srow item" data-size="sm"><section class="sinfo"><h3>${esc(when(s.at))}</h3><p>${
    [KIND[s.kind] || 'Snapshot', s.label && '“' + esc(s.label) + '”', s.count.toLocaleString() + ' notes' + (s.trash ? ` + ${s.trash.toLocaleString()} in trash` : ''), mb(s.bytes)].filter(Boolean).join(' · ')
  }</p></section><aside class="sctl snap-acts"><button class="btn" data-size="sm" data-variant="outline" data-snap="restore" data-id="${s.id}">Restore</button><button class="ibtn" data-snap="download" data-id="${s.id}" title="Download as JSON" aria-label="Download">${ICON.down}</button><button class="ibtn dgr" data-snap="delete" data-id="${s.id}" title="Delete snapshot" aria-label="Delete snapshot">${ICON.trash}</button></aside></div>`).join('')
    : '<span class="none">No snapshots yet.</span>';
}

function bindSnaps() {
  history.setChangeHook(paintSnaps);
  ui.setPaneHook(p => { if (p === 'backups') { paintSnaps(); paintPersist(); } if (p === 'sync') { paintSync(); paintAttach(); } if (p === 'privacy') paintVault(); if (p === 'files') paintAttach(true); });
  $('persist-btn').onclick = async () => { if (!(await protect(true))) ui.toast('The browser said no. It usually allows it once Natino is installed or bookmarked, or after you’ve used it for a while.', 8000); paintPersist(); };
  $('snap-every').onchange = e => { history.setEvery(+e.target.value); history.due().catch(err => console.error(err)); };
  $('snap-now').onclick = () => handle('snapshot');
  $('backup-export').onclick = () => handle('export-all');
  $('snap-list').onclick = async e => {
    const b = e.target.closest('[data-snap]');
    if (!b) return;
    const snap = (await history.list()).find(s => s.id === b.dataset.id);
    if (!snap) return paintSnaps();
    if (b.dataset.snap === 'delete') {
      if (await ui.modal({ title: 'Delete snapshot', note: `The snapshot from ${when(snap.at)} is removed from this device. Your notes are not touched.`, ok: 'Delete', danger: true })) await history.remove(snap.id);
    } else if (b.dataset.snap === 'download') {
      if (!(await confirmExport())) return;
      try { download(`natino-snapshot-${new Date(snap.at).toISOString().slice(0, 16).replace(/[T:]/g, '-')}.json`, JSON.stringify(await history.read(snap.id), null, 2), 'application/json'); }
      catch (err) { ui.toast(err.message); }
    } else if (await ui.modal({
      title: 'Restore snapshot', ok: 'Restore',
      note: `Every note goes back to how it was on ${when(snap.at)}. Notes made since then move to the trash. A snapshot of how things are right now is taken first, so this can be undone.`,
    })) {
      ui.commit();
      try {
        const n = await history.restore(snap.id);
        const redraw = () => { ui.refreshList(); ui.paintTabs(); ui.reload(); paintSnaps(); };
        redraw();
        const back = n && (await history.list()).filter(s => s.kind === 'safety').sort((a, b) => b.at - a.at)[0];
        ui.toast(n ? `Restored · ${n.toLocaleString()} note${n === 1 ? '' : 's'} changed` : 'Nothing to restore — your notes already match', 8000,
          back ? { label: 'Undo', run: () => history.restore(back.id).then(() => { redraw(); ui.toast('Back to how it was'); }, err => ui.toast(err.message, 5000)) } : undefined);
      } catch (err) { ui.toast(err.message, 5000); }
    }
    paintSnaps();
  };
}

const ONBOARD_KEY = 'npplus.onboarded';
const onboarded = () => localStorage.getItem(ONBOARD_KEY) === '1';

const RULES = `rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    function owner(userId) {
      return request.auth != null && request.auth.uid == userId;
    }
    function validNote(noteId) {
      let d = request.resource.data;
      return noteId.matches('^[A-Za-z0-9_-]{1,64}$')
        && d.keys().hasOnly(['id', 'body', 'pinned', 'color', 'folder', 'created', 'updated', 'rev', 'deleted'])
        && d.keys().hasAll(['id', 'body', 'updated'])
        && d.id == noteId
        && d.body is string && d.body.size() <= 1000000
        && d.updated is number
        && (!('pinned' in d) || d.pinned is bool)
        && (!('deleted' in d) || d.deleted is bool)
        && (!('created' in d) || d.created is number)
        && (!('rev' in d) || d.rev is int)
        && (!('color' in d) || d.color == null || (d.color is string && d.color.size() <= 25))
        && (!('folder' in d) || (d.folder is string && d.folder.size() <= 200));
    }
    function validVault() {
      let d = request.resource.data;
      return d.keys().hasOnly(['v', 'iterations', 'salt', 'verifier', 'wrappedKey', 'wrapperRevision', 'changedAt', 'recovery', 'sig'])
        && d.keys().hasAll(['v', 'iterations', 'salt', 'verifier', 'wrappedKey'])
        && d.v == 2
        && d.iterations is int && d.iterations >= 100000 && d.iterations <= 5000000
        && d.salt is string && d.salt.size() <= 64
        && d.verifier is string && d.verifier.size() <= 1024
        && d.wrappedKey is string && d.wrappedKey.size() <= 1024
        && (!('recovery' in d) || (d.recovery is list && d.recovery.size() <= 20))
        && (!('sig' in d) || (d.sig is string && d.sig.size() <= 1024));
    }
    match /users/{userId}/notes/{noteId} {
      allow read, delete: if owner(userId);
      allow create, update: if owner(userId) && validNote(noteId);
    }
    function validPrefs() {
      let d = request.resource.data;
      return d.keys().hasOnly(['at', 'prefs']) && d.at is number && d.prefs is string && d.prefs.size() <= 20000;
    }
    match /users/{userId}/meta/{docId} {
      allow read, delete: if owner(userId) && docId in ['vault', 'prefs'];
      allow create, update: if owner(userId) && ((docId == 'vault' && validVault()) || (docId == 'prefs' && validPrefs()));
    }
    /* Device-to-device attachment sync (js/peer.js): presence, plus one
       offer and one answer per connection. The recipient deletes each on read. */
    match /users/{userId}/peers/{deviceId} {
      allow read, delete: if owner(userId);
      allow create, update: if owner(userId) && deviceId.matches('^[a-z0-9]{12,40}$')
        && request.resource.data.keys().hasOnly(['at', 'name'])
        && request.resource.data.at is number
        && request.resource.data.name is string && request.resource.data.name.size() <= 40;
    }
    match /users/{userId}/signal/{docId} {
      allow read, delete: if owner(userId);
      allow create: if owner(userId)
        && request.resource.data.keys().hasOnly(['from', 'to', 'kind', 'data', 'at'])
        && request.resource.data.from is string && request.resource.data.from.matches('^[a-z0-9]{12,40}$')
        && request.resource.data.to is string && request.resource.data.to.matches('^[a-z0-9]{12,40}$')
        && request.resource.data.kind in ['offer', 'answer']
        && request.resource.data.data is string && request.resource.data.data.size() <= 60000
        && request.resource.data.at is number;
    }
    match /{document=**} {
      allow read, write: if false;
    }
  }
}`;

let finishOnboard = null;
let joinedAccount = sessionStorage.getItem('npplus.joined') === '1';
sessionStorage.removeItem('npplus.joined');

async function switchAccount(who, uid) {
  if (claude?.state || claude?.error) { ui.toast('Stop Claude sharing before changing accounts.', 7000); return false; }
  if (!store.notes.size && !vault.isEnabled()) {
    sync.setOwner(uid);
    sync.start();
    return true;
  }
  const n = store.notes.size;
  const ok = await ui.modal({
    title: 'Switch accounts?',
    note: `You signed in as ${who}, but this device holds ${n.toLocaleString()} note${n === 1 ? '' : 's'} from another account. `
      + 'Syncing would copy them into this one. Switching removes them from this device (anything already synced stays in the other account). '
      + 'Cancel to stay signed out — export first if you want a copy.',
    ok: 'Remove and switch', danger: true,
  });
  if (!ok) return false;
  ui.commit();
  await store.flush().catch(() => {});
  await sync.clearCache();
  await wipeDevice();
  sync.setOwner(uid);
  sessionStorage.setItem('npplus.joined', '1');
  location.reload();
  return true;
}

function bindWindows() {
  if (!('BroadcastChannel' in window)) return;
  const bc = new BroadcastChannel('natino-notes');
  let hearing = false;
  const heard = new Map();
  store.on((type, n) => {
    if (type === 'flushed') return n.batch.forEach(x => { if (heard.get(x.id) === x.body) heard.delete(x.id); else bc.postMessage(store.plain(x)); });
    if (type === 'purged' && !hearing && n?.id) return bc.postMessage({ id: n.id, purged: true });
    if (hearing || !n?.id || !['created', 'updated', 'deleted', 'adopted'].includes(type)) return;
    bc.postMessage(store.plain(n));
  });
  bc.onmessage = ({ data: r }) => {
    const cur = store.notes.get(r?.id);
    if (r?.purged) {
      if (!cur) return;
      hearing = true;
      try { store.purge(r.id); ui.refreshList(); } finally { hearing = false; }
      return;
    }
    if (!r?.id || typeof r.body !== 'string' || (vault.isEnabled() && !vault.isUnlocked())) return;
    if (cur && cur.body === r.body && !!cur.deleted === !!r.deleted && cur.folder === (r.folder || '') && !!cur.pinned === !!r.pinned && (cur.color || null) === (r.color || null)) return;
    if (!cur && ui.SOLO) return;
    heard.set(r.id, r.body);
    hearing = true;
    try {
      store.emit('adopting', r.id);
      if (!cur) store.create({ ...r });
      else if (ui.SOLO || !sync.leads()) store.adopt({ ...cur, body: r.body, deleted: !!r.deleted, folder: r.folder || '', pinned: !!r.pinned, color: r.color || null, updated: r.updated, rev: r.rev });
      else {
        store.update(r.id, { body: r.body, folder: r.folder || '', pinned: !!r.pinned, color: r.color || null });
        if (!!r.deleted !== !!cur.deleted) r.deleted ? store.remove(r.id) : store.restore(r.id);
        store.emit('adopted', store.notes.get(r.id));
      }
    } finally { hearing = false; }
  };
}

const TRASH_AUTO = 'npplus.trash-auto', TRASH_DAYS = 30;
const trashAuto = () => localStorage.getItem(TRASH_AUTO) !== '0';


async function storageCheck() {
  navigator.storage?.persist?.().catch(() => {});
  const est = await navigator.storage?.estimate?.().catch(() => null);
  if (!est?.quota || est.usage / est.quota < .85 || Date.now() - (+localStorage.getItem('npplus.storage-warned') || 0) < 864e5) return;
  localStorage.setItem('npplus.storage-warned', Date.now());
  ui.toast(`Storage is ${Math.round(est.usage / est.quota * 100)}% full (${mb(est.usage)} of ${mb(est.quota)}). Delete old snapshots or large attachments, and export a backup.`, 12000,
    { label: 'Backups', run: () => ui.openSettings('backups') });
}

function backupNag() {
  if (store.live().length < 5 || (sync.enabled() && localStorage.getItem('npplus.sync-owner')) || mirror.status().on) return;
  const now = Date.now(), last = Math.max(+localStorage.getItem('npplus.last-export') || 0, +localStorage.getItem('npplus.backup-nag') || 0);
  if (!last) return localStorage.setItem('npplus.backup-nag', now - 4 * 864e5);
  if (now - last < 7 * 864e5) return;
  localStorage.setItem('npplus.backup-nag', now);
  ui.toast(`Your notes only live on this device and ${+localStorage.getItem('npplus.last-export') ? 'haven’t been exported in a week' : 'have never been backed up'}. Clearing this browser’s data would delete them.`, 20000, { label: 'Export', run: () => handle('export-all') });
}

async function autoEmptyTrash() {
  if (!trashAuto() || (vault.isEnabled() && !vault.isUnlocked())) return;
  const ids = store.trashed().filter(n => Date.now() - n.updated > TRASH_DAYS * 864e5).map(n => n.id);
  if (!ids.length) return;
  ui.commit();
  await history.snapshot('safety', `Before emptying ${ids.length.toLocaleString()} note${ids.length === 1 ? '' : 's'} older than ${TRASH_DAYS} days from the trash`);
  ids.forEach(id => store.purge(id));
  ui.refreshList();
}

function bindTrashAuto() {
  const paint = () => $('trash-auto').classList.toggle('off', !trashAuto());
  paint();
  $('trash-auto').onclick = () => {
    localStorage.setItem(TRASH_AUTO, trashAuto() ? '0' : '1');
    ui.itemChanged('trashAuto');
    paint();
    autoEmptyTrash().catch(e => console.error(e));
  };
}

const REMOTE_IMG = 'npplus.remote-img';
function bindRemoteImages() {
  if (macApp) {
    setRemoteImages(false);
    const button = $('set-remote-img');
    button.disabled = true;
    button.closest('.srow').querySelector('p').textContent = 'For privacy, the Mac app loads remote images only when you click them.';
    return;
  }
  const on = () => localStorage.getItem(REMOTE_IMG) === '1';
  const paint = () => $('set-remote-img').classList.toggle('off', !on());
  setRemoteImages(on());
  paint();
  $('set-remote-img').onclick = () => {
    localStorage.setItem(REMOTE_IMG, on() ? '0' : '1');
    setRemoteImages(on());
    paint();
    ui.reload();
  };
}

function bindMirror() {
  const plural = (n, w) => `${n.toLocaleString()} ${w}${n === 1 ? '' : 's'}`;
  if (!mirror.supported()) {
    $('mirror-state').textContent = 'Needs the desktop app, or Chrome or Edge on a computer.';
    $('mirror-pick').disabled = true;
    return;
  }
  const paint = () => {
    const s = mirror.status();
    $('mirror-state').textContent = !s.on ? 'Pick a folder, and Natino writes each note into it as a Markdown file (folders become subfolders, the trash goes in .trash) and picks up edits other apps make there. Point Obsidian at the same folder to use it as a vault.'
      : s.need ? `${s.name} — allow access again to keep it up to date.`
      : s.err ? `${s.name} — ${s.err}` : `${s.name} · ${plural(s.count, 'file')}`;
    $('mirror-pick').textContent = s.need ? 'Allow access' : s.on ? 'Change…' : 'Choose folder…';
    $('mirror-off').hidden = !s.on;
  };
  mirror.setHook(paint);
  mirror.setNotice((kind, n, id) => {
    ui.refreshList();
    if (kind === 'added') ui.toast(`Added ${plural(n, 'note')} from the Markdown folder`, 4000);
    if (kind === 'trashed') ui.toast(`${plural(n, 'note')} moved to the trash — their files were deleted from the folder`, 6000);
    if (kind === 'conflicts') ui.toast(`${plural(n, 'note')} changed both here and in the folder — pick a version in the note`, 8000, { label: 'Review', run: () => ui.reviewConflict(id) });
  });
  $('mirror-pick').onclick = async () => {
    if (mirror.status().need) return mirror.grant();
    if (vault.isEnabled() && !(await ui.modal({ title: 'Write notes to disk unencrypted?', note: 'Encryption is on, but the files in the folder are plain Markdown that anyone using this computer can read.', ok: 'Choose folder' }))) return;
    try {
      if (await mirror.choose()) ui.toast(mirror.status().err ? `Could not use that folder: ${mirror.status().err}` : 'Your notes are in the folder now, and stay in step with it', 5000);
    } catch (e) {
      ui.toast(`Could not use that folder: ${e?.message || e}`, 6000);
    }
  };
  $('mirror-off').onclick = async () => {
    if (!(await ui.modal({ title: 'Stop keeping notes in the folder?', note: 'The files stay where they are. Natino just stops updating them, and stops reading changes from them.', ok: 'Stop' }))) return;
    await mirror.stop();
    ui.toast('Stopped writing to the Markdown folder');
  };
  paint();
}


function insertSource(md) {
  if (!md) return;
  const ta = ui.el.editor;
  const before = ta.value.slice(0, ta.selectionStart);
  const lead = !before || before.endsWith('\n\n') ? '' : before.endsWith('\n') ? '\n' : '\n\n';
  ta.focus();
  document.execCommand('insertText', false, lead + md + '\n');
}

const HOSTS = '#live, #live2, #peek-live';
const hostOf = n => (n?.nodeType === 1 ? n : n?.parentElement)?.closest(HOSTS);
const caretKeep = () => getSelection().rangeCount && hostOf(getSelection().anchorNode) ? getSelection().getRangeAt(0).cloneRange() : null;

function insertAt(keep, md) {
  if (!md) return;
  const start = keep?.startContainer;
  const host = hostOf(start);
  if (ui.state.mode === 'source' && (!host || host.id === 'live')) return insertSource(md);
  if (host?.isConnected && !host.isContentEditable) return ui.toast('This note can’t be edited right now');
  if (host?.isConnected && host.contains(start)) {
    host.focus({ preventScroll: true });
    getSelection().removeAllRanges();
    getSelection().addRange(keep);
    return live.insertMarkdown(md, host);
  }
  ui.focusEnd();
  live.insertMarkdown(md);
}

async function insertMedia(any = false) {
  if (!ui.state.active) return ui.toast('Open a note first');
  const keep = caretKeep();
  const how = !any && matchMedia('(pointer: coarse)').matches ? await ui.chooseFrom([['Take a photo', 'camera', 'note'], ['Photo or video from the library', 'library', 'copy']]) : 'library';
  if (how) live.chooseMedia(list => insertAt(keep, live.attachFiles(list)), how === 'camera', any);
}

const TEMPLATES = 'Templates';
const templates = () => store.live().filter(n => n.folder === TEMPLATES || n.folder.startsWith(TEMPLATES + '/')).sort((a, b) => a.title.localeCompare(b.title));
const usable = n => !!n && !n.deleted && store.isTemplate(n);
const untitled = body =>body.replace(/^#{1,6}[^\n]*\n+/, '');
const fillTemplate = body => {
  const d = new Date();
  const v = { date: d.toLocaleDateString('en-CA'), time: d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }), weekday: d.toLocaleDateString('en-US', { weekday: 'long' }), today: d.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' }) };
  return body.replace(/\{\{\s*(date|time|weekday|today)\s*\}\}/gi, (_, k) => v[k.toLowerCase()]);
};

const tplName = n => n.title.replace(/[\s·:-]*\{\{[^}]*\}\}/g, '').replace(/[\s·:-]+$/, '') || n.title;

async function pickTemplate() {
  const list = templates();
  const pick = await ui.chooseFrom([...list.map(n => [tplName(n), n.id, 'copy']), ...list.length ? [] : [['Add starter templates', 'starters', 'plus']], null, ['Manage templates…', 'manage', 'edit']]);
  if (pick === 'starters') { starterTemplates(); return pickTemplate(); }
  if (pick === 'manage') return void handle('templates');
  return store.notes.get(pick);
}

const STARTERS = [
  '# Meeting · {{date}}\n\n**Who:** \n\n## Agenda\n\n- \n\n## Notes\n\n## Decisions\n\n- \n\n## Action items\n\n- [ ] ',
  '# Daily · {{today}}\n\n## Top 3\n\n- [ ] \n- [ ] \n- [ ] \n\n## Notes\n\n## Done today\n\n- ',
  '# Weekly review · {{date}}\n\n## Wins\n\n- \n\n## What didn’t go well\n\n- \n\n## Next week\n\n- [ ] ',
  '# Project\n\n**Goal:** \n**Deadline:** \n\n## Why\n\n## Scope\n\n- \n\n## Tasks\n\n- [ ] \n\n## Links\n\n- ',
  '# Bug\n\n**Where:** \n**Seen:** {{date}} {{time}}\n\n## Steps\n\n1. \n\n## Expected\n\n## Actual\n\n## Fix\n',
];

function starterTemplates() {
  const have = new Set(templates().map(n => n.title.replace(/\s*·\s*$/, '')));
  let added = 0;
  for (const body of STARTERS) {
    const title = body.slice(2, body.indexOf('\n'));
    if (have.has(title)) continue;
    store.create({ body, folder: TEMPLATES });
    added++;
  }
  ui.refreshList();
  ui.toast(added ? `Added ${added} starter templates to the “${TEMPLATES}” folder — edit them freely` : 'The starter templates are already there', 5000);
}

async function insertTemplate() {
  if (!ui.state.active) return;
  const keep = caretKeep();
  const t = await pickTemplate();
  if (t) insertAt(keep, fillTemplate(untitled(t.body)));
}

function dropMedia(e, list) {
  if (!ui.state.active) return ui.toast('Open a note first, then drop the file into it');
  const host = e.target.closest?.(HOSTS);
  if (ui.state.mode === 'source' && (!host || host.id === 'live')) return insertSource(live.attachFiles(list));
  const at = document.caretRangeFromPoint?.(e.clientX, e.clientY);
  if (host && !host.isContentEditable) return ui.toast('This note can’t be edited right now');
  const md = live.attachFiles(list);
  if (!md) return;
  if (host && at && host.contains(at.startContainer)) {
    host.focus();
    getSelection().removeAllRanges();
    getSelection().addRange(at);
    return live.insertMarkdown(md, host);
  }
  ui.focusEnd();
  live.insertMarkdown(md);
}

function stateBtn(b, on) {
  b.textContent = on ? 'On' : 'Turn on';
  b.classList.toggle('on', on);
  b.setAttribute('aria-pressed', on);
  b.title = on ? 'On — click to turn off' : 'Off — click to turn on';
}

function paintAttach(count = false) {
  const on = peer.enabled();
  stateBtn($('p2p-on'), on);
  $('p2p-state').textContent = on
    ? `On · ${peer.summary()}. Your signed-in devices copy each other's attachments directly while both are open, never through Firebase. Connecting shows each device's IP address to the other and to Google, which already runs Firebase sync. On for every device signed in to this account while Sync settings too is on.`
    : 'Off · attachments stay on the device they were added on. Turn on so your other signed-in devices copy them straight from this one while both are open.';
  paintTransfers();
  if (count) attach.usage().then(u => {
    $('att-prune').disabled = !u.count;
    $('att-usage').textContent = u.count
      ? `${u.count.toLocaleString()} file${u.count === 1 ? '' : 's'} · ${mb(u.bytes)}. Never uploaded by sync and not in JSON exports.`
      : 'None yet. Paste or drop an image or video into a note.';
  }).catch(() => ($('att-usage').textContent = 'Unlock to see them.'));
}

function paintTransfers() {
  const box = $('p2p-files'), list = peer.transfers();
  box.hidden = !list.length;
  if (!list.length) return box.replaceChildren();
  const names = new Map(), wanted = new Set(list.map(t => t.id));
  for (const n of store.notes.values()) {
    if (n.deleted || !n.body.includes('att:')) continue;
    for (const m of n.body.matchAll(/(!?)\[([^\]\n]*)\]\(att:([a-f0-9]{24}\.\w+)\)/g))
      if (wanted.has(m[3]) && !names.has(m[3])) names.set(m[3], { name: m[2] || (m[1] ? 'Image' : 'File'), note: n.title || 'Untitled' });
  }
  const rows = list.slice(0, 100).map(t => {
    const st = t.st, pct = t.out ? t.pct : st?.s === 'transfer' ? st.pct || 0 : null;
    const row = document.createElement('div');
    row.className = 'p2p-file';
    const top = document.createElement('div');
    const b = document.createElement('b'), what = names.get(t.id);
    b.textContent = what ? `${what.name} · ${what.note}` : t.id;
    const s = document.createElement('span');
    s.textContent = t.out ? `Sending to ${t.to} · ${pct}%` : attach.describe(st) || 'Waiting';
    top.append(b, s);
    row.append(top);
    if (pct !== null) { const bar = document.createElement('i'); bar.style.setProperty('--pct', pct + '%'); row.append(bar); }
    const why = !t.out && st?.sub?.split('|')[0];
    if (why && st.s === 'unreachable') { const w = document.createElement('small'); w.textContent = why; row.append(w); }
    return row;
  });
  if (list.length > 100) { const more = document.createElement('small'); more.textContent = `and ${list.length - 100} more`; rows.push(more); }
  box.replaceChildren(...rows);
}

function bindAttachments() {
  attach.watch();
  addEventListener('click', e => {
    const a = e.target.closest?.('a.att-file, [data-file]');
    if (!a) return;
    e.preventDefault();
    e.stopPropagation();
    attach.save(a.dataset.att || a.dataset.file, a.dataset.name || a.textContent).then(m => m && ui.toast(m, 4000));
  }, true);
  attach.setFetcher(peer.request);
  attach.setAddHook(peer.added);
  live.setWarn(m => ui.toast(m, 4000));
  live.setMediaHandler(insertMedia);
  live.setFilesHandler(ui.addFiles);
  live.setTemplateHandler(insertTemplate);
  live.setSnippets(() => templates().map(n => ({ label: tplName(n), get: () => fillTemplate(untitled(n.body)) })));
  sync.setSessionHandler(peer.setSession);
  peer.setPainter(() => { if (!$('settings').hidden) paintAttach(); });
  ui.el.editor.addEventListener('paste', e => {
    const list = live.clipFiles(e.clipboardData);
    if (!list.length) return;
    e.preventDefault();
    insertSource(live.attachFiles(list));
  });
  $('p2p-on').onclick = async () => {
    const on = !peer.enabled();
    if (!(await ui.modal(on ? {
      title: 'Sync attachments between devices?',
      note: 'Your signed-in devices will copy attachments straight from each other while both are open. The files never go through Firebase. '
        + 'To connect, each device learns the other one\u2019s IP address, and so does Google\u2019s connection server \u2014 the same company that already runs Firebase sync, so nobody new sees it. '
        + (vault.isEnabled() ? 'With encryption on, the connection details passed through Firebase are sealed under your key.'
          : 'Encryption is off, so the connection details (including IP addresses) pass through Firebase readable for up to a minute.')
        + ' Two devices on strict networks, like some offices or mobile carriers, may not reach each other.',
      ok: 'Turn on',
    } : {
      title: 'Stop syncing attachments?',
      note: 'Files already on this device stay. Ones that are only on your other devices show a placeholder here until you turn this back on.',
      ok: 'Turn off', danger: true,
    }))) return;
    peer.setEnabled(on);
    ui.itemChanged('p2p');
    paintAttach();
    ui.toast(peer.enabled() ? (sync.info().signedIn ? 'Device-to-device sync on' : 'On — sign in to sync so your devices can find each other') : 'Device-to-device sync off');
  };
  $('att-prune').onclick = async () => {
    let backups;
    try { backups = await history.texts(); }
    catch { return ui.toast('A version or snapshot could not be opened, so nothing was removed.', 5000); }
    const keep = new Set();
    for (const n of store.notes.values()) attach.refs(n.body).forEach(id => keep.add(id));
    for (const t of backups) attach.refs(t).forEach(id => keep.add(id));
    const n = await attach.prune(keep);
    ui.toast(n ? `Removed ${n} unused file${n === 1 ? '' : 's'}` : 'Every file is still used by a note, a version or a snapshot');
    paintAttach(true);
  };
}

const dropDB = name => new Promise(res => { const r = indexedDB.deleteDatabase(name); r.onsuccess = r.onerror = r.onblocked = () => res(); });

async function wipeDevice() {
  store.clear();
  vault.lock();
  await Promise.all([dropDB('notepad-plus'), dropDB('npplus-enc-vault')]);
  for (const k of Object.keys(localStorage))
    if (['npplus.enc', 'npplus.journal', 'npplus.journal-gone', 'npplus.folders', 'npplus.quick-draft', 'npplus.words', 'npplus.graves', 'npplus.synced', 'npplus.bases',
      'npplus.remind-memo', 'npplus.remind-fired', 'npplus.folds', 'npplus.capture-draft', 'npplus.recent', 'npplus.spots', 'npplus.goals', 'npplus.fresh'].includes(k) || k.startsWith('npplus.quick.')) localStorage.removeItem(k);
}

const obStep = name => {
  if (name === 'choose') {
    const hasConfig = !!sync.config();
    $('ob-have').hidden = hasConfig;
    $('ob-signin-direct').hidden = !hasConfig;
    const own = !sync.builtIn();
    // The built-in project is the app maker's server, so say where the notes go rather than "nothing to set up".
    $('ob-signin-sub').textContent = own ? 'This browser already holds your Firebase config. Just sign back in to your account.' : 'Sign in with Google and your notes follow you to your phone and other browsers. They are kept on Natino’s sync server; turn on encryption and only you can read them.';
    $('ob-setup-title').textContent = hasConfig ? 'Use my own Firebase project' : 'Sync across my devices';
    $('ob-setup-sub').textContent = hasConfig ? 'Keep your notes on a server only you control. About three minutes, walked through step by step.' : 'Your notes follow you to your phone and other browsers. Needs a free Firebase project — about three minutes, walked through step by step.';
  }
  if (name === 'choose') $('ob-local-sub').textContent = desktop.on ? 'Notes stay on this computer. No account, nothing uploaded, works offline.' : 'Notes stay in this browser. No account, nothing uploaded, works offline.';
  if (name === 'extras') {
    $('ob-ws-base').placeholder = ui.niceName();
    $('ob-place-row').hidden = !mirror.supported() || vault.isEnabled();
    $('ob-extras-note').textContent = $('ob-place-row').hidden ? 'Optional, and you can change it any time in Settings.' : 'Both are optional and can be changed any time in Settings.';
  }
  if (name === 'signin') sync.enable();
  for (const s of document.querySelectorAll('#onboard [data-step]')) s.hidden = s.dataset.step !== name;
  const sec = document.querySelector(`#onboard [data-step="${name}"]`);
  if (name !== 'choose' && !matchMedia('(pointer: coarse)').matches) requestAnimationFrame(() => sec?.querySelector('textarea, .btn.pri')?.focus({ preventScroll: true }));
};

function parseConfig(text) {
  let t = String(text || '').replace(/^[ \t]*\/\/[^\n]*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');

  const m = t.match(/[Cc]onfig\s*=\s*\{/);
  let start = m ? t.indexOf('{', m.index) : t.indexOf('{');
  if (start < 0) throw new Error('That does not look like a config object — paste the whole { … } block.');

  let depth = 0, end = -1;
  for (let i = start; i < t.length; i++) {
    if (t[i] === '{') depth++;
    else if (t[i] === '}' && !--depth) { end = i; break; }
  }
  if (end < 0) throw new Error('That config looks cut off — the closing } is missing.');
  t = t.slice(start, end + 1);

  try { return JSON.parse(t); } catch {}
  const relaxed = t
    .replace(/([{,]\s*)([A-Za-z_$][\w$]*)\s*:/g, '$1"$2":')
    .replace(/'([^']*)'/g, '"$1"')
    .replace(/,(\s*[}\]])/g, '$1');
  try { return JSON.parse(relaxed); }
  catch { throw new Error('Could not read that config. Copy the whole firebaseConfig object from the console.'); }
}

let obWas = null;

function onboarding() {
  $('ob-rules').textContent = RULES;
  obStep('choose');
  obWas = onboarded() ? sync.enabled() : null;
  $('ob-close').hidden = obWas === null;
  $('onboard').hidden = false;
  shield();
  return new Promise(res => (finishOnboard = res));
}

let obEnd = [], obSpace = null, obToast = null;
function obDone(title, note, returning = false, act = null) {
  obEnd = [title, note, act];
  if (obWas !== null || returning) return obFinish();
  obStep('extras');
}

function obFinish() {
  obToast = obEnd[1] ? obEnd : null;
  closeOnboarding();
}

const obToasted = () => { if (obToast) ui.toast(obToast[1], 9000, obToast[2] || undefined); obToast = null; };

function closeOnboarding() {
  localStorage.setItem(ONBOARD_KEY, '1');
  $('onboard').hidden = true;
  shield();
  const done = finishOnboard;
  finishOnboard = null;
  if (done) done();
}

const AUTH_HELP = [
  ['operation-not-allowed', m => `${m} is not enabled yet — turn it on under Authentication → Sign-in method in the console, then try again.`],
  ['configuration-not-found', () => 'This project has no Authentication set up yet. Open Authentication → Get started in the console, enable a sign-in method, then try again.'],
  ['api-key-not-valid', () => 'That API key was not accepted. Go back and check you copied the whole config from Project settings → Your apps.'],
  ['invalid-api-key', () => 'That API key was not accepted. Go back and check you copied the whole config from Project settings → Your apps.'],
  ['project-not-found', () => 'No project with that id. Check projectId in the config you pasted.'],
  ['unauthorized-domain', () => `This site (${location.hostname}) is not on the project's allowed list. Add it under Authentication → Settings → Authorized domains.`],
  ['popup-blocked', () => 'Your browser blocked the sign-in popup. Allow popups for this page and try again.'],
  ['popup-closed', () => 'The sign-in window closed before it finished.'],
  ['cancelled-popup', () => 'The sign-in window closed before it finished.'],
  ['network-request-failed', () => 'Could not reach Firebase. Check your connection and try again.'],
  ['web-storage-unsupported', () => 'This window blocks the storage Google sign-in needs (common in private/incognito windows). Allow third-party cookies for this site, or sign in from a normal window.'],
];

function bindOnboard() {
  const fail = (id, msg) => { const e = $(id); e.textContent = msg; e.hidden = false; };

  for (const b of document.querySelectorAll('#onboard [data-pick]')) {
    b.onclick = () => {
      const pick = b.dataset.pick;
      if (pick === 'local') {
        if (sync.enabled()) sync.disable();
        protect(true);
        // One short sentence and a button: the old paragraph covered the welcome note's to-dos for nine seconds.
        return obDone('Local only', desktop.on ? 'Your notes stay on this computer. Turn on sync any time in Settings.'
          : 'Your notes stay in this browser. Clearing its data deletes them, so keep a backup.', false, desktop.on ? null : { label: 'Back up…', run: () => ui.openSettings('backups') });
      }
      if (pick === 'signin') $('ob-signin-err').hidden = true;
      obStep(pick);
    };
  }

  $('ob-copy-rules').onclick = () => navigator.clipboard.writeText(RULES)
    .then(() => ui.toast('Rules copied'), () => ui.toast('Could not copy — select the text instead'));

  $('ob-setup-next').onclick = () => obStep('config');

  const leave = () => {
    if (obWas === false && sync.enabled() && !sync.info().signedIn) sync.disable();
    closeOnboarding();
  };
  $('ob-close').onclick = leave;
  addEventListener('keydown', e => {
    if (e.key !== 'Escape' || $('onboard').hidden || $('ob-close').hidden || !$('askpass').hidden || !$('codes').hidden) return;
    e.preventDefault();
    e.stopPropagation();
    leave();
  }, true);

  $('ob-config-next').onclick = () => {
    $('ob-config-err').hidden = true;
    try {
      sync.saveConfig(parseConfig($('ob-config').value));
      obStep('signin');
    } catch (e) { fail('ob-config-err', e.message); }
  };

  const signIn = async (fn, what) => {
    $('ob-signin-err').hidden = true;
    $('ob-google').disabled = true;
    try {
      await fn();
      joinedAccount = true;
      const had = await sync.account().catch(() => null);
      if (had?.vault) obDone('Encrypted and syncing', 'This account is encrypted. Enter your passphrase and your notes come in.', true);
      else if (had?.notes || had?.prefs) obDone('Syncing', 'Signed in. Your notes are coming in. You can turn on encryption any time from Settings.', true);
      else obStep('encrypt');
    } catch (e) {
      const code = (e && (e.code || e.message)) ? String(e.code || e.message) : '';
      const hit = AUTH_HELP.find(([key]) => code.includes(key));
      fail('ob-signin-err', hit ? hit[1](what) : (e && e.message) || 'Sign-in failed.');
    }
    $('ob-google').disabled = false;
  };

  $('ob-google').onclick = () => signIn(sync.signInGoogle, 'Google sign-in');

  $('ob-encrypt-yes').onclick = async () => {
    if (await enableEncryption())
      obDone('Encryption enabled', 'Keep your recovery codes somewhere safe. Check Sync for upload progress.');
    else if (vault.isEnabled()) obDone('Encryption incomplete', 'Open Settings and retry encryption before sharing this device.');
  };
  $('ob-encrypt-no').onclick = async () => {
    if (sync.builtIn() && !(await ui.modal({
      title: 'Sync without encryption?',
      note: 'Your notes will be stored readable on Natino’s shared Firebase server, where whoever runs it — or anyone who breaks into it — can read them. With encryption on, only you can.',
      ok: 'Sync unencrypted', danger: true,
    }))) return;
    obDone('Syncing', 'Your notes sync across devices. You can turn on encryption any time from Settings.');
  };

  $('ob-place-folder').onclick = async () => {
    $('ob-place-err').hidden = true;
    try {
      if (!(await mirror.choose())) return;
      obEnd[1] += ` Every note is also a Markdown file in ${mirror.status().name}.`;
      $('ob-place-folder').textContent = `✓ ${mirror.status().name}`;
      $('ob-place-folder').disabled = true;
    } catch (e) { fail('ob-place-err', `Could not use that folder: ${e?.message || e}`); }
  };
  $('ob-spaces-form').onsubmit = e => {
    e.preventDefault();
    obSpace = { base: $('ob-ws-base').value.trim() || $('ob-ws-base').placeholder };
    obEnd[1] += ` Workspaces are on: your notes are in ${obSpace.base}. Add more from the workspace switcher in the sidebar.`;
    obFinish();
  };
  $('ob-start').onclick = obFinish;
}

function openSettings() {
  ui.openSettings();
  paintVault();
  $('fb-editor').hidden = true;
  paintSync();
  paintAttach(true);
}

function paintSync() {
  const { enabled, signedIn, who, at, pending, elsewhere } = sync.info(), wait = enabled && !signedIn && !elsewhere;
  status(!enabled ? 'Off · notes stay on this device only.'
    : elsewhere ? 'On · running in another tab of this browser'
    : wait ? 'Waiting for you to sign in. Nothing syncs until you do.'
    : pending ? `On · ${pending} change${pending === 1 ? '' : 's'} waiting to upload`
    : at ? 'On · synced ' + ui.ago(at) : 'On · connecting…');
  const b = $('fb-on');
  stateBtn(b, enabled && (signedIn || elsewhere));
  b.classList.toggle('wait', wait);
  if (wait) Object.assign(b, { textContent: 'Pending sign-in', title: 'Click to turn sync off' });
  $('fb-setup').hidden = !wait;
  $('fb-elsewhere').hidden = !elsewhere;
  $('fb-prefs-row').hidden = $('p2p-row').hidden = $('fb-account').hidden = $('fb-safety').hidden = !enabled || !signedIn;
  $('fb-prefs').classList.toggle('off', !sync.prefsSyncOn());
  $('fb-who').textContent = 'Signed in as ' + who + (who?.startsWith('a guest')
    ? '. Other devices can’t join a guest account: sign out and use Google to sync between devices.'
    : '. Sign in with this same account on your other devices, or they won’t see these notes.');
  $('fb-project').textContent = (sync.builtIn() ? 'Natino’s shared server' : `Your own Firebase project (${sync.config()?.projectId || 'none'})`)
    + (enabled && sync.builtIn() && !vault.isEnabled() ? ' · not encrypted: readable on the server — turn on encryption in Sync' : '');
  $('fb-reset').hidden = sync.builtIn();
}

const status = msg => ($('fb-status').textContent = msg);
const syncErr = e => {
  const code = String(e?.code || e?.message || ''), hit = AUTH_HELP.find(([key]) => code.includes(key));
  const msg = hit ? hit[1]('Google sign-in') : e?.message || 'That didn’t work.';
  status(msg);
  ui.toast(msg, 9000);
};

function cleanupScreen(message) {
  document.body.inert = false;
  const status = document.createElement('p');
  status.textContent = message;
  document.body.replaceChildren(status);
  document.title = 'Natino';
}

async function accountSignOut() {
  if (stopClaudeFirst()) return;
  const clear = !desktop.on && !sync.info().guest;
  const count = clear ? (await attach.usage()).count : 0;
  if (!await ui.modal({
    title: clear ? 'Sign out and clear this browser?' : 'Sign out and keep local notes?',
    note: clear ? 'Natino will check your notes against Firebase, then clear browser notes, settings, unlock keys, history and snapshots. '
      + (count ? 'This also deletes ' + count + ' local attachments. Firebase does not back them up. Save copies first. ' : '')
      + 'Files saved to a folder stay there. Reconnect the folder after signing back in.'
      + (vault.isEnabled() ? ' Keep your passphrase or recovery codes to unlock again.' : '')
      : 'Notes and saved files stay on this device. Other people using this profile can still see unlocked notes.',
    ok: clear ? 'Sign out and clear' : 'Sign out', danger: clear,
  })) return;
  document.body.inert = true;
  try {
    ui.commit();
    if (await store.flush() === false) throw new Error('Could not save your edits. Sign-out stopped.');
    if (!clear) {
      await sync.signOut();
      paintSync();
      return;
    }
    await session.alone(async () => {
      if (mirror.status().busy || localStorage.getItem('npplus.capture-draft')
        || Object.keys(localStorage).some(k => k.startsWith('npplus.quick.'))
        || (await allNotes()).some(row => !store.notes.has(row.id))
        || (await attach.usage()).count !== count)
        throw new Error('Check unfinished drafts, attachments and folder sync before clearing this browser.');
      mirror.pauseForSignOut(true);
      try { await sync.signOutBrowser(session.beginCleanup); }
      finally { if (!session.cleaning()) mirror.pauseForSignOut(false); }
      session.cacheCleared();
    });
  } finally {
    document.body.inert = false;
    if (session.cleaning()) {
      vault.lock();
      cleanupScreen('Signing out and clearing this browser…');
      location.replace(location.pathname);
    }
  }
}

function bindSettings() {
  const connect = async () => {
    await sync.start();
    $('fb-editor').hidden = true;
    paintSync();
  };
  $('fb-edit').onclick = () => {
    $('fb-config').value = JSON.stringify(sync.config(), null, 2);
    $('fb-editor').hidden = false;
    $('fb-config').focus();
  };
  $('fb-cancel').onclick = () => ($('fb-editor').hidden = true);
  $('fb-save').onclick = async () => {
    if (stopClaudeFirst()) return;
    try {
      sync.saveConfig(parseConfig($('fb-config').value));
      await connect();
      ui.toast('Firebase config saved');
    } catch (err) { syncErr(err); }
  };
  $('fb-reset').onclick = async () => {
    if (stopClaudeFirst()) return;
    sync.resetConfig();
    await connect();
    ui.toast('Using the built-in config');
  };
  const off = () => { sync.disable(); paintSync(); };
  $('fb-on').onclick = async () => {
    const { enabled, signedIn } = sync.info();
    if (!enabled) {
      sync.enable();
      await connect();
      return;
    }
    if (!signedIn && !sync.info().elsewhere) return off();
    if (!(await ui.modal({
      title: 'Turn off sync?',
      note: 'Notes stay on this device and in your account, but edits stop going between your devices until you turn it back on. Nothing is deleted.',
      ok: 'Turn off', danger: true,
    }))) return;
    ui.commit();
    await store.flush();
    sync.disable();
    paintSync();
    ui.toast('Sync off — your notes stay on this device');
  };
  $('fb-setup-signin').onclick = () => !stopClaudeFirst() && sync.signInGoogle().then(paintSync).catch(syncErr);
  $('fb-setup-cancel').onclick = off;
  $('fb-take').onclick = () => { sync.takeOver(); setTimeout(paintSync, 1500); };
  $('fb-out').onclick = () => accountSignOut().catch(e => ui.toast(e.message, 9000));
  $('fb-prefs').onclick = () => { sync.setPrefsSync(!sync.prefsSyncOn()); paintSync(); };
  setInterval(() => { if (!$('settings').hidden) paintSync(); }, 5000);
}

async function offerRecovery(list) {
  const box = $('recover');
  $('recover-list').textContent = list.map(r => '• ' + (store.notes.get(r.id)?.title || 'Untitled')).join('\n');
  box.hidden = false;
  $('recover-save').onclick = async () => {
    if (await confirmExport())
      download(`natino-backup-${new Date().toISOString().slice(0, 10)}.json`,
        JSON.stringify([...store.notes.values()].map(store.plain), null, 2), 'application/json');
  };
  $('recover-keep').onclick = () => (box.hidden = true);
  $('recover-drop').onclick = () => {
    box.hidden = true;
    const { tabs, active } = ui.state;
    ui.clearView();
    for (const { id, before } of list) {
      if (!before) { store.purge(id); continue; }
      const n = store.notes.get(id);
      if (n && !!n.deleted !== !!before.deleted) before.deleted ? store.remove(id) : store.restore(id);
      store.update(id, { body: before.body, pinned: before.pinned, folder: before.folder || '', color: before.color || null });
    }
    ui.state.tabs = tabs.filter(id => store.notes.has(id) && !store.notes.get(id).deleted);
    ui.paintTabs();
    ui.refreshList();
    const next = ui.state.tabs.includes(active) ? active : ui.state.tabs[0];
    if (next) ui.openNote(next);
    ui.toast('Recovered edits discarded');
  };
}


function land(welcome) {
  const s = ui.state;
  if (welcome) { s.tabs = [welcome.id]; s.active = welcome.id; return; }
  if (s.start === 'recent') {
    const n = store.live().filter(x => !store.isTemplate(x) && spaces.has(x) && !store.meta(x).archived).sort((a, b) => b.updated - a.updated)[0];
    if (n) { if (!s.tabs.includes(n.id)) s.tabs.push(n.id); s.active = n.id; }
  } else if (s.start === 'list' || s.start === 'blank') {
    s.tabs = [];
    s.active = null;
    if (s.start === 'list') ui.showAllNotes();
  }
}

const painted = () => { document.getElementById('app').classList.remove('loading'); performance.mark?.('natino:painted'); };

async function hydrate(opts) {
  try { return await fill(opts); } finally { painted(); }
}

async function fill({ seed = false } = {}) {
  const [{ loaded, sealed, recovered }] = await Promise.all([store.load(), files.load()]);
  if (ui.SOLO) {
    ui.state.tabs = [ui.SOLO];
    ui.state.active = ui.SOLO;
    ui.paintTabs();
    ui.refreshList();
    if (store.notes.get(ui.SOLO)) ui.openNote(ui.SOLO);
    else ui.reload();
    return painted();
  }
  const seeded = seed && !loaded && !sealed ? SEED().map(body => store.create({ body })) : [];

  const launch = !heldTabs;
  if (heldTabs) { ui.state.tabs = heldTabs.tabs; ui.state.active = heldTabs.active; heldTabs = null; }
  ui.state.tabs = ui.state.tabs.filter(id => store.notes.has(id) && !store.notes.get(id).deleted);
  if (launch) land(seeded[0]);
  if (ui.state.active && !ui.state.tabs.includes(ui.state.active)) ui.state.active = ui.state.tabs[0] || null;

  ui.paintTabs();
  ui.refreshList();
  if (ui.state.active) ui.openNote(ui.state.active);
  else ui.reload();
  painted();
  idleReset();
  if (sealed) ui.toast(`${sealed} note${sealed === 1 ? '' : 's'} could not be opened with this key`, 5000);
  if (recovered.length) offerRecovery(recovered);
  ui.restoreSplit();
  drainQuick();
  drainShared().catch(e => console.error(e));
  peer.start();
  setTimeout(() => history.due().catch(e => console.error(e)), 3000);
  setTimeout(() => autoEmptyTrash().catch(e => console.error(e)), 8000);
  remind.start();
  mirror.start();
  if (claude) await claude.resume();
  setTimeout(() => { storageCheck(); backupNag(); protect(); }, 15000);
}

function drainQuick() {
  if (vault.isEnabled() && !vault.isUnlocked()) return;
  const keys = Object.keys(localStorage).filter(k => k.startsWith('npplus.quick.')).sort();
  if (!keys.length) return;
  for (const k of keys) {
    const [first, ...rest] = (localStorage.getItem(k) || '').trim().split('\n');
    if (first) store.create({ body: `# ${first.replace(/^#+\s*/, '')}${rest.length ? '\n\n' + rest.join('\n').trim() : ''}`, folder: ui.fixedDir() });
    localStorage.removeItem(k);
  }
  ui.refreshList();
  ui.toast(`Added ${keys.length} quick note${keys.length === 1 ? '' : 's'}`);
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const dailyAt = n => {
  const m = n && store.isDaily(n) && /, (\w+) (\d{1,2})(?:, (\d{4}))?$/.exec(n.title);
  return m ? new Date(m[3] ? +m[3] : new Date(n.created || n.updated).getFullYear(), MONTHS.indexOf(m[1]), +m[2]).getTime() : null;
};

function todayNote() {
  const title = new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }), old = title.replace(/, \d{4}$/, '');
  const pick = ui.state.dailyTpl, chosen = store.notes.get(pick);
  const daily = !pick ? null : usable(chosen) ? chosen : templates().find(n => /^(daily|today|journal)\b/i.test(n.title));
  const year = new Date().getFullYear(), same = store.live().find(n => spaces.has(n) && (n.title === title || n.title === old && new Date(n.created || n.updated).getFullYear() === year));
  return same || store.create({ body: `# ${title}\n\n` + (daily ? fillTemplate(untitled(daily.body)) : '- '), folder: ui.dailyDir() });
}

function titled(text) {
  const t = text.trim(), first = t.split('\n')[0];
  return first.length <= 80 ? `# ${first.replace(/^#+\s*/, '')}\n\n${t.slice(first.length).trim()}`.trimEnd() : `# ${first.slice(0, 60).trimEnd()}…\n\n${t}`;
}

function appendTo(id, text) {
  if (!store.notes.get(id)) return;
  const shown = id === ui.state.active || id === ui.state.split?.id;
  if (shown) ui.commit();
  store.update(id, { body: store.notes.get(id).body.replace(/\n- ?\s*$/, '').replace(/\s*$/, '') + '\n\n' + text.trim() });
  if (shown) ui.reload();
  ui.refreshList();
}

function captured(dest, text, id) {
  const open = n => ({ label: 'Open', run: () => ui.openNote(n.id) });
  if (dest === 'new') { const n = store.create({ body: titled(text), folder: ui.fixedDir() }); ui.refreshList(); return ui.toast('Saved as a new note', 4000, open(n)); }
  const n = dest === 'today' ? todayNote() : store.notes.get(id);
  if (!n) return;
  if (ui.isLocked(n.id)) {
    const m = store.create({ body: titled(text), folder: ui.fixedDir() });
    ui.refreshList();
    return ui.toast(`“${n.title}” is locked, so this went into a new note`, 5000, open(m));
  }
  appendTo(n.id, text);
  ui.toast(dest === 'today' ? 'Added to today’s note' : `Added to “${n.title}”`, 4000, open(n));
}

// Shared items always open in quick capture, all of them together, and are saved only when the user presses
// Save: any website can POST a form to ./share, so parking several used to write notes nobody had seen.
async function drainShared() {
  if (desktop.on || !self.caches || (vault.isEnabled() && !vault.isUnlocked())) return;
  const c = await caches.open('natino-shared');
  const items = [];
  for (const r of await c.keys()) {
    const it = await (await c.match(r))?.json().catch(() => null);
    await c.delete(r);
    if (!it) continue;
    const parts = [it.title, it.text, it.url].map(x => String(x || '').trim()).filter((x, i, a) => x && !a.slice(0, i).some(y => y.includes(x)));
    if (parts.length) items.push(parts.join('\n\n'));
  }
  if (items.length) ui.openCapture(items.join('\n\n').slice(0, 200000));
}

(async function boot() {
  if (!desktop.on) {
    await session.enterSession();
    if (session.cleaning()) {
      cleanupScreen('Finishing sign-out…');
      try {
        await session.alone(() => session.finishCleanup(sync.retryCacheClear));
        location.replace(location.pathname);
      } catch {
        cleanupScreen('Sign-out cleanup is incomplete. Close other Natino tabs, reconnect and reload to retry.');
      }
      return;
    }
  }
  store.prefetch();
  ui.loadUI();
  ui.setCommandHandler(handle);
  ui.setCaptureHandler(captured);
  ui.setVaultProbe(() => vault.isEnabled() && vault.isUnlocked());
  ui.bind();
  bindSettings();
  bindVault();
  bindLock();
  bindOnboard();
  bindSnaps();
  bindTrashAuto();
  history.init();

  sync.setReporter((state, label, at) => { ui.setSyncState(state, label, at); paintSync(); });
  sync.setFirstSyncHook(async () => {
    if (!store.live().length) return;
    ui.commit();
    await history.snapshot('safety', 'Before first sync with this account');
  });
  sync.setBulkHook(async n => {
    ui.commit();
    await history.snapshot('safety', `Before ${n.toLocaleString()} changes from another device`);
  });
  store.on((type, p) => {
    if (type === 'revived') ui.toast(`“${store.notes.get(p)?.title || 'A note'}” was edited on another device, so it was kept instead of deleted`, 6000);
    if (type === 'deduped') {
      const n = p.same + p.joined;
      const t = `${n.toLocaleString()} note${n === 1 ? ' was' : 's were'} already in your account, so ${n === 1 ? 'it wasn’t' : 'they weren’t'} added twice`;
      if (p.conflicts) ui.toast(t + ' — some were different, so pick a version', 8000, { label: 'Review', run: () => ui.reviewConflict(p.id) });
      else ui.toast(t + (p.joined ? ` · ${p.joined} merged` : ''), 5000);
    }
  });

  const save = () => { if (!session.cleaning()) { ui.commit(); ui.saveSpot(); store.flush(); } };
  addEventListener('pagehide', save);
  document.addEventListener('visibilitychange', () => document.hidden && save());
  store.on(type => type === 'save-failed'
    && ui.toast('Could not write to this device’s storage — your edits are held in a local backup. Export your notes to be safe.', 8000));
  store.on((type, p) => {
    if (type !== 'merged') return;
    const t = `“${store.notes.get(p.id)?.title || 'A note'}”`;
    const undo = () => {
      const n = store.notes.get(p.id);
      if (!n) return;
      ui.commit();
      if (n.body !== p.text) return ui.toast(`${t} has changed since — both earlier versions are in its version history`, 5000);
      store.update(p.id, { body: p.mine });
      store.emit('adopted', store.notes.get(p.id));
    };
    if (p.conflicts) ui.toast(`${t} was changed in the same place on two devices — pick a version in the note`, 8000, { label: 'Review', run: () => ui.reviewConflict(p.id) });
    else ui.toast(`Merged changes to ${t} from another device`, 6000, { label: 'Undo', run: undo });
  });
  const renamed = new Map();
  let relinkAt = 0;
  if (!ui.SOLO) store.on((type, p) => {
    if (type !== 'editing') return;
    if (!renamed.has(p.id)) renamed.set(p.id, store.titleOf(p.body));
    clearTimeout(relinkAt);
    relinkAt = setTimeout(() => {
      const moves = [...renamed].map(([id, from]) => [from, store.notes.get(id)]).filter(([from, n]) => n && !n.deleted && from !== n.title && from !== 'Untitled' && !store.byTitle(from));
      renamed.clear();
      if (!moves.length) return;
      ui.commit();
      const ids = moves.flatMap(([from, n]) => store.relink(from, n.title));
      ids.filter(ui.editing).forEach(ui.reloadNote);
      if (ids.length) ui.toast(`Updated links in ${ids.length} note${ids.length === 1 ? '' : 's'} to the new title`);
    }, 1500);
  });
  sync.setLockedHandler(before => lockNow(before));
  sync.setSwitchHandler(switchAccount);
  bindRemoteImages();
  bindMirror();
  if (macApp && !ui.SOLO) claude = bindClaude(ui);
  bindAttachments();
  sync.setPrefs(ui.prefsSnapshot, ui.applyRemotePrefs);
  ui.setPrefsHook(() => sync.pushPrefs());
  if (desktop.on) sync.setTokenProvider(desktop.googleToken);
  if (!ui.SOLO) addEventListener('storage', e => e.key?.startsWith('npplus.quick.') && drainQuick());
  bindWindows();

  if (!onboarded() && !ui.SOLO) { desktop.ready(); await onboarding(); }

  if (vault.isEnabled() && !(await vault.tryRemembered())) { desktop.ready(); lockBoot = true; await showLock(); }

  await hydrate({ seed: !joinedAccount });
  if (obSpace) await ui.setSpaces(true, obSpace.base);
  obToasted();
  ui.toggleRail(ui.state.rail, false);
  const go = new URLSearchParams(location.search).get('go');
  if (go) {
    window.history.replaceState(window.history.state, '', location.pathname);
    ({ capture: () => ui.openCapture(), new: () => handle('new'), today: () => handle('today'), search: () => ui.openPalette('', 'notes'), todos: () => ui.openTodos() })[go]?.();
  }
  desktop.bind({ beforeQuit: () => claude?.suspend(), onNew: () => handle('new'), onFiles: openFiles, solo: !!ui.SOLO });
  addEventListener('dragover', e => { if (e.dataTransfer?.types.includes('Files')) e.preventDefault(); });
  addEventListener('drop', e => {
    if (!e.dataTransfer?.files.length) return;
    e.preventDefault();
    const all = [...e.dataTransfer.files];
    const media = all.filter(f => !files.EXT.test(f.name));
    if (media.length) {
      dropMedia(e, media);
      const rest = all.filter(f => files.EXT.test(f.name));
      if (rest.length) openFiles(rest);
      return;
    }
    const items = [...e.dataTransfer.items];
    if (items[0]?.getAsFileSystemHandle) Promise.all(items.map(i => i.getAsFileSystemHandle()))
      .then(files.fromHandles).then(l => l.length ? openFiles(l) : ui.toast('Only Markdown and text files can be opened')).catch(() => ui.toast('Could not open the dropped file'));
    else openFiles([...e.dataTransfer.files]);
  });

  store.on(type => { if (type !== 'flushed' && type !== 'editing') scheduleRepaint(); });

  if (ui.SOLO) return;
  sync.wire();
  await desktop.allowAuthHost(sync.config()?.authDomain);
  sync.lead();

  try {
    const was = +localStorage.getItem('npplus.build') || 0;
    if (was && was < BUILD && !ui.SOLO) setTimeout(() => ui.toast(`Updated to build ${BUILD} — ${CHANGE}`, 6000), 800);
    localStorage.setItem('npplus.build', BUILD);
  } catch {}
  if (desktop.on) navigator.serviceWorker?.getRegistrations().then(rs => rs.forEach(r => r.unregister())).catch(() => {});
  else if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
    navigator.serviceWorker.addEventListener('message', e => {
      if (e.data?.type === 'updated') update.downloaded();
      if (e.data?.type === 'open-note' && store.notes.get(e.data.id)) ui.openNote(e.data.id);
    });
  }
})();
