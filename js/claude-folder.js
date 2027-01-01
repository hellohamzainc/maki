// This is a projection of one folder, not a second all-notes mirror.
// Only a Maki-created row can bind a file to a note. No title/body matching.
import * as store from './store.js';
import * as idb from './idb.js';
import * as log from './log.js';
import * as vault from './crypto.js';
import { safe, norm, out } from './mirror.js';
import { adopt } from './match.js';
import { listen } from './claude-read.js';
import { merge } from './merge.js';

const KEY = 'claude-folder-v1';
const context = () => vault.ctx('meta', KEY, 'record');
const fail = message => { throw new Error(message); };
const limit = s => {
  if (s.includes('\0') || s.length > 900000 || new TextEncoder().encode(s).length > 1000000)
    fail('A file is too large or contains binary data. Limit is 1 MB and 900,000 characters.');
};
const fresh = n => ({
  id: n.id, token: crypto.randomUUID(), base: null,
  path: safe(n.title).replace(/[^A-Za-z0-9 _-]/g, '_').slice(0, 70) + ' - ' + crypto.randomUUID() + '.md',
});
const folderOwner = () => JSON.stringify([localStorage.getItem('npplus.firebase'), localStorage.getItem('npplus.sync-owner')]);
const native = (action, id, args = {}) => log.native('claude_folder', { action, id, ...args });
const storage = {
  async read() {
    const item = await idb.getMeta(KEY);
    if (!item) return null;
    return JSON.parse(typeof item === 'string' ? await vault.openText(item, context()) : item.plain);
  },
  async write(state) {
    const json = JSON.stringify(state);
    const item = !state ? null : vault.isEnabled() ? await vault.sealText(json, context()) : { plain: json };
    await idb.setMeta(KEY, item);
  },
};

export class ClaudeFolder {
  constructor(io = native, db = storage, notice = () => {}) {
    this.io = io;
    this.db = db;
    this.notice = notice;
    this.state = null;
    this.active = false;
    this.error = '';
    this.tail = Promise.resolve();
    this.epoch = 0;
    this.reading = false;
  }

  serial(fn) {
    const task = this.tail.then(fn);
    this.tail = task.catch(() => {});
    return task;
  }

  allowed(n) {
    return !!(this.state && n && !n.deleted && n.folder === this.state.folder);
  }

  available() {
    return this.active && !this.error && this.state?.owner === folderOwner()
      && (!vault.isEnabled() || vault.isUnlocked());
  }

  mute() {
    if (!this.reading) return;
    this.reading = false;
    this.io('mute', this.state.id).catch(() => {});
  }

  revoke() {
    this.mute();
    this.active = false;
    this.epoch++;
  }

  pause(e) {
    log.warn('claude folder', e);
    this.revoke();
    this.error = String(e?.message || e);
    this.notice();
  }

  async save() { await this.db.write(this.state); }

  async enable(folder) {
    if (this.state || !folder || folder !== store.folderOf(folder)) fail('Choose one Maki folder.');
    const epoch = this.epoch, owner = folderOwner();
    const id = await this.io('pick', '');
    if (this.epoch !== epoch || owner !== folderOwner() || (vault.isEnabled() && !vault.isUnlocked())) {
      await this.io('close','');
      return;
    }
    this.state = { id, folder, owner: folderOwner(), rows: [] };
    await this.save();
    if (epoch !== this.epoch) return;
    this.error = '';
    this.active = true;
    await this.tick();
  }

  async resume(pick = false) {
    this.revoke();
    const epoch = this.epoch;
    await this.tail;
    try {
      const restored = await this.db.read();
      if (epoch !== this.epoch) return;
      this.state = restored;
      if (!this.state) { this.error = ''; return; }
      if (this.state.owner !== folderOwner()) fail('Account changed. Stop sharing and choose the folder again.');
      await this.io(pick ? 'pick' : 'resume', this.state.id);
      if (epoch !== this.epoch) return;
      this.error = '';
      this.active = true;
      await this.tick();
    } catch (e) { this.pause(e); }
    finally { this.notice(); }
  }

