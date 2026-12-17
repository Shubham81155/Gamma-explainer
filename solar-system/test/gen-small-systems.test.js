import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { createHumanBodyTopic } from '../src/topics/human-body/index.js';
import { createLayerManager } from '../src/topics/human-body/layers.js';
import { GENERATORS } from '../src/topics/human-body/gen/index.js';
import { validateHumanBody } from '../src/topics/human-body/validate.js';

const data = JSON.parse(readFileSync(new URL('../src/data/human-body.json', import.meta.url), 'utf8'));
const solar = JSON.parse(readFileSync(new URL('../src/data/solar-system.json', import.meta.url), 'utf8'));
const members = (s) => data.bodies.filter((b) => b.systems.includes(s));
const home = (s) => data.bodies.filter((b) => b.systems[0] === s);
const BODY = new THREE.Box3(new THREE.Vector3(-12, -1, -6), new THREE.Vector3(12, 22, 6));

function open() {
  const world = new THREE.Group(), scene = new THREE.Scene();
  const topic = createHumanBodyTopic({ THREE, world, scene, tex: () => null, ui: null }, data);
  return { world, scene, topic, boxOf: (id) => new THREE.Box3().setFromObject(topic.bodies.find((b) => b.def.id === id).mesh) };
}

test('member counts per system meet the plan minimums', () => {
  const need = { urinary: 6, endocrine: 8, lymphatic: 9, integumentary: 3 };
  for (const [s, n] of Object.entries(need)) assert.ok(members(s).length >= n, `${s}: ${members(s).length} < ${n}`);
});
test('builds every item of these four systems inside the body box', () => {
  const { topic, world, boxOf } = open();
  for (const s of ['urinary', 'endocrine', 'lymphatic', 'integumentary']) topic.setLayer(s, true);
  world.updateMatrixWorld(true);
  for (const it of ['urinary', 'endocrine', 'lymphatic', 'integumentary'].flatMap(home)) {
    const b = boxOf(it.id);
    assert.ok(!b.isEmpty() && BODY.containsBox(b), `${it.id} ${JSON.stringify(b)}`);
  }
});
test('the skin item is not pickable, and the other parts of the integumentary system are', () => {
  assert.equal(data.bodies.find((b) => b.id === 'skin').pickable, false);
  for (const id of ['nails', 'hair']) assert.notEqual(data.bodies.find((b) => b.id === id).pickable, false);
});
test('the thymus is visible when only the endocrine layer is on (layer manager with the real data)', () => {
  const seen = new Map();
  const m = createLayerManager({ systems: data.systems, items: data.bodies, build: () => ({}), setVisible: (it, v) => seen.set(it.id, v) });
  m.isolate('endocrine');
  assert.equal(seen.get('thymus'), true);
  assert.equal(seen.get('pancreas'), true);
  assert.equal(seen.get('spleen'), undefined, 'a lymphatic-only part is not even built');
  m.isolate('lymphatic');
  assert.equal(seen.get('thymus'), true);
  assert.equal(seen.get('thyroid'), false);
});
test('item total is between 150 and 250 and the data validates against the solar system ids', () => {
  assert.ok(data.bodies.length >= 150 && data.bodies.length <= 250, String(data.bodies.length));
  assert.deepEqual(validateHumanBody(data, solar.bodies.map((b) => b.id).concat(solar.moon.id)), []);
});
test("every item's home system has a generator or uses only generic shapes", () => {
  const generic = new Set(['ellipsoid', 'bone', 'spindle', 'tube']);
  for (const it of data.bodies) {
    assert.ok(GENERATORS[it.systems[0]] || generic.has(it.gen.shape), `${it.id}: shape ${it.gen.shape} has no generator`);
  }
});
test('mesh budget: with every layer built the scene stays at or under 900 meshes', () => {
  const { topic, world } = open();
  for (const s of data.systems) topic.setLayer(s.id, true);
  let meshes = 0; world.traverse((o) => { if (o.isMesh) meshes++; });
  assert.ok(meshes <= 900, `${meshes} meshes`);
});
test('every system has at least one item that belongs to it', () => {
  for (const s of data.systems) assert.ok(members(s.id).length >= 1, s.id);
});
