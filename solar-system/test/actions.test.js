import test from 'node:test';
import assert from 'node:assert/strict';
import manifest from '../src/data/actions.json' with { type: 'json' };
import { ACTION_HANDLERS, runAction } from '../src/actions.js';

test('every action in data/actions.json has a browser handler, and no handler is undocumented', () => {
  assert.deepEqual(Object.keys(ACTION_HANDLERS).sort(), manifest.actions.map((a) => a.name).sort());
});

function solar(topic = 'cpu') {
  const calls = [];
  return { calls, topic: () => topic, setTopic: (id) => calls.push(['setTopic', id]), select: (id) => calls.push(['select', id]),
    speedBy: (d) => calls.push(['speedBy', d]), pause: (p) => calls.push(['pause', p]), reset: () => calls.push(['reset']),
    layer: (...a) => calls.push(['layer', ...a]), isolate: (id) => calls.push(['isolate', id]), animate: (...a) => calls.push(['animate', ...a]),
    tempo: (d) => calls.push(['tempo', d]), build: (...a) => calls.push(['build', ...a]) };
}

test('handlers call the matching window.solar function', () => {
  const s = solar();
  runAction(s, 'select', { id: 'alu' }); runAction(s, 'speed', { direction: 'down' }); runAction(s, 'pause', {});
  runAction(s, 'animate', { id: 'clock', on: true }); runAction(s, 'build', { op: 'place', part: 'cpu' });
  assert.deepEqual(s.calls, [['select', 'alu'], ['speedBy', -1], ['pause', true], ['animate', 'clock', true], ['build', 'place', { part: 'cpu', slot: undefined }]]);
});

test('on the landing only navigation runs; unknown actions are ignored', () => {
  const s = solar('home');
  assert.equal(runAction(s, 'select', { id: 'alu' }), false);
  assert.equal(runAction(s, 'topic', { id: 'cpu' }), true);
  assert.equal(runAction(s, 'explode', {}), false);
  assert.deepEqual(s.calls, [['setTopic', 'cpu']]);
});
