import test from 'node:test';
import assert from 'node:assert/strict';
import { buildOp } from '../src/build-ops.js';

function api() {
  const calls = [];
  const b = {
    start: () => calls.push('start'), exit: () => calls.push('exit'), undo: () => calls.push('undo'), reset: () => calls.push('reset'),
    powerOn: () => calls.push('power'), hint: () => 'next hint', current: () => ({ id: 'paste' }),
    stepFor: (p) => (p === 'cpu' ? { id: 'cpu' } : null), place: (id, slot) => calls.push(['place', id, slot]),
  };
  return { b, calls };
}

test('each op calls the matching build function and returns the hint', () => {
  const { b, calls } = api();
  for (const op of ['start', 'undo', 'reset', 'power', 'exit']) assert.equal(buildOp(b, op), 'next hint');
  assert.deepEqual(calls, ['start', 'undo', 'reset', 'power', 'exit']);
});

test('place uses the named part, or the current step when none is named', () => {
  const { b, calls } = api();
  buildOp(b, 'place', { part: 'cpu', slot: 'socket' });
  buildOp(b, 'place', {});
  buildOp(b, 'place', { part: 'nope' });
  assert.deepEqual(calls, [['place', 'cpu', 'socket'], ['place', 'paste', null]]);
});

test('a topic without build mode returns null', () => {
  assert.equal(buildOp(null, 'start'), null);
  assert.equal(buildOp(undefined, 'place', { part: 'cpu' }), null);
});
