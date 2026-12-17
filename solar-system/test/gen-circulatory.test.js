import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { createHumanBodyTopic } from '../src/topics/human-body/index.js';

const data = JSON.parse(readFileSync(new URL('../src/data/human-body.json', import.meta.url), 'utf8'));
const circ = data.bodies.filter((b) => b.systems[0] === 'circulatory');
const world = new THREE.Group(), scene = new THREE.Scene();
const topic = createHumanBodyTopic({ THREE, world, scene, tex: () => null, ui: null }, data);
topic.isolate('circulatory');
world.updateMatrixWorld(true);
const anchorOf = (id) => topic.bodies.find((b) => b.def.id === id).mesh;
const BODY = new THREE.Box3(new THREE.Vector3(-12, -1, -6), new THREE.Vector3(12, 22, 6));
const vessels = circ.filter((b) => b.type === 'Vessel');

test('at least 24 circulatory items', () => assert.ok(circ.length >= 24, String(circ.length)));
test('builds every circulatory item inside the body box', () => {
  for (const it of circ) {
    const box = new THREE.Box3().setFromObject(anchorOf(it.id));
    assert.ok(!box.isEmpty() && BODY.containsBox(box), `${it.id} ${JSON.stringify(box)}`);
  }
});
test('every vessel references an existing path with 3+ points and a positive radius', () => {
  assert.ok(vessels.length >= 22);
  for (const v of vessels) {
    const p = data.paths.find((x) => x.id === v.gen.path);
    assert.ok(p, `${v.id}: no path`);
    assert.ok(p.points.length >= 3 && p.radius > 0, v.id);
  }
});
test('veins are tinted blue and arteries use the system colour', () => {
  for (const v of vessels) {
    const isVein = /vein|vena cava/i.test(v.name);
    assert.equal(!!v.gen.tint, isVein, v.id);
  }
});
test('the heart is inside the chest region (x -3..3, y 11..15)', () => {
  const box = new THREE.Box3().setFromObject(anchorOf('heart'));
  assert.ok(box.min.x >= -3 && box.max.x <= 3 && box.min.y >= 11 && box.max.y <= 15, JSON.stringify(box));
});
test('the aorta path starts at the heart and runs down past the waist', () => {
  const heart = anchorOf('heart').position;
  const aorta = data.paths.find((p) => p.id === data.bodies.find((b) => b.id === 'aorta').gen.path);
  assert.ok(new THREE.Vector3(...aorta.points[0]).distanceTo(heart) < 1.5);
  assert.ok(aorta.points.at(-1)[1] < 10.5);
});
test('vessels that serve two systems list both', () => {
  const sys = (id) => data.bodies.find((b) => b.id === id).systems;
  assert.deepEqual(sys('renal-arteries'), ['circulatory', 'urinary']);
  assert.deepEqual(sys('hepatic-portal-vein'), ['circulatory', 'digestive']);
});
test('paired vessels are true reflections', () => {
  for (const v of circ.filter((b) => b.gen.mirror)) {
    const box = new THREE.Box3().setFromObject(anchorOf(v.id));
    assert.ok(Math.abs(box.min.x + box.max.x) < 1e-3, v.id);
  }
});
