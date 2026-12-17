import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { createHumanBodyTopic } from '../src/topics/human-body/index.js';

const data = JSON.parse(readFileSync(new URL('../src/data/human-body.json', import.meta.url), 'utf8'));
const muscular = data.bodies.filter((b) => b.systems[0] === 'muscular');
const world = new THREE.Group(), scene = new THREE.Scene();
const topic = createHumanBodyTopic({ THREE, world, scene, tex: () => null, ui: null }, data);
topic.isolate('muscular');
world.updateMatrixWorld(true);
const anchorOf = (id) => topic.bodies.find((b) => b.def.id === id).mesh;
const BODY = new THREE.Box3(new THREE.Vector3(-12, -1, -6), new THREE.Vector3(12, 22, 6));

test('at least 28 muscular items, all of type Muscle', () => {
  assert.ok(muscular.length >= 28, String(muscular.length));
  for (const m of muscular) assert.equal(m.type, 'Muscle', m.id);
});
test('builds every muscular item to at least one mesh inside the body box', () => {
  for (const m of muscular) {
    let n = 0; anchorOf(m.id).traverse((c) => { if (c.isMesh) n++; });
    assert.ok(n >= 1, m.id);
    const box = new THREE.Box3().setFromObject(anchorOf(m.id));
    assert.ok(!box.isEmpty() && BODY.containsBox(box), `${m.id} ${JSON.stringify(box)}`);
  }
});
test('paired muscles are true reflections', () => {
  const pairs = muscular.filter((m) => m.gen.mirror);
  assert.ok(pairs.length >= 20);
  for (const m of pairs) {
    const box = new THREE.Box3().setFromObject(anchorOf(m.id));
    assert.ok(Math.abs(box.min.x + box.max.x) < 1e-3, m.id);
  }
});
test('the diaphragm belongs to both the muscular and respiratory systems', () => {
  assert.deepEqual(data.bodies.find((b) => b.id === 'diaphragm').systems, ['muscular', 'respiratory']);
});
test('no two muscles have an identical position and size', () => {
  const seen = new Map();
  for (const m of muscular) {
    const key = JSON.stringify([m.gen.pos, m.gen.from, m.gen.to, m.gen.size, m.gen.r]);
    assert.ok(!seen.has(key), `${m.id} duplicates ${seen.get(key)}`);
    seen.set(key, m.id);
  }
});
test('muscles sit outside the bone they cover: the quadriceps is wider than the femur', () => {
  const q = new THREE.Box3().setFromObject(anchorOf('quadriceps')), f = new THREE.Box3().setFromObject(anchorOf('femur'));
  assert.ok(q.max.z > f.max.z);
});
