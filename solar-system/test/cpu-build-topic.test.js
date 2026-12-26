import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { createCpuTopic } from '../src/topics/cpu/index.js';

const read = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8'));
const data = read('../src/data/cpu.json'), buildData = read('../src/data/cpu-build.json');

// A tiny DOM: enough for the layer panel and the build panel.
class El {
  constructor(tag) { this.tag = tag; this.children = []; this.className = ''; this.dataset = {}; this.listeners = {}; this.attrs = {}; this.textContent = ''; this.style = ''; this.classList = { add: (c) => { this.className += ` ${c}`; }, remove() {}, toggle() {}, contains: () => false }; }
  append(...c) { this.children.push(...c); } replaceChildren(...c) { this.children = c; }
  addEventListener(t, fn) { this.listeners[t] = fn; } setAttribute(k, v) { this.attrs[k] = v; }
  click() { this.listeners.click?.(); }
  querySelector(sel) { return this.find((e) => e.className.split(' ').includes(sel.slice(1))); }
  find(fn) { if (fn(this)) return this; for (const c of this.children) { const r = c.find?.(fn); if (r) return r; } return null; }
}
const doc = { createElement: (t) => new El(t) };

function open(extraUi = {}) {
  const world = new THREE.Group(), scene = new THREE.Scene(); scene.add(world);
  const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 500); camera.position.set(0, 40, 0);
  const panel = new El('div'); panel.ownerDocument = doc;
  const topic = createCpuTopic({ THREE, world, scene, camera, ui: { panel, showCaption() {}, layersChanged() {}, ...extraUi } }, data, buildData);
  return { topic, panel };
}
const visible = (t, id) => t.isItemVisible(id);

test('explore view is unchanged until Build starts, and offers a Build button', () => {
  const { topic, panel } = open();
  assert.ok(panel.find((e) => e.className === 'tp-buildbtn'));
  assert.equal(topic.build.active(), false);
  assert.equal(visible(topic, 'alu'), true);
  topic.dispose();
});

test('Build starts with a bare board: no CPU, cooler or RAM, but socket and slots', () => {
  const { topic } = open();
  topic.build.start();
  for (const id of ['socket', 'ram-slot-1', 'motherboard', 'atx-24pin']) assert.equal(visible(topic, id), true, id);
  for (const id of ['lid', 'die', 'heatsink', 'ram', 'alu']) assert.equal(visible(topic, id), false, id);
  topic.dispose();
});

test('placing in order reveals parts; a wrong placement reveals nothing', () => {
  const { topic } = open();
  topic.build.start();
  assert.equal(topic.build.place('cooler').ok, false);
  assert.equal(visible(topic, 'heatsink'), false);
  assert.equal(topic.build.place('cpu').ok, true);
  assert.equal(visible(topic, 'lid'), true);
  assert.equal(topic.build.place('ram-a', 'ram-slot-4').ok, false);
  assert.equal(visible(topic, 'ram'), false);
  topic.build.place('paste'); topic.build.place('cooler');
  assert.equal(visible(topic, 'heatsink') && visible(topic, 'fan'), true);
  topic.dispose();
});

test('clicking a board part places the held part; undo removes it', () => {
  const { topic } = open();
  topic.build.start();
  assert.equal(topic.onSelect('socket'), true);          // nothing held: socket is the next target, so the CPU goes in
  assert.equal(visible(topic, 'lid'), true);
  assert.equal(topic.build.undo(), true);
  assert.equal(visible(topic, 'lid'), false);
  topic.dispose();
});

test('exit restores the explore view; power on exits and starts the animation', () => {
  const { topic } = open();
  topic.build.start();
  for (const s of buildData.steps) topic.build.place(s.id);
  assert.equal(topic.build.complete(), true);
  assert.equal(topic.build.powerOn(), true);
  assert.equal(topic.build.active(), false);
  assert.equal(topic.isRunning('fetch-execute'), true);
  assert.equal(visible(topic, 'alu'), true);
  topic.stopAnimations();
  topic.build.start();
  topic.build.exit();
  assert.equal(visible(topic, 'alu'), true);
  assert.equal(topic.onSelect('socket'), false);          // build mode is off: clicks behave normally
  topic.dispose();
});

test('power on is refused until the build is complete', () => {
  const { topic } = open();
  topic.build.start();
  assert.equal(topic.build.powerOn(), false);
  assert.equal(topic.build.active(), true);
  topic.dispose();
});

test('outlines of finished steps are hidden by the parts on top; the guides for the next step show through', () => {
  const { topic } = open();
  const outlines = () => topic.bodies.flatMap((b) => b.mesh.children.filter((o) => o.userData.highlight)
    .map((o) => ({ id: b.def.id, kind: o.userData.highlight, depthTest: o.material.depthTest })));
  topic.build.start();
  topic.build.place('cpu');
  assert.deepEqual(outlines().filter((o) => o.id === 'socket'), [{ id: 'socket', kind: 'done', depthTest: true }]);
  assert.deepEqual(outlines().filter((o) => o.kind === 'ghost'), [{ id: 'lid', kind: 'ghost', depthTest: false }]);
  topic.build.undo();
  assert.equal(outlines().some((o) => o.kind === 'done'), false);
  topic.build.place('atx'); topic.build.place('eps');     // no part is drawn for a cable, so its outline is the only sign it is in
  assert.deepEqual(outlines().filter((o) => o.kind === 'done').map((o) => [o.id, o.depthTest]).sort(), [['atx-24pin', false], ['cpu-power-8pin', false]]);
  topic.build.exit();
  assert.deepEqual(outlines(), []);
  topic.setSelected('memory-bus');                        // bus routes in explore still show through what covers them
  assert.ok(outlines().filter((o) => o.kind === 'route').every((o) => o.depthTest === false));
  topic.dispose();
});

test('starting a build clears a bus route left lit in explore', () => {
  const { topic } = open();
  topic.setSelected('memory-bus');
  topic.build.start();
  assert.deepEqual(topic.highlighted().route, []);
  topic.dispose();
});

test('Build mode uses the explore board itself, framed beside its panel, and gives the view back on exit', () => {
  const calls = [];
  const { topic } = open({ frameView: (_t, _d, _s, o) => calls.push(o?.beside ? 'beside' : 'frame'), releaseView: () => calls.push('release') });
  assert.equal(buildData.board, undefined, 'no second board to load');
  calls.length = 0;
  topic.build.start();
  assert.deepEqual(calls.at(-1), 'beside');
  topic.build.exit();
  assert.equal(calls.at(-1), 'release');
  topic.dispose();
});
