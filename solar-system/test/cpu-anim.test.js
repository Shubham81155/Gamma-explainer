import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { createCpuTopic } from '../src/topics/cpu/index.js';
import { CPU_ANIMATIONS, ANIMATION_PARTS, stageAt, tickAt, cacheProgress } from '../src/topics/cpu/anim.js';

const data = JSON.parse(readFileSync(new URL('../src/data/cpu.json', import.meta.url), 'utf8'));
function open() {
  const world = new THREE.Group();
  const scene = new THREE.Scene();
  scene.add(world);
  const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 500);
  camera.position.set(0, 40, 0);
  const topic = createCpuTopic({ THREE, world, scene, camera }, data);
  return { world, scene, camera, topic };
}

test('the animation list is in panel order', () => {
  assert.deepEqual(CPU_ANIMATIONS.map((a) => a.id), ['fetch-execute', 'clock', 'cache', 'multicore']);
  assert.deepEqual(CPU_ANIMATIONS.map((a) => a.label), ['Fetch-decode-execute', 'Clock tick', 'Cache hit vs miss', 'Multicore']);
});

test('fetch, decode, execute and write-back each last one second, then repeat', () => {
  assert.equal(stageAt(0), 'fetch');
  assert.equal(stageAt(1.5), 'decode');
  assert.equal(stageAt(2.5), 'execute');
  assert.equal(stageAt(3.5), 'write-back');
  assert.equal(stageAt(4.2), 'fetch');
});

test('the clock ticks twice a second and is "on" for the first fifth of each tick', () => {
  assert.equal(tickAt(0), true);
  assert.equal(tickAt(0.3), false);
  assert.equal(tickAt(0.5), true);
  assert.equal(tickAt(0.62), false);
});

test('a cache hit finishes long before a miss', () => {
  assert.equal(cacheProgress(0).hit, 0);
  assert.equal(cacheProgress(0.4).hit, 1);
  assert.ok(cacheProgress(0.4).miss < 0.2);
  assert.equal(cacheProgress(3.0).miss, 1);
  assert.ok(cacheProgress(0.2).hit < 1);
});

test('an idle CPU stays idle: nothing animates until asked', () => {
  const { topic } = open();
  assert.equal(topic.update(0.016), false);
  assert.equal(topic.isRunning('cache'), false);
  topic.dispose();
});

test('unknown animations are refused', () => {
  const { topic } = open();
  assert.equal(topic.animate('nope', true), false);
  topic.dispose();
});

test('starting an animation turns its hidden layer back on and opens the lid', () => {
  const { topic } = open();
  topic.setLayer('cache', false);
  assert.equal(topic.isOn('cache'), false);
  assert.equal(topic.animate('cache', true), true);
  assert.equal(topic.isOn('cache'), true);
  assert.equal(topic.update(0.016), true);
  assert.equal(topic.materialOf('lid').opacity, 0);
  topic.dispose();
});

test('every animation keeps asking for frames while it runs and stops cleanly', () => {
  for (const { id } of CPU_ANIMATIONS) {
    const { topic } = open();
    topic.animate(id, true);
    for (let i = 0; i < 5; i++) assert.equal(topic.update(0.1), true, `${id} frame ${i}`);
    assert.equal(topic.isRunning(id), true);
    topic.stopAnimations();
    topic.update(0.016);
    assert.equal(topic.update(0.016), false, `${id} idle after stop`);
    topic.dispose();
  }
});

test('the fetch animation lights the part of each stage in turn', () => {
  const { topic } = open();
  topic.animate('fetch-execute', true);
  const glow = (id) => topic.materialOf(id).emissiveIntensity;
  topic.update(0.5);                                    // fetch
  const inFetch = glow('l1-cache');
  topic.update(2.0);                                    // t = 2.5: execute
  assert.ok(glow('alu') > inFetch, 'the ALU glows while executing');
  assert.ok(glow('l1-cache') < glow('alu'));
  topic.dispose();
});

test('reset stops a running animation and restores the glow', () => {
  const { topic } = open();
  const before = topic.materialOf('core-0').emissiveIntensity;
  topic.animate('clock', true);
  topic.update(0.05);
  assert.ok(topic.materialOf('core-0').emissiveIntensity > before);
  topic.reset();
  assert.equal(topic.isRunning('clock'), false);
  assert.equal(topic.materialOf('core-0').emissiveIntensity, before);
  topic.dispose();
});

test('tempo steps through half, normal and double speed', () => {
  const { topic } = open();
  assert.equal(topic.tempo(), 1);
  assert.equal(topic.tempo('up'), 2);
  assert.equal(topic.tempo('down'), 1);
  topic.dispose();
});

test('disposing while animating removes every pulse mesh and leaves the scene as it was', () => {
  const { world, scene, camera } = open();
  world.clear(); scene.clear(); scene.add(world);
  const before = [world.children.length, scene.children.length];
  const topic = createCpuTopic({ THREE, world, scene, camera }, data);
  for (const { id } of CPU_ANIMATIONS) topic.animate(id, true);
  topic.update(0.1);
  topic.dispose();
  assert.deepEqual([world.children.length, scene.children.length], before);
});

