import test from 'node:test';
import assert from 'node:assert/strict';
import { LANDING_TOPICS, canOpen, introPosition } from '../src/landing.js';

const home = { x: 0, y: 70, z: 120 };
const target = { x: 0, y: 0, z: 0 };
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
const near = (a, b) => assert.ok(dist(a, b) < 1e-9, `${JSON.stringify(a)} != ${JSON.stringify(b)}`);

test('landing lists both topics, both available', () => {
  assert.deepEqual(LANDING_TOPICS.map((t) => t.id), ['solar-system', 'human-body']);
  assert.equal(LANDING_TOPICS.find((t) => t.id === 'solar-system').available, true);
  assert.equal(LANDING_TOPICS.find((t) => t.id === 'human-body').available, true);
});

test('canOpen needs a listed, available topic with a builder', () => {
  assert.equal(canOpen('solar-system', ['solar-system']), true);
  assert.equal(canOpen('solar-system', []), false);
  assert.equal(canOpen('human-body', ['solar-system']), false, 'no builder, no opening');
  assert.equal(canOpen('human-body', ['solar-system', 'human-body']), true);
  assert.equal(canOpen('zzz', ['solar-system']), false);
  assert.equal(canOpen(undefined, ['solar-system']), false);
});

test('introPosition ends at home and starts far times as far from the target', () => {
  near(introPosition(home, target, 1), home);
  assert.ok(Math.abs(dist(introPosition(home, target, 0), target) - 2.5 * dist(home, target)) < 1e-9);
  assert.ok(Math.abs(dist(introPosition(home, target, 0, 4), target) - 4 * dist(home, target)) < 1e-9);
});

test('introPosition clamps k to [0, 1]', () => {
  near(introPosition(home, target, 2), home);
  near(introPosition(home, target, -1), introPosition(home, target, 0));
});

test('introPosition keeps the viewing direction and eases in between', () => {
  const mid = introPosition(home, target, 0.5);
  const d = dist(mid, target);
  assert.ok(d > dist(home, target) && d < 2.5 * dist(home, target));
  // same direction as home: the cross product of the two vectors is zero
  assert.ok(Math.abs(mid.y * home.z - mid.z * home.y) < 1e-9);
  // ease-out: more than half of the way covered at k = 0.5
  const covered = (2.5 * dist(home, target) - d) / (1.5 * dist(home, target));
  assert.ok(covered > 0.5);
});
