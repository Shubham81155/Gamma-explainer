// Joint movement. A joint rotates the bones listed in its `moves` about its pivot; joints nest (the elbow follows the shoulder, which
// follows the trunk), so each part's transform is the product of the joints above it, root first (forward kinematics).
//
// Every built part has a "pose group" per side (`parts`): `left` is the part as built (patient's left, +x) and `right` is its mirrored
// twin, which sits inside a parent scaled -1 in x. The twin is in mirrored coordinates, so a paired joint's factor is used as is there,
// while an unpaired joint (neck, spine, jaw: one rotation for both sides of the body) contributes S*F*S so both sides turn the same way.

const FLEX_SECONDS = 2, DEMO_SECONDS = 2.4;
const DEMO_ORDER = ['spine-joint', 'neck-joint', 'jaw-joint', 'shoulder-joint', 'elbow-joint', 'wrist-joint', 'hip-joint', 'knee-joint', 'ankle-joint'];

export function createJointRig(THREE, data, parts) {
  const joints = new Map(data.joints.map((j) => [j.id, j]));
  const depth = (j) => { let n = 0; for (let p = joints.get(j.parent); p; p = joints.get(p.parent)) n++; return n; };
  const angles = new Map(data.joints.map((j) => [j.id, { left: 0, right: 0 }]));
  const mirror = new THREE.Matrix4().makeScale(-1, 1, 1);
  const identity = new THREE.Matrix4();
  const touched = new Set();           // pose groups that currently hold a pose
  const itemJoints = new Map();        // item id -> joints that move it, root first
  for (const j of [...joints.values()].sort((a, b) => depth(a) - depth(b))) {
    for (const id of j.moves) { if (!itemJoints.has(id)) itemJoints.set(id, []); itemJoints.get(id).push(j); }
  }

  const factor = (j, deg) => {
    const [px, py, pz] = j.pivot, [ax, ay, az] = j.axis;
    return new THREE.Matrix4().makeTranslation(px, py, pz)
      .multiply(new THREE.Matrix4().makeRotationAxis(new THREE.Vector3(ax, ay, az).normalize(), THREE.MathUtils.degToRad(deg * (j.direction ?? 1))))
      .multiply(new THREE.Matrix4().makeTranslation(-px, -py, -pz));
  };
  const angleOf = (j, side) => { const a = angles.get(j.id); return j.paired ? a[side] : a.left; };

  function applyItem(id) {
    const pair = parts.get(id);
    if (!pair) return;
    for (const side of ['left', 'right']) {
      const group = pair[side];
      if (!group) continue;
      const m = new THREE.Matrix4();
      for (const j of itemJoints.get(id) ?? []) {
        const f = factor(j, angleOf(j, side));
        m.multiply(side === 'right' && !j.paired ? mirror.clone().multiply(f).multiply(mirror) : f);
      }
      if (!touched.has(group) && m.equals(identity)) continue;      // nothing to do for a side that has not moved
      group.matrixAutoUpdate = false;
      group.matrix.copy(m);
      group.matrixWorldNeedsUpdate = true;
      touched.add(group);
    }
  }

  return {
    setAngle(id, side, deg) {
      const j = joints.get(id);
      if (!j) return 0;
      const [lo, hi] = j.rangeDeg;
      const v = Math.min(hi, Math.max(lo, Number(deg) || 0));
      const a = angles.get(id);
      if (!j.paired) a.left = v;
      else { if (side !== 'right') a.left = v; if (side !== 'left') a.right = v; }
      j.moves.forEach(applyItem);
      return v;
    },
    angle: (id, side) => { const j = joints.get(id), a = angles.get(id); return !j ? 0 : (j.paired ? a[side === 'right' ? 'right' : 'left'] : a.left); },
    isRest: () => [...angles.values()].every((a) => a.left === 0 && a.right === 0),
    reset() {
      for (const a of angles.values()) { a.left = 0; a.right = 0; }
      for (const g of touched) { g.matrixAutoUpdate = true; g.matrix.identity(); g.matrixWorldNeedsUpdate = true; }
      touched.clear();
    },
  };
}

// The animation module. `pose` is { enter(), exit() }: the topic shows only the skeleton while the body is posed and restores the
// layers afterwards. A module started by a single bend() ends itself once the bend is back at rest (done()); the demo loops until stopped.
// A bend's shape over u in 0..1: smootherstep up over the first 35%, held at the peak to 65%, smootherstep back down.
const smoother = (x) => x * x * x * (x * (x * 6 - 15) + 10);
export const envelope = (u) => (u <= 0 ? 0 : u >= 1 ? 0 : u < 0.35 ? smoother(u / 0.35) : u <= 0.65 ? 1 : smoother((1 - u) / 0.35));

export function createJoints({ data, pose, controls }, rig) {
  const range = (id) => data.joints.find((j) => j.id === id).rangeDeg;
  const peakOf = (id) => { const [lo, hi] = range(id); const v = 0.7 * (hi > 0 ? hi : lo); return Math.sign(v) * Math.min(90, Math.abs(v)); };
  let tweens = [], demo = false, demoIndex = 0, running = false;

  // One tween per side of a joint. It starts from wherever the joint is now and blends back to rest, so a second bend that
  // overlaps the first (or the demo) carries on smoothly instead of snapping. A single-sided turn of a symmetric joint (the neck)
  // goes toward that side: positive is toward the body's own left (+x).
  function addTween(id, side, seconds) {
    const j = data.joints.find((x) => x.id === id);
    const [lo, hi] = j.rangeDeg;
    const sides = j.paired ? (side === 'both' ? ['left', 'right'] : [side]) : ['left'];
    const sign = !j.paired && side === 'right' && lo < 0 && hi > 0 ? -1 : 1;
    for (const s of sides) {
      const key = `${id}:${s}`;
      tweens = tweens.filter((t) => t.key !== key);
      tweens.push({ key, id, side: s, t: 0, seconds, peak: peakOf(id) * sign, from: rig.angle(id, s) });
    }
  }
  function bend(id, side = 'both') {
    if (!data.joints.some((j) => j.id === id)) return false;
    addTween(id, side, FLEX_SECONDS);
    return true;
  }
  function advance(dt) {
    for (const tw of tweens) {
      tw.t = Math.min(tw.seconds, tw.t + dt);
      const u = tw.t / tw.seconds;
      rig.setAngle(tw.id, tw.side, u >= 1 ? 0 : tw.peak * envelope(u) + tw.from * (1 - u));
    }
    tweens = tweens.filter((t) => t.t < t.seconds);
  }
  return {
    id: 'joints',
    bend,
    setDemo(on) { demo = !!on; },
    start() { controls?.animate('walk', false); controls?.animate('wave', false); running = true; tweens = []; demoIndex = 0; pose.enter(); },
    update(dt, t, tempo) {
      if (demo && !tweens.length) {
        addTween(DEMO_ORDER[demoIndex++ % DEMO_ORDER.length], 'both', DEMO_SECONDS);
      }
      advance(dt * tempo);
    },
    done: () => running && !demo && tweens.length === 0,
    stop() { if (!running) return; running = false; tweens = []; rig.reset(); pose.exit(); },
    dispose() { this.stop(); },
  };
}
