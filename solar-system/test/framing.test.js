import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createFraming, shiftBesidePanel } from '../src/framing.js';

const setup = () => {
  const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 2000); camera.position.set(0, 11, 33);
  const controls = { target: new THREE.Vector3(0, 10, 0) };
  return { camera, controls, f: createFraming({ THREE, camera, controls }) };
};
const near = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) < e, `${a} != ${b}`);
const nearV = (a, b, e = 1e-6) => assert.ok(a.distanceTo(b) < e, `${a.toArray()} != ${b.toArray()}`);

test('framing: arrives at the target and the distance, keeping the viewing direction', () => {
  const { camera, controls, f } = setup();
  const dir = camera.position.clone().sub(controls.target).normalize();
  f.frameTo({ target: new THREE.Vector3(1, 13, 0.5), distance: 9 });
  f.update(1.1);
  nearV(controls.target, new THREE.Vector3(1, 13, 0.5));
  near(camera.position.distanceTo(controls.target), 9);
  nearV(camera.position.clone().sub(controls.target).normalize(), dir);
});
test('framing: mid-way it has moved but not arrived, and update reports it', () => {
  const { camera, f } = setup(); const start = camera.position.clone();
  f.frameTo({ target: new THREE.Vector3(0, 13, 0), distance: 9 });
  assert.equal(f.update(0.5), true); assert.equal(f.isActive(), true);
  assert.ok(camera.position.distanceTo(start) > 0.5);
  f.update(1); assert.equal(f.update(0.1), false);
});
test('framing: release restores the view from before the first frameTo, even after two frames', () => {
  const { camera, controls, f } = setup(); const p = camera.position.clone(), t = controls.target.clone();
  f.frameTo({ target: new THREE.Vector3(0, 13, 0), distance: 9 }); f.update(1.1);
  f.frameTo({ target: new THREE.Vector3(0, 12, 0), distance: 17 }); f.update(1.1);
  f.release(); f.update(1.1);
  nearV(camera.position, p); nearV(controls.target, t);
});
test('framing: after cancel (the user took over) nothing moves and release does nothing', () => {
  const { camera, controls, f } = setup();
  f.frameTo({ target: new THREE.Vector3(0, 13, 0), distance: 9 }); f.update(0.4);
  f.cancel();
  assert.equal(f.isActive(), false); assert.equal(f.update(0.5), false);
  const p = camera.position.clone(), t = controls.target.clone();
  f.release(); f.update(2);
  nearV(camera.position, p); nearV(controls.target, t);
});
test('framing: seconds 0 jumps at once', () => {
  const { camera, controls, f } = setup();
  f.frameTo({ target: new THREE.Vector3(0, 13, 0), distance: 9, seconds: 0 });
  near(camera.position.distanceTo(controls.target), 9); nearV(controls.target, new THREE.Vector3(0, 13, 0));
});

test('framing: once the user takes over a run, later frameTo calls are ignored until the run is released', () => {
  const { camera, f } = setup();
  f.frameTo({ target: new THREE.Vector3(0, 13, 0), distance: 9 }); f.update(1.1);
  f.cancel();
  const p = camera.position.clone();
  f.frameTo({ target: new THREE.Vector3(0, 12, 0), distance: 17 }); f.update(1.1);
  nearV(camera.position, p);
  f.release();                                           // every animation is off: the run is over
  f.frameTo({ target: new THREE.Vector3(0, 12, 0), distance: 17 }); f.update(1.1);
  near(camera.position.distanceTo(new THREE.Vector3(0, 12, 0)), 17);
});
test('framing: a cancel with no run in progress does not block the next run, and reset clears a takeover', () => {
  const a = setup(); a.f.cancel();
  a.f.frameTo({ target: new THREE.Vector3(0, 13, 0), distance: 9 }); a.f.update(1.1);
  near(a.camera.position.distanceTo(new THREE.Vector3(0, 13, 0)), 9);
  const b = setup(); b.f.frameTo({ target: new THREE.Vector3(0, 13, 0), distance: 9 }); b.f.cancel(); b.f.reset();
  b.f.frameTo({ target: new THREE.Vector3(0, 12, 0), distance: 17 }); b.f.update(1.1);
  near(b.camera.position.distanceTo(new THREE.Vector3(0, 12, 0)), 17);
});

test('a view beside a panel is shifted by half the panel, so the scene is centred in what is left', () => {
  // 1000 px wide, the panel covers the right 300: the free part is centred 150 px left of the middle.
  const visible = 2 * 60 * Math.tan((25 * Math.PI) / 180) * 2;      // world units across the screen at that distance
  const s = shiftBesidePanel({ width: 1000, panelLeft: 700, fov: 50, aspect: 2, distance: 60 });
  assert.ok(Math.abs(s - visible * 0.15) < 1e-9);
});
test('a panel that spans the screen (a phone), or none, leaves the view alone', () => {
  assert.equal(shiftBesidePanel({ width: 400, panelLeft: 10, fov: 50, aspect: 0.5, distance: 60 }), null);
  assert.equal(shiftBesidePanel({ width: 1000, panelLeft: 1000, fov: 50, aspect: 2, distance: 60 }), null);
});
