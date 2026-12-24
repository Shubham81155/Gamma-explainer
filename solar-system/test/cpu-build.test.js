import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createBuild } from '../src/topics/shared/build.js';

const build = JSON.parse(readFileSync(new URL('../src/data/cpu-build.json', import.meta.url)));
const cpu = JSON.parse(readFileSync(new URL('../src/data/cpu.json', import.meta.url)));
const ids = new Set(cpu.bodies.map((b) => b.id));

test('every body id in the build data exists, and requires point at earlier steps', () => {
  const seen = new Set();
  for (const id of build.hidden) assert.ok(ids.has(id), `hidden ${id}`);
  for (const s of build.steps) {
    for (const id of [...s.reveal, ...s.targets, ...Object.keys(s.wrong)]) assert.ok(ids.has(id), `${s.id}: ${id}`);
    for (const r of s.requires) assert.ok(seen.has(r), `${s.id} requires earlier step ${r}`);
    for (const id of s.reveal) assert.ok(build.hidden.includes(id), `${s.id} reveals ${id} so it must start hidden`);
    assert.ok(s.lesson.length > 20 && s.title && s.part);
    seen.add(s.id);
  }
});

test('full build in order completes', () => {
  const b = createBuild(build); b.start();
  for (const s of build.steps) assert.equal(b.place(s.id).ok, true, s.id);
  assert.equal(b.complete(), true);
  assert.match(b.hint(), /complete/i);
});

test('order is enforced with a teaching message', () => {
  const b = createBuild(build); b.start();
  const r = b.place('cooler');
  assert.equal(r.ok, false);
  assert.match(r.message, /paste/i);
  assert.deepEqual(b.placed(), []);
});

test('a wrong slot is refused with its own message and nothing is placed', () => {
  const b = createBuild(build); b.start();
  b.place('cpu'); b.place('paste'); b.place('cooler');
  const r = b.place('ram-a', 'ram-slot-4');
  assert.equal(r.ok, false);
  assert.match(r.message, /slot 1/);
  assert.equal(b.place('ram-a', 'ram-slot-1').ok, true);
  assert.equal(b.place('ram-b', 'ram-slot-2').ok, false);
  assert.equal(b.place('ram-b', 'ram-slot-3').ok, true);
});

test('hold, ghosts, undo and reset', () => {
  const b = createBuild(build); b.start();
  assert.deepEqual(b.ghosts(), ['socket']);              // nothing held: the next step's target
  assert.equal(b.hold('cooler'), true);
  assert.deepEqual(b.ghosts(), []);                      // held part is not placeable yet
  b.place('cpu');
  for (const id of ['die', 'lid', 'substrate', 'thermal-paste', 'memory-controller']) assert.ok(b.revealed().includes(id), id);
  assert.equal(b.undo().id, 'cpu');
  assert.deepEqual(b.revealed(), []);
  b.place('cpu'); b.reset();
  assert.deepEqual(b.placed(), []);
});

test('nothing works until build mode starts, and exit clears it', () => {
  const b = createBuild(build);
  assert.equal(b.place('cpu').ok, false);
  b.start(); b.place('cpu'); b.exit();
  assert.equal(b.isActive(), false);
  assert.deepEqual(b.placed(), []);
});

test('placing twice is refused', () => {
  const b = createBuild(build); b.start();
  b.place('cpu');
  assert.equal(b.place('cpu').ok, false);
});
