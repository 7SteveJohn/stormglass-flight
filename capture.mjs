// Stormglass screenshot + drive test over the DevTools protocol.
//   node capture.mjs shots  — render the four ?shot= states to screenshots/
//   node capture.mjs drive  — start the game, fly with keys, report state
// No dependencies: a static server here, Chrome from the Playwright cache.
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { existsSync, readdirSync } from 'node:fs';
import { dirname, extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { homedir } from 'node:os';

const root = dirname(fileURLToPath(import.meta.url));
const mode = process.argv[2] ?? 'shots';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function chromePath() {
  if (process.env.CHROME) return process.env.CHROME;
  const cache = join(homedir(), '.cache/ms-playwright');
  if (existsSync(cache)) {
    for (const dir of readdirSync(cache).filter((d) => d.startsWith('chromium'))) {
      const bin = join(cache, dir, 'chrome-linux64/chrome');
      if (existsSync(bin)) return bin;
    }
  }
  return 'chromium';
}

const TYPES = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript' };
const server = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const rel = normalize(url.pathname === '/' ? 'index.html' : url.pathname.slice(1));
  try {
    const body = await readFile(join(root, 'game', rel));
    res.writeHead(200, { 'content-type': TYPES[extname(rel)] ?? 'application/octet-stream' });
    res.end(body);
  } catch { res.writeHead(404).end(); }
});
await new Promise((r) => server.listen(8941, '127.0.0.1', r));

const chrome = spawn(chromePath(), [
  '--headless=new', '--disable-gpu', '--no-sandbox', '--hide-scrollbars',
  '--window-size=1280,760', '--remote-debugging-port=9341',
  '--user-data-dir=/tmp/stormglass-chrome', 'about:blank',
], { stdio: 'ignore' });

async function connect() {
  for (let i = 0; i < 60; i++) {
    try {
      const targets = await (await fetch('http://127.0.0.1:9341/json')).json();
      const page = targets.find((t) => t.type === 'page');
      if (page) {
        const ws = new WebSocket(page.webSocketDebuggerUrl);
        await new Promise((r) => ws.addEventListener('open', r, { once: true }));
        return ws;
      }
    } catch { /* still starting */ }
    await sleep(200);
  }
  throw new Error('chrome did not start');
}

const ws = await connect();
let seq = 0;
const pending = new Map();
ws.addEventListener('message', (event) => {
  const msg = JSON.parse(event.data);
  if (msg.id && pending.has(msg.id)) {
    pending.get(msg.id)(msg);
    pending.delete(msg.id);
  }
});
const send = (method, params = {}) => {
  const id = ++seq;
  ws.send(JSON.stringify({ id, method, params }));
  return new Promise((r) => pending.set(id, r));
};
async function evaluate(expression) {
  const msg = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (msg.result?.exceptionDetails) {
    throw new Error('page error: ' + JSON.stringify(msg.result.exceptionDetails).slice(0, 400));
  }
  return msg.result?.result?.value;
}
const navigate = async (url) => { await send('Page.navigate', { url }); await sleep(1000); };
const key = async (code, type = 'keyDown') => {
  await send('Input.dispatchKeyEvent', { type, code, key: code, windowsVirtualKeyCode: 0 });
};

await send('Page.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });

try {
  if (mode === 'shots') {
    await mkdir(join(root, 'screenshots'), { recursive: true });
    const shots = [
      ['1-chase.jpg', 'chase'], ['2-cockpit.jpg', 'cockpit'],
      ['3-title.jpg', 'title'], ['4-landed.jpg', 'landed'],
    ];
    for (const [name, shot] of shots) {
      await navigate(`http://127.0.0.1:8941/index.html?shot=${shot}`);
      const msg = await send('Page.captureScreenshot', { format: 'jpeg', quality: 84 });
      const bytes = Buffer.from(msg.result.data, 'base64');
      await writeFile(join(root, 'screenshots', name), bytes);
      console.log(name, bytes.length, 'bytes');
      if (bytes.length > 262144) throw new Error(name + ' over 256 KiB');
    }
  } else if (mode === 'drive') {
    await navigate('http://127.0.0.1:8941/index.html');
    await key('Enter'); await key('Enter', 'keyUp');
    await sleep(400);
    console.log('after Enter:', await evaluate('window.__stormglass.state.phase'));
    // Full throttle, gentle climb, bank right then left: real key flight.
    await key('KeyW');
    await sleep(2600);
    await key('ArrowRight');
    await sleep(1100);
    await key('ArrowRight', 'keyUp');
    await key('ArrowLeft');
    await sleep(1100);
    await key('ArrowLeft', 'keyUp');
    await key('KeyC'); await key('KeyC', 'keyUp');
    await sleep(900);
    const s = await evaluate(`(() => { const s = window.__stormglass.state;
      return { phase: s.phase, x: Math.round(s.x), y: Math.round(s.y),
        z: Math.round(s.z), speed: Math.round(s.speed), gate: s.gate,
        hull: s.hull, time: Math.round(s.time) }; })()`);
    console.log('driven state:', JSON.stringify(s));
    if (s.phase !== 'flying' || s.y < 100) throw new Error('drive failed');
    console.log('drive ok');
  }
} finally {
  ws.close();
  chrome.kill();
  server.close();
}
