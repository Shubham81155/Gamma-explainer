// Lymphatic system. Organs and vessels are generic shapes; lymph-node clusters are small instanced spheres.
import { buildGeneric } from '../shapes.js';

function nodes(ctx, { points, size }) {
  const { THREE } = ctx;
  const inst = new THREE.InstancedMesh(ctx.geometry('sphere', () => new THREE.SphereGeometry(1, 20, 14)), ctx.material(), points.length);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(size / 2, size / 2, size / 2), p = new THREE.Vector3();
  points.forEach((pt, i) => inst.setMatrixAt(i, m.compose(p.set(...pt), q, s)));
  inst.instanceMatrix.needsUpdate = true;
  return ctx.track(inst);
}

export function build(ctx, item) {
  return item.gen.shape === 'nodes' ? nodes(ctx, item.gen) : buildGeneric(ctx, item);
}
