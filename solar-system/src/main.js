import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import data from './data/solar-system.json';
import { createOrb } from './orb.js';
import { createVoice } from './voice.js';
import { createAR } from './ar.js';

// ---------- scale mapping (compressed for visibility, NOT to scale) ----------
const radiusOf = (km) => 0.8 * Math.sqrt(km / 6371);
const distanceOf = (au) => (au === 0 ? 0 : 10 + 9 * Math.pow(au, 0.6));
const SUN_R = 5;

// ---------- renderer / scene ----------
const canvas = document.getElementById('scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
const MAX_DPR = 2;
renderer.setPixelRatio(Math.min(window.devicePixelRatio, MAX_DPR));
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 2000);
const HOME = { pos: new THREE.Vector3(0, 70, 120), target: new THREE.Vector3(0, 0, 0) };
camera.position.copy(HOME.pos);

const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.minDistance = 2;
controls.maxDistance = 400;

// Everything that belongs to the solar system lives in `world`, so AR can scale and place it as one object.
const world = new THREE.Group();
scene.add(world);

// Light: the Sun is the only real light source; a faint ambient keeps night sides readable.
scene.add(new THREE.AmbientLight(0xffffff, 0.12));
const sunLight = new THREE.PointLight(0xffffff, 3.2, 0, 0);
world.add(sunLight);

// ---------- loading ----------
const manager = new THREE.LoadingManager();
const bar = document.querySelector('#bar i');
manager.onProgress = (_u, done, total) => { bar.style.width = `${(done / total) * 100}%`; };
manager.onLoad = () => document.getElementById('loading').classList.add('done');
const loader = new THREE.TextureLoader(manager);
const maxAniso = Math.min(4, renderer.capabilities.getMaxAnisotropy());
function tex(file, srgb = true) {
  const t = loader.load(`/textures/${file}`);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = maxAniso;
  return t;
}

// Star background
const stars = tex(data.stars);
stars.mapping = THREE.EquirectangularReflectionMapping;
scene.background = stars;
scene.backgroundIntensity = 0.5;

// ---------- build bodies ----------
const bodies = []; // { def, pivot, mesh, orbitAngle, orbitR, radius, label }
const sphereGeo = new THREE.SphereGeometry(1, 48, 32); // shared geometry for all bodies

function makeBody(def) {
  const isSun = def.id === 'sun';
  const radius = isSun ? SUN_R : radiusOf(def.radiusKm);
  const orbitR = distanceOf(def.distanceAU);

  const orbitGroup = new THREE.Group(); // moves along the orbit
  const tilt = new THREE.Group();       // axial tilt
  tilt.rotation.z = THREE.MathUtils.degToRad(def.tiltDeg);
  orbitGroup.add(tilt);

  const material = isSun
    ? new THREE.MeshBasicMaterial({ map: tex(def.texture) })
    : new THREE.MeshStandardMaterial({ map: tex(def.texture), roughness: 1, metalness: 0 });
  const mesh = new THREE.Mesh(sphereGeo, material);
  mesh.scale.setScalar(radius);
  mesh.userData.id = def.id;
  tilt.add(mesh);

  if (def.ring) {
    const inner = radius * 1.25, outer = radius * 2.3;
    const g = new THREE.RingGeometry(inner, outer, 96, 1);
    const pos = g.attributes.position, uv = g.attributes.uv, v = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i);
      uv.setXY(i, (v.length() - inner) / (outer - inner), 0.5);
    }
    const ring = new THREE.Mesh(g, new THREE.MeshBasicMaterial({
      map: tex(def.ring), transparent: true, side: THREE.DoubleSide, depthWrite: false,
    }));
    ring.rotation.x = Math.PI / 2;
    tilt.add(ring);
  }

  world.add(orbitGroup);

  // Orbit line
  let orbitLine = null;
  if (orbitR > 0) {
    const pts = [];
    for (let i = 0; i <= 128; i++) {
      const a = (i / 128) * Math.PI * 2;
      pts.push(new THREE.Vector3(Math.cos(a) * orbitR, 0, Math.sin(a) * orbitR));
    }
    orbitLine = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(pts),
      new THREE.LineBasicMaterial({ color: 0x4a6fb5, transparent: true, opacity: 0.35 }),
    );
    world.add(orbitLine);
  }

  const body = {
    def, radius, orbitR, orbitGroup, tilt, mesh, orbitLine,
    angle: Math.random() * Math.PI * 2, // spread planets around the Sun at start
    spin: Math.sign(def.rotationHours) * 0.6 * Math.sqrt(24 / Math.abs(def.rotationHours)),
  };
  bodies.push(body);
  return body;
}
data.bodies.forEach(makeBody);
const byId = Object.fromEntries(bodies.map((b) => [b.def.id, b]));

