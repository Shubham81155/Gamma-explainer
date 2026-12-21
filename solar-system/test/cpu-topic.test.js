import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { createCpuTopic, lidOpacity, DEFAULT_LAYERS } from '../src/topics/cpu/index.js';

const data = JSON.parse(readFileSync(new URL('../src/data/cpu.json', import.meta.url), 'utf8'));
const LAYERS = ['package', 'cores', 'core-internals', 'cache', 'memory', 'io', 'power-clock', 'cooling'];

function open(cameraPos = [0, 40, 0]) {
  const world = new THREE.Group();
  const scene = new THREE.Scene();
  scene.add(world);
  const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 500);
  camera.position.set(...cameraPos);
  camera.lookAt(0, 1, 0);
  const topic = createCpuTopic({ THREE, world, scene, camera }, data);
  return { world, scene, camera, topic };
}
const lidMat = (topic) => topic.materialOf('lid');
const down = (x, z) => { const r = new THREE.Raycaster(new THREE.Vector3(x, 60, z), new THREE.Vector3(0, -1, 0)); return r; };
function triangles(root) {
  let n = 0;
  root.traverse((o) => {
    if (!o.isMesh || !o.geometry) return;
    const g = o.geometry;
    const t = g.index ? g.index.count / 3 : g.attributes.position.count / 3;
    n += t * (o.isInstancedMesh ? o.count : 1);
  });
  return n;
}

test('the topic identifies itself and opens with every layer on but the cooler', () => {
  const { topic } = open();
  assert.equal(topic.id, 'cpu');
  assert.equal(topic.timeControls, false);
  assert.deepEqual(DEFAULT_LAYERS, LAYERS.filter((l) => l !== 'cooling'));
  for (const l of DEFAULT_LAYERS) assert.equal(topic.isOn(l), true, l);
  assert.equal(topic.isOn('cooling'), false);
  assert.equal(topic.bodies.length, data.bodies.length);
  topic.dispose();
});

test('every built part sits inside the board', () => {
  const { topic, world } = open();
  topic.setLayer('cooling', true);        // parts are only built once their layer is on
  const board = new THREE.Box3(new THREE.Vector3(-30.01, -1, -20.01), new THREE.Vector3(30.01, 12, 20.01));
  for (const b of topic.bodies) {
    const box = new THREE.Box3().setFromObject(b.mesh);
    assert.ok(!box.isEmpty(), `${b.def.id} is empty`);
    assert.ok(board.containsBox(box), `${b.def.id} sticks out: ${JSON.stringify(box.min)} ${JSON.stringify(box.max)}`);
  }
  assert.ok(world.children.length > 0);
  topic.dispose();
});

test('lidOpacity is 1 far away, 0 close up and falls steadily between', () => {
  assert.equal(lidOpacity(30), 1);
  assert.equal(lidOpacity(22), 1);
  assert.equal(lidOpacity(12), 0);
  assert.equal(lidOpacity(10), 0);
  let last = 1;
  for (let d = 22; d >= 12; d -= 0.5) { const v = lidOpacity(d); assert.ok(v <= last + 1e-9, `rises at ${d}`); last = v; }
  assert.ok(lidOpacity(17) > 0 && lidOpacity(17) < 1);
});

test('a still camera keeps the scene idle', () => {
  const { topic } = open();
  assert.equal(topic.update(0.016), false);
  assert.equal(topic.update(0.016), false);
  assert.equal(topic.update(0.016), false);
  topic.dispose();
});

test('moving the camera in fades the lid once, then idles again', () => {
  const { topic, camera } = open([0, 30, 0]);
  assert.equal(lidMat(topic).opacity, 1);
  camera.position.set(0, 10, 0);
  assert.equal(topic.update(0.016), true);
  assert.equal(lidMat(topic).opacity, 0);
  assert.equal(topic.update(0.016), false);
  topic.dispose();
});

test('revealing a die part opens the lid and shows the part', () => {
  const { topic } = open();
  assert.equal(lidMat(topic).opacity, 1);
  assert.equal(topic.reveal('alu'), true);
  assert.equal(topic.update(0.016), true);
  assert.equal(lidMat(topic).opacity, 0);
  assert.equal(topic.isItemVisible('alu'), true);
  topic.dispose();
});

