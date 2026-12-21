import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { createCpuTopic } from '../src/topics/cpu/index.js';

const data = JSON.parse(readFileSync(new URL('../src/data/cpu.json', import.meta.url), 'utf8'));
function open() {
  const world = new THREE.Group();
  const scene = new THREE.Scene(); scene.add(world);
  const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 500);
  camera.position.set(0, 40, 0);
  const topic = createCpuTopic({ THREE, world, scene, camera }, data);
  return { world, scene, camera, topic };
}
const lines = (world) => { let n = 0; world.traverse((o) => { if (o.isLineSegments && o.userData.highlight) n++; }); return n; };

test('hovering outlines a part, and moving away removes the outline', () => {
  const { world, topic } = open();
  assert.equal(lines(world), 0);
  assert.equal(topic.hover('ram'), true);
  assert.ok(lines(world) >= 1);
  assert.deepEqual(topic.highlighted().hover, 'ram');
  assert.equal(topic.hover('ram'), false, 'no change');
  assert.equal(topic.hover(null), true);
  assert.equal(lines(world), 0);
  assert.equal(topic.highlighted().hover, null);
  topic.dispose();
});

test('selecting one part after another leaves one selection outline', () => {
  const { world, topic } = open();
  topic.setSelected('ram');
  const one = lines(world);
  topic.setSelected('chipset');
  assert.equal(lines(world), one);
  assert.equal(topic.highlighted().selected, 'chipset');
  topic.setSelected(null);
  assert.equal(lines(world), 0);
  topic.dispose();
});

test('a part whose layer is switched off shows no outline', () => {
  const { topic } = open();
  topic.hover('ram');
  assert.deepEqual(topic.highlighted().visible, ['ram']);
  topic.setLayer('memory', false);
  assert.deepEqual(topic.highlighted().visible, []);
  topic.setLayer('memory', true);
  assert.deepEqual(topic.highlighted().visible, ['ram']);
  topic.dispose();
});

test('a part under a closed lid shows no outline until the lid opens', () => {
  const { topic } = open();
  topic.hover('alu');
  assert.deepEqual(topic.highlighted().visible, [], 'lid closed');
  topic.reveal('alu');
  topic.update(0.016);
  assert.deepEqual(topic.highlighted().visible, ['alu']);
  topic.reset();
  topic.update(0.016);
  assert.deepEqual(topic.highlighted().visible, [], 'lid closed again');
  topic.dispose();
});

test('selecting a bus lights the route: the trace and the parts it joins', () => {
  const { topic } = open();
  topic.setSelected('memory-bus');
  const h = topic.highlighted();
  assert.equal(h.selected, 'memory-bus');
  assert.deepEqual([...h.route].sort(), ['memory-bus', 'memory-controller', 'ram']);
  topic.setSelected('chipset');
  assert.deepEqual(topic.highlighted().route, []);
  topic.dispose();
});

test('tapping a different part clears the old route and hover does not disturb the selection', () => {
  const { topic } = open();
  topic.setSelected('pcie-bus');
  assert.ok(topic.highlighted().route.includes('pcie-x16'));
  topic.hover('ram');
  assert.equal(topic.highlighted().selected, 'pcie-bus');
  assert.ok(topic.highlighted().route.includes('pcie-x16'));
  topic.dispose();
});

test('the hovered part is labelled even if it is a small one far away', () => {
  const { topic } = open();
  const chokes = topic.bodies.find((b) => b.def.id === 'vrm-chokes');
  assert.equal(topic.labelInfo(chokes, null, 60), null);
  topic.hover('vrm-chokes');
  assert.equal(topic.labelInfo(chokes, null, 60)?.show, true);
  topic.dispose();
});

test('dispose removes every outline and leaves the counts as they were', () => {
  const world = new THREE.Group();
  const scene = new THREE.Scene(); scene.add(world);
  const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 500);
  const before = [world.children.length, scene.children.length];
  const topic = createCpuTopic({ THREE, world, scene, camera }, data);
  topic.hover('ram'); topic.setSelected('memory-bus');
  topic.dispose();
  assert.deepEqual([world.children.length, scene.children.length], before);
  assert.equal(lines(world), 0);
});

test('hovering and selecting never make an idle scene ask for frames', () => {
  const { topic } = open();
  topic.hover('ram'); topic.setSelected('chipset');
  assert.equal(topic.update(0.016), false);
  topic.dispose();
});
