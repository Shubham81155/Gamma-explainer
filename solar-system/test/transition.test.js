import test from 'node:test';
import assert from 'node:assert/strict';
import { createTransition } from '../src/transition.js';

function rig(over = {}) {
  const log = [];
  let state = 'IDLE';
  const orb = { setState: (s) => { state = s; log.push('orb:' + s); return true; }, getState: () => state };
  const resolvers = [];
  const sleep = (ms) => new Promise((r) => { log.push('sleep:' + ms); resolvers.push(r); });
  const t = createTransition({ swap: (id) => { log.push('swap:' + id); return true; }, setPhase: (p) => log.push('phase:' + p), orb, sleep, ...over });
  const tick = async () => { await Promise.resolve(); await Promise.resolve(); resolvers.shift()?.(); await Promise.resolve(); await Promise.resolve(); };
  return { t, log, orb, tick };
}

test('full sequence swaps exactly once, between fade out and fade in', async () => {
  const { t, log, tick } = rig();
  const p = t.go('cpu');
  await tick(); await tick();
  assert.equal(await p, true);
  assert.deepEqual(log, ['orb:TRAVELLING', 'phase:out', 'sleep:400', 'swap:cpu', 'phase:in', 'sleep:500', 'phase:null', 'orb:IDLE']);
});

test('a request during a transition retargets instead of queueing', async () => {
  const { t, log, tick } = rig();
  const p = t.go('cpu');
  await Promise.resolve();
  await t.go('home');
  await tick(); await tick();
  await p;
  assert.equal(log.filter((l) => l.startsWith('swap')).length, 1);
  assert.ok(log.includes('swap:home'));
});

test('instant mode (XR) swaps at once with no orb change', async () => {
  const { t, log } = rig({ mode: () => 'instant' });
  await t.go('cpu');
  assert.deepEqual(log, ['swap:cpu']);
});

test('reduced motion halves the fades', async () => {
  const { t, log, tick } = rig({ mode: () => 'fade' });
  const p = t.go('cpu'); await tick(); await tick(); await p;
  assert.ok(log.includes('sleep:200') && log.includes('sleep:250'));
});

test('does not undo an orb state the voice layer moved on to', async () => {
  const { t, log, orb, tick } = rig();
  const p = t.go('cpu');
  await Promise.resolve();
  orb.setState('SPEAKING');
  await tick(); await tick(); await p;
  assert.notEqual(log.at(-1), 'orb:IDLE');
});

test('a failing swap still ends the transition cleanly', async () => {
  const { t, log, tick } = rig({ swap: () => { throw new Error('boom'); } });
  const p = t.go('cpu'); await tick(); await tick();
  assert.equal(await p, false);
  assert.equal(t.isRunning(), false);
  assert.ok(log.includes('phase:null'));
});

test('the scene stays hidden, and the orb keeps travelling, until the new topic is ready to draw', async () => {
  let done;
  const { t, log } = rig({ sleep: async () => {}, ready: () => new Promise((r) => { done = r; }) });
  const going = t.go('cpu');
  await new Promise((r) => setTimeout(r, 5));
  assert.deepEqual(log, ['orb:TRAVELLING', 'phase:out', 'swap:cpu']);
  done();
  await going;
  assert.deepEqual(log.slice(3), ['phase:in', 'phase:null', 'orb:IDLE']);
});

test('a topic asked for while another is getting ready is opened too, not lost', async () => {
  let release;
  const { t, log } = rig({ sleep: async () => {}, ready: () => (release ? undefined : new Promise((r) => { release = r; })) });
  const going = t.go('cpu');
  await new Promise((r) => setTimeout(r, 5));
  t.go('home');
  release();
  await going;
  assert.deepEqual(log.filter((l) => l.startsWith('swap')), ['swap:cpu', 'swap:home']);
});
