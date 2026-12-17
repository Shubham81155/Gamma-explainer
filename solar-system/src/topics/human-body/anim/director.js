// Decides what the camera frames while animations run. It only asks the shell (ui.frameView / ui.releaseView); with no ui it does nothing.
// Targets are in body space and are converted to world space here, because the shell's camera lives in the world.
const FRAMES = {
  heartbeat: { target: [0.3, 13.6, 0.4], distance: 9 },
  breathing: { target: [0, 13.5, 0.3], distance: 11 },
  'blood-flow': { target: [0, 11.5, 0], distance: 19 },
  'nerve-signals': { target: [0, 10, 0], distance: 25 },
  'living-body': { target: [0, 12, 0], distance: 17 },
  joints: { target: [0, 10, 0], distance: 26 },
  walk: { target: [0, 9, 0], distance: 26 },
  wave: { target: [-1.5, 14, 0], distance: 22 },   // the raised right hand reaches above the head
};

export function createDirector({ THREE, ui, root, data, anchors, reducedMotion = false }) {
  const seconds = reducedMotion ? 0 : 1;
  function frame(target, distance) {
    if (!ui?.frameView) return;
    root.updateWorldMatrix(true, false);
    const w = root.localToWorld(new THREE.Vector3(...target));
    ui.frameView({ x: w.x, y: w.y, z: w.z }, distance, seconds);
  }
  const frameFor = (id) => { const f = FRAMES[id]; if (f) frame(f.target, f.distance); };
  return {
    started: (id) => frameFor(id),
    stopped(id, stillRunning) {
      const next = [...stillRunning].reverse().find((x) => FRAMES[x]);
      if (next) frameFor(next); else ui?.releaseView?.(seconds);
    },
    frameJoint(jointId, side) {
      const j = data.joints.find((x) => x.id === jointId);
      if (!j || !j.moves?.length) return;
      const pts = j.moves.map((id) => anchors.get(id)?.position).filter(Boolean)
        .map((p) => [side === 'right' ? -p.x : p.x, p.y, p.z]);
      if (!pts.length) return;
      const c = [0, 1, 2].map((i) => pts.reduce((s, p) => s + p[i], 0) / pts.length);
      if (side === 'both') c[0] = 0;
      const reach = Math.max(...pts.map((p) => Math.hypot(p[0] - c[0], p[1] - c[1], p[2] - c[2])));
      frame(c, Math.max(7, 2.4 * reach + 4));
    },
  };
}
