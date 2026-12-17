import test from 'node:test';
import assert from 'node:assert/strict';
import { createTimeControl } from '../src/time-control.js';

const timed = { timeControls: true };
const untimed = { timeControls: false };

test('pause and resume work for a topic with time controls', () => {
  let topic = timed;
  const tc = createTimeControl(() => topic);
  assert.equal(tc.paused, false);
  tc.setPaused(true);
  assert.equal(tc.paused, true);
  tc.setPaused(false);
  assert.equal(tc.paused, false);
});

test('pause is ignored for a topic without time controls', () => {
  const tc = createTimeControl(() => untimed);
  tc.setPaused(true);
  assert.equal(tc.paused, false);
});

test('toggle flips the state and returns it', () => {
  const tc = createTimeControl(() => timed);
  assert.equal(tc.toggle(), true);
  assert.equal(tc.toggle(), false);
});

test('reset clears a paused state so a switched-to topic never starts frozen', () => {
  const tc = createTimeControl(() => timed);
  tc.setPaused(true);
  tc.reset();
  assert.equal(tc.paused, false);
});

test('speed nudges are ignored for a topic without time controls', () => {
  let topic = timed;
  const tc = createTimeControl(() => topic);
  assert.equal(tc.canChangeSpeed(), true);
  topic = untimed;
  assert.equal(tc.canChangeSpeed(), false);
});
