import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { createStreams } from '../src/topics/human-body/anim/streams.js';
import { createHumanBodyTopic } from '../src/topics/human-body/index.js';

const real = JSON.parse(readFileSync(new URL('../src/data/human-body.json', import.meta.url), 'utf8'));
const open = () => {
  const world = new THREE.Group(), scene = new THREE.Scene();
  const topic = createHumanBodyTopic({ THREE, world, scene, tex: () => null, ui: null }, real);
  return { topic, world };
};
const streamMeshes = (world) => { const out = []; world.traverse((o) => { if (o.isInstancedMesh && o.name.startsWith('stream:')) out.push(o); }); return out; };
const state = (mesh, i) => { const m = new THREE.Matrix4(); mesh.getMatrixAt(i, m); const e = m.elements; return { p: new THREE.Vector3(e[12], e[13], e[14]), s: e[0] }; };   // identity rotation: element 0 is the scale
const line = (over = {}) => ({ id: 'a', points: [[0, 0, 0], [10, 0, 0]], count: 2, speed: 5, gap: 0, size: 0.2, colour: '#ff0000', isVisible: () => true, ...over });

test('streams: a particle starts at the beginning, moves speed*t along the path, and the second is half a cycle ahead', () => {
  const parent = new THREE.Group();
  const s = createStreams(THREE, parent, [line()], { name: 't' });
  s.update(0);
  assert.ok(Math.abs(state(s.mesh, 0).p.x - 0) < 1e-6);
  assert.ok(Math.abs(state(s.mesh, 1).p.x - 5) < 1e-6);
  s.update(1);
  assert.ok(Math.abs(state(s.mesh, 0).p.x - 5) < 1e-6);
  assert.equal(s.count, 2);
});
test('streams: reverse walks from the far end; not visible gives scale 0; a gap hides particles part of the cycle', () => {
  const parent = new THREE.Group();
  const rev = createStreams(THREE, parent, [line({ reverse: true, count: 1 })]);
  rev.update(0);
  assert.ok(Math.abs(state(rev.mesh, 0).p.x - 10) < 1e-6);
  const hid = createStreams(THREE, parent, [line({ isVisible: () => false })]);
  hid.update(0.3);
  assert.equal(state(hid.mesh, 0).s, 0);
  const gap = createStreams(THREE, parent, [line({ count: 1, gap: 10 })]);
  gap.update(0); assert.ok(state(gap.mesh, 0).s > 0);
  gap.update(3);   // 3 s * 5 = 15 along a cycle of 20: past the end of the 10 long path
  assert.equal(state(gap.mesh, 0).s, 0);
});
test('streams: dispose removes the mesh and frees the geometry and material', () => {
  const parent = new THREE.Group();
  const s = createStreams(THREE, parent, [line()]);
  let freed = 0;
  s.mesh.geometry.addEventListener('dispose', () => freed++);
  s.mesh.material.addEventListener('dispose', () => freed++);
  assert.equal(parent.children.length, 1);
  s.dispose();
  assert.equal(parent.children.length, 0);
  assert.equal(freed, 2);
});

test('blood flow: shows the circulatory layer, adds one particle mesh, runs, and stops cleanly', () => {
  const { topic, world } = open();
  topic.isolate('skeletal');
  assert.equal(topic.animate('blood-flow', true), true);
  assert.equal(topic.isLayerOn('circulatory'), true);
  assert.equal(streamMeshes(world).length, 1);
  assert.equal(topic.update(0.05), true);
  topic.animate('blood-flow', false);
  assert.equal(streamMeshes(world).length, 0);
  assert.equal(topic.update(0.05), false);
});
test('blood flow: particles of a hidden layer are not drawn (scale 0 on the next update)', () => {
  const { topic, world } = open();
  topic.animate('blood-flow', true);
  topic.update(0.05);
  const mesh = streamMeshes(world)[0];
  const visible = () => { let n = 0; for (let i = 0; i < mesh.count; i++) if (state(mesh, i).s > 0) n++; return n; };
  assert.ok(visible() > 20, `${visible()} particles shown`);
  topic.setLayer('circulatory', false);
  topic.update(0.05);
  assert.equal(visible(), 0);
  topic.setLayer('circulatory', true);
  topic.update(0.05);
  assert.ok(visible() > 20);
});
test('blood flow: 20 start/stop cycles leave no particle meshes behind; Reset view and dispose also stop it', () => {
  const { topic, world } = open();
  for (let i = 0; i < 20; i++) { topic.animate('blood-flow', true); topic.update(0.05); topic.animate('blood-flow', false); }
  assert.equal(streamMeshes(world).length, 0);
  topic.animate('blood-flow', true); topic.reset();
  assert.equal(streamMeshes(world).length, 0);
  assert.equal(topic.update(0.05), false);
  topic.animate('blood-flow', true); topic.dispose();
  assert.equal(streamMeshes(world).length, 0);
});
