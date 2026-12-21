import { ROLES } from './shapes.js';

// Checks the CPU lesson data (src/data/cpu.json). Returns a list of problems; empty means valid.
export const REQUIRED_IDS = [
  // board and package
  'motherboard', 'socket', 'retention-lever', 'substrate', 'thermal-paste', 'lid', 'pins', 'die',
  'decoupling-caps', 'vrm-mosfets', 'vrm-chokes', 'vrm-caps', 'vrm-heatsink', 'cpu-power-8pin', 'atx-24pin', 'battery', 'clock', 'clock-tree', 'power-delivery',
  'ram-slot-1', 'ram-slot-2', 'ram-slot-3', 'ram-slot-4', 'ram', 'ram-2', 'memory-bus',
  'pcie-x16', 'pcie-x1', 'pcie-bus', 'm2-slot', 'm2-bus', 'sata-ports', 'chipset', 'chipset-link', 'chipset-heatsink', 'bios-chip', 'rear-io', 'front-panel-header', 'fan-header',
  // die
  'core-0', 'core-1', 'core-2', 'core-3', 'fetch-unit', 'branch-predictor', 'instruction-decoder', 'uop-cache', 'rename', 'scheduler', 'reorder-buffer',
  'alu', 'fpu', 'vector-unit', 'agu', 'load-store', 'registers', 'control-unit', 'program-counter', 'l1i-cache', 'l1-cache', 'l2-cache', 'tlb',
  'ring-interconnect', 'l3-cache', 'memory-controller', 'memory-phy', 'pcie-controller', 'system-agent', 'thermal-sensors', 'integrated-graphics', 'power-management', 'pll',
];
export const SHAPES = {
  box: ['pos', 'size'],
  slab: ['pos', 'size'],
  grid: ['pos', 'size', 'count'],
  stick: ['pos', 'size', 'chips'],
  trace: ['path', 'width'],
  cyl: ['pos', 'radius', 'height'],
  composite: ['pos', 'items'],
};
const ITEM_SHAPES = ['box', 'cyl', 'grid'];
const BRANDS = /\b(intel|amd|ryzen|core i\d?|apple|snapdragon|nvidia)\b/i;

export function validateCpu(data) {
  const problems = [];
  const systems = new Set((data.systems ?? []).map((s) => s.id));
  const paths = new Set((data.paths ?? []).map((p) => p.id));
  const seen = new Set();
  for (const b of data.bodies ?? []) {
    if (seen.has(b.id)) problems.push(`duplicate id: ${b.id}`);
    seen.add(b.id);
    if (!Array.isArray(b.systems) || !b.systems.length) problems.push(`${b.id}: no systems`);
    for (const s of b.systems ?? []) if (!systems.has(s)) problems.push(`${b.id}: unknown system ${s}`);
    const need = SHAPES[b.gen?.shape];
    if (!need) problems.push(`${b.id}: unknown shape ${b.gen?.shape}`);
    else for (const f of need) if (b.gen[f] === undefined) problems.push(`${b.id}: gen.${f} missing`);
    if (b.gen?.role && !ROLES[b.gen.role]) problems.push(`${b.id}: unknown role ${b.gen.role}`);
    if (b.gen?.shape === 'composite') {
      for (const [n, it] of (b.gen.items ?? []).entries()) {
        if (it.shape === 'composite') { problems.push(`${b.id}: nested composite in item ${n}`); continue; }
        if (!ITEM_SHAPES.includes(it.shape)) { problems.push(`${b.id}: item ${n} unknown shape ${it.shape}`); continue; }
        for (const f of SHAPES[it.shape]) if (it[f] === undefined) problems.push(`${b.id}: item ${n} ${f} missing`);
        if (it.role && !ROLES[it.role]) problems.push(`${b.id}: item ${n} unknown role ${it.role}`);
      }
    }
    if (b.gen?.shape === 'trace' && !paths.has(b.gen.path)) problems.push(`${b.id}: unknown path ${b.gen.path}`);
    if (!Array.isArray(b.facts) || b.facts.length < 2 || b.facts.length > 4) problems.push(`${b.id}: needs 2 to 4 facts`);
    const text = [b.name, b.summary, ...(b.facts ?? []), ...(b.aliases ?? [])].join(' ');
    if (BRANDS.test(text)) problems.push(`${b.id}: brand word in text`);
  }
  for (const id of REQUIRED_IDS) if (!seen.has(id)) problems.push(`missing required part: ${id}`);
  return problems;
}

// Axis-aligned bounds {min, max} of a part's shape in board space (composites include their items). Used by tests and layout checks.
export function partBounds(g, paths = []) {
  const box = (pos, ext) => ({ min: pos.map((v, i) => v - ext[i] / 2), max: pos.map((v, i) => v + ext[i] / 2) });
  const union = (a, b) => ({ min: a.min.map((v, i) => Math.min(v, b.min[i])), max: a.max.map((v, i) => Math.max(v, b.max[i])) });
  if (g.shape === 'box' || g.shape === 'slab' || g.shape === 'grid') return box(g.pos, g.size);
  if (g.shape === 'stick') return box(g.pos, [g.size[0] * 2.4, g.size[1], g.size[2]]);
  if (g.shape === 'cyl') {
    const d = g.radius * 2, ext = g.axis === 'x' ? [g.height, d, d] : g.axis === 'z' ? [d, d, g.height] : [d, g.height, d];
    return box(g.pos, ext);
  }
  if (g.shape === 'trace') {
    const pts = paths.find((p) => p.id === g.path)?.points ?? [[0, 0, 0]];
    return { min: [0, 1, 2].map((i) => Math.min(...pts.map((p) => p[i]))), max: [0, 1, 2].map((i) => Math.max(...pts.map((p) => p[i]))) };
  }
  if (g.shape === 'composite') {
    return g.items.map((it) => { const b = partBounds({ ...it, pos: it.pos.map((v, i) => v + g.pos[i]) }, paths); return b; }).reduce(union);
  }
  throw new Error(`no bounds for shape ${g.shape}`);
}
