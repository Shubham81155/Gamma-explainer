// Builds the CPU's parts from the small `gen` specs in cpu.json. Everything is generated here: no models, no textures.
// Positions in a spec are absolute (board space: x right, y up, z towards the viewer; the board lies at y = 0).
const PART_COLOUR = {
  motherboard: 0x0f3d2a, socket: 0x3a3f47, substrate: 0x1f6b3d, pins: 0xd4af37, die: 0x5d6877,
  ram: 0x1b5e3a, 'ram-2': 0x1b5e3a, clock: 0xc9cdd4, vrm: 0x2d3340,
};
const METAL = { lid: { metalness: 0.8, roughness: 0.35 }, pins: { metalness: 0.9, roughness: 0.3 }, die: { metalness: 0.5, roughness: 0.4 }, clock: { metalness: 0.7, roughness: 0.3 } };

// Named materials for real-looking parts. A part's `gen.role` (or a composite item's `role`) picks one; no role means the layer colour.
export const ROLES = {
  copper: { color: 0xb87333, metalness: 0.9, roughness: 0.35 },
  gold: { color: 0xd4af37, metalness: 0.95, roughness: 0.28 },
  'black-chip': { color: 0x14171c, metalness: 0.2, roughness: 0.55 },
  silver: { color: 0xc4c9d0, metalness: 0.85, roughness: 0.3 },
  plastic: { color: 0x2a2d33, metalness: 0.05, roughness: 0.7 },
  pcb: { color: 0x0f3d2a, metalness: 0.1, roughness: 0.65 },
  ceramic: { color: 0xd9d4c7, metalness: 0.05, roughness: 0.6 },
  heatsink: { color: 0x9aa1ab, metalness: 0.8, roughness: 0.4 },
};

