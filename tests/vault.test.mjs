const store = new Map();
globalThis.localStorage = {
  getItem: k => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: k => store.delete(k),
};
const keyStore = new Map();
globalThis.indexedDB = {
  open() {
    const req = {};
    queueMicrotask(() => {
      req.result = {
        createObjectStore() {},
        close() {},
        transaction() {
          const t = {};
          queueMicrotask(() => t.oncomplete && t.oncomplete());
          return {
            objectStore: () => ({
              put: (v, k) => keyStore.set(k, v),
              delete: k => keyStore.delete(k),
              get: k => { const r = {}; queueMicrotask(() => { r.result = keyStore.get(k); r.onsuccess && r.onsuccess(); }); return r; },
            }),
            ...t,
            set oncomplete(fn) { t.oncomplete = fn; },
            get oncomplete() { return t.oncomplete; },
            set onerror(fn) { t.onerror = fn; },
            get onerror() { return t.onerror; },
          };
        },
      };
      req.onupgradeneeded && req.onupgradeneeded();
      req.onsuccess && req.onsuccess();
    });
    return req;
  },
};

const v = await import('../js/crypto.js');
let pass = 0, fail = 0;
const ok = (name, cond) => { cond ? (pass++, console.log('  ok  ' + name)) : (fail++, console.log('  FAIL ' + name)); };
const throws = async (name, fn) => { try { await fn(); fail++; console.log('  FAIL ' + name + ' (did not throw)'); } catch { pass++; console.log('  ok  ' + name); } };

console.log('\nsetup');
const { codes } = await v.setup('correct horse battery staple');
ok('8 recovery codes', codes.length === 8);
ok('code format', /^NATINO-R1-[A-F0-9]{8}(-[A-F0-9]{8}){4}$/.test(codes[0]));
ok('enabled', v.isEnabled());
ok('unlocked', v.isUnlocked());
ok('second setup refused', await (async () => { try { await v.setup('x'); return false; } catch { return true; } })());

console.log('\nround-trip');
const note = { id: 'n1', body: '# Hello\n\nsecret text #tag [[link]]', pinned: false };
const sealed = await v.encryptNote(note);
ok('body is a sealed record', sealed.body.startsWith('np3:'));
ok('plaintext is gone', !sealed.body.includes('secret'));
ok('only id, body and updated stay outside the ciphertext', Object.keys(sealed).sort().join() === 'body,id,updated');
const opened = await v.decryptNote(sealed);
ok('body round-trips', opened.body === note.body);
ok('metadata round-trips', opened.pinned === false && opened.id === 'n1');
const forged = await v.decryptNote({ ...sealed, deleted: true, pinned: true, updated: 9e15 });
ok('forged outer metadata is overridden', forged.deleted !== true && forged.pinned === false && forged.updated !== 9e15);
ok('a note that looks like an envelope is still encrypted', (await v.encryptNote({ id: 'n9', body: 'np2:abc' })).body.startsWith('np3:'));
await throws('a legacy body-only envelope is refused from sync', () => v.decryptNote({ id: 'n1', body: 'np2:AAAAAAAAAAAAAAAA:AAAAAAAAAAAAAAAAAAAAAA==' }));

console.log('\nIV is never reused');
const a = await v.encryptNote(note), b = await v.encryptNote(note);
ok('same note, different ciphertext', a.body !== b.body);

console.log('\npadding hides length');
const short = await v.encryptNote({ id: 'p', body: 'hi' });
const long = await v.encryptNote({ id: 'p', body: 'x'.repeat(200) });
ok('20-byte and 200-byte notes are the same size', short.body.length === long.body.length);

console.log('\nAAD binds ciphertext to its slot');
const n1 = await v.encryptNote({ id: 'n1', body: 'note one body' });
await throws('note 1 body will not open as note 2', () => v.decryptNote({ id: 'n2', body: n1.body }));
ok('and still opens as note 1', (await v.decryptNote({ id: 'n1', body: n1.body })).body === 'note one body');

console.log('\ntamper detection');
const t = await v.encryptNote({ id: 'n1', body: 'tamper me' });
const flipped = t.body.slice(0, -6) + (t.body.at(-6) === 'A' ? 'B' : 'A') + t.body.slice(-5);
await throws('a flipped byte is rejected', () => v.decryptNote({ id: 'n1', body: flipped }));

console.log('\nlock / unlock');
v.lock();
ok('locked', !v.isUnlocked());
await throws('cannot encrypt while locked', () => v.encryptNote(note));
await throws('cannot decrypt while locked', () => v.decryptNote(sealed));
ok('wrong passphrase rejected', (await v.unlock('wrong passphrase')) === false);
ok('right passphrase accepted', (await v.unlock('correct horse battery staple')) === true);
ok('data survives the lock', (await v.decryptNote(sealed)).body === note.body);

