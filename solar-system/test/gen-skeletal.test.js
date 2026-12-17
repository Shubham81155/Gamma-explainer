import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { createHumanBodyTopic } from '../src/topics/human-body/index.js';

const data = JSON.parse(readFileSync(new URL('../src/data/human-body.json', import.meta.url), 'utf8'));
const skeletal = data.bodies.filter((b) => b.systems[0] === 'skeletal');
const world = new THREE.Group(), scene = new THREE.Scene();
const topic = createHumanBodyTopic({ THREE, world, scene, tex: () => null, ui: null }, data);
topic.isolate('skeletal');                    // builds every skeletal item
world.updateMatrixWorld(true);
const anchorOf = (id) => topic.bodies.find((b) => b.def.id === id).mesh;
const BODY = new THREE.Box3(new THREE.Vector3(-12, -1, -6), new THREE.Vector3(12, 22, 6));
const meshesIn = (o) => { let n = 0; o.traverse((c) => { if (c.isMesh) n++; }); return n; };
const dist = (a, b) => Math.hypot(...a.map((v, i) => v - b[i]));

test('the skeletal items total at least 40', () => assert.ok(skeletal.length >= 40, String(skeletal.length)));
test('builds every skeletal item to at least one mesh', () => {
  for (const it of skeletal) assert.ok(meshesIn(anchorOf(it.id)) >= 1, it.id);
});
test("every item's bounding box is finite and inside the body box", () => {
  for (const it of skeletal) {
    const box = new THREE.Box3().setFromObject(anchorOf(it.id));
    assert.ok(!box.isEmpty() && Number.isFinite(box.min.x + box.max.x + box.min.y + box.max.y + box.min.z + box.max.z), it.id);
    assert.ok(BODY.containsBox(box), `${it.id} sticks out: ${JSON.stringify(box)}`);
  }
});
test('mirrored parts are true reflections: symmetric about x = 0 and with a flipped winding', () => {
  const mirrored = skeletal.filter((b) => b.gen.mirror);
  assert.ok(mirrored.length >= 15);
  for (const it of mirrored) {
    const box = new THREE.Box3().setFromObject(anchorOf(it.id));
    assert.ok(Math.abs(box.min.x + box.max.x) < 1e-3, `${it.id} is not symmetric: ${box.min.x} .. ${box.max.x}`);
  }
  let flipped = 0;
  anchorOf('femur').traverse((c) => { if (c.isMesh && c.matrixWorld.determinant() < 0) flipped++; });
  assert.equal(flipped, 1);
});
test('ribs and vertebrae are instanced (at most 4 meshes for the ribs item)', () => {
  assert.ok(meshesIn(anchorOf('ribs')) <= 4);
  assert.ok(meshesIn(anchorOf('thoracic-vertebrae')) <= 2);
  assert.ok(meshesIn(anchorOf('intervertebral-discs')) <= 2);
});
test('every joint references two skeletal bones, sits on its marker and has an axis', () => {
  assert.ok(data.joints.length >= 9);
  const byId = Object.fromEntries(data.bodies.map((b) => [b.id, b]));
  for (const j of data.joints) {
    assert.equal(byId[j.id].type, 'Joint', j.id);
    assert.equal(j.bones.length, 2);
    for (const b of j.bones) assert.equal(byId[b].systems[0], 'skeletal', `${j.id}: ${b}`);
    assert.ok(dist(byId[j.id].gen.pos, j.pivot) < 1e-6, `${j.id}: marker is not at the pivot`);
    assert.ok(Math.hypot(...j.axis) > 0 && j.rangeDeg[0] < j.rangeDeg[1]);
  }
});
test('femur length is about the right proportion (4.5 to 5.8 units, 40 to 50 cm)', () => {
  const f = data.bodies.find((b) => b.id === 'femur');
  const len = dist(f.gen.from, f.gen.to);
  assert.ok(len >= 4.5 && len <= 5.8, String(len));
});
test('the skeleton fits inside the skin silhouette height (skull top below the head top)', () => {
  const skull = new THREE.Box3().setFromObject(anchorOf('skull'));
  assert.ok(skull.max.y < 20 && skull.min.y > 17);
});
