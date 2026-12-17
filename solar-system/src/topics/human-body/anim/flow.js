// Blood flow and nerve signals: particles along the same waypoint paths the vessels and nerves are drawn from.
// Blood flow: red cells along the arteries (away from the heart) and blue along the veins (toward it), using the same waypoint paths
// the vessels are drawn from, so shape and motion always agree. A vein is a circulatory item with a tint.
import { createStreams } from './streams.js';

const ARTERY = '#ff5a4d', VEIN = '#5c8dff';

// A paired part (gen.mirror) is drawn once and reflected to the other side by the topic, so its stream is reflected too.
const withMirror = (item, spec) => (item.gen.mirror
  ? [spec, { ...spec, id: `${spec.id}:right`, points: spec.points.map(([x, y, z]) => [-x, y, z]), offset: spec.mirrorOffset ?? spec.offset }]
  : [spec]);

export function createBloodFlow({ THREE, root, layers, data, vitals = { beat: 0 } }) {
  const pathById = new Map(data.paths.map((p) => [p.id, p]));
  const specs = data.bodies
    .filter((i) => i.systems[0] === 'circulatory' && i.gen.path && pathById.has(i.gen.path))
    .flatMap((item) => {
      const path = pathById.get(item.gen.path);
      const length = new THREE.CatmullRomCurve3(path.points.map((p) => new THREE.Vector3(...p))).getLength();
      return withMirror(item, {
        id: item.id, points: path.points, reverse: path.reverse === true,
        count: Math.max(2, Math.round(length / 1.2)), speed: 3, gap: 0, size: Math.max(0.12, path.radius * 1.6), trail: 2,
        pulse: () => 1 + 0.5 * vitals.beat,          // the cells swell with each push of the heart
        colour: item.gen.tint ? VEIN : ARTERY, isVisible: () => layers.isItemVisible(item.id),
      });
    });
  let streams = null, clock = 0;
  return {
    id: 'blood-flow',
    start() { clock = 0; streams = createStreams(THREE, root, specs, { name: 'blood-flow' }); },
    update(dt, t, tempo) { clock += dt * tempo; streams?.update(clock); },   // own clock: a tempo change never makes the cells jump
    idle: () => specs.every((sp) => !sp.isVisible()),
    stop() { streams?.dispose(); streams = null; },
    dispose() { this.stop(); },
  };
}

// Nerve signals: short bright pulses leaving the brain and spinal cord, in bursts with quiet gaps between them. Each nerve gets a
// repeatable phase from its id so the signals do not all fire together.
export const signalOffset = (id) => {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) { h ^= id.charCodeAt(i); h = Math.imul(h, 16777619); }
  return ((h >>> 0) % 1000) / 1000;
};

export function createNerveSignals({ THREE, root, layers, data }) {
  const pathById = new Map(data.paths.map((p) => [p.id, p]));
  const specs = data.bodies
    .filter((i) => i.systems[0] === 'nervous' && i.gen.path && pathById.has(i.gen.path))
    .flatMap((item) => {
      const path = pathById.get(item.gen.path);
      const length = new THREE.CatmullRomCurve3(path.points.map((p) => new THREE.Vector3(...p))).getLength();
      return withMirror(item, {
        id: item.id, points: path.points, reverse: path.reverse === true, count: 2, speed: 7, gap: length * 1.5 + 2,
        size: Math.max(0.14, path.radius * 2.4), trail: 5, colour: '#fff2a8', offset: signalOffset(item.id), mirrorOffset: signalOffset(`${item.id}:right`),
        isVisible: () => layers.isItemVisible(item.id),
      });
    });
  let streams = null, clock = 0;
  return {
    id: 'nerve-signals',
    start() { clock = 0; streams = createStreams(THREE, root, specs, { name: 'nerve-signals' }); },
    update(dt, t, tempo) { clock += dt * tempo; streams?.update(clock); },
    idle: () => specs.every((sp) => !sp.isVisible()),
    stop() { streams?.dispose(); streams = null; },
    dispose() { this.stop(); },
  };
}
