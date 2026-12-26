import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { createOrb } from './orb.js';
import { createTransition } from './transition.js';
import { buildOp } from './build-ops.js';
import { createVoiceUi } from './voice-ui.js';
import { createVoice } from './voice.js';
import { createAR } from './ar.js';
import { resolveHash } from './topics/registry.js';
import { createTimeControl } from './time-control.js';
import { LANDING_TOPICS, canOpen, introPosition } from './landing.js';
import { pickBody, labelState } from './topic-hooks.js';
import { placeLabels } from './labels.js';
import { createFraming, shiftBesidePanel } from './framing.js';
import { createEffects, createQuality, isSoftwareRenderer } from './effects.js';

// Topics are loaded on demand, so the landing page does not pay for the scenes (the CPU's code, data and textures are the heaviest).
// TOPIC_LOADERS: id -> async () => builder; a builder is (env) => topic. loadTopic() fills TOPIC_BUILDERS before a topic is opened.
const TOPIC_LOADERS = {
  'solar-system': async () => {
    const lost = (what) => (e) => { console.warn(`[solar-system] ${what} failed to load, leaving them out`, e); return null; };
    const [{ createSolarSystemTopic }, data, stars, rocks] = await Promise.all([import('./topics/solar-system.js'), import('./data/solar-system.json'),
      fetch('/space/stars.bin').then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.arrayBuffer(); }).catch(lost('stars')),
      loadGltf('/space/asteroids.glb').then((g) => { const all = []; g.scene.traverse((o) => { if (o.isMesh) all.push(o.geometry); }); return all; }).catch(lost('asteroids')),
      startEffects()]);
    return (env) => createSolarSystemTopic({ ...env, stars, rocks }, data.default);
  },
  'cpu': async () => {
    const [{ createCpuTopic }, data, build, model] = await Promise.all([import('./topics/cpu/index.js'), import('./data/cpu.json'), import('./data/cpu-build.json'),
      loadGltf('/models/cpu.glb').then((g) => g.scene).catch((e) => { console.warn('[cpu] model failed to load, using the generated parts', e); return null; }),
      startEffects()]);
    return (env) => createCpuTopic({ ...env, model, glowing: () => !!effects && quality.level() > 0 }, data.default, build.default);
  },
};
const TOPIC_BUILDERS = {};
// Loads a glTF/GLB file (the CPU topic's model). The loader code is fetched only when a model is first needed.
async function loadGltf(url) {
  const [{ GLTFLoader }, { MeshoptDecoder }] = await Promise.all([import('three/examples/jsm/loaders/GLTFLoader.js'), import('three/examples/jsm/libs/meshopt_decoder.module.js')]);
  return new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(url);
}
const BUILDER_IDS = Object.keys(TOPIC_LOADERS);
async function loadTopic(id) {
  if (!TOPIC_BUILDERS[id] && TOPIC_LOADERS[id]) {
    try { TOPIC_BUILDERS[id] = await TOPIC_LOADERS[id](); } catch (e) { console.warn('[topic] failed to load', id, e); }
  }
  return !!TOPIC_BUILDERS[id];
}

// ---------- renderer / scene ----------
const canvas = document.getElementById('scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
const MAX_DPR = 2;
renderer.setPixelRatio(Math.min(window.devicePixelRatio, MAX_DPR));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.type = THREE.PCFShadowMap;   // used only while a topic turns shadows on (the CPU does)

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 2000);

const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.minDistance = 2;
controls.maxDistance = 400;

// Everything that belongs to the active topic lives in `world`, so AR can scale and place it as one object.
const world = new THREE.Group();
scene.add(world);

