// Particles that travel along waypoint paths (data pulses, signals). All particles of one animation are one InstancedMesh.
// spec: { id, points: [[x,y,z]...], reverse?, count, speed (units/s), gap? (units of empty path between groups), size, colour,
//         offset? (0..1, shifts the cycle), trail? (extra fading copies behind each particle, default 0), pulse? (() => size multiplier),
//         isVisible: () => boolean }
// `brightness` above 1 makes the particles bright enough to glow when the page draws with effects.
// Layout of the one InstancedMesh: every particle's head first (indices 0..count-1), then trail layer j at count*j + headIndex.
export function createStreams(THREE, parent, specs, { name = 'streams', brightness = 1 } = {}) {
  const prepared = specs.map((s) => {
    const curve = new THREE.CatmullRomCurve3(s.points.map((p) => new THREE.Vector3(...p)));
    const length = curve.getLength();
    return { ...s, curve, length, cycle: length + (s.gap ?? 0), offset: s.offset ?? 0, trail: s.trail ?? 0 };
  });
  const total = prepared.reduce((n, s) => n + s.count, 0);
  const layers = 1 + Math.max(0, ...prepared.map((s) => s.trail));
  const geometry = new THREE.SphereGeometry(1, 10, 8);
  const material = new THREE.MeshBasicMaterial({ color: 0xffffff, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, toneMapped: false });
  const mesh = new THREE.InstancedMesh(geometry, material, Math.max(1, total * layers));
  mesh.count = total * layers;
  mesh.name = `stream:${name}`;
  mesh.frustumCulled = false;                    // instances roam far from the unit sphere's own bounds
  const color = new THREE.Color();
  let k = 0;
  const heads = [];
  for (const s of prepared) for (let i = 0; i < s.count; i++) heads.push(s);
  for (let j = 0; j < layers; j++) {
    heads.forEach((s, n) => {
      const fade = j > s.trail ? 0 : (1 - j / (s.trail + 1)) * (j === 0 ? 1.4 : 1) * brightness;   // additive: darker is dimmer
      mesh.setColorAt(total * j + n, color.set(s.colour).multiplyScalar(fade));
    });
  }
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  parent.add(mesh);

  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), pos = new THREE.Vector3(), scale = new THREE.Vector3();
  function update(t) {
    let n = 0;
    for (const s of prepared) {
      const visible = s.isVisible();
      const pulse = s.pulse ? s.pulse() : 1;
      const step = s.size * 2.2;
      for (let i = 0; i < s.count; i++, n++) {
        const d = (((t * s.speed + (s.offset + i / s.count) * s.cycle) % s.cycle) + s.cycle) % s.cycle;
        for (let j = 0; j < layers; j++) {
          const dj = d - j * step;
          if (!visible || j > s.trail || d > s.length || dj < 0) { scale.setScalar(0); pos.set(0, 0, 0); }
          else {
            const u = dj / s.length;
            s.curve.getPointAt(s.reverse ? 1 - u : u, pos);
            scale.setScalar(s.size * pulse * (1 - j / (s.trail + 1)));
          }
          mesh.setMatrixAt(total * j + n, m.compose(pos, q, scale));
        }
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
