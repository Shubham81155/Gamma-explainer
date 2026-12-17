import test from 'node:test';
import assert from 'node:assert/strict';
import { createLayerManager } from '../src/topics/human-body/layers.js';

const systems = ['skeletal', 'digestive', 'endocrine', 'integumentary'].map((id) => ({ id }));
const items = [
  { id: 'femur', systems: ['skeletal'] },
  { id: 'liver', systems: ['digestive'] },
  { id: 'pancreas', systems: ['digestive', 'endocrine'] },
  { id: 'thyroid', systems: ['endocrine'] },
  { id: 'skin', systems: ['integumentary'], pickable: false },
];
function setup() {
  const built = [], shown = new Map();
  const m = createLayerManager({
    systems, items,
    build: (it) => { built.push(it.id); return {}; },
    setVisible: (it, v) => shown.set(it.id, v),
  });
  return { m, built, shown };
}

test('nothing is built until a layer is turned on', () => {
  const { m, built } = setup();
  assert.deepEqual(built, []);
  assert.deepEqual(m.visibleIds(), []);
});
test('turning a layer on builds only the items in that system, once', () => {
  const { m, built } = setup();
  m.setLayer('digestive', true);
  assert.deepEqual(built.sort(), ['liver', 'pancreas']);
  m.setLayer('digestive', true);
  assert.equal(built.length, 2);
});
test('turning it off and on again does not rebuild', () => {
  const { m, built } = setup();
  m.setLayer('skeletal', true); m.setLayer('skeletal', false); m.setLayer('skeletal', true);
  assert.deepEqual(built, ['femur']);
});
test('a multi-system item stays visible while either system is on', () => {
  const { m, shown } = setup();
  m.setLayer('digestive', true); m.setLayer('endocrine', true);
  m.setLayer('digestive', false);
  assert.equal(shown.get('pancreas'), true);
  assert.equal(shown.get('liver'), false);
  assert.ok(m.isItemVisible('pancreas'));
  m.setLayer('endocrine', false);
  assert.equal(shown.get('pancreas'), false);
});
test('isolate shows only that system and turns every other layer off', () => {
  const { m } = setup();
  m.showAll();
  m.isolate('endocrine');
  assert.deepEqual(m.visibleIds().sort(), ['pancreas', 'thyroid']);
  assert.equal(m.isOn('skeletal'), false);
  assert.equal(m.isOn('endocrine'), true);
});
test('isolate keeps a shared item visible if it belongs to the isolated system', () => {
  const { m } = setup();
  m.isolate('digestive');
  assert.ok(m.isItemVisible('pancreas'));
  assert.ok(!m.isItemVisible('thyroid'));
});
test('showAll turns every layer on and builds the rest', () => {
  const { m, built } = setup();
  m.showAll();
  assert.equal(built.length, items.length);
  assert.ok(systems.every((s) => m.isOn(s.id)));
});
test('reveal turns on the home system if none of the item systems is on, and is a no-op otherwise', () => {
  const { m } = setup();
  assert.equal(m.reveal('liver'), true);
  assert.ok(m.isOn('digestive'));
  m.setLayer('endocrine', true);
  assert.equal(m.reveal('pancreas'), true);          // endocrine already on: nothing changes
  assert.equal(m.isOn('digestive'), true);
  m.setLayer('digestive', false);
  assert.equal(m.reveal('pancreas'), true);
  assert.equal(m.isOn('digestive'), false);
});
test('reveal of an unknown id returns false', () => assert.equal(setup().m.reveal('nope'), false));
test('visibleIds lists exactly the visible items', () => {
  const { m } = setup();
  m.setLayer('skeletal', true); m.setLayer('endocrine', true);
  assert.deepEqual(m.visibleIds().sort(), ['femur', 'pancreas', 'thyroid']);
});
test('an item with pickable false is never in visibleIds but is still revealed', () => {
  const { m, shown } = setup();
  assert.equal(m.reveal('skin'), true);
  assert.equal(shown.get('skin'), true);
  assert.ok(m.isItemVisible('skin'));
  assert.ok(!m.visibleIds().includes('skin'));
});