  tick() {
    const epoch = this.epoch;
    return this.serial(async () => {
      if (!this.active || epoch !== this.epoch) return;
      try {
        if (!this.available()) fail('Account or lock state changed. Sharing paused.');
        await this.reconcile(false, epoch);
        this.notice();
      } catch (e) { this.pause(e); }
    });
  }

  async reconcile(clean, epoch) {
    const s = this.state;
    if (!s || s.owner !== folderOwner()) fail('Account changed. No files were touched.');
    const files = new Set(await this.io('scan', s.id));
    const known = new Set(s.rows.map(r => r.path));
    if (!clean && [...files].some(p => !known.has(p))) fail('Unrecognized files. Move them outside the Claude folder and retry.');
    const ids = new Set(s.rows.map(r => r.id));
    if (!clean) for (const n of store.notes.values()) {
      if (this.allowed(n) && !ids.has(n.id)) s.rows.push(fresh(n));
    }
    if (s.rows.length > 2000) fail('Choose a folder with at most 2,000 notes.');
    const jobs = [];
    let missing = false, total = 0, changed = false;
    for (const r of s.rows) {
      if (epoch !== this.epoch) return;
      const raw = files.has(r.path) ? await this.io('read', s.id, { path: r.path }) : null;
      const disk = raw === null ? null : norm(raw);
      // A crash can occur between any two file writes. Settle the durable intent first.
      if (Object.hasOwn(r, 'next')) {
        if (disk === r.next) r.base = r.next;
        else if (disk !== r.base && r.base === null) fail('Interrupted copy changed on disk. Keep a backup before retrying.');
        delete r.next;
        changed = true;
      }
      if (disk === null && r.base !== null) { missing = true; continue; }
      if (disk !== null && r.base === null) fail('Unexpected replacement file. Restore the original and retry.');
      if (epoch !== this.epoch) return;
      if (disk !== null && disk !== r.base) store.emit('adopting', r.id);
      const n = store.notes.get(r.id);
      const inside = this.allowed(n);
      if (disk !== null && disk !== r.base) {
        // An edit racing a move belongs to the original note, never to a new shared copy.
        if (!n || n.deleted) fail('A removed note also has file edits. Save those edits separately before retrying.');
        const m = merge(r.base, n.body, disk, { mine: 'Maki', theirs: 'Claude folder', union: false });
        limit(m.text);
        if (m.text !== n.body) {
          store.emit('merging', { mine: store.plain(n), theirs: { ...store.plain(n), body: disk, updated: n.updated + 1 } });
          adopt(n, { body: m.text });
          if (m.conflicts) this.notice('Both edits were kept. Review the conflict in Maki.');
        }
      }
      const next = clean || !inside ? null : n.body;
      if (next !== null) {
        limit(next + '\n');
        total += next.length;
        if (total > 16000000) fail('This folder is too large. Choose a smaller folder.');
      }
      if (disk !== next) {
        r.next = next;
        jobs.push({ r, raw, next });
        changed = true;
      } else if (r.base !== next) { r.base = next; changed = true; }
    }
    if (missing && !clean) fail('A Markdown copy is missing. Restore the file and retry. No Maki notes were deleted.');
    if (changed && await store.flush() === false) fail('Could not save local edits. Copies were left in place.');
    if (epoch !== this.epoch) return;
    if (changed) await this.save();
    for (const { r, raw, next } of jobs) {
      if (epoch !== this.epoch) return;
      if (s.owner !== folderOwner()) fail('Account changed. Sharing paused.');
      const n = store.notes.get(r.id);
      if (next !== null && (!this.allowed(n) || n.body !== next)) fail('Folder changed during sync. Retry.');
      await this.io('change', s.id, { path: r.path, expected: raw, text: next === null ? null : out({}, next) });
      r.base = next;
      delete r.next;
    }
    const rows = s.rows.filter(r => r.base !== null);
    if (changed || rows.length !== s.rows.length) {
      s.rows = rows;
      await this.save();
    }
    if (missing) fail('A copy is missing. Restore it before resuming.');
  }

  // Revocation precedes any asynchronous work, including the final disk scan.
  suspend() {
    this.revoke();
    return this.serial(async () => {
      try {
        if (this.state) await this.reconcile(true, this.epoch);
      } catch (e) { this.pause('Some readable copies may remain. ' + (e?.message || e)); }
      finally {
        this.state = null;
        await this.io('close', '').catch(() => {});
        this.notice();
      }
    });
  }

