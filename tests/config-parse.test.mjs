import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../js/main.js', import.meta.url), 'utf8');
const body = src.match(/^function parseConfig\(text\) \{[\s\S]*?^\}/m);
if (!body) { console.log('FAIL: parseConfig not found in js/main.js'); process.exit(1); }
const parseConfig = new Function(`${body[0]}; return parseConfig;`)();

let pass = 0, fail = 0;
const ok = (name, cond, got) => cond
  ? (pass++, console.log('  ok  ' + name))
  : (fail++, console.log('  FAIL ' + name + ' -> ' + JSON.stringify(got)));
const accepts = (name, text, expect) => {
  try { const got = parseConfig(text); ok(name, JSON.stringify(got) === JSON.stringify(expect), got); }
  catch (e) { ok(name, false, 'threw: ' + e.message); }
};
const rejects = (name, text) => {
  try { const got = parseConfig(text); ok(name, false, got); }
  catch { pass++; console.log('  ok  ' + name); }
};

console.log('\nwhat people actually paste');
accepts('the console snippet', `const firebaseConfig = {
  apiKey: "AIzaSyTESTKEY123",
  authDomain: "my-notes.firebaseapp.com",
  projectId: "my-notes",
  storageBucket: "my-notes.appspot.com",
  messagingSenderId: "123456789",
  appId: "1:123456789:web:abcdef"
};`, { apiKey: 'AIzaSyTESTKEY123', authDomain: 'my-notes.firebaseapp.com', projectId: 'my-notes',
       storageBucket: 'my-notes.appspot.com', messagingSenderId: '123456789', appId: '1:123456789:web:abcdef' });

accepts('plain JSON', '{"apiKey":"k","projectId":"p"}', { apiKey: 'k', projectId: 'p' });
accepts('single quotes and a trailing comma', "{ apiKey: 'k', projectId: 'p', }", { apiKey: 'k', projectId: 'p' });

accepts('the whole code block, imports and all', `import { initializeApp } from "firebase/app";
// Your web app's Firebase configuration
const firebaseConfig = {
  apiKey: "AIzaWhole",
  projectId: "proj-whole"
};
const app = initializeApp(firebaseConfig);`, { apiKey: 'AIzaWhole', projectId: 'proj-whole' });

accepts('a value containing https://',
  '{ apiKey: "k", projectId: "p", databaseURL: "https://p-default-rtdb.firebaseio.com" }',
  { apiKey: 'k', projectId: 'p', databaseURL: 'https://p-default-rtdb.firebaseio.com' });

accepts('a block comment above it', '/* config */\n{ apiKey: "k", projectId: "p" }', { apiKey: 'k', projectId: 'p' });

console.log('\nwhat it should refuse');
rejects('prose', 'hello there');
rejects('a truncated paste', '{ apiKey: "k", projectId:');
rejects('nothing', '');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
