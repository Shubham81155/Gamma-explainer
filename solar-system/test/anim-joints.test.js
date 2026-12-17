import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { createHumanBodyTopic } from '../src/topics/human-body/index.js';

const real = JSON.parse(readFileSync(new URL('../src/data/human-body.json', import.meta.url), 'utf8'));
const joint = (id) => real.joints.find((j) => j.id === id);
const open = (ui = null) => {
  const world = new THREE.Group(), scene = new THREE.Scene();
  const topic = createHumanBodyTopic({ THREE, world, scene, tex: () => null, ui }, real);
  topic.isolate('skeletal');                      // the skeleton is built, as it is whenever a pose starts
  return { topic, world };
};
const run = (topic, seconds, dt = 0.1) => { for (let t = 0; t < seconds - 1e-9; t += dt) topic.update(dt); };
// World position of a point given in a part's local (left-side) coordinates.
const probe = (topic, world, id, side, p) => {
  const g = topic.poseGroup(id, side), o = new THREE.Object3D();
  o.position.set(...p); g.add(o); world.updateMatrixWorld(true);
  const v = new THREE.Vector3(); o.getWorldPosition(v); g.remove(o);
  return v;
};
const near = (a, b, eps = 1e-6) => assert.ok(a.distanceTo(b) < eps, `${a.toArray()} != ${b.toArray()}`);
const HAND = [2.95, 9.3, 0.2], FOOT = [1.1, 1.2, 0.2], CHEEK = [0.9, 18.3, 0.6];
const S = (v) => new THREE.Vector3(-v.x, v.y, v.z);
const rot = (j, deg) => { const [x, y, z] = j.axis; return new THREE.Matrix4().makeRotationAxis(new THREE.Vector3(x, y, z).normalize(), THREE.MathUtils.degToRad(deg * (j.direction ?? 1))); };
const about = (j, deg) => { const p = new THREE.Vector3(...j.pivot); return new THREE.Matrix4().makeTranslation(p.x, p.y, p.z).multiply(rot(j, deg)).multiply(new THREE.Matrix4().makeTranslation(-p.x, -p.y, -p.z)); };

test('rig: bending one elbow moves only that forearm, forward, and not the upper arm or the other side', () => {
  const { topic, world } = open();
  const rest = probe(topic, world, 'metacarpals', 'left', HAND);
  assert.equal(topic.rig.setAngle('elbow-joint', 'left', 90), 90);
  const bent = probe(topic, world, 'metacarpals', 'left', HAND);
  assert.ok(bent.z > rest.z + 3, `the hand swings forward: z ${rest.z} -> ${bent.z}`);
  near(bent, rest.clone().applyMatrix4(about(joint('elbow-joint'), 90)));
  near(probe(topic, world, 'metacarpals', 'right', HAND), S(rest), 1e-9);
  near(probe(topic, world, 'humerus', 'left', [2.6, 14, 0]), new THREE.Vector3(2.6, 14, 0), 1e-9);
  assert.equal(topic.poseGroup('radius', 'right').matrixAutoUpdate, true);
});
test('rig: the knee bends the shin backward, the other leg stays put, and "both" moves both legs the same way', () => {
  const { topic, world } = open();
  const rest = probe(topic, world, 'metatarsals', 'left', FOOT);
  topic.rig.setAngle('knee-joint', 'both', 90);
  const l = probe(topic, world, 'metatarsals', 'left', FOOT), r = probe(topic, world, 'metatarsals', 'right', FOOT);
  assert.ok(l.z < rest.z - 3, 'the foot swings back');
  near(r, S(l), 1e-9);
});
test('rig: angles clamp to the joint range and the clamped value is returned', () => {
  const { topic } = open();
  assert.equal(topic.rig.setAngle('knee-joint', 'both', 999), 135);
  assert.equal(topic.rig.setAngle('shoulder-joint', 'left', -200), -60);
  assert.equal(topic.rig.setAngle('shoulder-joint', 'left', -45), -45);
  assert.equal(topic.rig.angle('shoulder-joint', 'left'), -45);
  assert.equal(topic.rig.angle('shoulder-joint', 'right'), 0);
});
test('rig: the shoulder and elbow compose (the hand goes where the two rotations predict)', () => {
  const { topic, world } = open();
  topic.rig.setAngle('shoulder-joint', 'left', 60);
  topic.rig.setAngle('elbow-joint', 'left', 70);
  const want = new THREE.Vector3(...HAND).applyMatrix4(about(joint('shoulder-joint'), 60).multiply(about(joint('elbow-joint'), 70)));
  near(probe(topic, world, 'metacarpals', 'left', HAND), want);
});
test('rig: a y-axis joint with mirrored parts (the neck) turns both sides the same way in the world', () => {
  const { topic, world } = open();
  topic.rig.setAngle('neck-joint', 'both', 40);
  const neck = joint('neck-joint');
  near(probe(topic, world, 'zygomatic', 'left', CHEEK), new THREE.Vector3(...CHEEK).applyMatrix4(about(neck, 40)));
  near(probe(topic, world, 'zygomatic', 'right', CHEEK), S(new THREE.Vector3(...CHEEK)).applyMatrix4(about(neck, 40)));
});
test('rig: the trunk carries the arms and head (spine flex moves both humeri and the skull)', () => {
  const { topic, world } = open();
  const before = ['left', 'right'].map((s) => probe(topic, world, 'humerus', s, [2.6, 14, 0]));
  const skull = probe(topic, world, 'skull', 'left', [0, 18.8, 0.2]);
  topic.rig.setAngle('spine-joint', 'both', 30);
  const after = ['left', 'right'].map((s) => probe(topic, world, 'humerus', s, [2.6, 14, 0]));
  after.forEach((a, i) => assert.ok(a.distanceTo(before[i]) > 1));
  assert.ok(probe(topic, world, 'skull', 'left', [0, 18.8, 0.2]).z > skull.z + 2, 'bends forward');
});
test('rig: reset puts every part back exactly', () => {
  const { topic } = open();
  ['spine-joint', 'neck-joint', 'shoulder-joint', 'knee-joint'].forEach((j) => topic.rig.setAngle(j, 'both', 30));
  assert.equal(topic.rig.isRest(), false);
  topic.rig.reset();
  assert.equal(topic.rig.isRest(), true);
  for (const id of ['humerus', 'radius', 'skull', 'tibia']) for (const side of ['left', 'right']) {
    const g = topic.poseGroup(id, side);
    if (!g) continue;
    assert.equal(g.matrixAutoUpdate, true);
    assert.ok(g.matrix.equals(new THREE.Matrix4()));
  }
});

