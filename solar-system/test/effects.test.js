import test from 'node:test';
import assert from 'node:assert/strict';
import { createQuality, isSoftwareRenderer } from '../src/effects.js';

test('steps down when frames stay slow, one step at a time, and never below zero', () => {
  const q = createQuality({ start: 2, slowMs: 40, frames: 5 });
  for (let i = 0; i < 5; i++) q.sample(60);
  assert.equal(q.level(), 1);
  for (let i = 0; i < 5; i++) q.sample(60);
  assert.equal(q.level(), 0);
  for (let i = 0; i < 20; i++) q.sample(60);
  assert.equal(q.level(), 0);
});
test('one hiccup, or a pause between redraws, does not change the quality', () => {
  const q = createQuality({ start: 2, slowMs: 40, frames: 5 });
  for (let i = 0; i < 40; i++) q.sample(i % 4 === 0 ? 90 : 16);
  q.sample(5000); q.sample(16); q.sample(5000); q.sample(16);
  assert.equal(q.level(), 2);
});
test('stays down once it has stepped down, so the picture does not flicker', () => {
  const q = createQuality({ start: 1, slowMs: 40, frames: 5 });
  for (let i = 0; i < 5; i++) q.sample(60);
  for (let i = 0; i < 100; i++) q.sample(8);
  assert.equal(q.level(), 0);
});
test('a fixed quality never changes', () => {
  const q = createQuality({ start: 2, fixed: true, frames: 5 });
  for (let i = 0; i < 50; i++) q.sample(90);
  assert.equal(q.level(), 2);
});
test('a device that takes seconds per frame steps down after a few frames, not twenty', () => {
  const q = createQuality({ start: 2 });
  for (let i = 0; i < 3; i++) q.sample(3000);
  assert.equal(q.level(), 1);
  for (let i = 0; i < 3; i++) q.sample(1500);
  assert.equal(q.level(), 0);
});
test('drawing without a graphics card is recognised', () => {
  assert.equal(isSoftwareRenderer('ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)), SwiftShader driver)'), true);
  assert.equal(isSoftwareRenderer('ANGLE (Microsoft, Microsoft Basic Render Driver Direct3D11)'), true);
  assert.equal(isSoftwareRenderer('llvmpipe (LLVM 15.0.7, 256 bits)'), true);
  assert.equal(isSoftwareRenderer('ANGLE (Intel, Intel(R) UHD Graphics Direct3D11)'), false);
  assert.equal(isSoftwareRenderer(undefined), false);
});
test('the slow first frames of a topic, while the graphics card prepares it, are not held against the device', () => {
  const q = createQuality({ start: 2 });
  for (let open = 0; open < 3; open++) {
    q.settle();
    for (const ms of [274, 919, 300, 74, 60]) q.sample(ms);
    assert.equal(q.level(), 2);
    q.sample(16);
  }
  for (let i = 0; i < 3; i++) q.sample(1500);
  assert.equal(q.level(), 1, 'a device that is still slow afterwards steps down');
});
