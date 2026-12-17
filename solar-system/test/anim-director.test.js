import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { createHumanBodyTopic } from '../src/topics/human-body/index.js';

const real = JSON.parse(readFileSync(new URL('../src/data/human-body.json', import.meta.url), 'utf8'));
const open = (ui = null) => {
  const world = new THREE.Group(), scene = new THREE.Scene();
  return { topic: createHumanBodyTopic({ THREE, world, scene, tex: () => null, ui }, real), world };
};
const spies = () => { const frames = [], releases = []; return { frames, releases, ui: { frameView: (t, d, s) => frames.push({ t, d, s }), releaseView: (s) => releases.push(s) } }; };
const near = (a, b, e = 0.01) => assert.ok(Math.abs(a - b) < e, `${a} != ${b}`);

test('director: starting the heartbeat frames the heart (world space) at distance 9', () => {
  const { frames, ui } = spies(); const { topic } = open(ui);
  topic.animate('heartbeat', true);
  assert.equal(frames.length, 1);
  near(frames[0].t.x, 0.3); near(frames[0].t.y, 13.6); near(frames[0].t.z, 0.4); assert.equal(frames[0].d, 9); assert.equal(frames[0].s, 1);
});
test('director: the latest started wins, stopping it re-frames the earlier one, and the last stop releases once', () => {
  const { frames, releases, ui } = spies(); const { topic } = open(ui);
  topic.animate('heartbeat', true); topic.animate('breathing', true);
  assert.equal(frames.at(-1).d, 11);
  topic.animate('breathing', false);
  assert.equal(frames.at(-1).d, 9); assert.equal(releases.length, 0);
  topic.animate('heartbeat', false);
  assert.equal(releases.length, 1);
});
test('director: a single joint frames its own limb, on the side asked for', () => {
  const l = spies(), r = spies();
  open(l.ui).topic.joint('knee', 'left'); open(r.ui).topic.joint('knee', 'right');
  assert.ok(l.frames.at(-1).t.x > 0.5, `left knee x=${l.frames.at(-1).t.x}`);
  assert.ok(r.frames.at(-1).t.x < -0.5, `right knee x=${r.frames.at(-1).t.x}`);
  assert.ok(l.frames.at(-1).d >= 7);
});
test('director: reduced motion jumps (seconds 0)', () => {
  const saved = globalThis.matchMedia;
  globalThis.matchMedia = () => ({ matches: true });
  try { const { frames, ui } = spies(); open(ui).topic.animate('heartbeat', true); assert.equal(frames[0].s, 0); }
  finally { globalThis.matchMedia = saved; if (saved === undefined) delete globalThis.matchMedia; }
});
test('director: no ui at all never throws', () => {
  const { topic } = open(null);
  topic.animate('heartbeat', true); topic.joint('elbow', 'both'); topic.stopAnimations();
});

test('director: the wave frame is wide and high enough to keep the raised hand in view', () => {
  const { frames, ui } = spies(); const { topic } = open(ui);
  topic.animate('wave', true);
  assert.ok(frames.at(-1).d >= 21, `distance ${frames.at(-1).d}`); assert.ok(frames.at(-1).t.y >= 13.5, `y ${frames.at(-1).t.y}`);
});