// ---------- effects ----------
// Used by topics that set `effects` (the CPU). /?quality=0, 1 or 2 fixes the step; otherwise phones start lower and a slow device steps down.
const askedQuality = new URLSearchParams(location.search).get('quality');
const gpuInfo = renderer.getContext().getExtension('WEBGL_debug_renderer_info');
const gpuName = gpuInfo ? renderer.getContext().getParameter(gpuInfo.UNMASKED_RENDERER_WEBGL) : '';
const quality = createQuality(/^[012]$/.test(askedQuality ?? '') ? { start: Number(askedQuality), fixed: true } : { start: isSoftwareRenderer(gpuName) ? 0 : matchMedia('(pointer: coarse)').matches ? 1 : 2 });
let effects = null;
async function startEffects() {
  try { effects ??= await createEffects({ THREE, renderer, scene, camera, quality }); } catch (e) { console.warn('[effects] off', e); }
}
// A topic that has just opened is not drawn until its shaders are built; until then the page (and the orb) keeps moving.
let preparing = null;                    // { done: promise } while that is going on
function prepareTopic() {
  const job = {}, topic = activeTopic, limit = new Promise((r) => setTimeout(r, 8000));   // never keep the scene hidden for good
  if (topic.effects) effects?.use(topic.effects);
  const shaders = topic.effects && effects ? effects.prepare() : renderer.compileAsync(scene, camera);
  // Pictures go to the graphics card one per frame, so that a dozen of them do not add up to a pause.
  const uploads = (async () => {
    for (const [t, wait] of pictures) {
      const ok = await wait;
      pictures.delete(t);
      if (activeTopic !== topic) return;
      if (ok) { renderer.initTexture(t); await new Promise((r) => requestAnimationFrame(r)); }
    }
  })();
  job.done = Promise.race([Promise.all([shaders, uploads]), limit]).catch((e) => console.warn('[prepare]', e)).then(() => {
    if (preparing !== job) return;       // another topic was opened meanwhile
    preparing = null;
    if (renderer.xr.isPresenting) return;
    draw();                              // the first picture also uploads shapes and textures: do that before the scene is shown
    quality.settle();
  });
  preparing = job;
}
function draw() {
  if (activeTopic.effects && effects) {
    const near = camera.position.distanceTo(controls.target);
    effects.render(following && near < 24 ? near : null);     // focus on the selected part when close to it
  } else renderer.render(scene, camera);
}
let drewLast = false;                    // whether the previous frame was drawn too: only then is the gap between them a frame time

// ---------- loading ----------
const manager = new THREE.LoadingManager();
const bar = document.querySelector('#bar i');
const loadingEl = document.getElementById('loading');
manager.onProgress = (_u, done, total) => { bar.style.width = `${(done / total) * 100}%`; };
manager.onLoad = () => loadingEl.classList.add('done');
const loader = new THREE.TextureLoader(manager);
const maxAniso = Math.min(4, renderer.capabilities.getMaxAnisotropy());
const pictures = new Map();              // texture -> promise, for those still loading or not yet on the graphics card
// `file`: a name in /textures, or a path from the site's root. `onError`: called if it does not load.
function tex(file, srgb = true, onError = null) {
  let loaded;
  const wait = new Promise((r) => { loaded = r; });
  const t = loader.load(file.startsWith('/') ? file : `/textures/${file}`, () => loaded(true), undefined, () => { onError?.(); loaded(false); });
  pictures.set(t, wait);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = maxAniso;
  return t;
}
const panelEl = document.getElementById('topic-panel');
const captionBar = document.getElementById('anim-caption');
// A topic can ask the camera to frame what it is animating (and to give the view back). Skipped in AR, and while a part is selected
// (the selection already steers the camera). Anything the user does with the camera cancels it.
const framing = createFraming({ THREE, camera, controls });
controls.addEventListener('start', () => framing.cancel());
const topicEnv = { THREE, world, scene, camera, renderer, tex, ui: {
  // `beside`: centre it in the space next to the topic's panel (left alone where the panel covers most of the screen).
  frameView: (t, distance, seconds, { beside = false } = {}) => {
    if (renderer.xr.isPresenting || following) return;
    const target = new THREE.Vector3(t.x, t.y, t.z);
    if (beside) {
      const shift = shiftBesidePanel({ width: innerWidth, panelLeft: panelEl.getBoundingClientRect().left, fov: camera.fov, aspect: camera.aspect, distance });
      if (shift === null) return;
      target.addScaledVector(new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0), shift);
    }
    intro = null;
    framing.frameTo({ target, distance, seconds });
    dirty = true;
  },
  releaseView: (seconds) => { framing.release(seconds); dirty = true; },
  showCaption: (text) => { captionBar.textContent = text ?? ''; captionBar.hidden = !text; },
  panel: panelEl, showInfo: (def) => { fillInfo(def); infoEl.hidden = false; }, hideInfo: () => { infoEl.hidden = true; }, clearSelection: () => clearSelection(),
  // A topic changed which parts are visible: drop a selection that just disappeared, and redraw.
  layersChanged: () => { if (selected && activeTopic?.isItemVisible && !activeTopic.isItemVisible(selected.def.id)) clearSelection(); dirty = true; } } };

