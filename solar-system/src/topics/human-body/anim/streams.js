// Particles that travel along waypoint paths (blood cells, nerve signals). All particles of one animation are one InstancedMesh.
// spec: { id, points: [[x,y,z]...], reverse?, count, speed (units/s), gap? (units of empty path between groups), size, colour,
//         offset? (0..1, shifts the cycle), isVisible: () => boolean }
export function createStreams(THREE, parent, specs, { name = 'streams' } = {}) {
  const prepared = specs.map((s) => {
    const curve = new THREE.CatmullRomCurve3(s.points.map((p) => new THREE.Vector3(...p)));
    const length = curve.getLength();
    return { ...s, curve, length, cycle: length + (s.gap ?? 0), offset: s.offset ?? 0 };
  });
  const total = prepared.reduce((n, s) => n + s.count, 0);
  const geometry = new THREE.SphereGeometry(1, 10, 8);
  const material = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const mesh = new THREE.InstancedMesh(geometry, material, Math.max(1, total));
  mesh.count = total;
  mesh.name = `stream:${name}`;
  mesh.frustumCulled = false;                    // instances roam far from the unit sphere's own bounds
  const color = new THREE.Color();
  let k = 0;
  for (const s of prepared) for (let i = 0; i < s.count; i++) mesh.setColorAt(k++, color.set(s.colour));
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  parent.add(mesh);

  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), pos = new THREE.Vector3(), scale = new THREE.Vector3();
  function update(t) {
    let n = 0;
    for (const s of prepared) {
      const visible = s.isVisible();
      for (let i = 0; i < s.count; i++, n++) {
        const d = (((t * s.speed + (s.offset + i / s.count) * s.cycle) % s.cycle) + s.cycle) % s.cycle;
        if (!visible || d > s.length) { scale.setScalar(0); pos.set(0, 0, 0); }
        else {
          const u = d / s.length;
          s.curve.getPointAt(s.reverse ? 1 - u : u, pos);
          scale.setScalar(s.size);
        }
        mesh.setMatrixAt(n, m.compose(pos, q, scale));
      }
    }
    mesh.instanceMatrix.needsUpdate = true;
  }
  update(0);
  return {
    mesh, count: total, update,
    dispose() { parent.remove(mesh); geometry.dispose(); material.dispose(); mesh.dispose(); },
  };
}
