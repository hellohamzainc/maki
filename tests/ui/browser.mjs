// Drives an installed Chrome or Edge over the DevTools protocol, so the interface test needs no dependency.
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateSync } from 'node:zlib';

export const sleep = ms => new Promise(r => setTimeout(r, ms));

function findBrowser() {
  const { CHROME_PATH, ProgramFiles, LOCALAPPDATA } = process.env, x86 = process.env['ProgramFiles(x86)'];
  if (CHROME_PATH) return CHROME_PATH;
  const win = ['Google/Chrome/Application/chrome.exe', 'Microsoft/Edge/Application/msedge.exe'];
  const found = [
    ...win.flatMap(p => [ProgramFiles, x86, LOCALAPPDATA].filter(Boolean).map(d => join(d, p))),
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
    '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/microsoft-edge',
  ].find(p => existsSync(p));
  if (!found) throw new Error('No Chrome or Edge found. Install one, or set CHROME_PATH to a Chromium browser.');
  return found;
}

const freePort = () => new Promise((res, rej) => {
  const s = createServer().on('error', rej).listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => res(port)); });
});

// Resolves with the first match of `re` in what the process prints; the pipes keep draining after that.
const printed = (proc, re, name) => new Promise((res, rej) => {
  let out = '';
  const late = setTimeout(() => rej(new Error(`${name} did not start in 20 s:\n${out}`)), 20000);
  const read = d => { if (out.length > 1e5) return; out += d; const m = re.exec(out); if (m) { clearTimeout(late); res(m); } };
  proc.stdout.on('data', read);
  proc.stderr.on('data', read);
  proc.on('error', rej);
  proc.on('exit', code => rej(new Error(`${name} exited (${code}):\n${out}`)));
});

export async function launch() {
  const port = await freePort(), dir = mkdtempSync(join(tmpdir(), 'natino-ui-'));
  const server = spawn(process.execPath, [fileURLToPath(new URL('../../dev/static-server.mjs', import.meta.url))], { env: { ...process.env, PORT: String(port), HOST: '127.0.0.1' } });
  let chrome;
  const stop = async () => {
    server.kill();
    if (chrome && chrome.exitCode === null) {
      const gone = new Promise(r => chrome.once('exit', r));
      send?.('Browser.close').catch(() => {});
      await Promise.race([gone, sleep(5000).then(() => chrome.kill())]);
    }
    try { rmSync(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }); } catch {}
  };
  let send;
  try {
    await printed(server, /dev server/, 'The dev server');
    chrome = spawn(findBrowser(), ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${dir}`, '--no-first-run', '--no-default-browser-check',
      '--disable-extensions', '--disable-background-networking', '--disable-sync', '--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1', 'about:blank']);
    const [, url] = await printed(chrome, /DevTools listening on (ws:\S+)/, 'The browser');
    const ws = new WebSocket(url), waiting = new Map(), handlers = new Map();
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = () => rej(new Error('Could not connect to the browser')); });
    let seq = 0;
    ws.onmessage = e => {
      const m = JSON.parse(e.data);
      if (!m.id) return handlers.get(m.sessionId)?.(m.method, m.params);
      const { res, rej, method } = waiting.get(m.id);
      waiting.delete(m.id);
      m.error ? rej(new Error(`${method}: ${m.error.message}`)) : res(m.result);
    };
    ws.onclose = () => { for (const { rej } of waiting.values()) rej(new Error('The browser closed')); waiting.clear(); };
    send = (method, params = {}, sessionId) => new Promise((res, rej) => {
      waiting.set(++seq, { res, rej, method });
      ws.send(JSON.stringify({ id: seq, method, params, sessionId }));
    });
    return { send, handlers, stop, origin: `http://127.0.0.1:${port}` };
  } catch (e) { await stop(); throw e; }
}

