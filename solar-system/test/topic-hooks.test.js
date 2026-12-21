import test from 'node:test';
import assert from 'node:assert/strict';
import { pickBody, showLabel } from '../src/topic-hooks.js';

const mesh = (id) => ({ userData: { id } });
const bodies = [{ mesh: mesh('a') }, { mesh: mesh('b') }];
// A fake raycaster: intersectObjects(objects, recursive) hits the object whose id is `hitId`, if it is among them.
const caster = (hitId) => ({
  calls: [],
  intersectObjects(objs, rec) { this.calls.push(rec); const o = objs.find((x) => x.userData.id === hitId); return o ? [{ object: o }] : []; },
});

test('pickBody falls back to the body meshes when the topic has no pick', () => {
  const r = caster('b');
  assert.equal(pickBody({}, bodies, r), 'b');
  assert.deepEqual(r.calls, [false]);
});
test('pickBody uses topic.pick when present and returns its id', () => {
  const r = caster('a');
  assert.equal(pickBody({ pick: (given) => (given === r ? 'liver' : null) }, bodies, r), 'liver');
});
test('pickBody returns null when nothing is hit', () => {
  assert.equal(pickBody({}, bodies, caster('zzz')), null);
  assert.equal(pickBody({ pick: () => null }, bodies, caster('a')), null);
});
test('pickBody with no active topic returns null', () => assert.equal(pickBody(null, bodies, caster('a')), null));
test('showLabel shows every label by default', () => {
  assert.equal(showLabel({}, bodies[0], bodies[1]), true);
  assert.equal(showLabel({ labels: 'all' }, bodies[0], null), true);
});
test('showLabel in selected mode shows only the selected body', () => {
  const t = { labels: 'selected' };
  assert.equal(showLabel(t, bodies[0], bodies[0]), true);
  assert.equal(showLabel(t, bodies[0], bodies[1]), false);
  assert.equal(showLabel(t, bodies[0], null), false);
});

import { labelState } from '../src/topic-hooks.js';
test('labelState: a topic without labelInfo keeps the old rules', () => {
  const body = { radius: 2 };
  assert.deepEqual(labelState({}, body, null, null, 10), { show: true, priority: 1 });
  assert.equal(labelState({}, body, null, null, 2).show, false, 'too close to the body');
  assert.equal(labelState({ labels: 'selected' }, body, null, null, 10).show, false);
  assert.equal(labelState({ labels: 'selected' }, body, body, null, 10).show, true);
});
test('labelState: labelInfo decides, and the selected body is always shown', () => {
  const body = { radius: 2 };
  const topic = { labelInfo: () => ({ show: false, priority: 3 }) };
  assert.equal(labelState(topic, body, null, null, 10).show, false);
  assert.equal(labelState(topic, body, body, null, 10).show, true);
  assert.ok(labelState(topic, body, body, null, 10).priority >= 1000);
  assert.equal(labelState({ labelInfo: () => null }, body, null, null, 10).show, false);
  assert.deepEqual(labelState({ labelInfo: () => ({ show: true, priority: 7 }) }, body, null, null, 10), { show: true, priority: 7 });
});
