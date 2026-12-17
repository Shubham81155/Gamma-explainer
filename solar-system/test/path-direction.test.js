import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const real = JSON.parse(readFileSync(new URL('../src/data/human-body.json', import.meta.url), 'utf8'));
const HEART = [0.3, 13.6, 0.4];
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const ends = (path) => {
  const p = path.points;
  return path.reverse ? [p[p.length - 1], p[0]] : [p[0], p[p.length - 1]];   // [where the flow starts, where it ends]
};
const pathOf = (item) => real.paths.find((p) => p.id === item.gen.path);

// Flow continuity: an artery starts where the heart or another artery ends, a vein ends where it joins another vein's start or the
// heart. Distance to the heart alone is wrong for limbs (the elbow is nearer the heart than the shoulder), so the score is the
// distance to the nearest "link": the heart's surface or a neighbouring vessel's downstream (arteries) or upstream (veins) end.
const TOL = 0.35;
const circ = () => real.bodies.filter((i) => i.systems[0] === 'circulatory' && i.gen.path).map((i) => ({ id: i.id, vein: !!i.gen.tint, ...(() => { const [from, to] = ends(pathOf(i)); return { from, to }; })() }));
const heartSurface = (x) => Math.max(0, dist(x, HEART) - 1.3);
test('blood flow direction: every artery leads away from the heart and every vein toward it (after `reverse`)', () => {
  const all = circ();
  const bad = [];
  for (const v of all) {
    const others = all.filter((o) => o.vein === v.vein && o.id !== v.id);
    const links = others.map((o) => (v.vein ? o.from : o.to));     // arteries hand over at the end of the one before; veins at the start of the next
    const score = (x) => Math.min(heartSurface(x), ...links.map((l) => dist(x, l)));
    const ok = v.vein ? score(v.to) <= score(v.from) + TOL : score(v.from) <= score(v.to) + TOL;
    if (!ok) bad.push(`${v.id} (${v.vein ? 'vein' : 'artery'})`);
  }
  assert.deepEqual(bad, [], `flows the wrong way: ${bad.join(', ')}`);
});

// Nerve signals leave the brain stem and travel outward; the optic nerves are the schematic exception (the eye reports to the brain).
const BRAIN_STEM = [0.1, 17.8, -0.1];
test('nerve signal direction: every nerve travels away from the brain stem (after `reverse`), except the optic nerves', () => {
  const bad = [];
  for (const item of real.bodies) {
    if (item.systems[0] !== 'nervous' || !item.gen.path) continue;
    const [from, to] = ends(pathOf(item));
    const outward = dist(to, BRAIN_STEM) > dist(from, BRAIN_STEM);
    if (item.id === 'optic-nerves' ? outward : !outward) bad.push(item.id);
  }
  assert.deepEqual(bad, [], `signals run the wrong way on: ${bad.join(', ')}`);
});
