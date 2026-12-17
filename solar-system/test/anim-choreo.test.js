import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { createHumanBodyTopic } from '../src/topics/human-body/index.js';
import { walkAngles, waveAngles } from '../src/topics/human-body/anim/choreo.js';
import { envelope } from '../src/topics/human-body/anim/joints.js';

const real = JSON.parse(readFileSync(new URL('../src/data/human-body.json', import.meta.url), 'utf8'));
const open = () => {
  const world = new THREE.Group(), scene = new THREE.Scene();
  return { topic: createHumanBodyTopic({ THREE, world, scene, tex: () => null, ui: null }, real), world };
};
const run = (topic, s, dt = 0.05) => { for (let t = 0; t < s - 1e-9; t += dt) topic.update(dt); };
const get = (list, id, side) => list.find((a) => a.id === id && a.side === side)?.deg;
const range = (id) => real.joints.find((j) => j.id === id).rangeDeg;
const phases = Array.from({ length: 50 }, (_, i) => i / 50);

test('envelope: smooth rise, a held peak, smooth fall, zero at both ends', () => {
  assert.equal(envelope(0), 0); assert.equal(envelope(0.5), 1); assert.equal(envelope(1), 0); assert.equal(envelope(0.35), 1);
  assert.ok(Math.abs(envelope(0.01)) < 0.01, 'starts with no jolt');
  assert.ok(Math.abs(1 - envelope(0.99)) > 0.98, 'ends with no jolt');
  const held = Array.from({ length: 1001 }, (_, i) => envelope(i / 1000)).filter((v) => v >= 0.95).length / 1001;
  assert.ok(held >= 0.25, `holds the peak ${held}`);
  let prev = 0; for (let u = 0; u <= 0.35; u += 0.01) { assert.ok(envelope(u) >= prev - 1e-12); prev = envelope(u); }
});
test('a knee bend now reaches at least 85 degrees (70% of its range, capped at 90)', () => {
  const { topic } = open(); topic.joint('knee', 'left'); run(topic, 1.0);
  assert.ok(topic.rig.angle('knee-joint', 'left') >= 85, `${topic.rig.angle('knee-joint', 'left')}`);
});
test('walk: opposite hips, opposite arm to leg, knees only flex, periodic, inside every range', () => {
  const q = walkAngles(0.25);
  assert.equal(get(q, 'hip-joint', 'left'), 25); assert.equal(get(q, 'hip-joint', 'right'), -25);
  assert.ok(get(q, 'shoulder-joint', 'left') < 0 && get(q, 'hip-joint', 'left') > 0, 'left arm back while left leg forward');
  const a = walkAngles(0), b = walkAngles(1);
  a.forEach((x, i) => assert.ok(Math.abs(x.deg - b[i].deg) < 1e-9));
  let maxKnee = 0;
  for (const ph of phases) for (const { id, deg } of walkAngles(ph)) {
    const [lo, hi] = range(id); assert.ok(deg >= lo && deg <= hi, `${id} ${deg}`);
    if (id === 'knee-joint') { assert.ok(deg >= 0); maxKnee = Math.max(maxKnee, deg); }
  }
  assert.ok(maxKnee >= 30, `knee ${maxKnee}`);
});
test('wave: the right arm stays raised, the elbow swings 40+ degrees, the left side stays at rest, all in range', () => {
  let lo = 1e9, hi = -1e9;
  for (const ph of phases) for (const { id, side, deg } of waveAngles(ph)) {
    const [a, b] = range(id); assert.ok(deg >= a && deg <= b, `${id} ${deg}`);
    if (id === 'shoulder-joint' && side === 'right') assert.ok(deg >= 120, `shoulder ${deg}`);
    if (id === 'elbow-joint' && side === 'right') { lo = Math.min(lo, deg); hi = Math.max(hi, deg); }
    if (side === 'left') assert.equal(deg, 0);
  }
  assert.ok(hi - lo >= 40, `elbow spans ${hi - lo}`);
});
test('walking isolates the skeleton, moves both legs in antiphase, and stopping restores rest and the earlier layers', () => {
  const { topic } = open();
  assert.equal(topic.isLayerOn('circulatory'), true);
  topic.animate('walk', true); run(topic, 0.9);
  assert.equal(topic.isLayerOn('skeletal'), true); assert.equal(topic.isLayerOn('circulatory'), false);
  const l = topic.rig.angle('hip-joint', 'left'), r = topic.rig.angle('hip-joint', 'right');
  assert.ok(Math.abs(l) > 5 && l * r < 0, `hips ${l} ${r}`);
  topic.animate('walk', false);
  assert.equal(topic.rig.isRest(), true); assert.equal(topic.isLayerOn('circulatory'), true); assert.equal(topic.update(0.05), false);
});
test('layers the user changes during a walk stay theirs when it stops (Phase C ownership)', () => {
  const { topic } = open();
  topic.animate('walk', true); run(topic, 0.5);
  topic.setLayer('muscular', true);
  topic.animate('walk', false);
  assert.equal(topic.isLayerOn('circulatory'), false); assert.equal(topic.isLayerOn('muscular'), true);
});
test('walk, wave and joints take turns: starting one stops the others', () => {
  const { topic } = open();
  topic.animate('walk', true); topic.animate('wave', true);
  assert.equal(topic.isAnimating('walk'), false); assert.equal(topic.isAnimating('wave'), true);
  topic.joint('elbow', 'left');
  assert.equal(topic.isAnimating('wave'), false); assert.equal(topic.isAnimating('joints'), true);
  topic.animate('walk', true); assert.equal(topic.isAnimating('joints'), false);
  topic.animate('joints', true); assert.equal(topic.isAnimating('walk'), false);
  topic.stopAnimations(); assert.equal(topic.rig.isRest(), true); assert.equal(topic.update(0.05), false);
});

// ---- final review fixes ----
for (const kind of ['walk', 'wave']) {
  test(`a single bend while ${kind === 'walk' ? 'walking' : 'waving'} is one bend, not the endless joint demo`, () => {
    const { topic } = open();
    topic.animate(kind, true); run(topic, 0.5);
    topic.joint('elbow', 'right'); run(topic, 4);
    assert.equal(topic.isAnimating('joints'), false, 'the single bend ended');
    assert.equal(topic.rig.isRest(), true); assert.equal(topic.update(0.05), false);
  });
}
test('picking a part while walking or waving ends the performance (a swinging bone would rock the camera)', () => {
  for (const kind of ['walk', 'wave']) {
    const { topic } = open();
    topic.animate(kind, true); run(topic, 0.5);
    assert.equal(topic.reveal('tibia'), true);
    assert.equal(topic.isAnimating(kind), false); assert.equal(topic.rig.isRest(), true);
  }
});
