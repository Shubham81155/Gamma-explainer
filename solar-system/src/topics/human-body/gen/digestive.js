// Digestive system. Mostly generic shapes (organs are ellipsoids, the gut is tubes along waypoint paths); teeth are instanced.
import { buildGeneric } from '../shapes.js';

// Two arches of small teeth, 14 each, on half-ellipses in front of the mouth.
function teeth(ctx, { pos }) {
  const { THREE } = ctx;
  const inst = new THREE.InstancedMesh(ctx.geometry('sphere', () => new THREE.SphereGeometry(1, 20, 14)), ctx.material(), 28);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(0.055, 0.08, 0.05), p = new THREE.Vector3();
  let k = 0;
  for (const dy of [0.12, -0.12]) {                       // upper arch, lower arch
    for (let i = 0; i < 14; i++) {
      const a = Math.PI * (i / 13);                       // 0..pi round the front of the mouth
      p.set(Math.cos(a) * 0.36, pos[1] + dy, pos[2] + Math.sin(a) * 0.28 - 0.2);
      inst.setMatrixAt(k++, m.compose(p, q, s));
    }
  }
  inst.instanceMatrix.needsUpdate = true;
  return ctx.track(inst);
}

export function build(ctx, item) {
  return item.gen.shape === 'teeth' ? teeth(ctx, item.gen) : buildGeneric(ctx, item);
}