test('each animation can be started, stopped and started again', () => {
  const { topic } = open();
  for (const { id } of CPU_ANIMATIONS) {
    topic.animate(id, true); topic.update(0.1);
    topic.animate(id, false);
    topic.animate(id, true); topic.update(0.1);
    assert.equal(topic.isRunning(id), true);
    topic.animate(id, false);
  }
  topic.update(0.016);
  assert.equal(topic.update(0.016), false);
  topic.dispose();
});

test('the first animation frames the chip once and the last one gives the view back', () => {
  const calls = [];
  const world = new THREE.Group();
  const scene = new THREE.Scene(); scene.add(world);
  const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 500);
  camera.position.set(0, 40, 0);
  const ui = { frameView: (...a) => calls.push(['frame', ...a]), releaseView: (...a) => calls.push(['release', ...a]) };
  const topic = createCpuTopic({ THREE, world, scene, camera, ui }, data);
  topic.animate('cache', true);
  topic.animate('clock', true);
  assert.equal(calls.filter((c) => c[0] === 'frame').length, 1);
  assert.deepEqual(calls[0][1], { x: 0, y: 1, z: 0 });
  topic.animate('cache', false);
  assert.equal(calls.filter((c) => c[0] === 'release').length, 0);
  topic.animate('clock', false);
  assert.equal(calls.filter((c) => c[0] === 'release').length, 1);
  topic.animate('multicore', true);
  topic.dispose();
  assert.equal(calls.filter((c) => c[0] === 'release').length, 1, 'no view change after dispose');
});

test('every part the animations touch exists in the lesson data', () => {
  const ids = new Set(data.bodies.map((b) => b.id));
  assert.ok(ANIMATION_PARTS.length >= 15);
  for (const id of ANIMATION_PARTS) assert.ok(ids.has(id), `unknown part in an animation: ${id}`);
});

test('the fetch stage reaches the instruction cache before the fetch unit', () => {
  const { topic } = open();
  topic.animate('fetch-execute', true);
  const first = {};
  for (let i = 0; i < 20; i++) {                       // 20 frames of 0.05 s: the 1 s fetch stage
    topic.update(0.05);
    for (const id of ['ram', 'l3-cache', 'l1i-cache', 'fetch-unit']) if (first[id] === undefined && topic.materialOf(id).emissive.getHex() === 0xfff0b0) first[id] = i;
  }
  assert.ok(first.ram < first['l3-cache'] && first['l3-cache'] < first['l1i-cache'] && first['l1i-cache'] < first['fetch-unit'], JSON.stringify(first));
  topic.dispose();
});

test('the animation names each step in a caption and clears it when it stops', () => {
  const world = new THREE.Group();
  const scene = new THREE.Scene(); scene.add(world);
  const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 500);
  camera.position.set(0, 40, 0);
  const captions = [];
  const topic = createCpuTopic({ THREE, world, scene, camera, ui: { showCaption: (t) => captions.push(t) } }, data);
  topic.animate('fetch-execute', true);
  for (let i = 0; i < 90; i++) topic.update(0.05);     // 4.5 s: all four stages
  const texts = captions.filter(Boolean);
  assert.ok(texts.some((t) => /^Fetch/.test(t)) && texts.some((t) => /^Decode/.test(t)) && texts.some((t) => /^Execute/.test(t)) && texts.some((t) => /^Write/.test(t)), texts.join(' | '));
  assert.ok(texts.every((t, i) => i === 0 || t !== texts[i - 1]), 'a caption is only sent when it changes');
  topic.stopAnimations();
  assert.equal(captions.at(-1), null);
  topic.dispose();
});

test('starting an animation turns the core internals back on too', () => {
  const { topic } = open();
  topic.setLayer('core-internals', false);
  topic.animate('fetch-execute', true);
  assert.equal(topic.isOn('core-internals'), true);
  topic.dispose();
});

test('final review: two animations at once give a steady caption, not one that flips every frame', () => {
  const world = new THREE.Group();
  const scene = new THREE.Scene(); scene.add(world);
  const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 500);
  const captions = [];
  const topic = createCpuTopic({ THREE, world, scene, camera, ui: { showCaption: (t) => captions.push(t) } }, data);
  topic.animate('clock', true);
  topic.animate('multicore', true);
  for (let i = 0; i < 20; i++) topic.update(0.05);
  const flips = captions.filter((t, i) => i && t !== captions[i - 1]).length;
  assert.ok(flips <= 4, `caption changed ${flips} times in 20 frames`);
  assert.ok(captions.at(-1)?.startsWith('Four cores'), 'the most recently started animation is captioned');
  topic.animate('multicore', false);
  topic.update(0.05);
  assert.ok(captions.at(-1)?.match(/^(Tick|Waiting)/), 'the caption falls back to the one still running');
  topic.dispose();
});
