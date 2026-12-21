import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { createCpuTopic } from '../src/topics/cpu/index.js';
import { buildPanel } from '../src/topics/shared/panel.js';

const data = JSON.parse(readFileSync(new URL('../src/data/cpu.json', import.meta.url), 'utf8'));
function open() {
  const world = new THREE.Group();
  const scene = new THREE.Scene(); scene.add(world);
  const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 500);
  camera.position.set(0, 40, 0);
  const topic = createCpuTopic({ THREE, world, scene, camera }, data);
  return { world, scene, camera, topic };
}
const y = (topic, id) => topic.bodies.find((b) => b.def.id === id).mesh.position.y;
const homes = (topic) => Object.fromEntries(topic.bodies.map((b) => [b.def.id, b.mesh.position.y]));

test('exploding lifts the lid by 14, the paste by 11, the die parts by 7 and the substrate by 3', () => {
  const { topic } = open();
  const home = homes(topic);
  assert.equal(topic.setExplode(1), true);
  assert.equal(topic.explode(), 1);
  assert.ok(Math.abs(y(topic, 'lid') - home.lid - 14) < 1e-9);
  assert.ok(Math.abs(y(topic, 'thermal-paste') - home['thermal-paste'] - 11) < 1e-9);
  assert.ok(Math.abs(y(topic, 'die') - home.die - 7) < 1e-9);
  assert.ok(Math.abs(y(topic, 'alu') - home.alu - 7) < 1e-9);
  assert.ok(Math.abs(y(topic, 'substrate') - home.substrate - 3) < 1e-9);
  assert.equal(y(topic, 'motherboard'), home.motherboard);
  assert.equal(y(topic, 'ram'), home.ram);
  assert.equal(topic.setExplode(1), false, 'no change');
  topic.dispose();
});

test('exploding back to zero restores every position exactly', () => {
  const { topic } = open();
  const home = homes(topic);
  topic.setExplode(0.63);
  topic.setExplode(0);
  assert.deepEqual(homes(topic), home);
  topic.dispose();
});

test('reset puts the exploded parts back', () => {
  const { topic } = open();
  const home = homes(topic);
  topic.setExplode(1);
  topic.reset();
  assert.equal(topic.explode(), 0);
  assert.deepEqual(homes(topic), home);
  topic.dispose();
});

test('a lifted lid stays solid and the parts under it become visible and pickable from the side', () => {
  const { topic } = open();
  topic.setExplode(1);
  topic.update(0.016);
  assert.equal(topic.materialOf('lid').opacity, 1, 'the lid is not faded away when it has been lifted off');
  const side = new THREE.Raycaster(new THREE.Vector3(-50, 8.0, 0), new THREE.Vector3(1, 0, 0));
  assert.equal(topic.pick(side), 'core-2');
  topic.dispose();
});

test('a small explode still hides nothing wrongly: the die stays covered until the lid has risen clear', () => {
  const { topic } = open();
  topic.setExplode(0.05);
  assert.equal(topic.isItemVisible('alu'), true);
  assert.equal(topic.labelInfo(topic.bodies.find((b) => b.def.id === 'alu'), null, 15), null, 'label hidden while the lid still covers it');
  topic.setExplode(0.5);
  assert.equal(topic.labelInfo(topic.bodies.find((b) => b.def.id === 'alu'), null, 15)?.show, true);
  topic.dispose();
});

test('a second opening starts unexploded and dispose leaves the counts as they were', () => {
  const world = new THREE.Group();
  const scene = new THREE.Scene(); scene.add(world);
  const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 500);
  const before = [world.children.length, scene.children.length];
  const a = createCpuTopic({ THREE, world, scene, camera }, data);
  a.setExplode(1); a.dispose();
  const b = createCpuTopic({ THREE, world, scene, camera }, data);
  assert.equal(b.explode(), 0);
  b.dispose();
  assert.deepEqual([world.children.length, scene.children.length], before);
});

test('the panel gets one Explode slider that reports its value', () => {
  const mk = (tag) => ({ tag, children: [], className: '', dataset: {}, listeners: {}, attrs: {}, value: '0',
    append(...c) { this.children.push(...c); }, replaceChildren(...c) { this.children = c; },
    addEventListener(n, f) { this.listeners[n] = f; }, setAttribute(k, v) { this.attrs[k] = v; }, classList: { toggle() {} } });
  const panel = mk('div');
  const got = [];
  const p = buildPanel({ createElement: mk }, panel, [{ id: 'a', name: 'A', colour: '#fff' }], { onToggle() {}, onIsolate() {}, onAll() {}, slider: { label: 'Explode', onInput: (v) => got.push(v) } });
  const find = (n, f) => { const out = []; (function w(x) { if (f(x)) out.push(x); x.children.forEach(w); })(n); return out; };
  const sliders = find(panel, (x) => x.dataset.slider !== undefined);
  assert.equal(sliders.length, 1);
  sliders[0].value = '0.4';
  sliders[0].listeners.input();
  assert.deepEqual(got, [0.4]);
  p.syncSlider(0.7);
  assert.equal(sliders[0].value, '0.7');
});
