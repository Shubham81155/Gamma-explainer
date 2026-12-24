// The real motherboard model (a glTF file) as the board in Build mode. The generated parts are re-laid onto its real features (the CPU
// socket, the four DIMM slots, the power connectors) by board-layout.js. Parts that the model already draws (the socket, slots and
// connectors) stay as invisible "proxies": nothing is drawn for them, but they can be clicked and outlined.
import { computeLayout } from './board-layout.js';

export function createBoard({ THREE, root, anchors, items, paths, boardData, loadGltf, partBounds }) {
  const byId = new Map(items.map((i) => [i.id, i]));
  const home = new Map([...anchors].map(([id, a]) => [id, a.position.clone()]));   // where each part sits in explore (generated board space)
  const bounds = (id) => partBounds(byId.get(id).gen, paths);
  const origin = (id) => { const { min, max } = bounds(id); return { x: (min[0] + max[0]) / 2, y: (min[1] + max[1]) / 2, z: (min[2] + max[2]) / 2 }; };
  const footprint = (id) => { const { min, max } = bounds(id); return { w: max[0] - min[0], d: max[2] - min[2] }; };
  const height = (id) => { const { min, max } = bounds(id); return max[1] - min[1]; };
  const layout = computeLayout({ layout: boardData.layout, unitsPerMetre: boardData.unitsPerMetre, origin, footprint, height });
  const proxies = new Set(boardData.proxies);
  const traces = new Set(boardData.traces ?? []);
  const holder = new THREE.Group();
  holder.visible = false;
  root.add(holder);
  let model = null, loading = null;
  const hidden = new Map();               // proxy id -> meshes switched off

  function load() {
    if (model) return Promise.resolve(true);
    loading ??= loadGltf(boardData.model).then((gltf) => {
      model = gltf.scene;
      const K = boardData.unitsPerMetre;
      model.scale.setScalar(K);
      model.position.y = -boardData.surfaceY * K;          // the board's top surface sits at y = 0, like the generated board
      model.traverse((o) => { if (o.isMesh) { o.receiveShadow = true; o.castShadow = true; } });
      holder.add(model);
      return true;
    }).catch((e) => { console.warn('[board] model failed to load, using the generated board', e); loading = null; return false; });
    return loading;
  }
  function hideProxy(id) {
    if (hidden.has(id)) return;
    const meshes = [];
    anchors.get(id).traverse((o) => { if (o.isMesh && o.visible && !o.userData.highlight) { o.visible = false; meshes.push(o); } });
    hidden.set(id, meshes);
  }
  function showProxy(id) {
    for (const m of hidden.get(id) ?? []) m.visible = true;
    hidden.delete(id);
  }
  return {
    load, ready: () => !!model, proxyIds: () => [...proxies], isTrace: (id) => traces.has(id), has: (id) => layout.has(id),
    setShown: (v) => { holder.visible = !!v && !!model; },
    homeY: (id) => layout.get(id)?.pos[1] ?? home.get(id)?.y ?? 0,
    place(id) {
      const L = layout.get(id), a = anchors.get(id);
      if (!L || !a) return false;
      a.position.set(...L.pos); a.rotation.y = L.rotY; a.scale.set(...L.scale);
      if (proxies.has(id)) hideProxy(id);
      return true;
    },
    restore(id) {
      const a = anchors.get(id), h = home.get(id);
      if (!a || !h) return;
      a.position.copy(h); a.rotation.y = 0; a.scale.setScalar(1);
      showProxy(id);
    },
    dispose() { root.remove(holder); model?.traverse((o) => { o.geometry?.dispose?.(); for (const m of [].concat(o.material ?? [])) { for (const k of Object.keys(m)) m[k]?.isTexture && m[k].dispose(); m.dispose?.(); } }); },
  };
}
