import test from 'node:test';
import assert from 'node:assert/strict';
import { STATES, ALLOWED, TIMEOUT_MS, RECOVER_TO, LOOK } from '../src/orb-states.js';

test('every state has transitions, a look, and busy states recover', () => {
  for (const s of STATES) {
    assert.ok(ALLOWED[s], `${s} allowed`);
    assert.ok(LOOK[s], `${s} look`);
    for (const to of ALLOWED[s]) assert.ok(STATES.includes(to), `${s}->${to} is a state`);
    if (TIMEOUT_MS[s]) assert.ok(STATES.includes(RECOVER_TO[s]), `${s} recovers`);
  }
});

test('TRAVELLING is reachable from the usual states and recovers to IDLE', () => {
  assert.ok(STATES.includes('TRAVELLING'));
  for (const from of ['IDLE', 'LISTENING', 'PROCESSING', 'SPEAKING']) assert.ok(ALLOWED[from].includes('TRAVELLING'), from);
  assert.equal(RECOVER_TO.TRAVELLING, 'IDLE');
  assert.ok(ALLOWED.TRAVELLING.includes('IDLE'));
  assert.ok(TIMEOUT_MS.TRAVELLING > 0 && TIMEOUT_MS.TRAVELLING <= 5000);
});
