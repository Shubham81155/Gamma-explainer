// Blood flow: red cells along the arteries (away from the heart) and blue along the veins (toward it), using the same waypoint paths
// the vessels are drawn from, so shape and motion always agree. A vein is a circulatory item with a tint.
import { createStreams } from './streams.js';

const ARTERY = '#ff5a4d', VEIN = '#5c8dff';

export function createBloodFlow({ THREE, root, layers, data }) {
  const pathById = new Map(data.paths.map((p) => [p.id, p]));
  const specs = data.bodies
    .filter((i) => i.systems[0] === 'circulatory' && i.gen.path && pathById.has(i.gen.path))
    .map((item) => {
      const path = pathById.get(item.gen.path);
      const length = new THREE.CatmullRomCurve3(path.points.map((p) => new THREE.Vector3(...p))).getLength();
      return {
        id: item.id, points: path.points, reverse: path.reverse === true,
        count: Math.max(2, Math.round(length / 1.2)), speed: 3, gap: 0, size: Math.max(0.05, path.radius * 0.9),
        colour: item.gen.tint ? VEIN : ARTERY, isVisible: () => layers.isItemVisible(item.id),
      };
    });
  let streams = null, clock = 0;
  return {
    id: 'blood-flow',
    start() { clock = 0; streams = createStreams(THREE, root, specs, { name: 'blood-flow' }); },
    update(dt, t, tempo) { clock += dt * tempo; streams?.update(clock); },   // own clock: a tempo change never makes the cells jump
    stop() { streams?.dispose(); streams = null; },
    dispose() { this.stop(); },
  };
}