// ---------- active topic ----------
let activeTopic = null;
let bodies = [];   // the active topic's selectable bodies; each gets a `label` element from the shell
let byId = {};
const labelsEl = document.getElementById('labels');
const titleEl = document.getElementById('topic-title');
const timeControlsEl = document.getElementById('time-controls');
let dirty = true;
let intro = null;   // camera fly-in after a topic opens: { t } runs 0 -> 1 over INTRO_SECONDS
const INTRO_SECONDS = 1.5;
const isHome = () => document.body.classList.contains('landing');

// ---------- time ----------
// Speed slider is logarithmic: 0 -> 0.1 days/s ... 100 -> 3000 days/s
const speedEl = document.getElementById('speed');
const speedVal = document.getElementById('speed-val');
const time = createTimeControl(() => activeTopic);
let daysPerSec = 0;
function updateSpeed() {
  daysPerSec = 0.1 * Math.pow(30000, Number(speedEl.value) / 100);
  const d = daysPerSec;
  speedVal.textContent = d < 1 ? `${d.toFixed(1)} days/s` : `${Math.round(d)} days/s`;
}
speedEl.addEventListener('input', updateSpeed);
updateSpeed();
const playBtn = document.getElementById('play');
const showPaused = () => { playBtn.textContent = time.paused ? 'Play' : 'Pause'; };
playBtn.onclick = () => { time.toggle(); showPaused(); };

// ---------- selection & camera focus ----------
let selected = null;
let focus = null;       // { body, t, startDist }
let following = null;   // body being followed
const lastPos = new THREE.Vector3();
const tmp = new THREE.Vector3();

const infoEl = document.getElementById('info');
function fillInfo(d) {
  document.getElementById('i-name').textContent = d.name;
  document.getElementById('i-type').textContent = d.type;
  document.getElementById('i-summary').textContent = d.summary;
  const table = document.getElementById('i-table');
  table.replaceChildren(...activeTopic.infoRows(d).map(([k, v]) => {
    const tr = document.createElement('tr');
    const a = document.createElement('td'); a.textContent = k;
    const c = document.createElement('td'); c.textContent = v;
    tr.append(a, c); return tr;
  }));
  document.getElementById('i-facts').replaceChildren(...d.facts.map((f) => {
    const li = document.createElement('li'); li.textContent = f; return li;
  }));
}

function select(id) {
  if (activeTopic?.onSelect?.(id)) return true;   // CPU build mode turns a click into a placement
  framing.cancel();
  activeTopic?.reveal?.(id);   // a topic with hidden layers turns the part's layer on first
  const b = byId[id];
  if (!b) return false;
  selected = b;
  activeTopic?.setSelected?.(id);
  bodies.forEach((x) => { x.label.classList.toggle('sel', x === b); });
  fillInfo(b.def);
  infoEl.hidden = false;
  intro = null;
  (b.focus ?? b.mesh).getWorldPosition(lastPos);
  following = b;
  focus = { body: b, t: 0, startDist: camera.position.distanceTo(controls.target) };
  window.dispatchEvent(new CustomEvent('planet:selected', { detail: { id: b.def.id, name: b.def.name } }));
  dirty = true;
  return true;
}
function clearSelection() {
  activeTopic?.setSelected?.(null);
  selected = null; following = null; focus = null;
  infoEl.hidden = true;
  bodies.forEach((x) => { x.label.classList.remove('sel'); });
  dirty = true;
}
document.getElementById('close').onclick = clearSelection;

