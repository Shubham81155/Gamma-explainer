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
  assert.ok(d.bodies.length >= 45 && d.bodies.length <= 80, `parts: ${d.bodies.length}`);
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