// Moon (Earth)
const earth = byId.earth;
const moonDef = data.moon;
const moonMesh = new THREE.Mesh(sphereGeo, new THREE.MeshStandardMaterial({ map: tex(moonDef.texture), roughness: 1 }));
const moonR = 0.22;
moonMesh.scale.setScalar(moonR);
const moonOrbitR = earth.radius + 1.6;
const moonPivot = new THREE.Group();
moonPivot.add(moonMesh);
moonMesh.position.x = moonOrbitR;
earth.orbitGroup.add(moonPivot);
let moonAngle = 0;

// ---------- labels & buttons ----------
const labelsEl = document.getElementById('labels');
bodies.forEach((b) => {
  const l = document.createElement('div');
  l.className = 'label';
  l.textContent = b.def.name;
  labelsEl.appendChild(l);
  b.label = l;
});
document.getElementById('scale-note').textContent = data.notes;

// ---------- time ----------
// Speed slider is logarithmic: 0 -> 0.1 days/s ... 100 -> 3000 days/s
const speedEl = document.getElementById('speed');
const speedVal = document.getElementById('speed-val');
let paused = false;
let daysPerSec = 0;
function updateSpeed() {
  daysPerSec = 0.1 * Math.pow(30000, Number(speedEl.value) / 100);
  const d = daysPerSec;
  speedVal.textContent = d < 1 ? `${d.toFixed(1)} days/s` : `${Math.round(d)} days/s`;
}
speedEl.addEventListener('input', updateSpeed);
updateSpeed();
const playBtn = document.getElementById('play');
playBtn.onclick = () => { paused = !paused; playBtn.textContent = paused ? 'Play' : 'Pause'; };

// ---------- selection & camera focus ----------
let selected = null;
let focus = null;       // { body, t, startDist }
let following = null;   // body being followed
const lastPos = new THREE.Vector3();
const tmp = new THREE.Vector3();