function resetView() {
  if (!activeTopic) return;
  intro = null;
  framing.reset();
  clearSelection();
  activeTopic.reset?.();
  camera.position.copy(activeTopic.home.pos);
  controls.target.copy(activeTopic.home.target);
  dirty = true;
}
document.getElementById('reset').onclick = () => { stopTour(); resetView(); };

// Keep the open topic in the address (/#cpu), so refreshing the page comes back to it. A deep link to one of its parts is left alone.
function rememberTopic(id) {
  if ((resolveHash(location.hash)?.topicId ?? null) === id) return;
  history.replaceState(history.state, '', location.pathname + location.search + (id ? `#${id}` : ''));
}

// Switch the scene to another topic. Safe to call while something is selected or a tour is running.
// Back to the landing: no topic is open, only Gamma and the topic buttons.
function goHome() {
  framing.reset();
  if (renderer.xr.isPresenting) return false;
  stopTour();
  clearSelection();
  time.reset();
  showPaused();
  intro = null;
  if (activeTopic) activeTopic.dispose();
  activeTopic = null;
  preparing = null;
  panelEl.replaceChildren(); panelEl.hidden = true;
  bodies = [];
  byId = {};
  labelsEl.replaceChildren();
  document.body.classList.add('landing');
  rememberTopic(null);
  loadingEl.classList.add('done');   // also at startup: nothing is loading on the landing
  // The canvas keeps its last picture while it fades out (CSS); wipe it once it is invisible.
  setTimeout(() => { if (!activeTopic) renderer.clear(); }, 900);
  dirty = true;
  return true;
}

// Open a topic ('solar-system'), or go back to the landing ('home'). Asking for the open topic just resets its view.
// `animate` false skips the camera fly-in (deep links).
function setTopic(id, { animate = true } = {}) {
  if (id === 'home') return goHome();
  const build = TOPIC_BUILDERS[id];
  if (!build) return false;
  if (renderer.xr.isPresenting) return false;
  if (activeTopic && activeTopic.id === id) { resetView(); return true; }
  framing.reset();
  stopTour();
  clearSelection();
  time.reset();
  showPaused();
  if (activeTopic) activeTopic.dispose();
  panelEl.replaceChildren(); panelEl.hidden = true;
  labelsEl.replaceChildren();
  pictures.clear();
  activeTopic = build(topicEnv);
  quality.settle();
  panelEl.hidden = panelEl.childElementCount === 0;
  bodies = activeTopic.bodies;
  byId = Object.fromEntries(bodies.map((b) => [b.def.id, b]));
  bodies.forEach((b) => {
    const l = document.createElement('div');
    l.className = 'label';
    l.textContent = b.def.name;
    labelsEl.appendChild(l);
    b.label = l;
    const lead = document.createElement('div');   // thin line from a moved label back to its part
    lead.className = 'leader';
    lead.style.display = 'none';
    labelsEl.appendChild(lead);
    b.leader = lead;
  });
  titleEl.textContent = activeTopic.title;
  document.getElementById('scale-note').textContent = activeTopic.notes;
  timeControlsEl.hidden = !activeTopic.timeControls;
  activeTopic.setOrbitsVisible?.(document.getElementById('t-orbits').checked);
  camera.position.copy(activeTopic.home.pos);
  controls.target.copy(activeTopic.home.target);
  document.body.classList.remove('landing');
  rememberTopic(id);
  intro = null;
  if (animate) {
    const p = introPosition(activeTopic.home.pos, activeTopic.home.target, 0);
    camera.position.set(p.x, p.y, p.z);
    intro = { t: 0 };
  }
  // A topic that loads no textures never triggers manager.onLoad, so hide the overlay when nothing is pending.
  dirty = true;
  prepareTopic();
  preparing.done.then(() => { if (manager.itemsLoaded === manager.itemsTotal) loadingEl.classList.add('done'); });
  return true;
}

