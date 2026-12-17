import test from 'node:test';
import assert from 'node:assert/strict';
import { createAnimator } from '../src/topics/human-body/anim/animator.js';

const fake = (id) => {
  const m = { id, calls: [], starts: 0, stops: 0, disposed: 0 };
  m.start = () => { m.starts++; };
  m.stop = () => { m.stops++; };
  m.update = (dt, t, tempo) => m.calls.push([dt, t, tempo]);
  m.dispose = () => { m.disposed++; };
  return m;
};
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} != ${b}`);

test('animator: idle update returns false and calls nothing', () => {
  const a = fake('a'); const an = createAnimator({ modules: [a] });
  assert.equal(an.update(0.1), false);
  assert.equal(a.calls.length, 0);
  assert.deepEqual(an.running(), []);
});
test('animator: a started module gets (dt, seconds since start, tempo) and update returns true', () => {
  const a = fake('a'); const an = createAnimator({ modules: [a] });
  assert.equal(an.start('a'), true);
  assert.equal(an.isRunning('a'), true);
  assert.equal(an.update(0.1), true);
  assert.equal(an.update(0.1), true);
  near(a.calls[0][1], 0.1); near(a.calls[1][1], 0.2); assert.equal(a.calls[1][2], 1);
  assert.equal(a.starts, 1);
});
test('animator: starting twice runs start once; stop calls stop once and goes idle', () => {
  const a = fake('a'); const an = createAnimator({ modules: [a] });
  an.start('a'); an.start('a');
  assert.equal(a.starts, 1);
  an.stop('a'); an.stop('a');
  assert.equal(a.stops, 1);
  assert.equal(an.update(0.1), false);
});
test('animator: unknown ids do nothing', () => {
  const an = createAnimator({ modules: [fake('a')] });
  assert.equal(an.start('zzz'), false);
  assert.doesNotThrow(() => an.stop('zzz'));
  assert.equal(an.isRunning('zzz'), false);
});
test('animator: stopAll stops every running module', () => {
  const a = fake('a'), b = fake('b'); const an = createAnimator({ modules: [a, b] });
  an.start('a'); an.start('b'); an.stopAll();
  assert.equal(a.stops + b.stops, 2);
  assert.deepEqual(an.running(), []);
  assert.equal(an.update(0.1), false);
});
test('animator: tempo steps 0.5, 1, 2 and clamps', () => {
  const an = createAnimator({ modules: [] });
  assert.equal(an.tempo(), 1);
  assert.equal(an.faster(), 2); assert.equal(an.faster(), 2);
  assert.equal(an.slower(), 1); assert.equal(an.slower(), 0.5); assert.equal(an.slower(), 0.5);
});
test('animator: reduced motion halves the effective tempo passed to modules', () => {
  const a = fake('a'); const an = createAnimator({ modules: [a], reducedMotion: true });
  an.start('a'); an.update(0.1);
  assert.equal(a.calls[0][2], 0.5);
  an.faster(); an.update(0.1);
  assert.equal(a.calls[1][2], 1);
});
test('animator: dispose stops and disposes every module; onChange fires on start, stop and tempo', () => {
  const a = fake('a'); let changes = 0;
  const an = createAnimator({ modules: [a], onChange: () => changes++ });
  an.start('a'); an.faster(); an.stop('a');
  assert.equal(changes, 3);
  an.start('a'); an.dispose();
  assert.equal(a.stops, 2); assert.equal(a.disposed, 1);
});

test('animator: a module whose done() turns true is stopped after the frame it finishes in', () => {
  const a = fake('a'); let finished = false; a.done = () => finished;
  const an = createAnimator({ modules: [a] });
  an.start('a');
  assert.equal(an.update(0.1), true);
  finished = true;
  assert.equal(an.update(0.1), true, 'that last frame is still drawn');
  assert.equal(a.stops, 1);
  assert.equal(an.isRunning('a'), false);
  assert.equal(an.update(0.1), false);
});

test('animator: onStart and onStop fire once per real start and stop (also from stopAll and done)', () => {
  const events = [];
  const a = fake('a'), b = fake('b'); let over = false; b.done = () => over;
  const an = createAnimator({ modules: [a, b], onStart: (id) => events.push(`+${id}`), onStop: (id) => events.push(`-${id}`) });
  an.start('a'); an.start('a'); an.start('b');
  an.stop('a'); an.stop('a');
  over = true; an.update(0.1);
  an.start('a'); an.stopAll();
  assert.deepEqual(events, ['+a', '+b', '-a', '-b', '+a', '-a']);
});
