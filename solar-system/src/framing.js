// Eases the camera onto a point and back. The first frameTo of a run remembers the user's own view so release() can return to it;
// cancel() (the user took over) forgets it, so nothing ever yanks the camera back from where the user left it.
const ease = (u) => (u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2);

export function createFraming({ THREE, camera, controls }) {
  let saved = null;       // the user's view before the first frameTo: { pos, target }
  let returning = null;   // the saved view while a release is still on its way back
  let move = null;        // { fromP, fromT, toP, toT, t, seconds, release }
  let tookOver = false;   // the user moved the camera during a run: no more steering until every animation is off (release)

  function go(toP, toT, seconds, release) {
    if (seconds <= 0) { camera.position.copy(toP); controls.target.copy(toT); move = null; if (release) returning = null; return; }
    move = { fromP: camera.position.clone(), fromT: controls.target.clone(), toP, toT, t: 0, seconds, release };
  }
  return {
    frameTo({ target, distance, seconds = 1 }) {
      if (tookOver) return;
      if (!saved) saved = returning ?? { pos: camera.position.clone(), target: controls.target.clone() };
      returning = null;
      const dir = camera.position.clone().sub(controls.target);
      if (dir.lengthSq() < 1e-12) dir.set(0, 0.2, 1);
      dir.normalize();
      go(target.clone().addScaledVector(dir, distance), target.clone(), seconds, false);
    },
    release(seconds = 1) {
      if (!saved) { tookOver = false; return; }          // the run is over (or the user had left it): nothing to give back
      const s = saved; saved = null; returning = s;
      go(s.pos, s.target, seconds, true);
    },
    cancel() { if (saved || returning || move) tookOver = true; saved = null; returning = null; move = null; },   // the user took over
    reset() { saved = null; returning = null; move = null; tookOver = false; },                                    // a fresh start (reset view, topic change)
    isActive: () => move !== null,
    update(dt) {
      if (!move) return false;
      move.t = Math.min(move.seconds, move.t + dt);
      const k = ease(move.t / move.seconds);
      camera.position.lerpVectors(move.fromP, move.toP, k);
      controls.target.lerpVectors(move.fromT, move.toT, k);
      if (move.t >= move.seconds) { if (move.release) returning = null; move = null; }
      return true;
    },
  };
}

// How far (in world units, to the right) to aim past a point so it appears in the middle of the space left of a panel on the right.
// null when there is no such space: the panel spans most of the screen (a phone), or is not there.
export function shiftBesidePanel({ width, panelLeft, fov, aspect, distance }) {
  const covered = 1 - panelLeft / width;
  if (covered <= 0 || covered > 0.45) return null;
  const visible = 2 * distance * Math.tan((fov * Math.PI) / 360) * aspect;
  return (visible * covered) / 2;
}
