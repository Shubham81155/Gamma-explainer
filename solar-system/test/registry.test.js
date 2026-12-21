import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolveHash, TOPIC_META } from '../src/topics/registry.js';

const solarJson = JSON.parse(readFileSync(new URL('../src/data/solar-system.json', import.meta.url), 'utf8'));
const TWO = [
  { id: 'solar-system', aliases: ['solar'], bodyIds: ['saturn', 'earth'] },
  { id: 'other', aliases: ['o'], bodyIds: ['foo'] },
];

test('topic id and alias resolve to the topic with no body', () => {
  assert.deepEqual(resolveHash('#solar-system', TWO), { topicId: 'solar-system', bodyId: null });
  assert.deepEqual(resolveHash('#solar', TWO), { topicId: 'solar-system', bodyId: null });
  assert.deepEqual(resolveHash('#o', TWO), { topicId: 'other', bodyId: null });
});

test('a body id resolves to its own topic and body', () => {
  assert.deepEqual(resolveHash('#saturn', TWO), { topicId: 'solar-system', bodyId: 'saturn' });
  assert.deepEqual(resolveHash('#foo', TWO), { topicId: 'other', bodyId: 'foo' });
});

test('empty, bare hash and unknown names are ignored', () => {
  assert.equal(resolveHash('', TWO), null);
  assert.equal(resolveHash('#', TWO), null);
  assert.equal(resolveHash('#nonsense', TWO), null);
  assert.equal(resolveHash(undefined, TWO), null);
});

test('hash matching ignores case', () => {
  assert.deepEqual(resolveHash('#Saturn', TWO), { topicId: 'solar-system', bodyId: 'saturn' });
});

test('default topic list resolves the solar system', () => {
  assert.deepEqual(resolveHash('#mars'), { topicId: 'solar-system', bodyId: 'mars' });
});

test('TOPIC_META body ids match solar-system.json', () => {
  const solar = TOPIC_META.find((t) => t.id === 'solar-system');
  assert.deepEqual(solar.bodyIds, solarJson.bodies.map((b) => b.id));
});

test('the real topic list is the solar system and the CPU; other names resolve to nothing', () => {
  assert.deepEqual(TOPIC_META.map((t) => t.id), ['solar-system', 'cpu']);
  assert.equal(resolveHash('#anything-else'), null);
  assert.deepEqual(resolveHash('#cpu'), { topicId: 'cpu', bodyId: null });
  assert.deepEqual(resolveHash('#processor'), { topicId: 'cpu', bodyId: null });
  assert.equal(resolveHash('#liver'), null);
  assert.deepEqual(resolveHash('#saturn'), { topicId: 'solar-system', bodyId: 'saturn' });
});
