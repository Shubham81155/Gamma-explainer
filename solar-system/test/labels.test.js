import test from 'node:test';
import assert from 'node:assert/strict';
import { placeLabels } from '../src/labels.js';

const VP = { width: 1000, height: 600 };
const c = (id, x, y, extra = {}) => ({ id, x, y, w: 80, h: 20, priority: 1, ...extra });
const rect = (cand, p) => ({ l: cand.x + p.dx - cand.w / 2, r: cand.x + p.dx + cand.w / 2, t: cand.y + p.dy - cand.h / 2, b: cand.y + p.dy + cand.h / 2 });
const hit = (a, b) => a.l < b.r && b.l < a.r && a.t < b.b && b.t < a.b;

test('a lone label stays where it is', () => {
  const m = placeLabels([c('a', 500, 300)], VP);
  assert.deepEqual(m.get('a'), { x: 500, y: 300, dx: 0, dy: 0 });
});

test('of two overlapping labels the higher priority keeps its place and the other moves away', () => {
  const m = placeLabels([c('low', 505, 302, { priority: 1 }), c('high', 500, 300, { priority: 5 })], VP);
  assert.deepEqual([m.get('high').dx, m.get('high').dy], [0, 0]);
  const low = m.get('low');
  assert.ok(low && (low.dx !== 0 || low.dy !== 0), 'the lower one is moved');
  assert.equal(hit(rect(c('low', 505, 302), low), rect(c('high', 500, 300), m.get('high'))), false);
});

test('a selected label always wins, whatever the priority', () => {
  const m = placeLabels([c('big', 500, 300, { priority: 99 }), c('sel', 500, 300, { priority: 0, selected: true })], VP);
  assert.deepEqual([m.get('sel').dx, m.get('sel').dy], [0, 0]);
});

test('labels outside the viewport are dropped', () => {
  const m = placeLabels([c('out', -200, 300), c('in', 400, 300), c('below', 400, 900)], VP);
  assert.equal(m.has('out'), false);
  assert.equal(m.has('below'), false);
  assert.equal(m.has('in'), true);
});

test('a label that cannot be placed anywhere is dropped', () => {
  const cands = Array.from({ length: 12 }, (_, i) => c(`x${i}`, 500, 300, { priority: 12 - i }));
  const m = placeLabels(cands, VP);
  assert.ok(m.size < 12 && m.size >= 2);
});

test('never more than maxLabels', () => {
  const cands = Array.from({ length: 100 }, (_, i) => c(`p${i}`, 20 + (i % 10) * 95, 20 + Math.floor(i / 10) * 55));
  assert.equal(placeLabels(cands, VP, { maxLabels: 25 }).size, 25);
});

test('no two placed labels ever overlap (200 random layouts)', () => {
  let seed = 7;
  const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  for (let run = 0; run < 200; run++) {
    const cands = Array.from({ length: 40 }, (_, i) => c(`r${i}`, rnd() * 1000, rnd() * 600, { priority: Math.floor(rnd() * 10), w: 40 + rnd() * 80 }));
    const m = placeLabels(cands, VP);
    const placed = cands.filter((q) => m.has(q.id)).map((q) => rect(q, m.get(q.id)));
    for (let i = 0; i < placed.length; i++) for (let j = i + 1; j < placed.length; j++) assert.equal(hit(placed[i], placed[j]), false, `run ${run}`);
  }
});

test('an empty list gives an empty result', () => {
  assert.equal(placeLabels([], VP).size, 0);
});