test('picking through the lid: closed gives the lid, open reaches the die parts', () => {
  const { topic } = open();
  assert.equal(topic.pick(down(0, 0)), 'lid');
  topic.reveal('alu');
  topic.update(0.016);
  assert.equal(topic.pick(down(0, 0)), 'core-3');
  assert.equal(topic.pick(down(-7.94, -3.275)), 'alu');
  assert.equal(topic.pick(down(100, 100)), null);
  topic.dispose();
});

test('isolating the cache shows only cache parts and opens the lid', () => {
  const { topic } = open();
  topic.isolate('cache');
  topic.update(0.016);
  assert.equal(lidMat(topic).opacity, 0);
  const ids = topic.visibleIds();
  assert.ok(ids.length >= 3);
  for (const id of ids) assert.ok(data.bodies.find((b) => b.id === id).systems.includes('cache'), id);
  topic.dispose();
});

test('reset brings back the default layers (cooler off) and the closed lid', () => {
  const { topic } = open();
  topic.isolate('cache');
  topic.reveal('alu');
  topic.update(0.016);
  topic.setLayer('cooling', true);
  topic.reset();
  topic.update(0.016);
  for (const l of DEFAULT_LAYERS) assert.equal(topic.isOn(l), true, l);
  assert.equal(topic.isOn('cooling'), false);
  assert.equal(lidMat(topic).opacity, 1);
  topic.dispose();
});

test('dispose removes everything it added, and reopening leaves the same counts', () => {
  const { world, scene, camera } = open();
  world.clear(); scene.clear(); scene.add(world);
  const before = [world.children.length, scene.children.length];
  for (let i = 0; i < 2; i++) {
    const topic = createCpuTopic({ THREE, world, scene, camera }, data);
    assert.ok(world.children.length > before[0]);
    topic.dispose();
    topic.dispose();
    assert.deepEqual([world.children.length, scene.children.length], before);
    assert.equal(scene.background, null);
  }
});

test('everything shown stays under 150,000 triangles', () => {
  const { topic, world } = open();
  topic.showAll();
  const n = triangles(world);
  assert.ok(n < 150000, `triangles: ${n}`);
  assert.ok(n > 500, `suspiciously few: ${n}`);
  topic.dispose();
});

test('the info rows say how big the real part is', () => {
  const { topic } = open();
  const rows = topic.infoRows(data.bodies.find((b) => b.id === 'die'));
  assert.ok(rows.some(([k, v]) => /size/i.test(k) && /mm/.test(v)));
  topic.dispose();
});

test('in AR the lid fades by distance in the chip\'s own units, not in metres', () => {
  const world = new THREE.Group();
  const scene = new THREE.Scene(); scene.add(world);
  const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 500);
  const k = 0.012;                       // AR: one scene unit is 1.2 cm
  world.scale.setScalar(k);
  world.position.set(0, 0, -1);          // placed a metre in front of the viewer
  camera.position.set(0, 0.5, 0);        // about 42 units from the chip: far
  const topic = createCpuTopic({ THREE, world, scene, camera }, data);
  assert.equal(topic.materialOf('lid').opacity, 1);
  camera.position.set(0, 0.012 * 3, -1 + 0.012 * 4);   // 5 scene units from the chip: close
  assert.equal(topic.update(0.016), true);
  assert.equal(topic.materialOf('lid').opacity, 0);
  topic.dispose();
});

const internalsOfCore0 = () => data.bodies.filter((b) => b.systems.includes('core-internals') && b.gen.pos && b.gen.pos[0] < -2.7 && b.gen.pos[2] < -1.9);
const decorOf = (topic, id) => { let found = null; topic.bodies.find((b) => b.def.id === id).mesh.traverse((o) => { if (o.isInstancedMesh && o.userData.decor) found = o; }); return found; };

test('cores 1 to 3 are drawn with the same internal layout as core 0, as decoration', () => {
  const { topic } = open();
  const n = internalsOfCore0().length;
  assert.ok(n >= 15, `core 0 internals: ${n}`);
  for (const id of ['core-1', 'core-2', 'core-3']) assert.equal(decorOf(topic, id).count, n, id);
  assert.equal(decorOf(topic, 'core-0'), null);
  topic.dispose();
});

