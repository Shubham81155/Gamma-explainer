// Browser smoke test: starts the dev server on its own port, drives the real page in headless Chrome and checks the CPU build flow
// and the topic transition. Needs Chrome or Chromium (set CHROME=/path if it is not found). Run: npm run smoke  [-- --shots <dir>]
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const DEBUG = 9334;
const reachable = async (u) => { try { return (await fetch(u)).ok; } catch { return false; } };
// Use the dev server that is already running (Vite allows only one per project), else start our own.
const ownServer = !(await reachable('http://localhost:5173/'));
const PORT = ownServer ? 5199 : 5173, URL = ownServer ? `http://127.0.0.1:${PORT}/` : 'http://localhost:5173/';
const shotsDir = process.argv.includes('--shots') ? process.argv[process.argv.indexOf('--shots') + 1] : null;
const CANDIDATES = [process.env.CHROME, 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'].filter(Boolean);
const chromePath = CANDIDATES.find((p) => existsSync(p));
if (!chromePath) { console.error('Chrome not found: set CHROME=/path/to/chrome'); process.exit(2); }

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const check = (name, ok, extra = '') => { results.push(ok); console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${ok ? '' : ` ${extra}`}`); };

const profile = mkdtempSync(join(tmpdir(), 'smoke-profile-'));
const procs = [];
const cleanup = () => { for (const p of procs) { try { p.kill(); } catch {} } try { rmSync(profile, { recursive: true, force: true }); } catch {} };
process.on('exit', cleanup);

if (ownServer) procs.push(spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--port', String(PORT), '--strictPort', '--host', '127.0.0.1'], { stdio: 'ignore' }));
for (let i = 0; i < 50; i++) { try { if ((await fetch(URL)).ok) break; } catch {} await sleep(200); }

const chrome = spawn(chromePath, ['--headless=new', `--remote-debugging-port=${DEBUG}`, '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
  '--window-size=1280,800', `--user-data-dir=${profile}`, 'about:blank'], { stdio: 'ignore' });
procs.push(chrome);
let tabs;
for (let i = 0; i < 50; i++) { try { tabs = await (await fetch(`http://127.0.0.1:${DEBUG}/json`)).json(); break; } catch { await sleep(200); } }
const ws = new WebSocket(tabs.find((t) => t.type === 'page').webSocketDebuggerUrl);
await new Promise((r) => (ws.onopen = r));
let id = 0; const pending = new Map(); const errors = []; let loads = 0;
ws.onmessage = (e) => {
  const m = JSON.parse(e.data);
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
  else if (m.method === 'Page.loadEventFired') loads++;
  else if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text);
};
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (expr) => (await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true })).result?.result?.value;
const waitFor = async (expr, ms = 8000) => { const end = Date.now() + ms; while (Date.now() < end) { if (await ev(expr)) return true; await sleep(100); } return false; };
const shot = async (name) => { if (!shotsDir) return; mkdirSync(shotsDir, { recursive: true }); const r = await send('Page.captureScreenshot', { format: 'png' }); writeFileSync(join(shotsDir, `${name}.png`), Buffer.from(r.result.data, 'base64')); };

