// The CPU's on-demand animations. Nothing here runs until the user asks; each module is { id, start, stop, update(dt, t, tempo) }
// for the shared animator. Pulses are particles travelling along waypoint paths; the part a pulse is "at" glows and a caption names the step.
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

// The parts each stage passes through, in order (a stage lights them one after another as the pulse travels).
const FETCH_CHAIN = ['ram', 'memory-phy', 'memory-controller', 'ring-interconnect', 'l3-cache', 'l2-cache', 'l1i-cache', 'fetch-unit'];
const STAGE_CHAIN = {
  fetch: FETCH_CHAIN,
  decode: ['branch-predictor', 'instruction-decoder'],
  execute: ['scheduler', 'alu', 'reorder-buffer'],
  'write-back': ['alu', 'registers'],
};
const CLOCK_PARTS = ['clock', 'pll', 'core-0', 'core-1', 'core-2', 'core-3'];
const CACHE_PARTS = ['l1-cache', 'ram'];
const CORES = ['core-0', 'core-1', 'core-2', 'core-3'];
export const ANIMATION_PARTS = [...new Set([...FETCH_CHAIN, ...Object.values(STAGE_CHAIN).flat(), 'instruction-decoder', ...CLOCK_PARTS, ...CACHE_PARTS, 'l2-cache', 'l3-cache', 'memory-controller', ...CORES])];

export const stageAt = (t) => STAGES[Math.floor((((t % 4) + 4) % 4) / STAGE_SECONDS)];
export const tickAt = (t) => ((((t % TICK_SECONDS) + TICK_SECONDS) % TICK_SECONDS) / TICK_SECONDS) < 0.2;
export const cacheProgress = (t) => ({
  hit: Math.min(1, (t % HIT.period) / HIT.seconds),
  miss: Math.min(1, (t % MISS.period) / MISS.seconds),
});

