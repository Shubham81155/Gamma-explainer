import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { computeLayout } from '../src/topics/cpu/board-layout.js';
import { partBounds } from '../src/topics/cpu/validate.js';

const read = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8'));
const cpu = read('../src/data/cpu.json'), build = read('../src/data/cpu-build.json');
const byId = new Map(cpu.bodies.map((b) => [b.id, b]));
const boundsOf = (id) => partBounds(byId.get(id).gen, cpu.paths);
const origin = (id) => { const { min, max } = boundsOf(id); return { x: (min[0] + max[0]) / 2, y: (min[1] + max[1]) / 2, z: (min[2] + max[2]) / 2 }; };
const footprint = (id) => { const { min, max } = boundsOf(id); return { w: max[0] - min[0], d: max[2] - min[2] }; };
const K = build.board.unitsPerMetre;
const height = (id) => { const { min, max } = boundsOf(id); return max[1] - min[1]; };
const layout = computeLayout({ layout: build.board.layout, unitsPerMetre: K, origin, footprint, height });

test('every id in the board data is a real part, and proxies/traces are listed parts', () => {
  for (const e of build.board.layout) for (const id of [...e.members, e.ref]) assert.ok(byId.has(id), id);
  for (const id of [...build.board.proxies, ...build.board.traces]) assert.ok(byId.has(id), id);
  for (const id of build.board.proxies) assert.ok(layout.has(id), `proxy ${id} has a layout`);
});

test('every part the build steps reveal (apart from traces) has a layout', () => {
  for (const s of build.steps) for (const id of s.reveal) {
    if (build.board.traces.includes(id)) continue;
    assert.ok(layout.has(id), `${s.id} reveals ${id}`);
  }
});

test('the reference part lands on its target and fits inside it', () => {
  for (const e of build.board.layout) {
    const l = layout.get(e.ref);
    assert.ok(Math.abs(l.pos[0] - (e.at[0] / 1000) * K) < 1e-9 && Math.abs(l.pos[2] - (e.at[1] / 1000) * K) < 1e-9, e.ref);
    const f = footprint(e.ref), turned = e.rotY === 90;
    const w = (turned ? f.d * l.scale[2] : f.w * l.scale[0]), d = (turned ? f.w * l.scale[0] : f.d * l.scale[2]);
    assert.ok(w <= (e.target[0] / 1000) * K + 1e-9 && d <= (e.target[1] / 1000) * K + 1e-9, `${e.ref} fits`);
  }
});

test('members keep their offsets from the reference, scaled (the cooler stays centred over the socket)', () => {
  const hs = layout.get('heatsink'), sock = layout.get('socket');
  assert.ok(Math.abs(hs.pos[0] - sock.pos[0]) < 1, 'heatsink x');
  assert.ok(Math.abs(hs.pos[2] - sock.pos[2]) < 1, 'heatsink z');
  assert.deepEqual(hs.scale, sock.scale);
});

test('the CPU stack is sized to the real socket: smaller than the generated one', () => {
  assert.ok(layout.get('lid').scale[0] < 1);
});

test('a stretched RAM stick fills the slot lengthwise instead of keeping its chunky proportions', () => {
  const stick = layout.get('ram'), slot = build.board.layout.find((e) => e.ref === 'ram-slot-1');
  const lengthMm = footprint('ram').d * stick.scale[2] / K * 1000;            // its own z becomes the length once turned
  assert.ok(lengthMm > 120 && lengthMm <= slot.target[0], `stick length ${lengthMm} mm`);
  const heightMm = (boundsOf('ram').max[1] - boundsOf('ram').min[1]) * stick.scale[1] / K * 1000;
  assert.ok(Math.abs(heightMm - 34) < 1, `stick height ${heightMm} mm`);
});

test('turning 90 degrees maps a part length along z onto x', () => {
  const l = computeLayout({
    layout: [{ members: ['a', 'b'], ref: 'a', at: [0, 0], target: [100, 10], rotY: 90 }], unitsPerMetre: 1000,
    origin: (id) => ({ x: 0, y: 1, z: id === 'a' ? 0 : 5 }), footprint: () => ({ w: 2, d: 50 }),
  });
  assert.ok(Math.abs(l.get('a').scale[0] - 2) < 1e-9);                         // 100 mm along the turned length / 50, and 10 mm / 2 wide: min is 2
  assert.ok(Math.abs(Math.abs(l.get('b').pos[0]) - 10) < 1e-9);             // b was 5 along z, now 5*scale along x
  assert.ok(Math.abs(l.get('b').pos[2]) < 1e-9);
});
