import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { createTextures } from '../src/topics/cpu/textures.js';
import { createEnvironment } from '../src/topics/cpu/environment.js';
import { createCpuTopic, DEFAULT_LAYERS } from '../src/topics/cpu/index.js';
import { createShapes } from '../src/topics/cpu/shapes.js';

const data = JSON.parse(readFileSync(new URL('../src/data/cpu.json', import.meta.url), 'utf8'));
function open(extra = {}) {
  const world = new THREE.Group();
  const scene = new THREE.Scene(); scene.add(world);
  const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 500);
  camera.position.set(0, 40, 0);
  const topic = createCpuTopic({ THREE, world, scene, camera, ...extra }, data);
  return { world, scene, camera, topic };
}

test('the textures exist without a browser and are all disposed together', () => {
  const t = createTextures(THREE);
  const all = ['board', 'die', 'lidBrushed', 'copperDetail'].map((k) => t[k]);
  for (const x of all) assert.ok(x && x.isTexture, 'a texture');
  let disposed = 0;
  for (const x of all) x.addEventListener('dispose', () => disposed++);
  t.dispose();
  assert.equal(disposed, 4);
});

test('with a canvas available the board texture is drawn, not a placeholder', () => {
  const calls = [];
  const ctx = new Proxy({}, { get: (_, k) => (k === 'createLinearGradient' ? () => ({ addColorStop() {} }) : (...a) => { calls.push(k); }), set: () => true });
  const doc = { createElement: () => ({ width: 0, height: 0, getContext: () => ctx }) };
  const t = createTextures(THREE, doc);
  assert.ok(calls.length > 200, `drew ${calls.length} things`);
  assert.ok(t.board.image.width >= 512);
  t.dispose();
});

test('the board, die, lid and copper parts get their textures', () => {
  const textures = createTextures(THREE);
  const s = createShapes(THREE, data, { textures });
  for (const id of ['motherboard', 'die', 'lid']) s.build(data.bodies.find((b) => b.id === id));
  assert.ok(s.materialOf('motherboard').map, 'board');
  assert.ok(s.materialOf('die').map, 'die');
  assert.ok(s.materialOf('lid').map, 'lid');
  s.build(data.bodies.find((b) => b.id === 'vrm-chokes'));
  assert.ok(s.materialOf('vrm-chokes').map, 'copper parts');
  s.dispose(); textures.dispose();
});

test('the environment sets scene lighting and puts everything back on dispose', () => {
  const scene = new THREE.Scene();
  const marker = new THREE.Texture();
  scene.environment = null;
  scene.environmentIntensity = 1;
  const log = [];
  class FakeGen { constructor() { log.push('gen'); } fromScene() { return { texture: marker, dispose: () => log.push('target') }; } dispose() { log.push('genDispose'); } }
  class FakeRoom { dispose() {} }
  const env = createEnvironment(THREE, { shadowMap: { enabled: false } }, scene, { Generator: FakeGen, Room: FakeRoom });
  assert.equal(scene.environment, marker);
  assert.ok(scene.environmentIntensity < 1);
  env.dispose(); env.dispose();
  assert.equal(scene.environment, null);
  assert.equal(scene.environmentIntensity, 1);
  assert.deepEqual(log, ['gen', 'genDispose', 'target']);
});

test('with a renderer the topic turns shadows on and restores everything', () => {
  const renderer = { shadowMap: { enabled: false } };
  let made = 0, gone = 0;
  const { topic, scene } = open({ renderer, createEnvironment: () => { made++; return { dispose: () => gone++ }; } });
  assert.equal(renderer.shadowMap.enabled, true);
  assert.equal(made, 1);
  topic.dispose(); topic.dispose();
  assert.equal(renderer.shadowMap.enabled, false);
  assert.equal(gone, 1);
  assert.equal(scene.environment, null);
});

test('the cooler is off at first and comes with its layer', () => {
  const { topic } = open();
  assert.deepEqual(DEFAULT_LAYERS, ['package', 'cores', 'core-internals', 'cache', 'memory', 'io', 'power-clock']);
  assert.equal(topic.isOn('cooling'), false);
  assert.equal(topic.isItemVisible('heatsink'), false);
  topic.setLayer('cooling', true);
  assert.equal(topic.isItemVisible('heatsink'), true);
  assert.equal(topic.isItemVisible('fan'), true);
  assert.equal(topic.isItemVisible('fan-header'), true);
  topic.dispose();
});

test('the fan header is shown by the I/O layer even with the cooler off', () => {
  const { topic } = open();
  assert.equal(topic.isItemVisible('fan-header'), true);
  topic.dispose();
});

test('the fan spins only while the clock animation runs, and an idle scene stays idle', () => {
  const { topic } = open();
  topic.setLayer('cooling', true);
  const fan = topic.bodies.find((b) => b.def.id === 'fan').mesh;
  const rotor = () => { let r; fan.traverse((o) => { if (o.userData.spin) r = o; }); return r; };
  const angle = () => rotor().rotation.y;
  assert.equal(topic.update(0.1), false);
  assert.equal(angle(), 0);
  topic.animate('clock', true);
  topic.update(0.1);
  assert.ok(angle() > 0, 'spinning');
  const a = angle();
  topic.animate('clock', false);
  topic.update(0.1);
  assert.equal(angle(), a, 'stopped');
  topic.dispose();
});

test('everything on, cooler included, stays under 150,000 triangles', () => {
  const { topic, world } = open();
  topic.showAll();
  let n = 0;
  world.traverse((o) => { if (o.isMesh && o.visible) { const g = o.geometry; n += (g.index ? g.index.count : g.attributes.position.count) / 3 * (o.isInstancedMesh ? o.count : 1); } });
  assert.ok(n < 150000 && n > 5000, `triangles: ${n}`);
  topic.dispose();
});

test('the explode lifts the cooler highest', () => {
  const { topic } = open();
  topic.setLayer('cooling', true);
  const y = (id) => topic.bodies.find((b) => b.def.id === id).mesh.position.y;
  const h0 = y('heatsink');
  topic.setExplode(1);
  assert.ok(Math.abs(y('heatsink') - h0 - 24) < 1e-9);
  topic.dispose();
});

test('boxes and cylinders in a composite can be turned', () => {
  const s = createShapes(THREE, { systems: [{ id: 'package', colour: '#fff' }], paths: [] });
  const o = s.build({ id: 'b', systems: ['package'], gen: { shape: 'composite', pos: [0, 0, 0], items: [{ shape: 'box', pos: [0, 0, 0], size: [4, 1, 1], rot: [0, Math.PI / 2, 0] }] } });
  const size = new THREE.Box3().setFromObject(o).getSize(new THREE.Vector3());
  assert.ok(size.z > 3.9 && size.x < 1.1, `${size.x} ${size.z}`);
  s.dispose();
});
