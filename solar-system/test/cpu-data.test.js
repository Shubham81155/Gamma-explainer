import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { validateCpu, REQUIRED_IDS, partBounds } from '../src/topics/cpu/validate.js';

const load = () => JSON.parse(readFileSync(new URL('../src/data/cpu.json', import.meta.url), 'utf8'));

test('the shipped CPU lesson data is valid', () => {
  assert.deepEqual(validateCpu(load()), []);
});
test('there are eight layers in panel order and enough parts', () => {
  const d = load();
  assert.ok(d.bodies.length >= 60 && d.bodies.length <= 75, `parts: ${d.bodies.length}`);
  assert.deepEqual(d.systems.map((s) => s.id), ['package', 'cores', 'core-internals', 'cache', 'memory', 'io', 'power-clock', 'cooling']);
});
test('every part sits inside the board', () => {
  const d = load();
  for (const b of d.bodies) {
    const { min, max } = partBounds(b.gen, d.paths);
    assert.ok(min[0] >= -30.05 && max[0] <= 30.05 && min[2] >= -20.05 && max[2] <= 20.05 && min[1] >= -1 && max[1] <= 14, `${b.id} sticks out: ${min} ${max}`);
  }
});
test('partBounds measures each shape', () => {
  assert.deepEqual(partBounds({ shape: 'box', pos: [1, 2, 3], size: [2, 2, 2] }), { min: [0, 1, 2], max: [2, 3, 4] });
  assert.deepEqual(partBounds({ shape: 'cyl', pos: [0, 0, 0], radius: 1, height: 6, axis: 'x' }), { min: [-3, -1, -1], max: [3, 1, 1] });
  const c = partBounds({ shape: 'composite', pos: [10, 0, 0], items: [{ shape: 'box', pos: [0, 0, 0], size: [2, 2, 2] }, { shape: 'box', pos: [4, 0, 0], size: [2, 2, 2] }] });
  assert.deepEqual(c, { min: [9, -1, -1], max: [15, 1, 1] });
});
test('every required part is present', () => {
  const ids = new Set(load().bodies.map((b) => b.id));
  for (const id of REQUIRED_IDS) assert.ok(ids.has(id), `missing ${id}`);
});
test('each layer has parts (the cooler arrives with its own task)', () => {
  const d = load();
  for (const s of d.systems) assert.ok(d.bodies.filter((b) => b.systems.includes(s.id)).length >= (s.id === 'cooling' ? 1 : 2), s.id);
});
test('the lesson notes say the model is schematic', () => {
  assert.match(load().notes, /schematic/i);
});

const bad = (fn) => { const d = load(); fn(d); return validateCpu(d); };
test('validator reports a duplicate id', () => {
  assert.ok(bad((d) => { d.bodies[1].id = d.bodies[0].id; }).some((p) => /duplicate/i.test(p)));
});
test('validator reports an unknown system', () => {
  assert.ok(bad((d) => { d.bodies[0].systems = ['nope']; }).some((p) => /system/i.test(p)));
});
test('validator reports a missing gen field', () => {
  assert.ok(bad((d) => { const b = d.bodies.find((x) => x.gen.shape === 'box'); delete b.gen.size; }).some((p) => /size/i.test(p)));
});
test('validator reports an unknown path', () => {
  assert.ok(bad((d) => { const b = d.bodies.find((x) => x.gen.shape === 'trace'); b.gen.path = 'ghost'; }).some((p) => /path/i.test(p)));
});
test('validator reports a brand word in a fact', () => {
  assert.ok(bad((d) => { d.bodies[0].facts[0] = 'Made by Intel.'; }).some((p) => /brand/i.test(p)));
});
test('validator reports too few facts', () => {
  assert.ok(bad((d) => { d.bodies[0].facts = ['one']; }).some((p) => /facts/i.test(p)));
});

const NEW_IDS = ['fetch-unit', 'branch-predictor', 'instruction-decoder', 'uop-cache', 'rename', 'scheduler', 'reorder-buffer', 'alu', 'fpu', 'vector-unit', 'agu',
  'load-store', 'registers', 'control-unit', 'program-counter', 'l1i-cache', 'l1-cache', 'l2-cache', 'tlb',
  'ring-interconnect', 'memory-phy', 'pcie-controller', 'system-agent', 'thermal-sensors', 'integrated-graphics', 'power-management', 'pll'];
test('every die, core-internal and shared part is present', () => {
  const ids = new Set(load().bodies.map((b) => b.id));
  for (const id of NEW_IDS) assert.ok(ids.has(id), `missing ${id}`);
});
test('core 0 has the internals; cores 1 to 3 are marked as decorated copies', () => {
  const d = load();
  const by = Object.fromEntries(d.bodies.map((b) => [b.id, b]));
  for (const id of ['fetch-unit', 'alu', 'fpu', 'tlb', 'registers']) assert.ok(by[id].systems.includes('core-internals'), id);
  for (const id of ['core-1', 'core-2', 'core-3']) assert.equal(by[id].decor, 'core-internals', id);
  assert.equal(by['core-0'].decor, undefined);
});
test('parts under the lid sit below the lid and every die part is flagged', () => {
  const d = load();
  const lid = d.bodies.find((b) => b.id === 'lid');
  const lidBottom = lid.gen.pos[1] - lid.gen.size[1] / 2;
  for (const b of d.bodies.filter((x) => x.under === 'lid')) assert.ok(partBounds(b.gen, d.paths).max[1] <= lidBottom + 1e-6, `${b.id} pokes through the lid`);
  for (const id of ['die', 'core-0', 'alu', 'l3-cache', 'memory-controller', 'pll', 'integrated-graphics']) assert.equal(d.bodies.find((b) => b.id === id).under, 'lid', id);
});
const items = (b, paths) => (b.gen.shape === 'composite'
  ? b.gen.items.map((it) => partBounds({ ...it, pos: it.pos.map((v, i) => v + b.gen.pos[i]) }, paths))
  : [partBounds(b.gen, paths)]);
const inside = (a, b) => a.min.every((v, i) => v >= b.min[i] - 1e-6) && a.max.every((v, i) => v <= b.max[i] + 1e-6);
const overlap = (a, b, eps = 0.02) => a.min.every((v, i) => v < b.max[i] - eps && b.min[i] < a.max[i] - eps);
const ALLOWED = [['ram', 'ram-slot-1'], ['ram-2', 'ram-slot-3']];
test('no two solid parts overlap (a part nested inside another by design is allowed)', () => {
  const d = load();
  const solid = d.bodies.filter((b) => b.gen.shape !== 'trace' && b.gen.pickable !== false);
  for (let i = 0; i < solid.length; i++) for (let j = i + 1; j < solid.length; j++) {
    const a = solid[i], b = solid[j];
    if (ALLOWED.some(([x, y]) => (a.id === x && b.id === y) || (a.id === y && b.id === x))) continue;
    for (const ba of items(a, d.paths)) for (const bb of items(b, d.paths)) {
      if (overlap(ba, bb) && !inside(ba, bb) && !inside(bb, ba)) assert.fail(`${a.id} overlaps ${b.id}: ${ba.min}/${ba.max} vs ${bb.min}/${bb.max}`);
    }
  }
});
test('the buses start inside the die footprint and end on the board', () => {
  const d = load();
  for (const p of d.paths.filter((x) => ['memory-bus', 'pcie-bus', 'chipset-link', 'm2-bus'].includes(x.id))) {
    const [x, , z] = p.points[0];
    assert.ok(Math.abs(x) <= 9.01 && Math.abs(z) <= 6.01, `${p.id} starts outside the die at ${x},${z}`);
  }
});
