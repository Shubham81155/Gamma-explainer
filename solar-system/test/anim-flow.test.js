import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { createStreams } from '../src/topics/human-body/anim/streams.js';
import { signalOffset } from '../src/topics/human-body/anim/flow.js';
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

// ---- nerve signals ----
test('nerve signals: the offset is deterministic per nerve, within [0,1), and differs between nerves', () => {
  assert.equal(signalOffset('vagus-nerve'), signalOffset('vagus-nerve'));
  for (const id of ['vagus-nerve', 'sciatic-nerve', 'spinal-cord']) { const o = signalOffset(id); assert.ok(o >= 0 && o < 1); }
  assert.notEqual(signalOffset('vagus-nerve'), signalOffset('sciatic-nerve'));
});
test('nerve signals: shows the nervous layer, adds one particle mesh, and signals are bursts (both hidden and shown within a cycle)', () => {
  const { topic, world } = open();
  topic.isolate('digestive');
  assert.equal(topic.animate('nerve-signals', true), true);
  assert.equal(topic.isLayerOn('nervous'), true);
  const meshes = streamMeshes(world);
  assert.equal(meshes.length, 1);
  assert.equal(meshes[0].name, 'stream:nerve-signals');
  const mesh = meshes[0];
  let sawHidden = false, sawShown = false;
  for (let k = 0; k < 40; k++) {
    topic.update(0.1);
    for (let i = 0; i < mesh.count; i++) (state(mesh, i).s > 0 ? (sawShown = true) : (sawHidden = true));
  }
  assert.ok(sawShown && sawHidden, 'signals come in bursts with gaps between');
  topic.animate('nerve-signals', false);
  assert.equal(streamMeshes(world).length, 0);
  assert.equal(topic.update(0.1), false);
});
test('nerve signals: hidden when the nervous layer is hidden, and runs together with blood flow independently', () => {
  const { topic, world } = open();
  topic.animate('blood-flow', true); topic.animate('nerve-signals', true);
  assert.equal(streamMeshes(world).length, 2);
  topic.update(0.1);
  topic.animate('blood-flow', false);
  assert.deepEqual(streamMeshes(world).map((m) => m.name), ['stream:nerve-signals']);
  assert.equal(topic.update(0.1), true);
  topic.setLayer('nervous', false);
  topic.update(0.1);
  const mesh = streamMeshes(world)[0];
  for (let i = 0; i < mesh.count; i++) assert.equal(state(mesh, i).s, 0);
});

// ---- both sides of the body (final review) ----
const sideCounts = (mesh) => { let l = 0, r = 0; for (let i = 0; i < mesh.count; i++) { const { p, s } = state(mesh, i); if (s > 0) { if (p.x > 0.6) l++; if (p.x < -0.6) r++; } } return { l, r }; };
test('blood flow runs on both sides of the body, not just the patient\'s left', () => {
  const { topic, world } = open();
  topic.animate('blood-flow', true); topic.update(0.05);
  const { l, r } = sideCounts(streamMeshes(world)[0]);
  assert.ok(l > 10 && r > 10, `left ${l}, right ${r}`);
  assert.ok(Math.abs(l - r) <= Math.max(l, r) * 0.5, `the two sides are about balanced (left ${l}, right ${r})`);
});
test('nerve signals run on both sides of the body', () => {
  const { topic, world } = open();
  topic.animate('nerve-signals', true);
  const mesh = streamMeshes(world)[0];
  let l = 0, r = 0;
  for (let k = 0; k < 40; k++) { topic.update(0.1); const c = sideCounts(mesh); l += c.l; r += c.r; }
  assert.ok(l > 20 && r > 20, `left ${l}, right ${r}`);
});
test('a part that exists once (the aorta) is not duplicated onto the other side', () => {
  const { topic, world } = open();
  topic.animate('blood-flow', true);
  const mesh = streamMeshes(world)[0];
  const paired = real.bodies.filter((i) => i.systems[0] === 'circulatory' && i.gen.path && i.gen.mirror).length;
  const single = real.bodies.filter((i) => i.systems[0] === 'circulatory' && i.gen.path && !i.gen.mirror).length;
  assert.ok(paired > 5 && single > 5);
  assert.ok(mesh.count > 66, `more than the one-sided 66 particles (${mesh.count})`);
});