const infoEl = document.getElementById('info');
function fillInfo(b) {
  const d = b.def;
  document.getElementById('i-name').textContent = d.name;
  document.getElementById('i-type').textContent = d.type;
  document.getElementById('i-summary').textContent = d.summary;
  const rows = [
    ['Radius', `${d.radiusKm.toLocaleString()} km`],
    d.distanceAU ? ['Distance from Sun', `${d.distanceAU} AU`] : null,
    d.orbitDays ? ['Year (orbit)', d.orbitDays >= 700 ? `${(d.orbitDays / 365.25).toFixed(1)} Earth years` : `${d.orbitDays} days`] : null,
    ['Day (rotation)', `${Math.abs(d.rotationHours) >= 48 ? (Math.abs(d.rotationHours) / 24).toFixed(1) + ' days' : Math.abs(d.rotationHours) + ' h'}${d.rotationHours < 0 ? ' (retrograde)' : ''}`],
    ['Axial tilt', `${d.tiltDeg}°`],
    ['Moons', d.id === 'sun' ? '—' : String(d.moons)],
  ].filter(Boolean);
  const table = document.getElementById('i-table');
  table.replaceChildren(...rows.map(([k, v]) => {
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
  const b = byId[id];
  if (!b) return false;
  selected = b;
  bodies.forEach((x) => { x.label.classList.toggle('sel', x === b); });
  fillInfo(b);
  infoEl.hidden = false;
  b.mesh.getWorldPosition(lastPos);
  following = b;
  focus = { body: b, t: 0, startDist: camera.position.distanceTo(controls.target) };
  window.dispatchEvent(new CustomEvent('planet:selected', { detail: { id: b.def.id, name: b.def.name } }));
  dirty = true;
  return true;
}
function clearSelection() {
  selected = null; following = null; focus = null;
  infoEl.hidden = true;
  bodies.forEach((x) => { x.label.classList.remove('sel'); });
  dirty = true;
}
document.getElementById('close').onclick = clearSelection;

function resetView() {
  clearSelection();
  camera.position.copy(HOME.pos);
  controls.target.copy(HOME.target);
  dirty = true;
}
document.getElementById('reset').onclick = () => { stopTour(); resetView(); };

// Click to select (ignore drags)
const ray = new THREE.Raycaster();
const ndc = new THREE.Vector2();
let downAt = null;
canvas.addEventListener('pointerdown', (e) => { downAt = [e.clientX, e.clientY]; });
canvas.addEventListener('pointerup', (e) => {
  if (!downAt || Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]) > 5) return;
  ndc.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  const hit = ray.intersectObjects(bodies.map((b) => b.mesh), false)[0];
  if (hit) { stopTour(); select(hit.object.userData.id); }
});
canvas.addEventListener('pointermove', (e) => {
  ndc.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  canvas.style.cursor = ray.intersectObjects(bodies.map((b) => b.mesh), false).length ? 'pointer' : 'default';
});

// Toggles
document.getElementById('t-orbits').onchange = (e) => { bodies.forEach((b) => b.orbitLine && (b.orbitLine.visible = e.target.checked)); dirty = true; };
document.getElementById('t-labels').onchange = (e) => { labelsEl.style.display = e.target.checked ? '' : 'none'; };

// Tour
let tourTimer = null, tourIdx = 0;
const tourBtn = document.getElementById('tour');
function stopTour() { clearInterval(tourTimer); tourTimer = null; tourBtn.textContent = 'Tour'; }
tourBtn.onclick = () => {
  if (tourTimer) { stopTour(); return; }
  tourIdx = 0; select(bodies[0].def.id); tourBtn.textContent = 'Stop tour';
  tourTimer = setInterval(() => { tourIdx = (tourIdx + 1) % bodies.length; select(bodies[tourIdx].def.id); }, 7000);
};

// ---------- resize ----------
function resize() {
  if (renderer.xr.isPresenting) return;
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  dirty = true;
}
addEventListener('resize', resize);

// ---------- loop ----------
let dirty = true;
controls.addEventListener('change', () => { dirty = true; });
const clock = new THREE.Clock();
const vp = new THREE.Vector3();

function frame(_time, xrFrame) {
  const inXR = renderer.xr.isPresenting;
  const dt = Math.min(clock.getDelta(), 0.1);

  if (!paused) {
    const days = daysPerSec * dt;
    for (const b of bodies) {
      if (b.def.orbitDays > 0) b.angle += (days / b.def.orbitDays) * Math.PI * 2;
      b.orbitGroup.position.set(Math.cos(b.angle) * b.orbitR, 0, Math.sin(b.angle) * b.orbitR);
      b.mesh.rotation.y += b.spin * dt;
    }
    moonAngle += (days / moonDef.orbitDays) * Math.PI * 2;
    moonPivot.rotation.y = -moonAngle;
    dirty = true;
  }

  // Follow the selected body and ease the camera in
  if (following && !inXR) {
    following.mesh.getWorldPosition(tmp);
    camera.position.add(tmp.clone().sub(lastPos));
    controls.target.copy(tmp);
    lastPos.copy(tmp);
    if (focus) {
      focus.t = Math.min(1, focus.t + dt / 1.2);
      const k = 1 - Math.pow(1 - focus.t, 3);
      const goal = following.radius * 4 + 3;
      const dist = THREE.MathUtils.lerp(focus.startDist, goal, k);
      const dir = camera.position.clone().sub(controls.target).normalize();
      camera.position.copy(controls.target).addScaledVector(dir, dist);
      if (focus.t >= 1) focus = null;
    }
    dirty = true;
  }

  if (inXR) { ar.update(xrFrame); renderer.render(scene, camera); return; }
  controls.update();

  if (dirty) {
    renderer.render(scene, camera);
    dirty = false;
    // labels
    if (labelsEl.style.display !== 'none') {
      for (const b of bodies) {
        b.mesh.getWorldPosition(vp);
        const dist = vp.distanceTo(camera.position);
        vp.project(camera);
        const vis = vp.z < 1 && dist > b.radius * 1.5;
        b.label.style.display = vis ? '' : 'none';
        if (vis) b.label.style.transform = `translate(-50%,-140%) translate(${(vp.x * 0.5 + 0.5) * innerWidth}px, ${(-vp.y * 0.5 + 0.5) * innerHeight - b.radius * 0}px)`;
      }
    }
  }
}
resize();
renderer.setAnimationLoop(frame);   // required for WebXR; behaves like requestAnimationFrame on desktop

// ---------- AR / mixed reality (WebXR, Android Chrome) ----------
const AR_BOOST = 2.5;   // planets are drawn bigger in AR so they are tappable at table scale
const ar = createAR({
  renderer, scene, camera, world, THREE,
  getBodies: () => bodies.map((b) => ({ id: b.def.id, mesh: b.mesh })),
  onSelect: (id) => { stopTour(); select(id); },
  onEnter: () => {
    scene.background = null;
    bodies.forEach((b) => { if (b.def.id !== 'sun') b.tilt.scale.setScalar(AR_BOOST); });
    moonMesh.parent.position.set(0, 0, 0); moonMesh.position.x = earth.radius * AR_BOOST + 1.6;
    clearSelection();
  },
  onExit: () => {
    scene.background = stars;
    bodies.forEach((b) => b.tilt.scale.setScalar(1));
    moonMesh.position.x = moonOrbitR;
    dirty = true;
  },
});

// Deep link: /#saturn opens with Saturn selected
const hashId = location.hash.slice(1);
if (hashId) select(hashId);

// Public hook for the future AI orb: window.solar.select('earth'), .setSpeed(0..100) ...
window.solar = {
  select, reset: resetView,
  setSpeed: (v) => { speedEl.value = v; updateSpeed(); },
  pause: (p) => { paused = p; playBtn.textContent = paused ? 'Play' : 'Pause'; },
  bodies: () => data.bodies.map((b) => ({ id: b.id, name: b.name })),
  selected: () => (selected ? selected.def.id : null),
  speedBy: (dir) => { speedEl.value = Math.max(0, Math.min(100, Number(speedEl.value) + dir * 15)); updateSpeed(); },
};

// ---------- AI Orb (visual only; voice pipeline comes later) ----------
const orb = createOrb(document.getElementById('orb'), { size: innerWidth < 700 ? 130 : 190 });
window.orb = orb;   // debugging handle: orb.setState('LISTENING')

// The orb reacts when a planet is chosen (placeholder for "the orb will explain this")
window.addEventListener('planet:selected', () => { if (orb.getState() === 'IDLE') { /* later: send planet context to the orb */ } });
// TEST ONLY: /?orb=listening,processing steps through states (used for screenshots)
new URLSearchParams(location.search).get('orb')?.split(',').forEach((s) => orb.setState(s.toUpperCase(), 'url test'));

// ---------- Voice (mic, server link, captions) ----------
const talkBtn = document.getElementById('talk');
const statusEl = document.getElementById('voice-status');
const captionEl = document.getElementById('caption');
const sourcesEl = document.getElementById('sources');
let captionTimer = null;
const voice = createVoice({
  orb,
  getSelected: () => window.solar.selected(),
  ui: {
    setStatus: (t, ok) => { statusEl.textContent = ok ? '' : t; statusEl.hidden = ok; statusEl.classList.toggle('bad', !ok); },   // only show problems
    setMic: (enabled, sttOk, on = false) => {
      talkBtn.disabled = !enabled || !sttOk;
      talkBtn.textContent = on ? 'Mic on' : 'Talk';
      talkBtn.classList.toggle('sel', on);
      talkBtn.title = sttOk ? 'Toggle microphone. Headphones recommended.' : 'Speech recognition unavailable';
    },
    sources: (items) => {
      sourcesEl.replaceChildren();
      const good = items.filter((i) => typeof i.url === 'string' && /^https:\/\/(en\.wikipedia\.org|science\.nasa\.gov|nssdc\.gsfc\.nasa\.gov)\//.test(i.url));
      sourcesEl.hidden = good.length === 0;
      if (!good.length) return;
      sourcesEl.append('Sources: ');
      good.forEach((i, n) => {
        const a = document.createElement('a'); a.href = i.url; a.target = '_blank'; a.rel = 'noopener noreferrer';
        a.textContent = i.title;
        const lic = i.url.includes('wikipedia.org') ? 'Wikipedia, CC BY-SA 4.0' : 'NASA';
        sourcesEl.append(a, ` (${lic})`, n < good.length - 1 ? ' · ' : '');
      });
    },
    caption: (who, text, append = false) => {
      clearTimeout(captionTimer);
      captionEl.hidden = false;
      if (append && captionEl.dataset.who === who) captionEl.lastChild.textContent += ' ' + text;
      else {
        captionEl.replaceChildren();
        const w = document.createElement('b'); w.textContent = who + ': ';
        const t = document.createElement('span'); t.textContent = text;
        captionEl.append(w, t); captionEl.dataset.who = who;
      }
      captionTimer = setTimeout(() => { captionEl.hidden = true; }, 12000);
    },
  },
});
talkBtn.onclick = () => voice.toggleMic();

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
