import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { beatScale, breathAmount, createHeartbeat } from '../src/topics/human-body/anim/pulse.js';
import { createHumanBodyTopic } from '../src/topics/human-body/index.js';

const real = JSON.parse(readFileSync(new URL('../src/data/human-body.json', import.meta.url), 'utf8'));
const open = () => {
  const world = new THREE.Group(), scene = new THREE.Scene();
  const topic = createHumanBodyTopic({ THREE, world, scene, tex: () => null, ui: null }, real);
  const anchor = (id) => topic.bodies.find((b) => b.def.id === id).mesh;
  return { topic, world, anchor };
};
const run = (topic, seconds, dt = 0.05) => { for (let t = 0; t < seconds - 1e-9; t += dt) topic.update(dt); };

test('beatScale: a "lub" at phase 0, a smaller "dub" at 0.25, exactly 1 between and never below 1', () => {
  assert.ok(beatScale(0) > 1.2 && beatScale(0) < 1.25);
  assert.ok(beatScale(0.25) > 1.08 && beatScale(0.25) < 1.12 && beatScale(0.25) < beatScale(0));
  assert.equal(beatScale(0.4), 1);
  assert.equal(beatScale(0.7), 1);
  for (let i = 0; i < 200; i++) assert.ok(beatScale(i / 200) >= 1);
});
test('breathAmount: 0 at the start of the cycle, 1 at the middle', () => {
  assert.equal(breathAmount(0), 0);
  assert.ok(Math.abs(breathAmount(0.5) - 1) < 1e-12);
});

test('heartbeat: starting shows the heart even from another layer, scales the heart anchor, and stop restores it exactly', () => {
  const { topic, anchor } = open();
  topic.isolate('digestive');
  assert.equal(topic.isItemVisible('heart'), false);
  assert.equal(topic.animate('heartbeat', true), true);
  assert.equal(topic.isItemVisible('heart'), true, 'the heart is shown');
  assert.equal(topic.isLayerOn('circulatory'), true);
  assert.equal(topic.isAnimating('heartbeat'), true);
  let max = 1;
  for (let i = 0; i < 20; i++) { assert.equal(topic.update(0.05), true); max = Math.max(max, anchor('heart').scale.x); }
  assert.ok(max > 1.05, `heart grew to ${max}`);
  assert.equal(topic.animate('heartbeat', false), true);
  assert.deepEqual(anchor('heart').scale.toArray(), [1, 1, 1]);
  assert.equal(topic.update(0.05), false, 'idle again');
});
test('breathing: lungs grow and the diaphragm drops at mid-cycle; stop restores both exactly', () => {
  const { topic, anchor } = open();
  const rest = anchor('diaphragm').position.clone();
  assert.equal(topic.animate('breathing', true), true);
  assert.equal(topic.isItemVisible('right-lung') && topic.isItemVisible('left-lung') && topic.isItemVisible('diaphragm'), true);
  run(topic, 2);
  assert.ok(anchor('right-lung').scale.x > 1.07 && anchor('left-lung').scale.y > 1.07);
  assert.ok(anchor('diaphragm').position.y < rest.y - 0.3);
  topic.animate('breathing', false);
  assert.deepEqual(anchor('right-lung').scale.toArray(), [1, 1, 1]);
  assert.deepEqual(anchor('left-lung').scale.toArray(), [1, 1, 1]);
  assert.deepEqual(anchor('diaphragm').position.toArray(), rest.toArray());
});
test('breathing: tempo 2 reaches full inhale in half the time', () => {
  const { topic, anchor } = open();
  topic.tempo('up');
  topic.animate('breathing', true);
  run(topic, 1);
  assert.ok(anchor('right-lung').scale.x > 1.07);
});
test('pulse: Reset view and leaving the topic stop the animation and restore the parts', () => {
  const { topic, anchor } = open();
  topic.animate('heartbeat', true); topic.animate('breathing', true);
  run(topic, 0.3);
  topic.reset();
  assert.equal(topic.isAnimating('heartbeat') || topic.isAnimating('breathing'), false);
  assert.deepEqual(anchor('heart').scale.toArray(), [1, 1, 1]);
  assert.equal(topic.update(0.05), false);
  topic.animate('breathing', true); run(topic, 1);
  topic.dispose();
  assert.equal(topic.isAnimating('breathing'), false);
});
test('pulse: a body without a heart or lungs still starts and stops without throwing', () => {
  const world = new THREE.Group(), scene = new THREE.Scene();
  const topic = createHumanBodyTopic({ THREE, world, scene, tex: () => null, ui: null }, { ...real, bodies: real.bodies.filter((b) => b.id === 'skin') });
  assert.equal(topic.animate('heartbeat', true), true);
  assert.doesNotThrow(() => run(topic, 0.5));
  assert.doesNotThrow(() => topic.animate('heartbeat', false));
});

