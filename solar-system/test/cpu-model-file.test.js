// The Blender-built model (public/models/cpu.glb, made by scripts/blender/build_cpu.py) must match the lesson data.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { partBounds } from '../src/topics/cpu/validate.js';

const data = JSON.parse(readFileSync(new URL('../src/data/cpu.json', import.meta.url), 'utf8'));
const file = readFileSync(new URL('../public/models/cpu.glb', import.meta.url));
const gltf = JSON.parse(file.subarray(20, 20 + file.readUInt32LE(12)).toString('utf8'));
const byName = new Map(gltf.nodes.map((n) => [n.name, n]));

function measure(node, parent = new THREE.Matrix4(), out = { box: new THREE.Box3(), triangles: 0 }) {
  const m = parent.clone().multiply(new THREE.Matrix4().compose(
    new THREE.Vector3(...(node.translation ?? [0, 0, 0])), new THREE.Quaternion(...(node.rotation ?? [0, 0, 0, 1])), new THREE.Vector3(...(node.scale ?? [1, 1, 1]))));
  for (const p of gltf.meshes[node.mesh]?.primitives ?? []) {
    const a = gltf.accessors[p.attributes.POSITION];
    out.box.union(new THREE.Box3(new THREE.Vector3(...a.min), new THREE.Vector3(...a.max)).applyMatrix4(m));
    out.triangles += gltf.accessors[p.indices].count / 3;
  }
  for (const c of node.children ?? []) measure(gltf.nodes[c], m, out);
  return out;
}

test('every part has a node, and so do the insides of the other cores', () => {
  const missing = [...data.bodies.map((b) => b.id), 'decor-core-1', 'decor-core-2', 'decor-core-3', 'fan-rotor'].filter((id) => !byName.has(id));
  assert.deepEqual(missing, []);
});

test('each part stays where the lesson data puts it, so labels, outlines and the camera still fit', () => {
  const off = [];
  for (const b of data.bodies) {
    const want = partBounds(b.gen, data.paths), got = measure(byName.get(b.id)).box;
    const pad = b.gen.shape === 'trace' ? 0.7 : 0.6;
    if (got.isEmpty()) { off.push(`${b.id}: empty`); continue; }
    got.min.toArray().forEach((v, i) => { if (v < want.min[i] - pad) off.push(`${b.id}: min ${'xyz'[i]} ${v.toFixed(2)} < ${want.min[i].toFixed(2)}`); });
    got.max.toArray().forEach((v, i) => { if (v > want.max[i] + pad) off.push(`${b.id}: max ${'xyz'[i]} ${v.toFixed(2)} > ${want.max[i].toFixed(2)}`); });
  }
  assert.deepEqual(off, []);
});

test('the model is light enough for phones: under 3 MB and 150,000 triangles', () => {
  const triangles = gltf.scenes[0].nodes.reduce((n, i) => n + measure(gltf.nodes[i]).triangles, 0);
  assert.ok(file.length < 3e6, `${file.length} bytes`);
  assert.ok(triangles > 10000 && triangles < 150000, `${triangles} triangles`);
});

test('repeated parts share one mesh', () => {
  assert.equal(new Set([1, 2, 3, 4].map((i) => byName.get(`ram-slot-${i}`).mesh)).size, 1);
  assert.equal(byName.get('ram').mesh, byName.get('ram-2').mesh);
});
