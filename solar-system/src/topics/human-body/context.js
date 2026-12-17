// Build context handed to every generator. `forItem(item)` gives the context for one part: `material()` is that part's material.
// Everything created through it is tracked so disposeAll() frees it when the topic closes.
import { makeMaterials } from './materials.js';

export function createContext(THREE, { systems, paths = [] }) {
  const tracked = new Set();
  const track = (o) => { tracked.add(o); return o; };
  const geoCache = new Map();
  const mats = makeMaterials(THREE, systems, track);
  const pathById = new Map(paths.map((p) => [p.id, p]));
  const base = {
    THREE, track, ghost: mats.ghost,
    geometry(key, make) { if (!geoCache.has(key)) geoCache.set(key, track(make())); return geoCache.get(key); },
    path: (id) => pathById.get(id),
  };
  base.sphere = () => base.geometry('sphere', () => new THREE.SphereGeometry(1, 32, 24));   // the one shared unit sphere, round enough to read as smooth
  base.dots = () => base.geometry('dots', () => new THREE.SphereGeometry(1, 16, 12));        // for clouds of tiny instances (teeth, nodes, nails): hundreds of them, too small to show more
  return {
    base,
    forItem: (item) => ({ ...base, material: () => mats.material(item.systems[0], item.gen?.tint) }),
    disposeAll() { tracked.forEach((o) => o.dispose?.()); tracked.clear(); geoCache.clear(); },
  };
}
