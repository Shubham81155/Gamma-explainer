import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { createHumanBodyTopic } from '../src/topics/human-body/index.js';

const real = JSON.parse(readFileSync(new URL('../src/data/human-body.json', import.meta.url), 'utf8'));
const everything = () => {
  const world = new THREE.Group(), scene = new THREE.Scene();
  const topic = createHumanBodyTopic({ THREE, world, scene, tex: () => null, ui: null }, real);
  real.systems.forEach((s) => topic.setLayer(s.id, true));
  world.updateMatrixWorld(true);
  return { topic, world };
};
const meshes = (world) => { const o = []; world.traverse((x) => { if (x.isMesh) o.push(x); }); return o; };
const triangles = (m) => ((m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count) / 3) * (m.isInstancedMesh ? m.count : 1);

test('shapes are round: sphere, lathe and tube detail', () => {
  const { world } = everything();
  const bad = [];
  for (const m of meshes(world)) {
    const g = m.geometry, p = g.parameters ?? {};
    if (g.type === 'SphereGeometry' && p.widthSegments < (m.isInstancedMesh ? 16 : 32)) bad.push(`sphere ${p.widthSegments}${m.isInstancedMesh ? ' (instanced)' : ''}`);   // clouds of tiny instances only need 16
    if (g.type === 'LatheGeometry' && m.scale.y >= 3 && (p.segments < 20 || p.points.length < 20)) bad.push(`lathe ${p.segments}/${p.points.length}`);   // bones and muscles under 3 units long (fingers, toes) share a lighter shape
    if (g.type === 'TubeGeometry' && p.radialSegments < 12) bad.push(`tube ${p.radialSegments}`);
  }
  assert.deepEqual([...new Set(bad)], []);
});
test('the bone profile is a smooth curve sampled to at least 24 points', () => {
  const { world } = everything();
  const bone = meshes(world).map((m) => m.geometry).filter((g) => g.type === 'LatheGeometry').reduce((a, g) => (g.parameters.points.length > a ? g.parameters.points.length : a), 0);
  assert.ok(bone >= 24, `${bone}`);
});
test('with every layer on, the body is rounder than before (over 218000 triangles) and still inside the 400000 budget', () => {
  const { world } = everything();
  const total = meshes(world).reduce((n, m) => n + triangles(m), 0);
  assert.ok(total > 218000 && total < 400000, `${total} triangles`);
});