try {
  await send('Runtime.enable'); await send('Page.enable');
  await send('Page.navigate', { url: `${URL}#cpu` });
  check('deep link #cpu opens the CPU topic', await waitFor(`window.solar && window.solar.topic() === 'cpu'`));
  await sleep(1500); await shot('1-cpu');

  // ---- build mode ----
  check('Build button is offered', await waitFor(`!!document.querySelector('.tp-buildbtn')`));
  await ev(`document.querySelector('.tp-buildbtn').click()`);
  check('build starts empty', (await ev(`JSON.stringify(window.solar.buildState())`)) === '[]');
  await sleep(2500); await shot('1b-empty-board');   // the real board model loads in the background
  await ev(`window.solar.build('place', { part: 'cooler' })`);
  check('out-of-order part is refused with a reason', /paste/i.test(await ev(`document.querySelector('.tp-build-msg').textContent`) ?? ''));
  await ev(`document.querySelector('[data-step=cpu]').click()`);
  await ev(`window.solar.select('socket')`);
  await sleep(900); await shot('1c-cpu-placed');
  check('picking the CPU then clicking the socket places it', (await ev(`window.solar.buildState().join()`)) === 'cpu');
  const clipped = [];   // lessons that do not fit the build panel without scrolling
  for (const p of ['paste', 'cooler', 'ram-a', 'ram-b', 'atx', 'eps']) { await ev(`window.solar.build('place', { part: '${p}' })`); await sleep(150); if (await ev(`(() => { const e = document.getElementById('topic-panel'); return e.scrollHeight > e.clientHeight; })()`)) clipped.push(p); }
  await sleep(700); await shot('2-built');
  check('every lesson fits the build panel without scrolling', clipped.length === 0, clipped.join(', '));
  check('the build panel stays clear of the Talk button', await ev(`(() => { const a = document.getElementById('topic-panel').getBoundingClientRect(), b = [...document.querySelectorAll('button')].find((x) => x.textContent.trim() === 'Talk').getBoundingClientRect(); return a.bottom <= b.top; })()`));
  check('all seven steps placed and Power on enabled', (await ev(`window.solar.buildState().length`)) === 7 && (await ev(`document.querySelector('.tp-power').disabled`)) === false);
  await ev(`document.querySelector('.tp-power').click()`);
  check('Power on leaves build mode and shows the caption', (await ev(`window.solar.buildState()`)) === null && /Powered on|Fetch|Decode|Execute|Write/i.test((await ev(`document.getElementById('anim-caption').textContent`)) ?? ''));

  // ---- transition ----
  // Without a voice server the orb sits in RECONNECTING, which (by design) is not interrupted by a transition: start from IDLE.
  await ev(`window.orb.setState('IDLE')`);
  await ev(`window.__states = []; window.orb.onChange(({state}) => window.__states.push(state)); window.__sawOut = false; new MutationObserver(() => { if (document.body.classList.contains('tx-out')) window.__sawOut = true; }).observe(document.body, { attributes: true, attributeFilter: ['class'] }); window.solar.setTopic('solar-system')`);
  check('switching topic ends on the new topic', await waitFor(`window.solar.topic() === 'solar-system'`, 5000));
  check('the scene faded out and the orb travelled', (await ev(`window.__sawOut`)) && (await ev(`window.__states.includes('TRAVELLING')`)));
  check('the orb settles back', await waitFor(`window.orb.getState() !== 'TRAVELLING'`, 3000));
  await sleep(1200); await shot('3-solar');
  // ---- refresh ----
  // Switch by the same call the voice layer and buttons use, then reload: the open topic must survive, and so must the landing.
  // (Nothing is evaluated until the new page has loaded: Chrome can drop the reply to a call made during a navigation.)
  const reload = async () => { const n = loads; await send('Page.reload'); for (let i = 0; i < 100 && loads === n; i++) await sleep(100); await waitFor(`!!window.solar`); };
  await reload();
  check('refreshing the page keeps the open topic', await waitFor(`window.solar.topic() === 'solar-system'`, 4000), await ev(`window.solar.topic()`));
  await ev(`window.solar.setTopic('home')`);
  await waitFor(`window.solar.topic() === 'home'`);
  await reload(); await sleep(800);
  check('refreshing the landing stays on the landing', (await ev(`window.solar.topic()`)) === 'home');

  check('no uncaught page errors', errors.length === 0, errors.join(' | '));
} catch (e) {
  check('smoke test ran to the end', false, String(e));
}
ws.close();
cleanup();
const failed = results.filter((r) => !r).length;
console.log(failed ? `\n${failed} check(s) failed` : `\nall ${results.length} checks passed`);
process.exit(failed ? 1 : 0);
