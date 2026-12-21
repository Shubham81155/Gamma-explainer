import { ROLES } from './shapes.js';

// Checks the CPU lesson data (src/data/cpu.json). Returns a list of problems; empty means valid.
export const REQUIRED_IDS = [
  'motherboard', 'socket', 'substrate', 'lid', 'pins', 'die',
  'core-0', 'core-1', 'core-2', 'core-3',
  'control-unit', 'alu', 'registers', 'instruction-decoder', 'program-counter',
  'l1-cache', 'l2-cache', 'l3-cache', 'memory-controller', 'memory-bus', 'ram',
  'clock', 'vrm', 'power-delivery',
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
