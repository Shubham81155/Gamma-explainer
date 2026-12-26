// The Blender-built CPU model (public/models/cpu.glb, see scripts/blender/build_cpu.py): one node per part id, already in board space.
// Hands out copies of its parts and upgrades the materials that need more than glTF's basics. Geometry and textures are shared, so a copy
// costs almost nothing. Parts listed in `own` get their own materials, because the topic fades them or makes them glow one at a time.
// `tint`: part id -> colour, for the copper routes that are coloured by layer.
const UPGRADES = {
  // brushed nickel stretches its highlights across the brushing
  lid: (m) => { m.anisotropy = 0.55; m.anisotropyRotation = Math.PI / 2; m.envMapIntensity = 1.1; },
  // bare silicon shows rainbow colours, because its layers are about as thin as light waves; kept faint so the layer colours still read
  die: (m) => { m.iridescence = 0.3; m.iridescenceIOR = 1.6; m.iridescenceThicknessMinimum = 260; m.iridescenceThicknessMaximum = 420; m.clearcoat = 0.3; m.clearcoatRoughness = 0.12; },
  // the green lacquer over the copper
  board: (m) => { m.clearcoat = 0.45; m.clearcoatRoughness = 0.35; },
  substrate: (m) => { m.clearcoat = 0.5; m.clearcoatRoughness = 0.25; },
  'ram-pcb': (m) => { m.clearcoat = 0.4; m.clearcoatRoughness = 0.3; },
};

export function createModelParts(THREE, scene, { own = [], tint = new Map() } = {}) {
  const nameOf = (o) => o.userData?.name ?? o.name;
  const nodes = new Map(scene.children.map((o) => [nameOf(o), o]));
  const owned = new Set(own);
  const shared = new Map();              // material in the file -> the one used in the scene
  const main = new Map();                // part id -> its first material
  const made = [];

  function upgrade(source) {
    const change = UPGRADES[source.name];
    if (!change) { const m = source.clone(); made.push(m); return m; }
    const m = new THREE.MeshPhysicalMaterial();
    THREE.MeshStandardMaterial.prototype.copy.call(m, source);
    m.defines = { STANDARD: '', PHYSICAL: '' };
    change(m);
    made.push(m);
    return m;
  }
  function materialFor(source, id, mine) {
    const cache = mine ?? shared;
    if (!cache.has(source)) {
      const m = upgrade(source);
      if (tint.has(id)) { m.color.lerp(tint.get(id), 0.55); m.emissive.copy(tint.get(id)); m.emissiveIntensity = 0.22; }
      else if (mine) m.emissiveIntensity = 0;      // glTF materials start at 1, and the animations add their glow to this
      cache.set(source, m);
    }
    return cache.get(source);
  }
  function copy(node, id) {
    const o = node.clone(true);
    const mine = owned.has(id) || tint.has(id) ? new Map() : null;
    o.traverse((m) => {
      m.userData.partId = id;
      if (nameOf(m) === 'fan-rotor') m.userData.spin = true;
      if (!m.isMesh) return;
      m.material = materialFor(m.material, id, mine);
      if (!main.has(id)) main.set(id, m.material);
    });
    return o;
  }
  return {
    has: (id) => nodes.has(id),
    build: (id) => copy(nodes.get(id), id),
    // The insides of the cores that are not labelled part by part; taps on them select the core.
    decor(coreId) { const n = nodes.get(`decor-${coreId}`); return n ? copy(n, coreId) : null; },
    materialOf: (id) => main.get(id),
    // Frees the graphics memory. The loaded file stays in ordinary memory, so opening the topic again uploads it without a download.
    dispose() {
      made.forEach((m) => m.dispose()); made.length = 0; shared.clear(); main.clear();
      scene.traverse((o) => {
        if (!o.isMesh) return;
        o.geometry.dispose();
        for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap']) o.material[k]?.dispose();
      });
    },
  };
}
