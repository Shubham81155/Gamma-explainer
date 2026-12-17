import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { validateHumanBody, radiusOf } from '../src/topics/human-body/validate.js';

const load = (f) => JSON.parse(readFileSync(new URL(`../src/data/${f}`, import.meta.url), 'utf8'));
const data = load('human-body.json');
const solar = load('solar-system.json');
const IDS = ['skeletal', 'muscular', 'nervous', 'circulatory', 'respiratory', 'digestive', 'urinary', 'endocrine', 'lymphatic', 'integumentary'];
const clone = () => structuredClone(data);
const item = (over = {}) => ({
  id: 'x', name: 'X', type: 'Bone', systems: ['skeletal'], aliases: [], summary: 'A bone.', facts: ['One.', 'Two.'],
  stats: { Location: 'Here', Size: 'Small' }, sizeCm: 10, gen: { shape: 'bone', pos: [0, 1, 0] }, ...over,
});
const withItems = (...items) => { const d = clone(); d.bodies = items; return d; };
const has = (problems, word) => problems.some((p) => p.toLowerCase().includes(word));

test('systems has exactly the ten ids', () => {
  assert.deepEqual(data.systems.map((s) => s.id).sort(), [...IDS].sort());
});
test('every system has name, summary, 2+ facts and a hex colour', () => {
  for (const s of data.systems) {
    assert.ok(s.name && s.summary, s.id);
    assert.ok(s.facts.length >= 2, s.id);
    assert.match(s.colour, /^#[0-9a-f]{6}$/i, s.id);
  }
});
test('validate reports a duplicate id', () => assert.ok(has(validateHumanBody(withItems(item(), item())), 'duplicate')));
test('validate reports an unknown system reference', () =>
  assert.ok(has(validateHumanBody(withItems(item({ systems: ['nope'] }))), 'system')));
test('validate reports a missing path or joint bone', () => {
  assert.ok(has(validateHumanBody(withItems(item({ gen: { shape: 'tube', pos: [0, 0, 0], path: 'ghost' } }))), 'path'));
  const d = withItems(item());
  d.joints = [{ id: 'x', kind: 'hinge', bones: ['x', 'missing'], pivot: [0, 0, 0], axis: [1, 0, 0], rangeDeg: [0, 90] }];
  assert.ok(has(validateHumanBody(d), 'bone'));
});
test('validate reports a forbidden word', () =>
  assert.ok(has(validateHumanBody(withItems(item({ summary: 'It can cure a disease.' }))), 'forbidden')));
test('validate reports an over-long summary or fact', () => {
  assert.ok(has(validateHumanBody(withItems(item({ summary: 'a'.repeat(161) }))), 'summary'));
  assert.ok(has(validateHumanBody(withItems(item({ facts: ['a'.repeat(121), 'b'] }))), 'fact'));
});
test('validate reports a part id that also exists in solar-system.json', () =>
  assert.ok(has(validateHumanBody(withItems(item({ id: solar.bodies[0].id })), solar.bodies.map((b) => b.id)), 'solar')));
test('radiusOf', () => {
  assert.equal(radiusOf({ sizeCm: 175 }), 10);
  assert.equal(radiusOf({ sizeCm: 1 }), 0.3);
});
test('the shipped data has no problems', () =>
  assert.deepEqual(validateHumanBody(data, solar.bodies.map((b) => b.id).concat(solar.moon.id)), []));

test('data: a path may carry `reverse: true`, but not anything else', () => {
  const copy = (r) => ({ ...data, paths: data.paths.map((p, i) => (i === 0 ? { ...p, reverse: r } : p)) });
  assert.deepEqual(validateHumanBody(copy(true)), []);
  assert.ok(validateHumanBody(copy('yes')).some((m) => /reverse must be/.test(m)));
  assert.ok(data.paths.filter((p) => p.reverse).length >= 2, 'the audit marked the vessels that were drawn against the flow');
});

// ---- joint hierarchy (animation) ----
const otherIds = solar.bodies.map((b) => b.id).concat(solar.moon.id);
const jointsOf = (mutate) => { const d = clone(); mutate(d.joints, (id) => d.joints.find((j) => j.id === id)); return validateHumanBody(d, otherIds); };
test('joints: all nine carry parent, paired and moves, and the real data validates', () => {
  assert.equal(data.joints.length, 9);
  for (const j of data.joints) {
    assert.ok(Array.isArray(j.moves) && j.moves.length > 0, `${j.id} moves`);
    assert.equal(typeof j.paired, 'boolean', `${j.id} paired`);
    assert.ok(j.parent === null || typeof j.parent === 'string', `${j.id} parent`);
  }
  assert.deepEqual(validateHumanBody(data, otherIds), []);
});
test('joints: the arm and leg chains nest (the elbow carries the forearm and hand and follows the shoulder)', () => {
  const j = (id) => data.joints.find((x) => x.id === id);
  assert.equal(j('elbow-joint').parent, 'shoulder-joint');
  assert.ok(['radius', 'ulna', 'metacarpals', 'finger-bones'].every((b) => j('elbow-joint').moves.includes(b)));
  assert.ok(!j('elbow-joint').moves.includes('humerus') && j('shoulder-joint').moves.includes('humerus'));
  assert.ok(j('knee-joint').moves.includes('tibia') && !j('knee-joint').moves.includes('femur'));
  assert.equal(j('spine-joint').parent, null);
  assert.ok(j('spine-joint').moves.includes('humerus'), 'the arms follow the trunk');
});
test('joints: validation rejects a cycle, an unknown or non-skeletal move, a parent missing a child\'s moves, and a paired joint with a single-sided part', () => {
  assert.ok(has(jointsOf((_, by) => { by('neck-joint').parent = 'jaw-joint'; }), 'cycle'));
  assert.ok(has(jointsOf((_, by) => { by('elbow-joint').moves.push('nope'); }), 'unknown'));
  assert.ok(has(jointsOf((_, by) => { by('elbow-joint').moves.push('liver'); }), 'skeletal'));
  assert.ok(has(jointsOf((_, by) => { by('shoulder-joint').moves = by('shoulder-joint').moves.filter((m) => m !== 'ulna'); }), 'child'));
  assert.ok(has(jointsOf((_, by) => { by('knee-joint').moves.push('skull'); by('hip-joint').moves.push('skull'); }), 'mirror'));
  assert.ok(has(jointsOf((_, by) => { by('elbow-joint').parent = 'nope'; }), 'parent'));
});
