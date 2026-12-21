import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createShapes, ROLES } from '../src/topics/cpu/shapes.js';
import { validateCpu } from '../src/topics/cpu/validate.js';
import { readFileSync } from 'node:fs';

const data = { systems: [{ id: 'package', colour: '#9aa5b1' }], paths: [] };
const part = (id, gen) => ({ id, name: id, systems: ['package'], gen });
const boxOf = (o) => new THREE.Box3().setFromObject(o);

test('a cylinder part has the radius and height it was given', () => {
  const s = createShapes(THREE, data);
  const o = s.build(part('c', { shape: 'cyl', pos: [1, 2, 3], radius: 2, height: 4 }));
  const b = boxOf(o), size = b.getSize(new THREE.Vector3()), c = b.getCenter(new THREE.Vector3());
  assert.ok(Math.abs(size.x - 4) < 0.05 && Math.abs(size.y - 4) < 0.05 && Math.abs(size.z - 4) < 0.05);
  assert.deepEqual([c.x, c.y, c.z].map((v) => Math.round(v * 10) / 10), [1, 2, 3]);
  s.dispose();
});

test('a cylinder can lie along the x axis', () => {
  const s = createShapes(THREE, data);
  const size = boxOf(s.build(part('c', { shape: 'cyl', pos: [0, 0, 0], radius: 1, height: 6, axis: 'x' }))).getSize(new THREE.Vector3());
  assert.ok(Math.abs(size.x - 6) < 0.05 && Math.abs(size.y - 2) < 0.05);
  s.dispose();
});

test('a composite builds each item relative to its own position', () => {
  const s = createShapes(THREE, data);
  const o = s.build(part('k', {
    shape: 'composite', pos: [10, 0, 0],
    items: [{ shape: 'box', pos: [0, 0, 0], size: [2, 2, 2], role: 'pcb' }, { shape: 'cyl', pos: [4, 0, 0], radius: 1, height: 2, role: 'silver' }],
  }));
  let meshes = 0;
  o.traverse((m) => { if (m.isMesh) meshes++; });
  assert.equal(meshes, 2);
  const b = boxOf(o);
  assert.ok(b.min.x > 8.9 && b.max.x < 15.1, `x range ${b.min.x}..${b.max.x}`);
  assert.equal(o.children.length > 0, true);
  s.dispose();
});

test('every role has a colour, metalness and roughness', () => {
  for (const [name, r] of Object.entries(ROLES)) assert.ok(r.color !== undefined && r.metalness >= 0 && r.roughness >= 0, name);
  for (const need of ['copper', 'gold', 'black-chip', 'silver', 'plastic', 'pcb', 'ceramic', 'heatsink']) assert.ok(ROLES[need], need);
});

test('an unknown role is refused', () => {
  const s = createShapes(THREE, data);
  assert.throws(() => s.build(part('b', { shape: 'box', pos: [0, 0, 0], size: [1, 1, 1], role: 'unobtainium' })), /role/i);
  s.dispose();
});

test('the validator checks composites and cylinders', () => {
  const base = JSON.parse(readFileSync(new URL('../src/data/cpu.json', import.meta.url), 'utf8'));
  const withGen = (gen) => { const d = structuredClone(base); d.bodies[0].gen = gen; return validateCpu(d); };
  assert.ok(withGen({ shape: 'cyl', pos: [0, 0, 0], height: 1 }).some((p) => /radius/.test(p)));
  assert.ok(withGen({ shape: 'composite', pos: [0, 0, 0], items: [{ shape: 'box', pos: [0, 0, 0] }] }).some((p) => /size/.test(p)));
  assert.ok(withGen({ shape: 'composite', pos: [0, 0, 0], items: [{ shape: 'composite', pos: [0, 0, 0], items: [] }] }).some((p) => /nested/i.test(p)));
  assert.ok(withGen({ shape: 'box', pos: [0, 0, 0], size: [1, 1, 1], role: 'nope' }).some((p) => /role/.test(p)));
  assert.equal(withGen({ shape: 'composite', pos: [0, 0, 0], items: [{ shape: 'box', pos: [0, 0, 0], size: [1, 1, 1], role: 'gold' }] }).length, 0);
});