  async disable(remove) {
    this.revoke();
    await this.tail;
    if (remove && this.state) await this.reconcile(true, this.epoch);
    await this.db.write(null);
    this.state = null;
    await this.io('forget', '');
    this.error = '';
    this.notice();
  }
}

export function bindClaude(ui) {
  const el = id => document.getElementById('claude-' + id);
  el('panel').hidden = false;
  let busy = false, lastError = '', timer;
  const paint = message => {
    const s = share.state;
    const on = !!(s || share.error);
    el('state').textContent = share.error ? 'Paused · ' + share.error
      : s ? (share.available() ? 'Sharing ' : 'Paused · ') + s.folder + ' · ' + s.rows.length + ' Markdown copies'
      : 'Off · Only notes directly in your chosen folder will be shared. No subfolders or attachments.';
    el('read').hidden = !share.available();
    el('test').hidden = !share.reading || !share.available();
    el('read').textContent = share.reading ? 'Stop MCP reads' : 'Allow MCP reads…';
    el('enable').hidden = on;
    el('stop').hidden = !on;
    if (!s) { el('events').hidden = true; el('events').textContent = ''; }
    el('retry').hidden = !share.error;
    for (const b of el('panel').querySelectorAll('button')) b.disabled = busy;
    if (message) ui.toast(message, 8000);
    if (share.error && lastError !== share.error) ui.toast('Claude folder paused. ' + share.error, 10000);
    lastError = share.error;
  };
  const share = new ClaudeFolder(native, storage, paint);
  listen(share, el, ui, paint);
  const act = fn => async () => {
    if (busy) return;
    busy = true;
    paint();
    try { await fn(); }
    catch (e) { if (String(e) !== 'Cancelled') share.pause(e); }
    finally { busy = false; paint(); }
  };
  el('enable').onclick = act(async () => {
    const folders = new Set([...store.folders().keys(), ...JSON.parse(localStorage.getItem('npplus.folders') || '[]')]);
    if (!folders.size) return ui.toast('Create a folder in Maki first.');
    const folder = await ui.chooseFrom([...folders].sort().map(f => [f, f, 'folder']));
    if (!folder) return;
    if (!await ui.modal({
      title: 'Share only “' + folder + '”?',
      note: (vault.isEnabled() ? 'Encryption is on. These copies are readable until Maki locks. ' : 'These copies are readable files. ')
        + 'Anyone with access to this Mac folder can read and edit them. Claude receives what it reads. Make an empty folder called “Maki Claude” in your home folder and choose it next.',
      ok: 'Choose folder',
    })) return;
    ui.commit();
    await share.enable(folder);
  });
  el('retry').onclick = act(async () => {
    await share.resume();
    if (share.error && share.state && await ui.modal({ title: 'Grant folder access again?', note: 'Restore missing files first. Choose the same original directory. A replacement will be refused.', ok: 'Choose original' }))
      await share.resume(true);
  });
  el('stop').onclick = act(async () => {
    if (!await ui.modal({ title: 'Stop sharing with Claude?', note: 'Maki keeps your notes. You can decide whether to keep the readable files next.', ok: 'Stop sharing' })) return;
    share.revoke();
    const remove = share.state && await ui.modal({ title: 'Remove the Markdown copies?', note: 'Cancel keeps readable files on disk. Remove saves changes first and removes only tracked copies.', ok: 'Remove copies', danger: true });
    ui.commit();
    await share.disable(!!remove);
    ui.toast(remove ? 'Sharing off. Copies removed.' : 'Sharing off. Any remaining files are still readable.', 7000);
  });
  paint();
  let ticking = false;
  const run = () => {
    if (busy || !share.active || ticking) return;
    ticking = true;
    share.tick().finally(() => { ticking = false; });
  };
  setInterval(run, 4000);
  store.on(type => {
    if (type === 'cleared') share.revoke();
    if (!['updated', 'purged', 'deleted', 'created', 'replaced', 'flushed'].includes(type)) return;
    clearTimeout(timer);
    timer = setTimeout(run, 350);
  });
  return share;
}
