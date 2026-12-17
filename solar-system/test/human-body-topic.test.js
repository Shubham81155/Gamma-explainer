import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { createContext } from '../src/topics/human-body/context.js';
import { ellipsoid, bone, spindle, tube } from '../src/topics/human-body/shapes.js';
import { buildPanel } from '../src/topics/human-body/panel.js';
import { createHumanBodyTopic } from '../src/topics/human-body/index.js';
import { ANIMATION_META } from '../src/topics/human-body/anim/index.js';

const real = JSON.parse(readFileSync(new URL('../src/data/human-body.json', import.meta.url), 'utf8'));
const mk = (id, name, systems, gen, over = {}) => ({
  id, name, type: 'Organ', systems, aliases: [], summary: `${name}.`, facts: ['One.', 'Two.'],
  stats: { Location: 'Here', Size: 'Small' }, sizeCm: 20, gen, ...over,
});
const sample = {
  ...real,
  paths: [{ id: 'p1', points: [[0, 10, 0], [0, 12, 0.5], [0, 14, 0]], radius: 0.1 }],
  joints: [],
  bodies: [
    mk('skin', 'Skin', ['integumentary'], { shape: 'skin', pos: [0, 10, 0] }, { pickable: false, sizeCm: 175 }),
    mk('femur', 'Femur', ['skeletal'], { shape: 'bone', from: [1, 10, 0], to: [1, 5.4, 0], r: 0.35 }, { type: 'Bone' }),
    mk('liver', 'Liver', ['digestive'], { shape: 'ellipsoid', pos: [-1.2, 12.5, 0.3], size: [1.6, 1.2, 1.2] }),
    mk('pancreas', 'Pancreas', ['digestive', 'endocrine'], { shape: 'ellipsoid', pos: [0.2, 11.6, 0.3], size: [1.4, 0.4, 0.4] }),
    mk('aorta', 'Aorta', ['circulatory'], { shape: 'tube', path: 'p1' }, { type: 'Vessel' }),
  ],
};
const finite = (box) => [...box.min.toArray(), ...box.max.toArray()].every(Number.isFinite) && !box.isEmpty();
const setup = (data = sample) => {
  const world = new THREE.Group(), scene = new THREE.Scene();
  const topic = createHumanBodyTopic({ THREE, world, scene, tex: () => null, ui: null }, data);
  return { world, scene, topic };
};
const rayAt = (x, y, z = 30) => new THREE.Raycaster(new THREE.Vector3(x, y, z), new THREE.Vector3(0, 0, -1));

// ---- shapes ----
test('shapes: each builder returns a Mesh with a finite, non-empty bounding box', () => {
  const c = createContext(THREE, sample).forItem(sample.bodies[1]);
  const meshes = [
    ellipsoid(c, { pos: [0, 5, 0], size: [2, 1, 1] }),
    bone(c, { from: [0, 0, 0], to: [0, 4, 0], r: 0.3 }),
    spindle(c, { from: [0, 0, 0], to: [1, 4, 0], r: 0.5 }),
    tube(c, { path: 'p1' }),
  ];
  for (const m of meshes) { assert.ok(m.isMesh); assert.ok(finite(new THREE.Box3().setFromObject(m))); }
});
test('shapes: the same geometry key is reused (one BufferGeometry for two calls)', () => {
  const c = createContext(THREE, sample).forItem(sample.bodies[1]);
  const a = bone(c, { from: [0, 0, 0], to: [0, 4, 0], r: 0.3 }), b = bone(c, { from: [1, 0, 0], to: [1, 3, 0], r: 0.2 });
  assert.equal(a.geometry, b.geometry);
});

// ---- panel ----
function fakeDoc() {
  const el = (tag) => ({
    tag, children: [], className: '', textContent: '', dataset: {}, checked: false, hidden: false, listeners: {},
    classList: { has: new Set(), toggle(c) { this.has.has(c) ? this.has.delete(c) : this.has.add(c); }, add(c) { this.has.add(c); }, remove(c) { this.has.delete(c); } },
    append(...k) { this.children.push(...k); }, appendChild(k) { this.children.push(k); return k; },
    replaceChildren(...k) { this.children = k; }, addEventListener(t, f) { this.listeners[t] = f; },
    attrs: {}, setAttribute(k, v) { this.attrs[k] = String(v); },
  });
  return { createElement: el, root: el('div') };
}
test('panel: one row per system, kept in sync, and emptied by destroy', () => {
  const doc = fakeDoc(); const calls = [];
  const p = buildPanel(doc, doc.root, real.systems, { onToggle: (i, v) => calls.push(['t', i, v]), onIsolate: (i) => calls.push(['i', i]), onAll: () => calls.push(['a']) });
  const find = (n, o = []) => { for (const k of n.children) { if (n.tag) o.push(k); find(k, o); } return o; };
  const boxes = find(doc.root).filter((e) => e.tag === 'input');
  assert.equal(boxes.length, real.systems.length);
  p.sync((id) => id === 'skeletal');
  assert.deepEqual(boxes.filter((b) => b.checked).map((b) => b.dataset.system), ['skeletal']);
  boxes[0].checked = true; boxes[0].listeners.change();
  assert.deepEqual(calls[0], ['t', boxes[0].dataset.system, true]);
  p.destroy();
  assert.equal(doc.root.children.length, 0);
});

