// Solar-system topic: planets on orbits, the Moon, the asteroid belt, the Sun as the only light, and the real night sky.
// Everything it adds to `scene` / `world` is removed again by dispose(). The materials are in space/materials.js, what each body has in space/looks.js.
import { EARTH_TILT, LOOKS, RING, SKY } from './space/looks.js';
import { airMaterial, coronaMaterial, ringMaterial, sunMaterial, surfaceMaterial } from './space/materials.js';
import { createStars } from './space/stars.js';
import { createBelt } from './space/belt.js';

// ---------- scale mapping (compressed for visibility, NOT to scale) ----------
const radiusOf = (km) => 0.8 * Math.sqrt(km / 6371);
export const distanceOf = (au) => (au === 0 ? 0 : 10 + 9 * Math.pow(au, 0.6));
const SUN_R = 5;
const CORONA_REACH = 3.4;   // half-width of the Sun's glow, in Sun radii
const AR_BOOST = 2.5;   // planets are drawn bigger in AR so they are tappable at table scale

// env.stars: the star file (ArrayBuffer) and env.rocks: the asteroid shapes; either may be null if it did not load, and is then left out.
export function createSolarSystemTopic({ THREE, world, scene, tex: loadTexture, renderer = null, stars: starFile = null, rocks = null }, data) {
  const textures = [];
  const tex = (...args) => { const t = loadTexture(...args); textures.push(t); return t; };
  const sunAt = new THREE.Vector3();      // the Sun's place in the world: moves only in AR
  const time = { value: 0 };              // seconds of animation, for the Sun's surface
  const toneBefore = renderer?.toneMapping;
  if (renderer) renderer.toneMapping = THREE.NeutralToneMapping;     // keeps the Sun and sunlit clouds from burning out
  const added = [];   // [parent, object] pairs, so dispose() can remove exactly what was added
  const add = (parent, obj) => { parent.add(obj); added.push([parent, obj]); return obj; };

  // Light: the Sun is the only real light source; a faint ambient keeps night sides readable.
  add(scene, new THREE.AmbientLight(0xffffff, 0.13));
  add(world, new THREE.PointLight(0xffffff, 3.2, 0, 0));

  // The sky: the Milky Way behind the real stars, both turned so that Earth's orbit is level.
  const sky = tex(SKY);
  sky.mapping = THREE.EquirectangularReflectionMapping;
  scene.background = sky;
  scene.backgroundIntensity = 0.2;
  scene.backgroundRotation.x = -EARTH_TILT;
  const stars = starFile ? add(scene, createStars(THREE, starFile, renderer?.getPixelRatio?.() ?? 1)) : null;

  // ---------- build bodies ----------
  const bodies = []; // { def, mesh, radius, orbitGroup, tilt, orbitLine, orbitR, angle, spin }
  const sphereGeo = new THREE.SphereGeometry(1, 96, 64); // shared geometry for all bodies

  const cloudTurn = { value: 0 };
  let clouds = null;

  // A lit ball with everything its look asks for. A relief map that does not load is dropped: without its picture it would break the shading.
  function surface(id, texture, ring = null) {
    const look = LOOKS[id] ?? {};
    const maps = { clouds: look.clouds && tex(look.clouds, false), night: look.night && tex(look.night) };
    if (maps.clouds) maps.clouds.wrapS = THREE.RepeatWrapping;
    let material = null;
    const relief = look.relief && tex(look.relief, false, () => { if (material) { material.normalMap = null; material.needsUpdate = true; } });
    material = surfaceMaterial(THREE, { map: tex(texture), relief, air: look.air, ...maps, ring, cloudTurn, sunAt });
    return { material, look, maps };
  }

  function makeBody(def) {
    const isSun = def.id === 'sun';
    const radius = isSun ? SUN_R : radiusOf(def.radiusKm);
    const orbitR = distanceOf(def.distanceAU);

    const orbitGroup = new THREE.Group(); // moves along the orbit
    const tilt = new THREE.Group();       // axial tilt
    tilt.rotation.z = THREE.MathUtils.degToRad(def.tiltDeg);
    orbitGroup.add(tilt);

    const ringMap = def.ring ? tex(def.ring) : null;
    const { material, look, maps } = isSun ? { material: sunMaterial(THREE, { map: tex(def.texture), time }) } : surface(def.id, def.texture, ringMap);
    const mesh = new THREE.Mesh(sphereGeo, material);
    mesh.scale.setScalar(radius);
    mesh.userData.id = def.id;
    tilt.add(mesh);

    if (isSun) {
      const corona = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), coronaMaterial(THREE, { time, reach: CORONA_REACH }));
      corona.name = 'corona';
      corona.scale.setScalar(radius);
      corona.frustumCulled = false;
      tilt.add(corona);
    }
    if (look?.air) {
      const air = new THREE.Mesh(sphereGeo, airMaterial(THREE, { ...look.air, sunAt }));
      air.name = 'air';
      air.scale.setScalar(radius * (1 + look.air.height));
      tilt.add(air);
    }
    if (maps?.clouds) {
      clouds = new THREE.Mesh(sphereGeo, new THREE.MeshStandardMaterial({ alphaMap: maps.clouds, transparent: true, depthWrite: false, roughness: 1, metalness: 0 }));
      clouds.name = 'clouds';
      clouds.scale.setScalar(radius * 1.012);
      tilt.add(clouds);
    }
    if (ringMap) {
      const inner = radius * RING.inner, outer = radius * RING.outer;
      const g = new THREE.RingGeometry(inner, outer, 160, 1);
      const pos = g.attributes.position, uv = g.attributes.uv, v = new THREE.Vector3();
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i);
        uv.setXY(i, (v.length() - inner) / (outer - inner), 0.5);
      }
      const ring = new THREE.Mesh(g, ringMaterial(THREE, { map: ringMap, radius, sunAt }));
      ring.name = 'ring';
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
  const moonMesh = new THREE.Mesh(sphereGeo, surface('moon', moonDef.texture).material);
  const moonR = 0.22;
  moonMesh.scale.setScalar(moonR);
  const moonOrbitR = earth.radius + 1.6;
  const moonPivot = new THREE.Group();
  moonPivot.add(moonMesh);
  moonMesh.position.x = moonOrbitR;
  earth.orbitGroup.add(moonPivot);
  let moonAngle = 0;

  const belt = rocks?.length ? createBelt(THREE, rocks, distanceOf) : null;
  if (belt) add(world, belt.object);

  const extras = [stars, belt?.object, byId.sun.tilt.getObjectByName('corona')].filter(Boolean);      // scenery that would only clutter a table-top model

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
    world.getWorldPosition(sunAt);
    if (paused) return false;
    time.value = (time.value + dt) % 10000;
    const days = daysPerSec * dt;
    for (const b of bodies) {
      if (b.def.orbitDays > 0) b.angle += (days / b.def.orbitDays) * Math.PI * 2;
      b.orbitGroup.position.set(Math.cos(b.angle) * b.orbitR, 0, Math.sin(b.angle) * b.orbitR);
      b.mesh.rotation.y += b.spin * dt;
    }
    if (clouds) {
      clouds.rotation.y += byId.earth.spin * 1.08 * dt;       // the weather drifts a little ahead of the ground
      cloudTurn.value = (byId.earth.mesh.rotation.y - clouds.rotation.y) / (Math.PI * 2);
    }
    belt?.update(dt, days);
    moonAngle += (days / moonDef.orbitDays) * Math.PI * 2;
    moonPivot.rotation.y = -moonAngle;
    return true;
  }

  function dispose() {
    for (const [parent, obj] of added) {
      parent.remove(obj);
      obj.traverse((o) => {
        o.geometry?.dispose();
        for (const m of [].concat(o.material ?? [])) m.dispose();
        if (o.isInstancedMesh) o.dispose();
      });
    }
    added.length = 0;
    sphereGeo.dispose();
    textures.forEach((t) => t.dispose());
    scene.background = null;
    scene.backgroundIntensity = 1;
    scene.backgroundRotation.set(0, 0, 0);
    if (renderer) renderer.toneMapping = toneBefore;
  }

  return {
    id: 'solar-system',
    title: data.title,
    notes: data.notes,
    data,
    bodies,
    home: { pos: new THREE.Vector3(0, 70, 120), target: new THREE.Vector3(0, 0, 0) },
    timeControls: true,
    effects: { occlusion: false, blur: false, glow: [0.22, 0.2, 0.95] },     // only what is brighter than white glows: the Sun and the brightest stars
    sunAt,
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
        extras.forEach((o) => { o.visible = false; });
        bodies.forEach((b) => { if (b.def.id !== 'sun') b.tilt.scale.setScalar(AR_BOOST); });
        moonMesh.parent.position.set(0, 0, 0); moonMesh.position.x = earth.radius * AR_BOOST + 1.6;
      },
      onExit() {
        scene.background = sky;
        extras.forEach((o) => { o.visible = true; });
        bodies.forEach((b) => b.tilt.scale.setScalar(1));
        moonMesh.position.x = moonOrbitR;
      },
    },
    dispose,
  };
}
