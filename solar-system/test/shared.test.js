import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createLayerManager } from '../src/topics/shared/layers.js';
import { buildPanel } from '../src/topics/shared/panel.js';
import { createAnimator } from '../src/topics/shared/animator.js';
import { createStreams } from '../src/topics/shared/streams.js';

const systems = [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }];
const items = [
  { id: 'x', systems: ['a'] },
  { id: 'y', systems: ['b', 'a'] },
  { id: 'z', systems: ['b'], pickable: false },
];
function layers() {
  const shown = new Map();
  const built = [];
  const m = createLayerManager({ systems, items, build: (i) => built.push(i.id), setVisible: (i, v) => shown.set(i.id, v) });
  return { m, shown, built };
}

test('layers: a layer builds its parts lazily and shows them', () => {
  const { m, built, shown } = layers();
  assert.deepEqual(built, []);
  assert.equal(m.setLayer('a', true), true);
  assert.deepEqual(built, ['x', 'y']);
  assert.equal(shown.get('x'), true);
  assert.equal(m.isItemVisible('z'), false);
});
test('layers: a part stays visible while any of its layers is on', () => {
  const { m } = layers();
  m.showAll();
  m.setLayer('b', false);
  assert.equal(m.isItemVisible('y'), true);
  m.setLayer('a', false);
  assert.equal(m.isItemVisible('y'), false);
});
test('layers: isolate shows one layer, unknown layers are refused, unpickable parts are not listed', () => {
  const { m } = layers();
  m.showAll();
  assert.equal(m.isolate('nope'), false);
  m.isolate('b');
  assert.equal(m.isOn('a'), false);
  assert.deepEqual(m.visibleIds().sort(), ['y']);
});
test('layers: reveal turns on a hidden part\'s home layer', () => {
  const { m } = layers();
  assert.equal(m.reveal('y'), true);
  assert.equal(m.isOn('b'), true);
  assert.equal(m.reveal('missing'), false);
});

test('animator: idle returns false, a running module returns true and stops cleanly', () => {
  const log = [];
  const mod = { id: 'm', start: () => log.push('start'), stop: () => log.push('stop'), update: (dt, t, tempo) => log.push(`u${tempo}`) };
  const a = createAnimator({ modules: [mod] });
  assert.equal(a.update(0.1), false);
  assert.equal(a.start('m'), true);
  assert.equal(a.isRunning('m'), true);
  assert.equal(a.update(0.1), true);
  a.faster();
  a.update(0.1);
  assert.deepEqual(log, ['start', 'u1', 'u2']);
  a.stopAll();
  assert.equal(a.update(0.1), false);
  assert.equal(log.at(-1), 'stop');
  assert.equal(a.start('nope'), false);
});

test('panel: builds a row per layer and reports toggles and animation presses', () => {
  const mk = (tag) => ({
    tag, children: [], className: '', dataset: {}, listeners: {}, attrs: {},
    append(...c) { this.children.push(...c); }, replaceChildren(...c) { this.children = c; },
    addEventListener(n, f) { this.listeners[n] = f; }, setAttribute(k, v) { this.attrs[k] = v; },
    classList: { toggle() {} },
  });
  const doc = { createElement: mk };
  const panel = mk('div');
  const calls = [];
  const p = buildPanel(doc, panel, [{ id: 'a', name: 'A', colour: '#fff' }], {
    onToggle: (...a) => calls.push(['toggle', ...a]), onIsolate: (...a) => calls.push(['iso', ...a]), onAll: () => calls.push(['all']),
    animations: [{ id: 'run', label: 'Run' }], onAnimate: (...a) => calls.push(['anim', ...a]),
  });
  const find = (n, pred) => { const out = []; (function w(x) { if (pred(x)) out.push(x); x.children.forEach(w); })(n); return out; };
  find(panel, (x) => x.dataset.animation === 'run')[0].listeners.click();
  find(panel, (x) => x.dataset.system === 'a')[0].listeners.change();
  assert.deepEqual(calls[0], ['anim', 'run', true]);
  assert.equal(calls[1][0], 'toggle');
  p.sync(() => true);
  p.syncAnimations(() => true, 2);
  p.destroy();
  assert.equal(panel.children.length, 0);
});

test('streams: particles are one mesh, hide when invisible, and dispose removes the mesh', () => {
  const parent = new THREE.Group();
  const s = createStreams(THREE, parent, [{ id: 's', points: [[0, 0, 0], [10, 0, 0]], count: 2, speed: 5, size: 1, colour: 0xffffff, isVisible: () => true }]);
  assert.equal(parent.children.length, 1);
  assert.equal(s.count, 2);
  s.update(0.5);
  s.dispose();
  assert.equal(parent.children.length, 0);
});
