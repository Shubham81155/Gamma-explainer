// The CPU's on-demand animations. Nothing here runs until the user asks; each module is { id, start, stop, update(dt, t, tempo) }
// for the shared animator. Pulses are particles travelling along waypoint paths; the part a pulse is "at" glows.
import { createStreams } from '../shared/streams.js';

export const CPU_ANIMATIONS = [
  { id: 'fetch-execute', label: 'Fetch-decode-execute' },
  { id: 'clock', label: 'Clock tick' },
  { id: 'cache', label: 'Cache hit vs miss' },
  { id: 'multicore', label: 'Multicore' },
];

const STAGES = ['fetch', 'decode', 'execute', 'write-back'];
const STAGE_SECONDS = 1.0;
const TICK_SECONDS = 0.5;
const HIT = { seconds: 0.4, period: 1.0 };
const MISS = { seconds: 3.0, period: 4.0 };
const GLOW = 1.2;                     // added to a part's emissive intensity while it glows
const GLOW_COLOUR = 0xfff0b0;

export const stageAt = (t) => STAGES[Math.floor((((t % 4) + 4) % 4) / STAGE_SECONDS)];
export const tickAt = (t) => ((((t % TICK_SECONDS) + TICK_SECONDS) % TICK_SECONDS) / TICK_SECONDS) < 0.2;
export const cacheProgress = (t) => ({
  hit: Math.min(1, (t % HIT.period) / HIT.seconds),
  miss: Math.min(1, (t % MISS.period) / MISS.seconds),
});

export function createCpuAnimations({ THREE, root, anchors, setLayer, materialOf, pathPoints, openLid }) {
  const at = (id, lift = 0.25) => { const p = anchors.get(id).position; return [p.x, p.y + lift, p.z]; };
  const length = (points) => new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p))).getLength();

  // ---- glow: raises a part's emissive light and puts it back afterwards ----
  const saved = new Map();              // part id -> { colour, intensity, base }
  function glow(id, on) {
    const m = materialOf(id);
    if (!m) return;
    if (!saved.has(id)) saved.set(id, { colour: m.emissive.getHex(), intensity: m.emissiveIntensity });
    const s = saved.get(id);
    if (on) { m.emissive.setHex(GLOW_COLOUR); m.emissiveIntensity = s.intensity + (typeof on === 'number' ? on : 1) * GLOW; }
    else { m.emissive.setHex(s.colour); m.emissiveIntensity = s.intensity; }
  }
  const unglowAll = () => { for (const id of saved.keys()) glow(id, false); saved.clear(); };

  const needs = (...layers) => () => { layers.forEach((l) => setLayer(l, true)); openLid(); };
  const prerequisites = {
    'fetch-execute': needs('package', 'cores', 'cache', 'memory'),
    clock: needs('package', 'cores', 'power-clock'),
    cache: needs('package', 'cores', 'cache', 'memory'),
    multicore: needs('package', 'cores'),
  };

  // A module that owns one set of streams, created on start and removed on stop.
  function streamModule(id, specsFor, onFrame, onStop = () => {}) {
    let streams = null, clock = 0;
    return {
      id,
      start() { clock = 0; streams = createStreams(THREE, root, specsFor(() => clock), { name: id }); },
      stop() { streams?.dispose(); streams = null; unglowAll(); onStop(); },
      update(dt, _t, tempo) { clock += dt * tempo; onFrame(clock); streams?.update(clock); },
    };
  }

  // ---- fetch-decode-execute ----
  const FETCH_CHAIN = ['ram', 'memory-controller', 'l3-cache', 'l2-cache', 'l1-cache'];
  const bus = pathPoints('memory-bus');
  const segments = {
    fetch: [at('ram', 0.5), ...[...bus].reverse().slice(0, -1).map(([x, y, z]) => [x, y + 0.2, z]), at('memory-controller'), at('l3-cache'), at('l2-cache'), at('l1-cache')],
    decode: [at('l1-cache'), at('instruction-decoder')],
    execute: [at('instruction-decoder'), at('alu')],
    'write-back': [at('alu'), at('registers')],
  };
  const stagePart = { decode: 'instruction-decoder', execute: 'alu', 'write-back': 'registers' };
  const fetchModule = streamModule('fetch-execute', () => STAGES.map((stage, i) => {
    const L = length(segments[stage]);
    return {
      id: stage, points: segments[stage], count: 1, speed: L / STAGE_SECONDS, gap: 3 * L, offset: -i / 4,
      size: 0.35, colour: 0xffe27a, trail: 3, isVisible: () => currentStage === stage,
    };
  }), (t) => {
    currentStage = stageAt(t);
    const p = (t % STAGE_SECONDS) / STAGE_SECONDS;
    const lit = currentStage === 'fetch' ? FETCH_CHAIN[Math.min(FETCH_CHAIN.length - 1, Math.floor(p * FETCH_CHAIN.length))] : stagePart[currentStage];
    for (const id of [...FETCH_CHAIN, ...Object.values(stagePart)]) glow(id, id === lit);
  }, () => { currentStage = 'fetch'; });
  let currentStage = 'fetch';

  // ---- clock tick ----
  const clockModule = {
    id: 'clock', clock: 0,
    start() { this.clock = 0; },
    stop() { unglowAll(); },
    update(dt, _t, tempo) {
      this.clock += dt * tempo;
      const on = tickAt(this.clock);
      for (const id of ['clock', 'core-0', 'core-1', 'core-2', 'core-3']) glow(id, on);
    },
  };

  // ---- cache hit vs miss ----
  const hitPath = [at('core-0'), at('l1-cache'), at('core-0')];
  const out = [at('core-0'), at('l1-cache'), at('l2-cache'), at('l3-cache'), at('memory-controller'), ...bus.map(([x, y, z]) => [x, y + 0.2, z]), at('ram', 0.5)];
  const missPath = [...out, ...[...out].reverse().slice(1)];
  const cacheModule = streamModule('cache', () => {
    const lh = length(hitPath), lm = length(missPath);
    return [
      { id: 'hit', points: hitPath, count: 1, speed: lh / HIT.seconds, gap: lh * (HIT.period / HIT.seconds - 1), size: 0.4, colour: 0x66ff99, trail: 3, isVisible: () => true },
      { id: 'miss', points: missPath, count: 1, speed: lm / MISS.seconds, gap: lm * (MISS.period / MISS.seconds - 1), size: 0.4, colour: 0xff6655, trail: 3, isVisible: () => true },
    ];
  }, (t) => {
    const { hit, miss } = cacheProgress(t);
    glow('l1-cache', hit > 0 && hit < 1);
    glow('ram', miss >= 0.5 && miss < 1);
  });

  // ---- multicore ----
  const multicoreModule = {
    id: 'multicore', clock: 0,
    start() { this.clock = 0; },
    stop() { unglowAll(); },
    update(dt, _t, tempo) {
      this.clock += dt * tempo;
      for (let i = 0; i < 4; i++) glow(`core-${i}`, 0.5 + 0.5 * Math.sin(2 * Math.PI * (this.clock + i * 0.25)));
    },
  };

  return { modules: [fetchModule, clockModule, cacheModule, multicoreModule], prerequisites };
}