// A page in its own browser context, so no check sees another's notes or settings. `onError` gets every uncaught error,
// and every file of the app's own that is missing. Other logged errors are left out: antivirus software injects scripts that log some.
export async function openPage({ send: raw, handlers, origin }, { width, height, phone, init, onError }) {
  const { browserContextId } = await raw('Target.createBrowserContext');
  const { targetId } = await raw('Target.createTarget', { url: 'about:blank', browserContextId });
  const { sessionId } = await raw('Target.attachToTarget', { targetId, flatten: true });
  const send = (method, params) => raw(method, params, sessionId), asked = new Map();
  handlers.set(sessionId, (method, p) => {
    if (method === 'Runtime.exceptionThrown') onError(p.exceptionDetails.exception?.description || p.exceptionDetails.text);
    if (method === 'Network.requestWillBeSent') asked.set(p.requestId, p.request.url);
    // Not responseReceived: a stylesheet refused for its type never gets one.
    if (method === 'Network.responseReceivedExtraInfo' && p.statusCode >= 400 && asked.get(p.requestId)?.startsWith(origin)) onError(`${p.statusCode} ${asked.get(p.requestId)}`);
  });
  await Promise.all(['Page', 'Runtime', 'Network'].map(d => send(d + '.enable')));
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: phone });
  if (phone) await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await send('Emulation.setFocusEmulationEnabled', { enabled: true });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: init });

  const run = async (fn, ...args) => {
    const r = await send('Runtime.evaluate', { expression: `(${fn})(...${JSON.stringify(args)})`, awaitPromise: true, returnByValue: true, userGesture: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result.value;
  };
  // Polls until `fn` returns something truthy; `what` finishes the sentence "Timed out waiting for…".
  const until = async (what, fn, ...args) => {
    for (const end = Date.now() + 5000; ;) {
      const v = await run(fn, ...args).catch(e => { if (!/context|navigat/i.test(e.message)) throw e; });
      if (v) return v;
      if (Date.now() > end) throw new Error('Timed out waiting for ' + what);
      await sleep(40);
    }
  };
  // The middle of the first element matching `sel` that a finger or pointer there would really hit, once it has stopped moving.
  const spot = async sel => {
    let last = '';
    for (const end = Date.now() + 5000; ;) {
      const p = await run(s => {
        for (const e of document.querySelectorAll(s)) {
          const r = e.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
          if (r.width && r.height && e.contains(document.elementFromPoint(x, y))) return { x, y, left: r.left, top: r.top, right: r.right, bottom: r.bottom, id: e.dataset.id || e.dataset.note };
        }
      }, sel), now = JSON.stringify(p);
      if (p && now === last) return p;
      last = now;
      if (Date.now() > end) throw new Error(`Timed out waiting for ${sel} to be on screen`);
      await sleep(60);
    }
  };
  const touch = (type, x, y) => send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
  const mouse = (type, x, y, modifiers = 0) => send('Input.dispatchMouseEvent', { type, x, y, modifiers, ...type !== 'mouseMoved' && { button: 'left', clickCount: 1 } });

  return {
    run, until, spot,
    go: async url => { await send('Page.navigate', { url }); },
    reload: async () => { await run(() => { window.__old = 1; }); await send('Page.reload'); await until('the page to reload', () => !window.__old && document.readyState === 'complete'); },
    async tap(sel, { ctrl = false, hold = 0 } = {}) {
      const p = typeof sel === 'string' ? await spot(sel) : sel;
      if (phone) { await touch('touchStart', p.x, p.y); if (hold) await sleep(hold); await touch('touchEnd'); }
      else for (const t of ['mouseMoved', 'mousePressed', 'mouseReleased']) await mouse(t, p.x, p.y, ctrl ? 2 : 0);
      return p;
    },
    async drag(from, dx, dy, steps = 12) {
      await touch('touchStart', from.x, from.y);
      for (let i = 1; i <= steps; i++) { await touch('touchMove', from.x + dx * i / steps, from.y + dy * i / steps); await sleep(16); }
      await touch('touchEnd');
    },
    hover: (x, y) => mouse('mouseMoved', x, y),
    resize: (width, height) => send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: phone }),
    // As on a computer with animation effects turned off.
    calm: () => send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] }),
    type: text => send('Input.insertText', { text }),
    // [r, g, b] as painted on screen. The first pixel of a PNG is stored as is, whatever filter its row uses.
    async pixel(x, y) {
      const { data } = await send('Page.captureScreenshot', { format: 'png', clip: { x: Math.round(x), y: Math.round(y), width: 2, height: 2, scale: 1 } });
      const png = Buffer.from(data, 'base64'), idat = [];
      for (let i = 8; i < png.length;) {
        const n = png.readUInt32BE(i);
        if (png.toString('latin1', i + 4, i + 8) === 'IDAT') idat.push(png.subarray(i + 8, i + 8 + n));
        i += n + 12;
      }
      return [...inflateSync(Buffer.concat(idat)).subarray(1, 4)];
    },
    close: async () => { await raw('Target.disposeBrowserContext', { browserContextId }); handlers.delete(sessionId); },
  };
}
