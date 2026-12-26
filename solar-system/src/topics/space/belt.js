// The asteroid belt: a few thousand copies of three rocks sculpted in Blender, all drawn in three calls. Scenery only: it cannot be picked.
const YEAR_DAYS = 1680;      // a typical asteroid takes 4.6 years to go round

// Where each rock goes. `distanceOf` is the scene's own distance scale. The same every time, so the belt does not change between visits.
export function beltOrbits(count, distanceOf) {
  let s = 12345;
  const random = () => { s = (s * 1664525 + 1013904223) % 4294967296; return s / 4294967296; };
  return Array.from({ length: count }, () => {
    let au;
    do au = 2.1 + 1.2 * (random() + random()) / 2; while (Math.abs(au - 2.5) < 0.03 || Math.abs(au - 2.82) < 0.025);   // the gaps Jupiter keeps clear
    return { r: distanceOf(au), angle: random() * Math.PI * 2, y: (random() + random() + random() - 1.5) * 0.9, size: 0.022 + 0.1 * Math.pow(random(), 5),
      turn: [random() * 6.28, random() * 6.28, random() * 6.28], spin: [random() - 0.5, random() - 0.5, random() - 0.5, 0.3 + random() * 1.4], shade: random() };
  });
}

export function createBelt(THREE, rocks, distanceOf, count = 3000) {
  const belt = new THREE.Group();
  belt.name = 'belt';
  const time = { value: 0 };
  const material = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.time = time;
    const turn = 'mat3 tumble = spinBy(normalize(spin.xyz), time * spin.w);';
    shader.vertexShader = `attribute vec4 spin; uniform float time;
      mat3 spinBy(vec3 a, float t) { float c = cos(t), s = sin(t); return mat3(c) + (1.0 - c) * outerProduct(a, a) + s * mat3(0.0, a.z, -a.y, -a.z, 0.0, a.x, a.y, -a.x, 0.0); }
      ` + shader.vertexShader
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>\n${turn} objectNormal = tumble * objectNormal;`)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed = tumble * transformed;');
  };
  const orbits = beltOrbits(count, distanceOf), m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), c = new THREE.Color();
  rocks.forEach((rock, k) => {
    const mine = orbits.filter((_, i) => i % rocks.length === k);
    const geometry = rock.clone();
    geometry.setAttribute('spin', new THREE.InstancedBufferAttribute(new Float32Array(mine.flatMap((o) => o.spin)), 4));
    const mesh = new THREE.InstancedMesh(geometry, material, mine.length);
    mine.forEach((o, i) => {
      m.compose(new THREE.Vector3(Math.cos(o.angle) * o.r, o.y, Math.sin(o.angle) * o.r), q.setFromEuler(e.set(...o.turn)), new THREE.Vector3().setScalar(o.size));
      mesh.setMatrixAt(i, m);
      mesh.setColorAt(i, c.setHSL(0.07 + 0.03 * o.shade, 0.12 + 0.12 * o.shade, 0.3 + 0.28 * o.shade));
    });
    mesh.frustumCulled = false;
    belt.add(mesh);
  });
  return { object: belt, update(dt, days) { time.value = (time.value + dt) % 10000; belt.rotation.y -= (days / YEAR_DAYS) * Math.PI * 2; } };
}
