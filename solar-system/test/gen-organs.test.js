import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { createHumanBodyTopic } from '../src/topics/human-body/index.js';

const data = JSON.parse(readFileSync(new URL('../src/data/human-body.json', import.meta.url), 'utf8'));
const home = (s) => data.bodies.filter((b) => b.systems[0] === s);
const resp = home('respiratory'), dig = home('digestive');
const world = new THREE.Group(), scene = new THREE.Scene();
const topic = createHumanBodyTopic({ THREE, world, scene, tex: () => null, ui: null }, data);
topic.setLayer('respiratory', true); topic.setLayer('digestive', true); topic.setLayer('circulatory', true);
world.updateMatrixWorld(true);
const boxOf = (id) => new THREE.Box3().setFromObject(topic.bodies.find((b) => b.def.id === id).mesh);
const BODY = new THREE.Box3(new THREE.Vector3(-12, -1, -6), new THREE.Vector3(12, 22, 6));
const centreX = (id) => { const b = boxOf(id); return (b.min.x + b.max.x) / 2; };

test('at least 9 respiratory and 16 digestive items', () => {
  assert.ok(resp.length >= 9, String(resp.length));
  assert.ok(dig.length >= 16, String(dig.length));
});
test('builds every respiratory and digestive item inside the body box', () => {
  for (const it of [...resp, ...dig]) { const b = boxOf(it.id); assert.ok(!b.isEmpty() && BODY.containsBox(b), `${it.id} ${JSON.stringify(b)}`); }
});
test('the lungs sit either side of the midline without overlapping each other', () => {
  const r = boxOf('right-lung'), l = boxOf('left-lung');
  assert.ok(r.max.x < l.min.x, `${r.max.x} vs ${l.min.x}`);
  assert.ok(r.min.y > 12 && l.max.y < 16.5);
});
test("the stomach is on the patient's left (x > 0) and the liver on the right (x < 0)", () => {
  assert.ok(centreX('stomach') > 0.3);
  assert.ok(centreX('liver') < -0.3);
});
test('the pancreas is in digestive and endocrine', () => {
  assert.deepEqual(data.bodies.find((b) => b.id === 'pancreas').systems, ['digestive', 'endocrine']);
});
test('the colon frames the small intestine: ascending on the right, descending on the left', () => {
  assert.ok(centreX('ascending-colon') < -0.8);
  assert.ok(centreX('descending-colon') > 0.8);
});
test('the trachea runs from the neck into the chest and meets the bronchi', () => {
  const t = boxOf('trachea'), b = boxOf('bronchi');
  assert.ok(t.max.y > 16 && t.min.y < 15.2);
  assert.ok(Math.abs(b.max.y - t.min.y) < 0.8);
});
test('the long small-intestine loops reuse a tube path and stay inside the abdomen', () => {
  for (const id of ['jejunum', 'ileum']) { const b = boxOf(id); assert.ok(b.min.y > 8.8 && b.max.y < 11.5, id); assert.ok(b.min.x > -1.6 && b.max.x < 1.6, id); }
});
test('every item has a Location and Size stat and a number for sizeCm', () => {
  for (const it of [...resp, ...dig]) assert.ok(it.stats.Location && it.stats.Size && it.sizeCm > 0, it.id);
});