test('joint(): unknown joints and sides are refused; the bare word works', () => {
  const { topic } = open();
  assert.equal(topic.joint('nope'), false);
  assert.equal(topic.joint('elbow', 'sideways'), false);
  assert.equal(topic.joint('elbow', 'right'), true);
  assert.equal(topic.isAnimating('joints'), true);
});
test('pose: a bend shows only the skeleton, then the earlier layers come back and the body goes idle', () => {
  const { topic } = open();
  topic.isolate('muscular');
  topic.joint('elbow', 'right');
  assert.equal(topic.isLayerOn('skeletal'), true);
  assert.equal(topic.isLayerOn('muscular'), false);
  assert.equal(topic.update(0.1), true);
  run(topic, 4);
  assert.equal(topic.isAnimating('joints'), false);
  assert.equal(topic.isLayerOn('muscular'), true);
  assert.equal(topic.isLayerOn('skeletal'), false);
  assert.equal(topic.update(0.1), false);
  assert.equal(topic.rig.isRest(), true);
});
test('pose: a bend actually moves the forearm part-way and brings it back', () => {
  const { topic, world } = open();
  const rest = probe(topic, world, 'metacarpals', 'right', HAND);
  topic.joint('elbow', 'right');
  run(topic, 1);                                         // mid-bend (2 s bend)
  assert.ok(probe(topic, world, 'metacarpals', 'right', HAND).distanceTo(rest) > 2);
  run(topic, 3);
  near(probe(topic, world, 'metacarpals', 'right', HAND), rest, 1e-9);
});
test('pose: changing layers during a bend keeps the user\'s choice (no restore afterwards)', () => {
  const { topic } = open();
  topic.isolate('muscular');
  topic.joint('knee', 'left');
  topic.setLayer('nervous', true);
  run(topic, 4);
  assert.equal(topic.isAnimating('joints'), false);
  assert.equal(topic.isLayerOn('muscular'), false, 'the earlier layers are not forced back');
  assert.equal(topic.isLayerOn('nervous'), true);
});
test('pose: the demo loops through the joints for as long as it runs, and stopping restores everything', () => {
  const { topic, world } = open();
  topic.isolate('digestive');
  const rest = probe(topic, world, 'metacarpals', 'right', HAND);
  assert.equal(topic.animate('joints', true), true);
  let moved = false;
  for (let t = 0; t < 40; t += 0.1) { assert.equal(topic.update(0.1), true); if (probe(topic, world, 'metacarpals', 'right', HAND).distanceTo(rest) > 1) moved = true; }
  assert.ok(moved, 'the arm moved at some point in 40 s');
  topic.animate('joints', false);
  assert.equal(topic.update(0.1), false);
  assert.equal(topic.isLayerOn('digestive'), true);
  near(probe(topic, world, 'metacarpals', 'right', HAND), rest, 1e-9);
});
test('pose: Reset view and leaving the topic put everything back', () => {
  const { topic, world } = open();
  const rest = probe(topic, world, 'tibia', 'left', FOOT);
  topic.joint('knee', 'both'); run(topic, 1);
  topic.reset();
  assert.equal(topic.isAnimating('joints'), false);
  near(probe(topic, world, 'tibia', 'left', FOOT), rest, 1e-9);
  topic.joint('hip', 'left'); run(topic, 0.5);
  topic.dispose();
  assert.equal(topic.isAnimating('joints'), false);
});
test('pose: starting a pose clears the selection and info card once', () => {
  const calls = [];
  const ui = { clearSelection: () => calls.push('clear'), hideInfo: () => calls.push('hide'), showInfo() {}, layersChanged() {}, panel: null };
  const { topic } = open(ui);
  calls.length = 0;
  topic.joint('shoulder', 'left'); topic.joint('elbow', 'left');
  assert.deepEqual(calls, ['clear']);
});