test('tapping a decorated core selects the core, never an internal of core 0', () => {
  const { topic } = open();
  topic.reveal('alu');
  topic.update(0.016);
  assert.equal(topic.pick(down(0.5, -3.7)), 'core-1');
  assert.equal(topic.pick(down(-5.7, 0.0)), 'core-2');
  topic.dispose();
});

test('the decoration follows the Core internals layer', () => {
  const { topic } = open();
  assert.equal(decorOf(topic, 'core-1').visible, true);
  topic.setLayer('core-internals', false);
  assert.equal(decorOf(topic, 'core-1').visible, false);
  assert.equal(topic.isItemVisible('core-1'), true);
  topic.setLayer('core-internals', true);
  assert.equal(decorOf(topic, 'core-1').visible, true);
  topic.dispose();
});

test('isolating the core internals opens the lid and shows only those parts', () => {
  const { topic } = open();
  topic.isolate('core-internals');
  topic.update(0.016);
  assert.equal(lidMat(topic).opacity, 0);
  const ids = topic.visibleIds();
  assert.ok(ids.length >= 15);
  for (const id of ids) assert.ok(data.bodies.find((b) => b.id === id).systems.includes('core-internals'), id);
  topic.dispose();
});

test('revealing a core internal opens the lid', () => {
  const { topic } = open();
  topic.reveal('fpu');
  topic.update(0.016);
  assert.equal(lidMat(topic).opacity, 0);
  topic.dispose();
});

test('labels: big parts are labelled from afar, small ones only up close, and hidden parts never', () => {
  const { topic } = open([0, 40, 0]);
  const body = (id) => topic.bodies.find((b) => b.def.id === id);
  assert.equal(topic.labelInfo(body('motherboard'), null, 60)?.show, true);
  assert.equal(topic.labelInfo(body('ram'), null, 60)?.show, true);
  assert.equal(topic.labelInfo(body('core-0'), null, 60), null, 'under the closed lid');
  assert.equal(topic.labelInfo(body('vrm-chokes'), null, 60), null, 'small part, far away');
  assert.equal(topic.labelInfo(body('vrm-chokes'), null, 20)?.show, true, 'small part, close');
  topic.setLayer('memory', false);
  assert.equal(topic.labelInfo(body('ram'), null, 20), null, 'layer off');
  topic.reveal('alu');
  topic.update(0.016);
  assert.equal(topic.labelInfo(body('core-0'), null, 15)?.show, true, 'lid open');
  assert.equal(topic.labelInfo(body('alu'), null, 15)?.show, true);
  assert.equal(topic.labelInfo(body('alu'), null, 45), null, 'internals need the camera near');
  assert.ok(topic.labelInfo(body('motherboard'), null, 20).priority > topic.labelInfo(body('alu'), null, 15).priority);
  topic.dispose();
});

test('labels: the lid label goes with the lid, and the big flat parts are labelled at an edge, not on top of the chip', () => {
  const { topic } = open([0, 40, 0]);
  const body = (id) => topic.bodies.find((b) => b.def.id === id);
  assert.equal(topic.labelInfo(body('lid'), null, 60)?.show, true);
  topic.reveal('alu');
  topic.update(0.016);
  assert.equal(topic.labelInfo(body('lid'), null, 15), null, 'a faded lid has no label');
  for (const id of ['motherboard', 'socket']) {
    const b = body(id);
    assert.ok(b.labelAnchor, `${id} has a label anchor`);
    topic.update(0.016);
    const p = b.labelAnchor.getWorldPosition(new THREE.Vector3());
    assert.ok(Math.abs(p.x) > 9 || Math.abs(p.z) > 9, `${id} label point is outside the die area: ${p.toArray()}`);
  }
  assert.equal(body('ram').labelAnchor, undefined, 'other parts keep the default');
  topic.dispose();
});

test('final review: a hovered die part is not labelled once the lid has closed over it', () => {
  const { topic } = open([0, 40, 0]);
  const fpu = topic.bodies.find((b) => b.def.id === 'fpu');
  topic.reveal('fpu'); topic.update(0.016);
  topic.hover('fpu');
  assert.equal(topic.labelInfo(fpu, null, 15)?.show, true);
  topic.reset(); topic.update(0.016);
  topic.hover('fpu');
  assert.equal(topic.labelInfo(fpu, null, 60), null);
  topic.dispose();
});