export function createShapes(THREE, data, { textures = null } = {}) {
  const layerColour = new Map(data.systems.map((s) => [s.id, new THREE.Color(s.colour)]));
  const paths = new Map((data.paths ?? []).map((p) => [p.id, p]));
  const materials = new Map();           // part id -> its main material
  const disposables = [];

  const roleMaterial = (role) => {
    const r = ROLES[role];
    if (!r) throw new Error(`unknown role: ${role}`);
    const m = new THREE.MeshStandardMaterial({ color: r.color, metalness: r.metalness, roughness: r.roughness });
    if (textures && role === 'copper') { m.map = textures.copperDetail; m.color.set(0xffffff); }
    disposables.push(m);
    return m;
  };
  const material = (item) => {
    if (item.gen.role && item.gen.shape !== 'composite') { const m = roleMaterial(item.gen.role); if (item.id === 'thermal-paste') m.transparent = true; materials.set(item.id, m); return m; }
    const colour = PART_COLOUR[item.id] !== undefined ? new THREE.Color(PART_COLOUR[item.id]) : layerColour.get(item.systems[0]).clone();
    const m = new THREE.MeshStandardMaterial({ color: colour, roughness: 0.6, metalness: 0.15, ...(METAL[item.id] ?? {}) });
    if (item.id === 'lid') { m.transparent = true; }
    const mapped = { motherboard: 'board', die: 'die', lid: 'lidBrushed' }[item.id];
    if (textures && mapped) { m.map = textures[mapped]; m.color.set(0xffffff); }
    if (item.systems[0] === 'cores' || item.systems[0] === 'cache') { m.emissive = colour.clone(); m.emissiveIntensity = 0.12; }
    materials.set(item.id, m);
    disposables.push(m);
    return m;
  };
  const geo = (g) => { disposables.push(g); return g; };

  function roundedSlab([w, h, d]) {
    const r = Math.min(0.6, w / 4, d / 4);
    const s = new THREE.Shape();
    s.moveTo(-w / 2 + r, -d / 2);
    s.lineTo(w / 2 - r, -d / 2); s.quadraticCurveTo(w / 2, -d / 2, w / 2, -d / 2 + r);
    s.lineTo(w / 2, d / 2 - r); s.quadraticCurveTo(w / 2, d / 2, w / 2 - r, d / 2);
    s.lineTo(-w / 2 + r, d / 2); s.quadraticCurveTo(-w / 2, d / 2, -w / 2, d / 2 - r);
    s.lineTo(-w / 2, -d / 2 + r); s.quadraticCurveTo(-w / 2, -d / 2, -w / 2 + r, -d / 2);
    const g = new THREE.ExtrudeGeometry(s, { depth: h, bevelEnabled: false, curveSegments: 3 });
    g.rotateX(-Math.PI / 2);
    g.translate(0, -h / 2, 0);
    return g;
  }

  function ribbon(path, width) {
    const curve = new THREE.CatmullRomCurve3(path.points.map((p) => new THREE.Vector3(...p)));
    const n = 24, pos = [], idx = [], up = new THREE.Vector3(0, 1, 0);
    for (let i = 0; i <= n; i++) {
      const p = curve.getPointAt(i / n), t = curve.getTangentAt(i / n);
      let side = new THREE.Vector3().crossVectors(t, up);
      if (side.lengthSq() < 1e-6) side.set(1, 0, 0);
      side.normalize().multiplyScalar(width / 2);
      pos.push(p.x - side.x, p.y - side.y, p.z - side.z, p.x + side.x, p.y + side.y, p.z + side.z);
      if (i < n) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  }

  // box / cyl / grid primitives, shared by single parts and composite items. `at` moves the primitive's `pos` (composites are relative).
  function cylGeometry(g) {
    const geometry = new THREE.CylinderGeometry(g.radius, g.radius, g.height, 20);
    if (g.axis === 'x') geometry.rotateZ(Math.PI / 2);
    else if (g.axis === 'z') geometry.rotateX(Math.PI / 2);
    return geometry;
  }
  function primitive(g, m, at = [0, 0, 0]) {
    const pos = g.pos.map((v, i) => v + at[i]);
    if (g.shape === 'box') { const o = new THREE.Mesh(geo(new THREE.BoxGeometry(...g.size)), m); o.position.set(...pos); if (g.rot) o.rotation.set(...g.rot); return o; }
    if (g.shape === 'cyl') { const o = new THREE.Mesh(geo(cylGeometry(g)), m); o.position.set(...pos); if (g.rot) o.rotation.set(...g.rot); return o; }
    if (g.shape === 'grid') {
      const [nx, nz] = g.count, [w, h, d] = g.size, cx = w / nx, cz = d / nz;
      const o = new THREE.InstancedMesh(geo(new THREE.BoxGeometry(cx * 0.45, h, cz * 0.45)), m, nx * nz);
      const mat = new THREE.Matrix4();
      for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
        mat.makeTranslation(pos[0] - w / 2 + cx * (i + 0.5), pos[1], pos[2] - d / 2 + cz * (j + 0.5));
        o.setMatrixAt(i * nz + j, mat);
      }
      o.instanceMatrix.needsUpdate = true;
      return o;
    }
    throw new Error(`unknown primitive: ${g.shape}`);
  }

  function build(item) {
    const g = item.gen;
    if (g.shape === 'composite') {
      const group = new THREE.Group();
      const fallback = layerColour.get(item.systems[0]).clone();
      // Items marked `spin` go in a rotor group that turns about the vertical axis through the board's origin (the chip's centre).
      let firstMaterial;
      const rotor = new THREE.Group();
      rotor.userData.spin = true;
      for (const it of g.items) {
        const m = it.role ? roleMaterial(it.role) : (() => { const x = new THREE.MeshStandardMaterial({ color: fallback, roughness: 0.6, metalness: 0.15 }); disposables.push(x); return x; })();
        firstMaterial ??= m;
        (it.spin ? rotor : group).add(primitive(it, m, g.pos));
      }
      if (rotor.children.length) group.add(rotor);
      materials.set(item.id, firstMaterial);
      group.traverse((o) => { o.userData.partId = item.id; });
      return group;
    }
    const m = material(item);
    let obj;
    if (g.shape === 'cyl') {
      obj = primitive(g, m);
    } else if (g.shape === 'box') {
      obj = new THREE.Mesh(geo(new THREE.BoxGeometry(...g.size)), m);
      obj.position.set(...g.pos);
    } else if (g.shape === 'slab') {
      obj = new THREE.Mesh(geo(roundedSlab(g.size)), m);
      obj.position.set(...g.pos);
    } else if (g.shape === 'grid') {
      const [nx, nz] = g.count, [w, h, d] = g.size;
      const cx = w / nx, cz = d / nz;
      obj = new THREE.InstancedMesh(geo(new THREE.BoxGeometry(cx * 0.45, h, cz * 0.45)), m, nx * nz);
      const mat = new THREE.Matrix4();
      for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
        mat.makeTranslation(g.pos[0] - w / 2 + cx * (i + 0.5), g.pos[1], g.pos[2] - d / 2 + cz * (j + 0.5));
        obj.setMatrixAt(i * nz + j, mat);
      }
      obj.instanceMatrix.needsUpdate = true;
    } else if (g.shape === 'stick') {
      obj = new THREE.Group();
      const [w, h, d] = g.size;
      const card = new THREE.Mesh(geo(new THREE.BoxGeometry(w, h, d)), m);
      card.position.set(...g.pos);
      const chipM = new THREE.MeshStandardMaterial({ color: 0x14171c, roughness: 0.5, metalness: 0.2 });
      disposables.push(chipM);
      const chips = new THREE.InstancedMesh(geo(new THREE.BoxGeometry(w * 0.4, h * 0.45, (d / g.chips) * 0.7)), chipM, g.chips * 2);
      const mat = new THREE.Matrix4();
      for (let i = 0; i < g.chips; i++) for (const side of [-1, 1]) {
        mat.makeTranslation(g.pos[0] + side * w * 0.7, g.pos[1] + h * 0.1, g.pos[2] - d / 2 + (d / g.chips) * (i + 0.5));
        chips.setMatrixAt(i * 2 + (side > 0 ? 1 : 0), mat);
      }
      chips.instanceMatrix.needsUpdate = true;
      const gold = new THREE.MeshStandardMaterial({ color: 0xd4af37, metalness: 0.9, roughness: 0.3 });
      disposables.push(gold);
      const edge = new THREE.Mesh(geo(new THREE.BoxGeometry(w * 1.1, h * 0.06, d * 0.92)), gold);
      edge.position.set(g.pos[0], g.pos[1] - h / 2 + h * 0.03, g.pos[2]);
      obj.add(card, chips, edge);
    } else if (g.shape === 'trace') {
      m.side = THREE.DoubleSide;
      m.emissive = m.color.clone(); m.emissiveIntensity = 0.25;
      obj = new THREE.Mesh(geo(ribbon(paths.get(g.path), g.width)), m);
    }
    obj.traverse((o) => { o.userData.partId = item.id; });
    return obj;
  }

  // The internals of one core drawn as a single non-labelled instanced mesh (for the cores that are not shown part by part).
  // `templates` are the box parts of the detailed core; `offset` moves them onto another core. Taps on it select `coreId`.
  function decorate(coreId, templates, offset) {
    const mat = new THREE.MeshStandardMaterial({ color: layerColour.get('core-internals').clone(), roughness: 0.6, metalness: 0.15, emissive: layerColour.get('core-internals').clone(), emissiveIntensity: 0.1 });
    disposables.push(mat);
    const mesh = new THREE.InstancedMesh(geo(new THREE.BoxGeometry(1, 1, 1)), mat, templates.length);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), sc = new THREE.Vector3();
    templates.forEach((t, i) => {
      p.set(t.gen.pos[0] + offset[0], t.gen.pos[1] + offset[1], t.gen.pos[2] + offset[2]);
      sc.set(...t.gen.size);
      mesh.setMatrixAt(i, m.compose(p, q, sc));
    });
    mesh.instanceMatrix.needsUpdate = true;
    mesh.userData.decor = true;
    mesh.userData.partId = coreId;
    return mesh;
  }

  return {
    build,
    decorate,
    materialOf: (id) => materials.get(id),
    pathPoints: (id) => paths.get(id)?.points,
    dispose() { disposables.forEach((d) => d.dispose()); disposables.length = 0; materials.clear(); },
  };
}