// ---- polish ----
test('overlapping bends of one joint blend instead of snapping', () => {
  const { topic } = open();
  topic.joint('knee', 'left'); run(topic, 0.8);
  const before = topic.rig.angle('knee-joint', 'left');
  assert.ok(before > 20);
  topic.joint('knee', 'both');
  let worst = 0, last = before;
  for (let t = 0; t < 3; t += 0.016) { topic.update(0.016); const a = topic.rig.angle('knee-joint', 'left'); worst = Math.max(worst, Math.abs(a - last)); last = a; }
  assert.ok(worst < 5, `largest one-frame change ${worst} degrees`);   // a snap would be tens of degrees; the bigger 90 degree bends move up to ~4 per frame
  run(topic, 3);
  assert.equal(topic.rig.isRest(), true);
});
test('turning the head left or right turns it that way (toward the body\'s own left is +x)', () => {
  const { topic, world } = open();
  const FRONT = [0, 18.8, 1.0];
  topic.joint('neck', 'left'); run(topic, 1);
  const left = probe(topic, world, 'skull', 'left', FRONT);
  run(topic, 3);
  topic.joint('neck', 'right'); run(topic, 1);
  const right = probe(topic, world, 'skull', 'left', FRONT);
  assert.ok(left.x > 0.3 && right.x < -0.3, `front of the skull went to x=${left.x} then x=${right.x}`);
});
test('a part\'s focus point follows its pose, so a label and the camera do not stay at the rest position', () => {
  const { topic, world } = open();
  const radius = topic.bodies.find((b) => b.def.id === 'radius');
  const at = (o) => { world.updateMatrixWorld(true); return o.getWorldPosition(new THREE.Vector3()); };
  assert.ok(radius.focus, 'the built part has a focus point');
  near(at(radius.focus), at(radius.mesh), 1e-9);
  topic.rig.setAngle('elbow-joint', 'left', 90);
  assert.ok(at(radius.focus).distanceTo(at(radius.mesh)) > 1.5, 'the focus point moved with the forearm');
  topic.rig.reset();
  near(at(radius.focus), at(radius.mesh), 1e-9);
});
test('revealing a part or starting an animation during a pose keeps the earlier layers coming back, and the animation stays visible', () => {
  const { topic } = open();
  topic.isolate('muscular');
  topic.joint('knee', 'left');
  topic.reveal('heart');
  topic.animate('heartbeat', true);
  run(topic, 4);
  assert.equal(topic.isAnimating('joints'), false);
  assert.equal(topic.isLayerOn('muscular'), true, 'the muscles come back');
  assert.equal(topic.isItemVisible('heart'), true, 'the heartbeat still has its heart');
  assert.equal(topic.isAnimating('heartbeat'), true);
});

test('the marrow inside the thigh bone swings with the thigh (it used to stay behind and show through the leg)', () => {
  const { topic } = open();
  topic.rig.setAngle('hip-joint', 'left', 60);
  const g = topic.poseGroup('bone-marrow', 'left');
  assert.ok(g, 'the marrow has a pose group');
  assert.equal(g.matrix.equals(new THREE.Matrix4()), false, 'moved with the femur');
  topic.rig.reset();
  assert.equal(topic.rig.isRest(), true);
});