// Click to select (ignore drags)
const ray = new THREE.Raycaster();
const ndc = new THREE.Vector2();
let downAt = null;
canvas.addEventListener('pointerdown', (e) => { downAt = [e.clientX, e.clientY]; intro = null; });
canvas.addEventListener('pointerup', (e) => {
  if (!downAt || Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]) > 5) return;
  ndc.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  const id = pickBody(activeTopic, bodies, ray);
  if (id) { stopTour(); select(id); }
});
canvas.addEventListener('pointermove', (e) => {
  ndc.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  const hoverId = pickBody(activeTopic, bodies, ray);
  canvas.style.cursor = hoverId ? 'pointer' : 'default';
  if (activeTopic?.hover?.(hoverId)) dirty = true;      // a topic may outline the part under the pointer
});
canvas.addEventListener('pointerleave', () => { if (activeTopic?.hover?.(null)) dirty = true; });

// Toggles
document.getElementById('t-orbits').onchange = (e) => { activeTopic?.setOrbitsVisible?.(e.target.checked); dirty = true; };
document.getElementById('t-labels').onchange = (e) => { labelsEl.style.display = e.target.checked ? '' : 'none'; };

// Tour
let tourTimer = null, tourIdx = 0;
const tourBtn = document.getElementById('tour');
function stopTour() { clearInterval(tourTimer); tourTimer = null; tourBtn.textContent = 'Tour'; }
tourBtn.onclick = () => {
  if (tourTimer) { stopTour(); return; }
  if (!bodies.length) return;
  tourIdx = 0; select(bodies[0].def.id); tourBtn.textContent = 'Stop tour';
  tourTimer = setInterval(() => { tourIdx = (tourIdx + 1) % bodies.length; select(bodies[tourIdx].def.id); }, 7000);
};

// ---------- resize ----------
function resize() {
  if (renderer.xr.isPresenting) return;
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h, false);
  effects?.setSize(w, h);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  dirty = true;
}
addEventListener('resize', resize);

// ---------- loop ----------
controls.addEventListener('change', () => { dirty = true; });
const clock = new THREE.Clock();
const vp = new THREE.Vector3();

function frame(_time, xrFrame) {
  const inXR = renderer.xr.isPresenting;
  const gap = clock.getDelta(), dt = Math.min(gap, 0.1);
  if (!activeTopic) return;   // landing: nothing to draw
  if (preparing && !inXR) return;

  if (intro && !inXR) {
    intro.t += dt / INTRO_SECONDS;
    const p = introPosition(activeTopic.home.pos, activeTopic.home.target, intro.t);
    camera.position.set(p.x, p.y, p.z);
    if (intro.t >= 1) intro = null;
    dirty = true;
  }

  if (!inXR && framing.update(dt)) dirty = true;
  if (activeTopic.update(dt, { paused: time.paused, daysPerSec })) dirty = true;

  // Follow the selected body and ease the camera in
  if (following && !inXR) {
    (following.focus ?? following.mesh).getWorldPosition(tmp);
    camera.position.add(tmp.clone().sub(lastPos));
    controls.target.copy(tmp);
    lastPos.copy(tmp);
    if (focus) {
      focus.t = Math.min(1, focus.t + dt / 1.2);
      const k = 1 - Math.pow(1 - focus.t, 3);
      const goal = activeTopic.focusDistance(following);
      const dist = THREE.MathUtils.lerp(focus.startDist, goal, k);
      const dir = camera.position.clone().sub(controls.target).normalize();
      camera.position.copy(controls.target).addScaledVector(dir, dist);
      if (focus.t >= 1) focus = null;
    }
    dirty = true;
  }

  if (inXR) { ar.update(xrFrame); renderer.render(scene, camera); return; }
  controls.update();

  if (!dirty) drewLast = false;
  if (dirty) {
    if (drewLast && activeTopic.effects) quality.sample(gap * 1000);
    draw();
    drewLast = true;
    dirty = false;
    // labels: project each body, ask the topic which to show, then place them so none overlap
    if (labelsEl.style.display !== 'none') {
      const cands = [];
      for (const b of bodies) {
        (b.labelAnchor ?? b.focus ?? b.mesh).getWorldPosition(vp);
        const dist = vp.distanceTo(camera.position);
        vp.project(camera);
        const st = vp.z < 1 ? labelState(activeTopic, b, selected, camera, dist) : { show: false };
        if (!st.show) continue;
        // A hidden label has no size: show it first so it can be measured, and keep only a real measurement.
        if (!b.labelW) { b.label.style.display = ''; if (b.label.offsetWidth) { b.labelW = b.label.offsetWidth; b.labelH = b.label.offsetHeight; } }
        const w = b.labelW || 60, h = b.labelH || 20;
        cands.push({ id: b.def.id, body: b, x: (vp.x * 0.5 + 0.5) * innerWidth, y: (-vp.y * 0.5 + 0.5) * innerHeight - h, w, h, priority: st.priority, selected: b === selected, ax: (vp.x * 0.5 + 0.5) * innerWidth, ay: (-vp.y * 0.5 + 0.5) * innerHeight });
      }
      const placed = placeLabels(cands, { width: innerWidth, height: innerHeight });
      for (const c of cands) {
        const p = placed.get(c.id), b = c.body;
        b.label.style.display = p ? '' : 'none';
        b.leader.style.display = 'none';
        if (!p) continue;
        const lx = c.x + p.dx, ly = c.y + p.dy;
        b.label.style.transform = `translate(-50%,-50%) translate(${lx}px, ${ly}px)`;
        if (p.dx || p.dy) {
          const len = Math.hypot(lx - c.ax, ly - c.ay), ang = Math.atan2(ly - c.ay, lx - c.ax);
          b.leader.style.display = '';
          b.leader.style.cssText += `;left:${c.ax}px;top:${c.ay}px;width:${len}px;transform:rotate(${ang}rad)`;
        }
      }
      for (const b of bodies) if (!cands.some((c) => c.body === b)) { b.label.style.display = 'none'; b.leader.style.display = 'none'; }
    }
  }
}
resize();
renderer.setAnimationLoop(frame);   // required for WebXR; behaves like requestAnimationFrame on desktop

