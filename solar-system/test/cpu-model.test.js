// Using the Blender model in the CPU topic: each part comes from the model, and the generated shapes stand in when it is missing.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { createModelParts } from '../src/topics/cpu/model.js';
import { createCpuTopic } from '../src/topics/cpu/index.js';

const data = JSON.parse(readFileSync(new URL('../src/data/cpu.json', import.meta.url), 'utf8'));
// A small stand-in for the loaded GLB: named nodes with shared materials, as GLTFLoader returns them.
function fakeModel() {
  const root = new THREE.Group();
  const die = new THREE.MeshStandardMaterial({ name: 'die' }), lid = new THREE.MeshStandardMaterial({ name: 'lid' }), plastic = new THREE.MeshStandardMaterial({ name: 'black-plastic' });
  const add = (name, mat, parent = root, y = 1) => { const m = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), mat); m.name = name; m.position.y = y; parent.add(m); return m; };
  add('core-0', die); add('core-1', die); add('l3-cache', die); add('decor-core-1', die);
  add('lid', lid); add('socket', plastic);
  const fan = new THREE.Group(); fan.name = 'fan'; root.add(fan);
  add('fan-frame', plastic, fan); add('fan-rotor', plastic, fan, 7);
  return root;
}
function open(model) {
  const world = new THREE.Group(), scene = new THREE.Scene(); scene.add(world);
  const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 500); camera.position.set(0, 40, 0);
  return { world, scene, topic: createCpuTopic({ THREE, world, scene, camera, model }, data) };
}
const meshes = (o) => { const out = []; o.traverse((m) => { if (m.isMesh) out.push(m); }); return out; };

test('a part from the model keeps its place and knows its id', () => {
  const parts = createModelParts(THREE, fakeModel());
  assert.equal(parts.has('lid'), true);
  assert.equal(parts.has('battery'), false);
  const o = parts.build('fan');
  assert.ok(meshes(o).every((m) => m.userData.partId === 'fan'));
  const spins = []; o.traverse((x) => { if (x.userData.spin) spins.push(x.name); });
  assert.deepEqual(spins, ['fan-rotor']);
  assert.equal(parts.build('socket').position.y, 1);
  assert.equal(meshes(parts.decor('core-1'))[0].userData.partId, 'core-1');
  assert.equal(parts.decor('core-2'), null);
});

test('a glowing part does not light up parts that share its material', () => {
  const parts = createModelParts(THREE, fakeModel(), { own: ['core-0', 'core-1'] });
  const a = meshes(parts.build('core-0'))[0].material, b = meshes(parts.build('core-1'))[0].material, c = meshes(parts.build('l3-cache'))[0].material;
  assert.notEqual(a, b); assert.notEqual(a, c);
  assert.equal(parts.materialOf('core-0'), a);
  assert.equal(a.emissiveIntensity, 0, 'the glow is added on top of nothing');
});

test('the topic uses the model where it can and the generated shapes elsewhere', () => {
  const { world, topic } = open(fakeModel());
  const named = meshes(world).map((m) => m.name);
  assert.ok(named.includes('core-0'));
  assert.ok(meshes(world).some((m) => m.userData.partId === 'battery'), 'battery is generated');
  assert.equal(topic.materialOf('lid').name, 'lid');
  assert.equal(topic.materialOf('lid').transparent, true);
  topic.dispose();
});

test('the lid fade and the glow work on the model', () => {
  const { topic } = open(fakeModel());
  topic.openLid(); topic.update(0.016);
  assert.equal(topic.materialOf('lid').opacity, 0);
  const before = topic.materialOf('core-0').emissiveIntensity;
  topic.animate('multicore', true); topic.update(0.3);
  assert.notEqual(topic.materialOf('core-0').emissiveIntensity, before);
  topic.stopAnimations();
  assert.equal(topic.materialOf('core-0').emissiveIntensity, before);
  topic.dispose();
});

test('the topic can be closed and opened again with the same model', () => {
  const model = fakeModel();
  open(model).topic.dispose();
  const { world, topic } = open(model);
  assert.ok(meshes(world).some((m) => m.name === 'lid'));
  assert.equal(topic.materialOf('lid').opacity, 1);
  topic.dispose();
});

test('without a model everything is generated, as before', () => {
  const { world, topic } = open(null);
  assert.ok(meshes(world).length > 50);
  topic.dispose();
});
