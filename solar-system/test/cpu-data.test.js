import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { validateCpu, REQUIRED_IDS } from '../src/topics/cpu/validate.js';

const load = () => JSON.parse(readFileSync(new URL('../src/data/cpu.json', import.meta.url), 'utf8'));

test('the shipped CPU lesson data is valid', () => {
  assert.deepEqual(validateCpu(load()), []);
});
test('there are 22 to 30 parts and five layers', () => {
  const d = load();
  assert.ok(d.bodies.length >= 22 && d.bodies.length <= 30, `parts: ${d.bodies.length}`);
  assert.deepEqual(d.systems.map((s) => s.id), ['package', 'cores', 'cache', 'memory', 'power-clock']);
});
test('every required part is present', () => {
  const ids = new Set(load().bodies.map((b) => b.id));
  for (const id of REQUIRED_IDS) assert.ok(ids.has(id), `missing ${id}`);
});
test('each layer has at least two parts', () => {
  const d = load();
  for (const s of d.systems) assert.ok(d.bodies.filter((b) => b.systems.includes(s.id)).length >= 2, s.id);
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
