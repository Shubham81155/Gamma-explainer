import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { createHumanBodyTopic } from '../src/topics/human-body/index.js';
import { ANIMATION_META } from '../src/topics/human-body/anim/index.js';

const real = JSON.parse(readFileSync(new URL('../src/data/human-body.json', import.meta.url), 'utf8'));
const open = () => {
  const world = new THREE.Group(), scene = new THREE.Scene();
  const topic = createHumanBodyTopic({ THREE, world, scene, tex: () => null, ui: null }, real);
  const anchor = (id) => topic.bodies.find((b) => b.def.id === id).mesh;
  return { topic, world, anchor };
};
const run = (topic, s, dt = 0.05) => { for (let t = 0; t < s - 1e-9; t += dt) topic.update(dt); };
const streams = (world) => { const o = []; world.traverse((x) => { if (x.isInstancedMesh && x.name.startsWith('stream:')) o.push(x); }); return o; };
const KIDS = ['heartbeat', 'breathing', 'blood-flow'];

test('the Living body is the first button, and starting it runs heart, breathing and blood together with what they need visible', () => {
  assert.equal(ANIMATION_META[0].id, 'living-body');
  const { topic } = open();
  topic.setLayer('circulatory', false);
  assert.equal(topic.animate('living-body', true), true);
  for (const id of ['living-body', ...KIDS]) assert.equal(topic.isAnimating(id), true, id);
  assert.equal(topic.isLayerOn('circulatory'), true);
  assert.equal(topic.update(0.05), true);
});
test('stopping one child leaves the others and the composite running', () => {
  const { topic } = open(); topic.animate('living-body', true);
  topic.animate('heartbeat', false);
  assert.equal(topic.isAnimating('breathing'), true); assert.equal(topic.isAnimating('blood-flow'), true); assert.equal(topic.isAnimating('living-body'), true);
});
test('when the last child is stopped the composite ends itself and the body goes idle', () => {
  const { topic } = open(); topic.animate('living-body', true);
  KIDS.forEach((id) => topic.animate(id, false));
  topic.update(0.05);
  assert.equal(topic.isAnimating('living-body'), false);
  assert.equal(topic.update(0.05), false);
});
test('stopping the composite stops only the children it started', () => {
  const { topic } = open(); topic.animate('heartbeat', true);
  topic.animate('living-body', true); topic.animate('living-body', false);
  assert.equal(topic.isAnimating('heartbeat'), true, 'the heart was already beating, so it stays');
  assert.equal(topic.isAnimating('breathing'), false); assert.equal(topic.isAnimating('blood-flow'), false);
});
test('the blood pulses with the heart while the Living body runs', () => {
  const { topic, world } = open(); topic.animate('living-body', true);
  const m = () => streams(world).find((x) => x.name === 'stream:blood-flow');
  const big = () => { const mm = new THREE.Matrix4(); let max = 0; for (let i = 0; i < m().count / 3; i++) { m().getMatrixAt(i, mm); max = Math.max(max, mm.elements[0]); } return max; };
  topic.update(0.001); const peak = big(); run(topic, 0.4167, 0.0167);
  assert.ok(peak > big() * 1.4, `peak ${peak} vs ${big()}`);
});
test('stopAnimations after a Living body leaves nothing behind', () => {
  const { topic, world, anchor } = open(); topic.animate('living-body', true); run(topic, 3);
  topic.stopAnimations();
  assert.equal(streams(world).length, 0);
  assert.deepEqual(anchor('heart').scale.toArray(), [1, 1, 1]); assert.deepEqual(anchor('right-lung').scale.toArray(), [1, 1, 1]);
  assert.equal(topic.update(0.05), false);
});