// ---- topic ----
test('topic: builds with no items, with the skin shell as the only content', () => {
  const { topic, world } = setup({ ...sample, bodies: [sample.bodies[0]] });
  assert.equal(topic.bodies.length, 1);
  let meshes = 0; world.traverse((o) => { if (o.isMesh) meshes++; });
  assert.ok(meshes >= 5, 'the skin shell is several ghost meshes');
});
test('topic: default layers are skin, skeletal and circulatory', () => {
  const { topic } = setup();
  const on = real.systems.map((s) => s.id).filter((id) => topic.isLayerOn(id)).sort();
  assert.deepEqual(on, ['circulatory', 'integumentary', 'skeletal']);
});
test('topic: pick ignores the skin shell and ignores hidden layers', () => {
  const { topic, world } = setup();
  world.updateMatrixWorld(true);
  assert.equal(topic.pick(rayAt(1.2, 14.3, 30)), null, 'the skin shell is in front of the chest but is never picked');
  assert.equal(topic.pick(rayAt(1, 7.7)), 'femur');
  assert.equal(topic.pick(rayAt(-1.2, 12.5)), null, 'liver layer is off');
  topic.setLayer('digestive', true);
  world.updateMatrixWorld(true);   // the renderer does this every frame
  assert.equal(topic.pick(rayAt(-1.2, 12.5)), 'liver');
});
test('topic: reveal turns on a hidden part\'s layer', () => {
  const { topic, world } = setup();
  assert.equal(topic.isItemVisible('liver'), false);
  assert.equal(topic.reveal('liver'), true);
  assert.equal(topic.isItemVisible('liver'), true);
  world.updateMatrixWorld(true);
  assert.equal(topic.pick(rayAt(-1.2, 12.5)), 'liver');
  assert.equal(topic.reveal('nope'), false);
});
test('topic: a part in two systems stays visible while either is on', () => {
  const { topic } = setup();
  topic.setLayer('digestive', true); topic.setLayer('endocrine', true); topic.setLayer('digestive', false);
  assert.equal(topic.isItemVisible('pancreas'), true);
  assert.equal(topic.isItemVisible('liver'), false);
});
test('topic: isolate leaves only that system, and reset restores the default layers', () => {
  const { topic } = setup();
  topic.isolate('digestive');
  assert.equal(topic.isLayerOn('skeletal'), false);
  assert.equal(topic.isItemVisible('liver'), true);
  topic.reset();
  assert.deepEqual(real.systems.map((s) => s.id).filter((id) => topic.isLayerOn(id)).sort(), ['circulatory', 'integumentary', 'skeletal']);
});
test('topic: unknown layer or system ids are refused', () => {
  const { topic } = setup();
  assert.equal(topic.setLayer('nope', true), false);
  assert.equal(topic.isolate('nope'), false);
});
test('topic: dispose removes everything and disposes every geometry and material, twice is safe', () => {
  const { topic, world, scene } = setup();
  topic.setLayer('digestive', true); topic.setLayer('endocrine', true);
  const geos = new Set(), mats = new Set();
  world.traverse((o) => { if (o.geometry) geos.add(o.geometry); if (o.material) mats.add(o.material); });
  let disposed = 0;
  for (const g of [...geos, ...mats]) g.addEventListener('dispose', () => disposed++);
  topic.dispose();
  assert.equal(world.children.length, 0);
  assert.equal(scene.children.length, 0);
  assert.equal(disposed, geos.size + mats.size);
  topic.dispose();
});
test('topic: interface the shell relies on', () => {
  const { topic } = setup();
  assert.equal(topic.id, 'human-body');
  assert.equal(topic.timeControls, false);
  assert.equal(topic.labels, 'selected');
  assert.equal(topic.update(0.016, { paused: false, daysPerSec: 1 }), false);
  assert.deepEqual(topic.infoRows({ stats: { Location: 'Here', Size: 'Small' } }), [['Location', 'Here'], ['Size', 'Small']]);
  assert.ok(topic.focusDistance({ radius: 0.3 }) >= 4);
  assert.equal(topic.ar.scale, 0.05);
  for (const b of topic.bodies) assert.ok(b.def && b.mesh && b.radius > 0);
});

// ---- animation controls (Task 1) ----
test('topic: idle on open; unknown animation ids are refused; tempo steps', () => {
  const { topic } = setup();
  assert.equal(topic.update(0.1), false);
  assert.equal(topic.animate('nope', true), false);
  assert.equal(topic.isAnimating('nope'), false);
  assert.equal(topic.tempo('up'), 2);
  assert.equal(topic.tempo('down'), 1);
  assert.equal(topic.tempo('sideways'), 1);
  assert.doesNotThrow(() => topic.stopAnimations());
});
test('panel: an animation strip of animation toggles (Living body first) and a tempo button, in sync with the animator', () => {
  const doc = fakeDoc(); const calls = [];
  const animations = ANIMATION_META;
  const p = buildPanel(doc, doc.root, real.systems, {
    onToggle() {}, onIsolate() {}, onAll() {}, animations,
    onAnimate: (id, on) => calls.push(['anim', id, on]), onTempo: () => calls.push(['tempo']),
  });
  const find = (n, o = []) => { for (const k of n.children) { o.push(k); find(k, o); } return o; };
  const btns = find(doc.root).filter((e) => e.className === 'tp-anim');
  assert.deepEqual(btns.map((b) => b.dataset.animation), ['living-body', 'heartbeat', 'breathing', 'blood-flow', 'nerve-signals', 'joints', 'walk', 'wave']);
  p.syncAnimations((id) => id === 'heartbeat', 2);
  assert.equal(btns[1].attrs['aria-pressed'], 'true');
  assert.equal(btns[2].attrs['aria-pressed'], 'false');
  btns[1].listeners.click(); assert.deepEqual(calls.pop(), ['anim', 'heartbeat', false]);
  btns[2].listeners.click(); assert.deepEqual(calls.pop(), ['anim', 'breathing', true]);
  const tempo = find(doc.root).find((e) => e.className === 'tp-tempo');
  assert.equal(tempo.textContent, '2x');
  tempo.listeners.click(); assert.deepEqual(calls.pop(), ['tempo']);
});