// ---------- AR / mixed reality (WebXR, Android Chrome) ----------
const ar = createAR({
  renderer, scene, camera, world, THREE,
  pick: (raycaster) => pickBody(activeTopic, bodies, raycaster),
  getConfig: () => activeTopic?.ar ?? { scale: 0.05, lift: 0.1, label: 'it' },
  onSelect: (id) => { stopTour(); select(id); },
  onEnter: () => { activeTopic?.ar.onEnter(); clearSelection(); },
  onExit: () => { activeTopic?.ar.onExit(); dirty = true; },
});

// Deep link: /#saturn opens with Saturn selected; /#solar-system picks a topic
const hashTarget = resolveHash(location.hash);
if (hashTarget && BUILDER_IDS.includes(hashTarget.topicId)) {
  loadTopic(hashTarget.topicId).then((ok) => {
    if (!ok) { goHome(); return; }
    setTopic(hashTarget.topicId, { animate: false });
    if (hashTarget.bodyId) select(hashTarget.bodyId);
  });
} else {
  goHome();   // no topic yet: the page starts on the landing
}

// Landing buttons (the voice-free way in) and the Home button
const landingTopicsEl = document.getElementById('landing-topics');
for (const t of LANDING_TOPICS) {
  const b = document.createElement('button');
  b.dataset.topic = t.id;
  if (canOpen(t.id, BUILDER_IDS)) {
    b.textContent = t.label;
    b.onclick = () => transitionTo(t.id);
    b.addEventListener('pointerenter', () => loadTopic(t.id), { once: true });   // start loading while the pointer is still on the button
  } else {
    b.textContent = `${t.label} (coming soon)`;
    b.disabled = true;
    b.title = 'Coming soon';
  }
  landingTopicsEl.appendChild(b);
}
document.getElementById('home-btn').onclick = () => { transitionTo('home'); };

