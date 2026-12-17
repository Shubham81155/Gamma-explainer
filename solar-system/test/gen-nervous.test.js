import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { createHumanBodyTopic } from '../src/topics/human-body/index.js';

const data = JSON.parse(readFileSync(new URL('../src/data/human-body.json', import.meta.url), 'utf8'));
const nerv = data.bodies.filter((b) => b.systems[0] === 'nervous');
const world = new THREE.Group(), scene = new THREE.Scene();
const topic = createHumanBodyTopic({ THREE, world, scene, tex: () => null, ui: null }, data);
topic.isolate('nervous');
world.updateMatrixWorld(true);
const boxOf = (id) => new THREE.Box3().setFromObject(topic.bodies.find((b) => b.def.id === id).mesh);
const BODY = new THREE.Box3(new THREE.Vector3(-12, -1, -6), new THREE.Vector3(12, 22, 6));

test('at least 18 nervous items', () => assert.ok(nerv.length >= 18, String(nerv.length)));
test('builds every nervous item inside the body box', () => {
  for (const it of nerv) { const b = boxOf(it.id); assert.ok(!b.isEmpty() && BODY.containsBox(b), `${it.id} ${JSON.stringify(b)}`); }
});
test('every nerve references an existing path', () => {
  const nerves = nerv.filter((b) => b.type === 'Nerve');
  assert.ok(nerves.length >= 14);
  for (const n of nerves) assert.ok(data.paths.some((p) => p.id === n.gen.path), n.id);
});
test('the brain parts are inside the head (y 16.5 to 20)', () => {
  for (const id of ['cerebrum', 'cerebellum', 'brainstem']) {
    const b = boxOf(id);
    assert.ok(b.min.y >= 16.5 && b.max.y <= 20, `${id} ${b.min.y}..${b.max.y}`);
  }
});
test('the brain sits inside the skull data: cerebrum top below the cranium top, cerebellum behind the face', () => {
  const sk = data.bodies.find((b) => b.id === 'skull').gen;      // the skeleton layer is not built here, so compare with the data
  assert.ok(boxOf('cerebrum').max.y <= 20 && sk.pos[1] > 18);
  assert.ok(boxOf('cerebellum').max.z < boxOf('cerebrum').max.z);
});
test('the spinal cord runs from the brainstem down to the lower back (at least 7 units of y)', () => {
  const cord = data.paths.find((p) => p.id === data.bodies.find((b) => b.id === 'spinal-cord').gen.path);
  const ys = cord.points.map((p) => p[1]);
  assert.ok(Math.max(...ys) - Math.min(...ys) >= 7);
  assert.ok(Math.max(...ys) <= boxOf('brainstem').max.y + 0.6);
});
test('paired nerves are true reflections', () => {
  for (const n of nerv.filter((b) => b.gen.mirror)) {
    const b = boxOf(n.id);
    assert.ok(Math.abs(b.min.x + b.max.x) < 1e-3, n.id);
  }
});