console.log('\nchange passphrase');
ok('wrong old passphrase rejected', !(await v.changePassphrase('nope', 'new one')).ok);
ok('change accepted', (await v.changePassphrase('correct horse battery staple', 'a brand new passphrase')).ok);
v.lock();
ok('old passphrase no longer works', (await v.unlock('correct horse battery staple')) === false);
ok('new passphrase works', (await v.unlock('a brand new passphrase')) === true);
ok('notes written before the change still open', (await v.decryptNote(sealed)).body === note.body);

console.log('\nrecovery');
v.lock();
const rec = await v.recoverWithCode(codes[2], 'recovered passphrase');
ok('recovery succeeded', rec.ok);
ok('the used code is burned', rec.remaining === 7);
ok('notes open after recovery', (await v.decryptNote(sealed)).body === note.body);
ok('same code cannot be used twice', !(await v.recoverWithCode(codes[2], 'again')).ok);
ok('a different code still works', (await v.recoverWithCode(codes[5], 'third passphrase')).ok);
ok('garbage code rejected', !(await v.recoverWithCode('NATINO-R1-DEADBEEF-00000000-00000000-00000000-00000000', 'x')).ok);
ok('messy paste is parsed', (await v.recoverWithCode('  code:\n' + codes[7].toLowerCase() + '  \n', 'fourth')).ok);

console.log('\nsync descriptor');
const d = v.syncDescriptor();
ok('valid', v.validDescriptor(d));
ok('matches itself', v.descriptorMatches(d));
ok('carries no raw key', !JSON.stringify(d).includes('dataKey'));
ok('uses the current key', await v.descriptorUsesCurrentKey(d));
ok('rejects a bad descriptor', !v.validDescriptor({ ...d, salt: 'AAAA' }));
ok('rejects a downgraded iteration count', !v.validDescriptor({ ...d, iterations: 1000 }));
ok('rejects v1', !v.validDescriptor({ ...d, v: 1 }));

console.log('\nsigned descriptors');
const old = v.syncDescriptor();
ok('descriptor is signed', typeof old.sig === 'string' && v.validDescriptor(old));
ok('its own signature checks out', await v.descriptorTrusted(old));
ok('a bumped revision breaks the signature', !(await v.descriptorTrusted({ ...old, wrapperRevision: old.wrapperRevision + 5 })));
ok('a dropped recovery wrapper breaks it', !(await v.descriptorTrusted({ ...old, recovery: old.recovery.slice(1) })));
ok('a forged signature fails', !(await v.descriptorTrusted({ ...old, sig: old.verifier })));
ok('unsigned is accepted before the account is strict', await v.descriptorTrusted((({ sig, ...r }) => r)(old)));
ok('signature is ignored when comparing', v.descriptorMatches((({ sig, ...r }) => r)(old)));
v.markStrict();
ok('unsigned is refused once strict', !(await v.descriptorTrusted((({ sig, ...r }) => r)(old))));

console.log('\nrollback is refused');
ok('passphrase changed', (await v.changePassphrase('fourth', 'fifth passphrase')).ok);
const current = v.syncDescriptor();
const replay = { ...old, wrapperRevision: current.wrapperRevision + 10 };
ok('replayed old descriptor looks newer', v.compareDescriptor(replay) < 0);
ok('but is not trusted', !(await v.descriptorTrusted(replay)));
await v.reclaim(replay);
ok('reclaim outranks it', v.compareDescriptor(replay) > 0);
ok('reclaimed descriptor keeps the current passphrase wrapper', v.syncDescriptor().wrappedKey === current.wrappedKey);
v.lock();
v.setPending({ ...old, wrapperRevision: 999 });
ok('old passphrase cannot adopt a replayed pending descriptor', (await v.unlock('fourth')) === false);
ok('current passphrase still unlocks', (await v.unlock('fifth passphrase')) === true);
ok('replay was not installed', v.syncDescriptor().wrappedKey === current.wrappedKey);

console.log('\ngenuine change from another device');
const before = localStorage.getItem('npplus.enc');
ok('change on "device B"', (await v.changePassphrase('fifth passphrase', 'sixth passphrase')).ok);
const fromB = v.syncDescriptor();
localStorage.setItem('npplus.enc', before);
v.lock();
v.setPending(fromB);
ok('new passphrase adopts the signed pending descriptor', (await v.unlock('sixth passphrase')) === true);
ok('it is installed', v.descriptorMatches(fromB));
ok('notes still open', (await v.decryptNote(sealed)).body === note.body);

console.log('\ndisable');
await v.disable();
ok('off', !v.isEnabled());
ok('locked', !v.isUnlocked());

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
