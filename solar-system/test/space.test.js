// The Solar System scene: the files made from NASA maps, and the scene built from them.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import * as THREE from 'three';
import { createSolarSystemTopic, distanceOf } from '../src/topics/solar-system.js';
import { decodeStars } from '../src/topics/space/stars.js';
import { beltOrbits } from '../src/topics/space/belt.js';
import { LOOKS } from '../src/topics/space/looks.js';

const at = (p) => new URL(p, import.meta.url);
const data = JSON.parse(readFileSync(at('../src/data/solar-system.json'), 'utf8'));
const starFile = readFileSync(at('../public/space/stars.bin'));
const starBuffer = starFile.buffer.slice(starFile.byteOffset, starFile.byteOffset + starFile.length);
const rocks = () => [0, 1, 2].map(() => new THREE.IcosahedronGeometry(1, 0));

function open(extra = {}) {
  const world = new THREE.Group(), scene = new THREE.Scene(); scene.add(world);
  const asked = [];
  const tex = (f) => { asked.push(f); const t = new THREE.Texture(); t.name = f; return t; };
  const renderer = { toneMapping: THREE.NoToneMapping, getPixelRatio: () => 1 };
  const topic = createSolarSystemTopic({ THREE, world, scene, tex, renderer, stars: starBuffer, rocks: rocks(), ...extra }, data);
  return { world, scene, topic, asked, renderer };
}
const named = (root, name) => { let r = null; root.traverse((o) => { if (o.name === name) r = o; }); return r; };

test('the files are light, and every map a planet asks for exists', () => {
  const dir = at('../public/space/');
  const total = readdirSync(dir).reduce((s, f) => s + statSync(new URL(f, dir)).size, 0);
  assert.ok(total < 2 * 1024 * 1024, `${total} bytes`);
  const { asked, topic } = open();
  for (const f of asked) assert.ok(statSync(at(f.startsWith('/') ? `../public${f}` : `../public/textures/${f}`)).size > 0, f);
  assert.ok(asked.length > 14);
  topic.dispose();
});

test('the stars are the real sky: Sirius is the brightest, near the plane of Orion, and directions have length 1', () => {
  const s = decodeStars(starBuffer);
  assert.ok(s.count > 9000);
  const v = (i) => new THREE.Vector3().fromArray(s.direction, i * 3);
  for (const i of [0, 100, 9000]) assert.ok(Math.abs(v(i).length() - 1) < 1e-3);
  // Sirius lies 39.6 degrees south of Earth's orbit, at ecliptic longitude 104.1 degrees.
  assert.ok(Math.abs(THREE.MathUtils.radToDeg(Math.asin(v(0).y)) + 39.6) < 0.3);
  assert.ok(Math.abs(THREE.MathUtils.radToDeg(Math.atan2(-v(0).z, v(0).x)) - 104.1) < 0.3);
  assert.ok(s.magnitude[0] < -1.4 && s.magnitude[0] <= s.magnitude[1]);
});

test('the asteroid belt lies between Mars and Jupiter, and is the same every time', () => {
  const inner = distanceOf(1.524), outer = distanceOf(5.203);
  const a = beltOrbits(500, distanceOf);
  assert.ok(a.every((o) => o.r > inner + 1 && o.r < outer - 1 && Math.abs(o.y) < 2));
  assert.deepEqual(a, beltOrbits(500, distanceOf));
});

test('Earth has clouds and air, Saturn a ring, the Sun a glow; all of it follows its planet', () => {
  const { topic, world } = open();
  const tiltOf = (id) => topic.bodies.find((b) => b.def.id === id).tilt;
  assert.ok(named(tiltOf('earth'), 'clouds') && named(tiltOf('earth'), 'air'));
  assert.ok(named(tiltOf('saturn'), 'ring'));
  assert.ok(named(world, 'corona'));
  assert.equal(named(tiltOf('mercury'), 'air'), null, 'Mercury has almost no atmosphere');
  topic.dispose();
});

test('only planets and the Sun can be picked; clouds, air and rocks do not get in the way', () => {
  const { topic } = open();
  assert.deepEqual(topic.bodies.map((b) => b.mesh.userData.id), data.bodies.map((b) => b.id));
  topic.dispose();
});

test('time moves the clouds and the belt, and pausing stops everything', () => {
  const { topic, world } = open();
  const belt = named(world, 'belt'), clouds = named(world, 'clouds');
  assert.equal(topic.update(0.1, { paused: false, daysPerSec: 10 }), true);
  const b = belt.rotation.y, c = clouds.rotation.y;
  assert.ok(b !== 0 && c !== 0);
  assert.equal(topic.update(0.1, { paused: true, daysPerSec: 10 }), false);
  assert.equal(belt.rotation.y, b); assert.equal(clouds.rotation.y, c);
  topic.dispose();
});

test('the shaders know where the Sun is even when AR has moved and shrunk the whole model', () => {
  const { topic, world } = open();
  world.position.set(1, 2, 3); world.scale.setScalar(0.006); world.updateMatrixWorld(true);
  topic.update(0.1, { paused: true, daysPerSec: 0 });
  assert.deepEqual(topic.sunAt.toArray(), [1, 2, 3]);
  topic.dispose();
});

test('in AR only the planets are shown, and leaving brings the sky back', () => {
  const { topic, world, scene } = open();
  const extras = ['belt', 'corona'].map((n) => named(world, n)), sky = named(scene, 'stars');
  topic.ar.onEnter();
  assert.ok([...extras, sky].every((o) => !o.visible)); assert.equal(scene.background, null);
  topic.ar.onExit();
  assert.ok([...extras, sky].every((o) => o.visible)); assert.ok(scene.background);
  topic.dispose();
});

test('closing the topic leaves nothing behind', () => {
  const { topic, world, scene, renderer } = open();
  assert.notEqual(renderer.toneMapping, THREE.NoToneMapping);
  topic.dispose();
  assert.equal(world.children.length, 0);
  assert.deepEqual(scene.children, [world]);
  assert.equal(scene.background, null); assert.equal(scene.backgroundIntensity, 1); assert.equal(scene.backgroundRotation.x, 0);
  assert.equal(renderer.toneMapping, THREE.NoToneMapping);
});

test('without the stars and rocks files it still opens', () => {
  const { topic, world } = open({ stars: null, rocks: null });
  assert.equal(named(world, 'belt'), null);
  topic.update(0.1, { paused: false, daysPerSec: 10 });
  topic.ar.onEnter(); topic.ar.onExit();
  topic.dispose();
});

test('a relief map that fails to load is dropped, not drawn as a broken surface', () => {
  const failing = {};
  const { topic } = open({ tex: (f, _srgb, onError) => { failing[f] = onError; return new THREE.Texture(); } });
  const mars = topic.bodies.find((b) => b.def.id === 'mars').mesh;
  assert.ok(mars.material.normalMap);
  failing[LOOKS.mars.relief]();
  assert.equal(mars.material.normalMap, null);
  topic.dispose();
});
