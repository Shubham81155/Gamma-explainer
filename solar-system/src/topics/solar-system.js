// Solar-system topic: planets on orbits, the Moon, the Sun as the only light, and the star background.
// Everything it adds to `scene` / `world` is removed again by dispose().
import data from '../data/solar-system.json';

// ---------- scale mapping (compressed for visibility, NOT to scale) ----------
const radiusOf = (km) => 0.8 * Math.sqrt(km / 6371);
const distanceOf = (au) => (au === 0 ? 0 : 10 + 9 * Math.pow(au, 0.6));
const SUN_R = 5;
const AR_BOOST = 2.5;   // planets are drawn bigger in AR so they are tappable at table scale

export function createSolarSystemTopic({ THREE, world, scene, tex }) {
  const added = [];   // [parent, object] pairs, so dispose() can remove exactly what was added
  const add = (parent, obj) => { parent.add(obj); added.push([parent, obj]); return obj; };

  // Light: the Sun is the only real light source; a faint ambient keeps night sides readable.
  add(scene, new THREE.AmbientLight(0xffffff, 0.12));
  add(world, new THREE.PointLight(0xffffff, 3.2, 0, 0));

  // Star background
  const stars = tex(data.stars);
  stars.mapping = THREE.EquirectangularReflectionMapping;
  scene.background = stars;
  scene.backgroundIntensity = 0.5;

  // ---------- build bodies ----------
  const bodies = []; // { def, mesh, radius, orbitGroup, tilt, orbitLine, orbitR, angle, spin }
  const sphereGeo = new THREE.SphereGeometry(1, 48, 32); // shared geometry for all bodies

  function makeBody(def) {
    const isSun = def.id === 'sun';
    const radius = isSun ? SUN_R : radiusOf(def.radiusKm);
    const orbitR = distanceOf(def.distanceAU);

    const orbitGroup = new THREE.Group(); // moves along the orbit
    const tilt = new THREE.Group();       // axial tilt
    tilt.rotation.z = THREE.MathUtils.degToRad(def.tiltDeg);
    orbitGroup.add(tilt);

    const material = isSun
      ? new THREE.MeshBasicMaterial({ map: tex(def.texture) })
      : new THREE.MeshStandardMaterial({ map: tex(def.texture), roughness: 1, metalness: 0 });
    const mesh = new THREE.Mesh(sphereGeo, material);
    mesh.scale.setScalar(radius);
    mesh.userData.id = def.id;
    tilt.add(mesh);

    if (def.ring) {
      const inner = radius * 1.25, outer = radius * 2.3;
      const g = new THREE.RingGeometry(inner, outer, 96, 1);
      const pos = g.attributes.position, uv = g.attributes.uv, v = new THREE.Vector3();
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i);
        uv.setXY(i, (v.length() - inner) / (outer - inner), 0.5);
      }
      const ring = new THREE.Mesh(g, new THREE.MeshBasicMaterial({
        map: tex(def.ring), transparent: true, side: THREE.DoubleSide, depthWrite: false,
      }));
      ring.rotation.x = Math.PI / 2;
      tilt.add(ring);
    }

    add(world, orbitGroup);

    // Orbit line
    let orbitLine = null;
    if (orbitR > 0) {
      const pts = [];
      for (let i = 0; i <= 128; i++) {
        const a = (i / 128) * Math.PI * 2;
        pts.push(new THREE.Vector3(Math.cos(a) * orbitR, 0, Math.sin(a) * orbitR));
      }
      orbitLine = add(world, new THREE.Line(
        new THREE.BufferGeometry().setFromPoints(pts),
        new THREE.LineBasicMaterial({ color: 0x4a6fb5, transparent: true, opacity: 0.35 }),
      ));
    }

    const body = {
      def, radius, orbitR, orbitGroup, tilt, mesh, orbitLine,
      angle: Math.random() * Math.PI * 2, // spread planets around the Sun at start
      spin: Math.sign(def.rotationHours) * 0.6 * Math.sqrt(24 / Math.abs(def.rotationHours)),
    };
    bodies.push(body);
    return body;
  }
  data.bodies.forEach(makeBody);
  const byId = Object.fromEntries(bodies.map((b) => [b.def.id, b]));

  // Moon (Earth)
  const earth = byId.earth;
  const moonDef = data.moon;
  const moonMesh = new THREE.Mesh(sphereGeo, new THREE.MeshStandardMaterial({ map: tex(moonDef.texture), roughness: 1 }));
  const moonR = 0.22;
  moonMesh.scale.setScalar(moonR);
  const moonOrbitR = earth.radius + 1.6;
  const moonPivot = new THREE.Group();
  moonPivot.add(moonMesh);
  moonMesh.position.x = moonOrbitR;
  earth.orbitGroup.add(moonPivot);
  let moonAngle = 0;

  function infoRows(d) {
    return [
      ['Radius', `${d.radiusKm.toLocaleString()} km`],
      d.distanceAU ? ['Distance from Sun', `${d.distanceAU} AU`] : null,
      d.orbitDays ? ['Year (orbit)', d.orbitDays >= 700 ? `${(d.orbitDays / 365.25).toFixed(1)} Earth years` : `${d.orbitDays} days`] : null,
      ['Day (rotation)', `${Math.abs(d.rotationHours) >= 48 ? (Math.abs(d.rotationHours) / 24).toFixed(1) + ' days' : Math.abs(d.rotationHours) + ' h'}${d.rotationHours < 0 ? ' (retrograde)' : ''}`],
      ['Axial tilt', `${d.tiltDeg}°`],
      ['Moons', d.id === 'sun' ? '—' : String(d.moons)],
    ].filter(Boolean);
  }

  // Advance the simulation. Returns true when the picture changed and needs a redraw.
  function update(dt, { paused, daysPerSec }) {
    if (paused) return false;
    const days = daysPerSec * dt;
    for (const b of bodies) {
      if (b.def.orbitDays > 0) b.angle += (days / b.def.orbitDays) * Math.PI * 2;
      b.orbitGroup.position.set(Math.cos(b.angle) * b.orbitR, 0, Math.sin(b.angle) * b.orbitR);
      b.mesh.rotation.y += b.spin * dt;
    }
    moonAngle += (days / moonDef.orbitDays) * Math.PI * 2;
    moonPivot.rotation.y = -moonAngle;
    return true;
  }

  function dispose() {
    for (const [parent, obj] of added) {
      parent.remove(obj);
      obj.traverse((o) => {
        o.geometry?.dispose();
        for (const m of [].concat(o.material ?? [])) { m.map?.dispose(); m.dispose(); }
      });
    }
    added.length = 0;
    sphereGeo.dispose();
    moonMesh.material.map?.dispose(); moonMesh.material.dispose();
    stars.dispose();
    scene.background = null;
    scene.backgroundIntensity = 1;
  }

  return {
    id: 'solar-system',
    title: data.title,
    notes: data.notes,
    data,
    bodies,
    home: { pos: new THREE.Vector3(0, 70, 120), target: new THREE.Vector3(0, 0, 0) },
    timeControls: true,
    infoRows,
    focusDistance: (b) => b.radius * 4 + 3,
    update,
    setOrbitsVisible: (v) => bodies.forEach((b) => { if (b.orbitLine) b.orbitLine.visible = v; }),
    ar: {
      scale: 0.006,          // 1 scene unit = 6 mm  ->  Sun-to-Neptune is about 0.5 m
      lift: 0.12,            // metres above the tapped surface
      label: 'the solar system',
      onEnter() {
        scene.background = null;
        bodies.forEach((b) => { if (b.def.id !== 'sun') b.tilt.scale.setScalar(AR_BOOST); });
        moonMesh.parent.position.set(0, 0, 0); moonMesh.position.x = earth.radius * AR_BOOST + 1.6;
      },
      onExit() {
        scene.background = stars;
        bodies.forEach((b) => b.tilt.scale.setScalar(1));
        moonMesh.position.x = moonOrbitR;
      },
    },
    dispose,
  };
}