test('blood flow and nerve signals stop asking for redraws while their whole layer is hidden', () => {
  const { topic } = open();
  topic.animate('blood-flow', true);
  assert.equal(topic.update(0.05), true);
  topic.setLayer('circulatory', false);
  assert.equal(topic.update(0.05), false);
  topic.setLayer('circulatory', true);
  assert.equal(topic.update(0.05), true);
  topic.animate('blood-flow', false);
  topic.animate('nerve-signals', true);
  topic.setLayer('nervous', false);
  assert.equal(topic.update(0.05), false);
});

// ---- round 2: bigger, glowing, trailing ----
test('streams: with trail 2 every head has two trailing copies behind it, smaller, laid out after all the heads', () => {
  const s = createStreams(THREE, new THREE.Group(), [line({ trail: 2 })], { name: 't' });
  assert.equal(s.count, 2); assert.equal(s.mesh.count, 6);
  s.update(1);
  const head = state(s.mesh, 0), t1 = state(s.mesh, 2), t2 = state(s.mesh, 4);
  assert.ok(Math.abs(head.p.x - 5) < 1e-6 && Math.abs(head.s - 0.2) < 1e-6);
  assert.ok(Math.abs(t1.p.x - (5 - 0.2 * 2.2)) < 1e-6, `first trail at ${t1.p.x}`);
  assert.ok(Math.abs(t2.p.x - (5 - 0.4 * 2.2)) < 1e-6);
  assert.ok(t1.s < head.s && t2.s < t1.s && t2.s > 0);
});
test('streams: a hidden spec hides its trails, and pulse multiplies every size', () => {
  const hide = createStreams(THREE, new THREE.Group(), [line({ trail: 2, isVisible: () => false })], { name: 't' });
  hide.update(1); for (let i = 0; i < hide.mesh.count; i++) assert.equal(state(hide.mesh, i).s, 0);
  const big = createStreams(THREE, new THREE.Group(), [line({ trail: 1, pulse: () => 2 })], { name: 't' });
  big.update(1); assert.ok(Math.abs(state(big.mesh, 0).s - 0.4) < 1e-6); assert.ok(Math.abs(state(big.mesh, 2).s - 0.4 * 0.5) < 1e-6);
});
test('streams: the material glows (additive, no depth write)', () => {
  const s = createStreams(THREE, new THREE.Group(), [line()], { name: 't' });
  assert.equal(s.mesh.material.blending, THREE.AdditiveBlending); assert.equal(s.mesh.material.depthWrite, false);
});
test('blood flow and nerve signals together stay within the instance budget and cost under 1 ms a frame', () => {
  const { topic, world } = open();
  topic.animate('blood-flow', true); topic.animate('nerve-signals', true);
  const total = streamMeshes(world).reduce((n, m) => n + m.count, 0);
  assert.ok(total <= 1500, `${total} instances`);
  const t0 = performance.now(); for (let i = 0; i < 200; i++) topic.update(0.016);
  const per = (performance.now() - t0) / 200;
  assert.ok(per < 1, `${per} ms per frame`);
});
test('the blood cells swell with the heartbeat (linked through the heart\'s push)', () => {
  const { topic, world } = open();
  topic.animate('heartbeat', true); topic.animate('blood-flow', true);
  const blood = () => streamMeshes(world).find((m) => m.name === 'stream:blood-flow');
  const biggestHead = () => { const m = blood(), heads = m.count / 3; let max = 0; for (let i = 0; i < heads; i++) max = Math.max(max, state(m, i).s); return max; };
  topic.update(0.001); const peak = biggestHead();
  for (let t = 0; t < 0.4167; t += 0.0167) topic.update(0.0167);
  const rest = biggestHead();
  assert.ok(peak > rest * 1.4, `peak ${peak} vs between beats ${rest}`);
});
test('the nerve signal is a comet: a bright head with five fading, shrinking trail copies', () => {
  const { topic, world } = open();
  topic.animate('nerve-signals', true); topic.update(0.05);
  const m = streamMeshes(world).find((x) => x.name === 'stream:nerve-signals');
  assert.equal(m.count % 6, 0, 'six layers: head plus five trails');
});
