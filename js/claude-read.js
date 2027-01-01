// The only data returned to the stdio bridge is the selected note text or
// matching titles and opaque IDs. The caller never names a file.
import * as store from './store.js';
import * as idb from './idb.js';
import { norm } from './mirror.js';
import * as log from './log.js';

const LOG = 'claude-activity-v1';
const deny = () => { throw new Error('Read unavailable'); };
const validId = id => typeof id === 'string' && /^[a-f0-9-]{36}$/.test(id);
const record = async event => {
  const prior = await idb.getMeta(LOG) || [];
  await idb.setMeta(LOG, [event, ...prior.slice(0, 99)]);
};
export const activity = () => idb.getMeta(LOG);

export async function answer(share, request, audit = record) {
  const epoch = share.epoch;
  const check = () => {
    if (epoch !== share.epoch || !share.reading || !share.available()) deny();
  };
  check();
  const { name, args } = request;
  const fields = { list_notes: ['offset'], search_notes: ['query','offset'], read_note: ['id'] };
  if (!Object.hasOwn(fields, name) || typeof name !== 'string' || !args || typeof args !== 'object'
      || Array.isArray(args) || Object.keys(args).some(k => !fields[name].includes(k))) deny();
  if (name === 'read_note' && !validId(args.id)) deny();
  if (name === 'search_notes' && (typeof args.query !== 'string' || !args.query.trim()
      || new TextEncoder().encode(args.query).length > 160)) deny();
  const offset = args.offset ?? 0;
  if (!Number.isInteger(offset) || offset < 0 || offset > 2000) deny();
  const s = share.state;
  const files = new Set(await share.io('scan', s.id));
  check();
  if (files.size !== s.rows.length || s.rows.some(r => !files.has(r.path) || r.base === null || 'next' in r)) deny();
  const current = r => {
    check();
    const n = store.notes.get(r.id);
    if (!share.allowed(n) || n.body !== r.base) deny();
    return n;
  };
  const query = args.query?.toLowerCase();
  const rows = s.rows.filter(r => {
    if (name === 'read_note') return r.token === args.id;
    const n = current(r);
    return !query || n.body.toLowerCase().includes(query);
  });
  if (name === 'read_note' && rows.length !== 1) deny();
  const page = rows.slice(offset, offset + 50);
  const results = [];
  for (const r of page) {
    current(r);
    const text = await share.io('read', s.id, { path: r.path });
    const n = current(r);
    if (norm(text) !== n.body) deny();
    const item = { id: r.token, title: n.title };
    if (name === 'read_note') item.body = n.body;
    results.push(item);
  }
  check();
  await audit({ at: Date.now(), action: name, ids: page.map(r => r.token) });
  check();
  page.forEach(current);
  return { notes: results, nextOffset: offset + page.length < rows.length ? offset + page.length : null };
}

export function listen(share, el, ui, paint) {
  let pending = false;
  el('read').onclick = async () => {
    if (!share.available()) return;
    const epoch = share.epoch;
    if (!share.reading && !await ui.modal({
      title: 'Allow read-only requests until lock or quit?',
      note: 'Anything Claude reads is sent to Claude. Other programs running as you can also use the local connection. No editing or deleting through this connection.',
      ok: 'Allow reading',
    })) return;
    if (!share.available() || epoch !== share.epoch) return;
    el('read').disabled = true;
    try {
      if (share.reading) share.mute();
      else {
        await share.io('listen', share.state.id);
        share.reading = share.available() && epoch === share.epoch;
      }
    } catch { ui.toast('Could not start the local reader. Check folder access and macOS version.', 8000); }
    finally { paint(); }
  };
  el('test').onclick = async () => {
    if (!share.available() || !share.reading) return;
    el('test').disabled = true;
    try {
      const count = await share.io('check', share.state.id);
      ui.toast('Local reader works. First page returned ' + count + ' notes. Nothing sent to Claude.', 6000);
    } catch { ui.toast('Local reader unavailable. Check the folder and try again.', 7000); }
    finally { el('test').disabled = false; }
  };
  el('log').onclick = async () => {
    const box = el('events');
    box.hidden = !box.hidden;
    if (box.hidden) return;
    const log = await activity() || [];
    box.textContent = log.map(e => new Date(e.at).toLocaleString() + ' · ' + e.action + ' · '
      + (e.ids.map(id => id.slice(0,8)).join(', ') || 'no results')).join('\n') || 'No shared reads yet.';
  };
  setInterval(async () => {
    if (pending || !share.reading || !share.available()) return;
    pending = true;
    const id = share.state.id, epoch = share.epoch;
    try {
      const packet = await share.io('receive', id);
      if (!packet || epoch !== share.epoch || !share.reading) return;
      const result = await share.serial(() => answer(share, packet.request)).catch(e => (log.warn('claude read', e), null));
      if (epoch !== share.epoch || !share.reading || !share.available()) return;
      // The asker may have given up by now. That is no reason to stop reading for the next one.
      await share.io('reply', id, { path: packet.key, text: JSON.stringify(result) }).catch(() => {});
    } catch (e) {
      log.error('claude read', e);
      share.mute();
      paint('Claude reading stopped. Check the connection and try again.');
    } finally { pending = false; }
  }, 400);
}