// Public hook for the AI orb and the voice actions: window.solar.select('earth'), .setSpeed(0..100) ...
window.solar = {
  select, reset: resetView,
  cameraPosition: () => camera.position.toArray(),   // read-only: where the camera is (for checks and the voice layer)
  setSpeed: (v) => { if (time.canChangeSpeed()) { speedEl.value = v; updateSpeed(); } },
  pause: (p) => { time.setPaused(p); showPaused(); },
  bodies: () => (activeTopic ? activeTopic.data.bodies.map((b) => ({ id: b.id, name: b.name })) : []),
  selected: () => (selected ? selected.def.id : null),
  speedBy: (dir) => { if (time.canChangeSpeed()) { speedEl.value = Math.max(0, Math.min(100, Number(speedEl.value) + dir * 15)); updateSpeed(); } },
  topic: () => (activeTopic ? activeTopic.id : 'home'),
  quality: () => quality.level(),   // read-only: the current effects step
  setTopic: (id) => transitionTo(id),   // the voice layer and buttons get the transition; deep links call setTopic directly
  // Topic-specific voice commands: a topic without layers or animations simply ignores them.
  layer: (id, visible) => activeTopic?.setLayer?.(id, visible),
  isolate: (id) => activeTopic?.isolate?.(id),
  animate: (id, on) => { if (id === 'all') activeTopic?.stopAnimations?.(); else activeTopic?.animate?.(id, on); dirty = true; },
  tempo: (direction) => { activeTopic?.tempo?.(direction); },
  build: (op, args = {}) => { const hint = buildOp(activeTopic?.build, op, args); dirty = true; return hint; },
  buildState: () => (activeTopic?.build?.active() ? activeTopic.build.placed() : null),   // ids of placed steps while building, else null
};

// ---------- AI Orb (visual only; voice pipeline comes later) ----------
const orb = createOrb(document.getElementById('orb'), { size: 300 });   // drawn large; CSS (--orb-size) scales it for the corner
window.orb = orb;   // debugging handle: orb.setState('LISTENING')

// Topic changes fade out, swap and fade in with the orb in its TRAVELLING look (see transition.js, style.css body.tx-out).
const transition = createTransition({
  swap: (id) => setTopic(id),
  setPhase: (p) => document.body.classList.toggle('tx-out', p === 'out'),
  orb,
  sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
  ready: () => preparing?.done,
  mode: () => (renderer.xr.isPresenting ? 'instant' : matchMedia('(prefers-reduced-motion: reduce)').matches ? 'fade' : 'full'),
});
async function transitionTo(id) {
  const current = activeTopic ? activeTopic.id : 'home';
  if (id !== 'home' && !(await loadTopic(id))) return false;   // unknown topic, or its code failed to load
  if (id === current) return setTopic(id);                      // same topic: just reset its view, no effect
  return transition.go(id);
}

// The orb reacts when a planet is chosen (placeholder for "the orb will explain this")
window.addEventListener('planet:selected', () => { if (orb.getState() === 'IDLE') { /* later: send planet context to the orb */ } });
// TEST ONLY: /?orb=listening,processing steps through states (used for screenshots)
new URLSearchParams(location.search).get('orb')?.split(',').forEach((s) => orb.setState(s.toUpperCase(), 'url test'));

// ---------- Voice (mic, server link, captions) ----------
const { talkBtn, ui: voiceUi } = createVoiceUi();
const voice = createVoice({
  orb,
  getSelected: () => window.solar.selected(),
  getTopic: () => window.solar.topic(),
  getBuild: () => window.solar.buildState(),
  ui: voiceUi,
});
talkBtn.onclick = () => voice.toggleMic();
// On the landing, tapping Gamma herself wakes her too.
document.getElementById('orb').addEventListener('click', () => { if (isHome() && !talkBtn.disabled) voice.toggleMic(); });

// ---------- Collapsible controls bar (state remembered between visits) ----------
const controlsEl = document.getElementById('controls');
const toggleBtn = document.getElementById('controls-toggle');
function setControlsCollapsed(collapsed) {
  controlsEl.classList.toggle('collapsed', collapsed);
  toggleBtn.innerHTML = collapsed ? '&#9650;' : '&#9660;';          // up arrow = show, down arrow = hide
  const label = collapsed ? 'Show controls' : 'Hide controls';
  toggleBtn.title = label; toggleBtn.setAttribute('aria-label', label);
  toggleBtn.setAttribute('aria-expanded', String(!collapsed));
  try { localStorage.setItem('controlsCollapsed', collapsed ? '1' : '0'); } catch {}
}
toggleBtn.onclick = () => setControlsCollapsed(!controlsEl.classList.contains('collapsed'));
try { if (localStorage.getItem('controlsCollapsed') === '1') setControlsCollapsed(true); } catch {}