export function createCpuAnimations({ THREE, root, anchors, setLayer, materialOf, pathPoints, openLid, nameOf = (id) => id, caption = () => {}, boost = () => ({ part: 1, pulse: 1 }) }) {
  const at = (id, lift = 0.25) => { const p = anchors.get(id).position; return [p.x, p.y + lift, p.z]; };
  const length = (points) => new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p))).getLength();

  // ---- glow: raises a part's emissive light and puts it back afterwards ----
  const saved = new Map();              // part id -> { colour, intensity }
  function glow(id, on) {
    const m = materialOf(id);
    if (!m) return;
    if (!saved.has(id)) saved.set(id, { colour: m.emissive.getHex(), intensity: m.emissiveIntensity });
    const s = saved.get(id);
    if (on) { m.emissive.setHex(GLOW_COLOUR); m.emissiveIntensity = s.intensity + (typeof on === 'number' ? on : 1) * GLOW * boost().part; }
    else { m.emissive.setHex(s.colour); m.emissiveIntensity = s.intensity; }
  }
  const unglowAll = () => { for (const id of saved.keys()) glow(id, false); saved.clear(); };
  let lastCaption = null;
  // Each animation has its own caption slot; the one that started most recently is shown, so two together do not fight over the text.
  const texts = new Map(), order = [];
  const sayFor = (id) => (text) => {
    if (text == null) { texts.delete(id); const i = order.indexOf(id); if (i >= 0) order.splice(i, 1); }
    else { texts.set(id, text); if (!order.includes(id)) order.push(id); }
    const top = order.length ? texts.get(order[order.length - 1]) : null;
    if (top !== lastCaption) { lastCaption = top; caption(top); }
  };

  const needs = (...layers) => () => { layers.forEach((l) => setLayer(l, true)); openLid(); };
  const prerequisites = {
    'fetch-execute': needs('package', 'cores', 'core-internals', 'cache', 'memory'),
    clock: needs('package', 'cores', 'power-clock'),
    cache: needs('package', 'cores', 'core-internals', 'cache', 'memory'),
    multicore: needs('package', 'cores'),
  };

  // A module that owns one set of streams, created on start and removed on stop.
  function streamModule(id, specsFor, onFrame, onStop = () => {}) {
    let streams = null, clock = 0;
    const say = sayFor(id);
    return {
      id,
      start() { clock = 0; streams = createStreams(THREE, root, specsFor(() => clock), { name: id, brightness: boost().pulse }); },
      stop() { streams?.dispose(); streams = null; unglowAll(); say(null); onStop(); },
      update(dt, _t, tempo) { clock += dt * tempo; onFrame(clock, say); streams?.update(clock); },
    };
  }

  // ---- fetch-decode-execute ----
  const bus = pathPoints('memory-bus');
  const segments = {
    fetch: [at('ram', 0.5), ...[...bus].reverse().slice(0, -1).map(([x, y, z]) => [x, y + 0.2, z]), at('memory-phy'), at('memory-controller'), at('ring-interconnect'), at('l3-cache'), at('l2-cache'), at('l1i-cache'), at('fetch-unit')],
    decode: [at('fetch-unit'), at('branch-predictor'), at('instruction-decoder')],
    execute: [at('instruction-decoder'), at('scheduler'), at('alu')],
    'write-back': [at('alu'), at('registers')],
  };
  let currentStage = 'fetch';
  const CAPTION = { decode: 'Decode: the decoder works out what to do', execute: 'Execute: the ALU does the work', 'write-back': 'Write back: the result goes into a register' };
  const fetchModule = streamModule('fetch-execute', () => STAGES.map((stage, i) => {
    const L = length(segments[stage]);
    return {
      id: stage, points: segments[stage], count: 1, speed: L / STAGE_SECONDS, gap: 3 * L, offset: -i / 4,
      size: 0.35, colour: 0xffe27a, trail: 4, isVisible: () => currentStage === stage,
    };
  }), (t, say) => {
    currentStage = stageAt(t);
    const chain = STAGE_CHAIN[currentStage];
    const p = (t % STAGE_SECONDS) / STAGE_SECONDS;
    const lit = chain[Math.min(chain.length - 1, Math.floor(p * chain.length))];
    for (const id of new Set(Object.values(STAGE_CHAIN).flat())) glow(id, id === lit);
    say(currentStage === 'fetch' ? `Fetch: ${nameOf(lit)}` : CAPTION[currentStage]);
  }, () => { currentStage = 'fetch'; });

  // ---- clock tick ----
  const clockModule = {
    id: 'clock', clock: 0, say: sayFor('clock'),
    start() { this.clock = 0; },
    stop() { unglowAll(); this.say(null); },
    update(dt, _t, tempo) {
      this.clock += dt * tempo;
      const on = tickAt(this.clock);
      for (const id of CLOCK_PARTS) glow(id, on);
      this.say(on ? 'Tick: every part takes one step' : 'Waiting for the next tick');
    },
  };

  // ---- cache hit vs miss ----
  const hitPath = [at('core-0'), at('l1-cache'), at('core-0')];
  const out = [at('core-0'), at('l1-cache'), at('l2-cache'), at('l3-cache'), at('memory-controller'), ...bus.map(([x, y, z]) => [x, y + 0.2, z]), at('ram', 0.5)];
  const missPath = [...out, ...[...out].reverse().slice(1)];
  const cacheModule = streamModule('cache', () => {
    const lh = length(hitPath), lm = length(missPath);
    return [
      { id: 'hit', points: hitPath, count: 1, speed: lh / HIT.seconds, gap: lh * (HIT.period / HIT.seconds - 1), size: 0.4, colour: 0x66ff99, trail: 4, isVisible: () => true },
      { id: 'miss', points: missPath, count: 1, speed: lm / MISS.seconds, gap: lm * (MISS.period / MISS.seconds - 1), size: 0.4, colour: 0xff6655, trail: 4, isVisible: () => true },
    ];
  }, (t, say) => {
    const { hit, miss } = cacheProgress(t);
    glow('l1-cache', hit > 0 && hit < 1);
    glow('ram', miss >= 0.5 && miss < 1);
    say('Green: a cache hit is quick. Red: a miss goes all the way to RAM and back.');
  });

  // ---- multicore ----
  const multicoreModule = {
    id: 'multicore', clock: 0, say: sayFor('multicore'),
    start() { this.clock = 0; },
    stop() { unglowAll(); this.say(null); },
    update(dt, _t, tempo) {
      this.clock += dt * tempo;
      for (let i = 0; i < 4; i++) glow(CORES[i], 0.5 + 0.5 * Math.sin(2 * Math.PI * (this.clock + i * 0.25)));
      this.say('Four cores work at once, each on its own job');
    },
  };

  return { modules: [fetchModule, clockModule, cacheModule, multicoreModule], prerequisites };
}