// ---- polish: no jump when the tempo changes ----
test('breathing and heartbeat do not jump when the tempo changes mid-run', () => {
  const { topic, anchor } = open();
  topic.animate('breathing', true); topic.animate('heartbeat', true);
  run(topic, 10.3);
  for (const step of ['up', 'down']) {
    const lung = anchor('right-lung').scale.x, heart = anchor('heart').scale.x;
    topic.tempo(step); topic.update(0.016);
    assert.ok(Math.abs(anchor('right-lung').scale.x - lung) < 0.01, `lung jumped ${lung} -> ${anchor('right-lung').scale.x}`);
    assert.ok(Math.abs(anchor('heart').scale.x - heart) < 0.03, `heart jumped ${heart} -> ${anchor('heart').scale.x}`);
  }
});
test('a running animation whose parts are all hidden does not keep the scene redrawing', () => {
  const { topic } = open();
  topic.animate('heartbeat', true);
  assert.equal(topic.update(0.05), true);
  topic.setLayer('circulatory', false);
  assert.equal(topic.update(0.05), false, 'the heart is hidden: nothing to draw');
  topic.setLayer('circulatory', true);
  assert.equal(topic.update(0.05), true);
  topic.animate('heartbeat', false);
  topic.animate('breathing', true);
  topic.isolate('digestive');
  assert.equal(topic.update(0.05), false, 'lungs and diaphragm are all hidden again');
});

// ---- round 2: stronger, linked ----
test('beatScale is exactly 1 at phase 0.6', () => assert.equal(beatScale(0.6), 1));
test('the heart reaches at least 1.2x within the first 0.9 s', () => {
  const { topic, anchor } = open(); topic.animate('heartbeat', true);
  let max = 1; for (let t = 0; t < 0.9; t += 0.02) { topic.update(0.02); max = Math.max(max, anchor('heart').scale.x); }
  assert.ok(max >= 1.2, `max ${max}`);
});
test('vitals.beat is 1 at the lub, low between beats, and 0 after stop', () => {
  const vitals = { beat: 0 }, heart = new THREE.Group();
  const h = createHeartbeat({ anchors: new Map([['heart', heart]]), layers: { isItemVisible: () => true }, vitals });
  h.start(); h.update(0, 0, 1);
  assert.equal(vitals.beat, 1);
  h.update(0.5 * 60 / 72 - 0, 0, 1);                       // phase 0.5
  assert.ok(vitals.beat < 0.05, `beat ${vitals.beat}`);
  h.stop(); assert.equal(vitals.beat, 0);
});
test('a full breath lifts the lungs 1.13x, the ribs and the skin shell, and stopping restores every rest value exactly', () => {
  const { topic, anchor } = open();
  topic.setLayer('skeletal', true); topic.setLayer('integumentary', true);
  const ribs = anchor('ribs').position.clone(), skin = anchor('skin').scale.clone(), sternum = anchor('sternum').position.clone();
  topic.animate('breathing', true); run(topic, 2.0);          // half of the 4 s cycle: fully in
  assert.ok(anchor('right-lung').scale.x >= 1.13, `lung ${anchor('right-lung').scale.x}`);
  assert.ok(anchor('ribs').position.y >= ribs.y + 0.2, 'ribs rise');
  assert.ok(anchor('sternum').position.y >= sternum.y + 0.2, 'sternum rises');
  assert.ok(anchor('skin').scale.y > 1 && anchor('skin').scale.y < 1.02 && anchor('skin').scale.z > anchor('skin').scale.y, 'skin swells a little');
  topic.animate('breathing', false);
  assert.deepEqual(anchor('ribs').position.toArray(), ribs.toArray());
  assert.deepEqual(anchor('sternum').position.toArray(), sternum.toArray());
  assert.deepEqual(anchor('skin').scale.toArray(), skin.toArray());
  assert.equal(topic.update(0.05), false);
});
