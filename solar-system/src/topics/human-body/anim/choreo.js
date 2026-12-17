// Walk and wave: looping whole-body poses driven straight onto the joint rig. Angles are in each joint's own range
// (positive = flexed / raised forward), and left and right mean the body's own sides.
const TAU = Math.PI * 2;
const pair = (id, left, right) => [{ id, side: 'left', deg: left }, { id, side: 'right', deg: right }];

// Walking in place: hips in antiphase, the arm opposite to the leg, the knee flexing on the forward swing, elbows relaxed.
export function walkAngles(phase) {
  const s = Math.sin(TAU * phase), c = Math.cos(TAU * phase);
  return [
    ...pair('hip-joint', 25 * s, -25 * s),
    ...pair('knee-joint', 45 * Math.max(0, c), 45 * Math.max(0, -c)),
    ...pair('shoulder-joint', -20 * s, 20 * s),
    ...pair('elbow-joint', 12.5 * (1 - s), 12.5 * (1 + s)),
  ];
}

// Waving the right hand: arm raised, forearm and wrist swinging. The left side is held at rest.
export function waveAngles(phase) {
  const s = Math.sin(TAU * phase), c = Math.cos(TAU * phase);
  return [
    ...pair('shoulder-joint', 0, 140 + 5 * s),
    ...pair('elbow-joint', 0, 60 + 30 * s),
    ...pair('wrist-joint', 0, 20 * c),
  ];
}

const CYCLE_SECONDS = { walk: 1.2, wave: 0.9 }, RAMP_SECONDS = 0.6;
const OTHERS = { walk: ['joints', 'wave'], wave: ['joints', 'walk'] };

// controls: { animate(id, on), isRunning(id) }. Starting one of walk, wave or the joint demo stops the others (one pose at a time).
export function createChoreo({ id, rig, pose, controls }) {
  const angles = id === 'walk' ? walkAngles : waveAngles;
  let phase = 0, blend = 0, running = false;
  return {
    id,
    start() { OTHERS[id].forEach((x) => controls.animate(x, false)); running = true; phase = 0; blend = 0; pose.enter(); },
    update(dt, t, tempo) {
      phase = (phase + (dt * tempo) / CYCLE_SECONDS[id]) % 1;
      blend = Math.min(1, blend + dt / RAMP_SECONDS);          // eases into the pose; the tempo changes only the speed
      for (const { id: j, side, deg } of angles(phase)) rig.setAngle(j, side, deg * blend);
    },
    stop() { if (!running) return; running = false; rig.reset(); pose.exit(); },
    dispose() { this.stop(); },
  };
}
