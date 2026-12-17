// Skeletal system: bones, cartilage and joint markers. Left side is +x; paired parts are mirrored by the topic (gen.mirror).
// Repeated parts (vertebrae, discs, ribs) are InstancedMeshes, so the whole spine and rib cage cost a handful of draw calls.
import { buildGeneric, ellipsoid, bone } from '../shapes.js';

const lerp = (a, b, t) => a + (b - a) * t;
const group = (THREE, ...kids) => { const g = new THREE.Group(); g.add(...kids); return g; };

// A stack of small ellipsoids between two points (vertebrae, discs).
function stack(ctx, { from, to, count, size }) {
  const { THREE } = ctx;
  const inst = new THREE.InstancedMesh(ctx.geometry('sphere', () => new THREE.SphereGeometry(1, 20, 14)), ctx.material(), count);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(size[0] / 2, size[1] / 2, size[2] / 2), p = new THREE.Vector3();
  for (let i = 0; i < count; i++) {
    const t = count > 1 ? i / (count - 1) : 0;
    p.set(lerp(from[0], to[0], t), lerp(from[1], to[1], t), lerp(from[2], to[2], t));
    inst.setMatrixAt(i, m.compose(p, q, s));
  }
  inst.instanceMatrix.needsUpdate = true;
  return ctx.track(inst);
}

// Twelve rib pairs: one arc geometry per side, instanced twelve times with a width per level.
const RIB_Y = (i) => 15.6 - i * 0.28;
const RIB_RX = [1.0, 1.3, 1.5, 1.65, 1.75, 1.8, 1.8, 1.75, 1.65, 1.5, 1.35, 1.2];
const RIB_RZ = 0.95, RIB_ZC = 0.05;
function ribs(ctx) {
  const { THREE } = ctx;
  const arc = (sign) => () => {
    const pts = [];
    for (let k = 0; k <= 16; k++) {
      const t = k / 16, phi = (Math.PI - 0.12) - t * (Math.PI - 0.12 - 0.22);   // from the spine round the side to the front
      pts.push(new THREE.Vector3(sign * Math.sin(phi), -0.25 * t, Math.cos(phi)));
    }
    return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 24, 0.06, 6, false);
  };
  const sides = [1, -1].map((sign) => {
    const inst = new THREE.InstancedMesh(ctx.geometry(`rib:${sign}`, arc(sign)), ctx.material(), 12);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion();
    for (let i = 0; i < 12; i++) inst.setMatrixAt(i, m.compose(new THREE.Vector3(0, RIB_Y(i), RIB_ZC), q, new THREE.Vector3(RIB_RX[i], 1, RIB_RZ)));
    inst.instanceMatrix.needsUpdate = true;
    return ctx.track(inst);
  });
  return group(THREE, ...sides);
}

// Short bars of cartilage from the front of the upper seven ribs to the breastbone (left side; the topic mirrors them).
function costal(ctx) {
  const kids = [];
  for (let i = 0; i < 7; i++) {
    const x = RIB_RX[i] * Math.sin(0.22), y = RIB_Y(i) - 0.25;
    kids.push(bone(ctx, { from: [x, y, 0.98], to: [0.14, y + 0.04, 0.98], r: 0.05 }));
  }
  return group(ctx.THREE, ...kids);
}

function skull(ctx) {
  return group(ctx.THREE,
    ellipsoid(ctx, { pos: [0, 19.0, 0.05], size: [1.65, 1.8, 2.1] }),    // cranium
    ellipsoid(ctx, { pos: [0, 18.3, 0.55], size: [1.2, 1.1, 1.0] }));    // face
}

function pelvis(ctx) {
  return group(ctx.THREE,
    ellipsoid(ctx, { pos: [0.95, 10.3, -0.05], size: [1.35, 1.5, 0.6], rot: [0, 0, 20] }),
    ellipsoid(ctx, { pos: [-0.95, 10.3, -0.05], size: [1.35, 1.5, 0.6], rot: [0, 0, -20] }),
    ellipsoid(ctx, { pos: [0, 9.2, 0.35], size: [1.0, 0.3, 0.3] }));
}

// Five rays of bones from a base point. `dirs` gives each ray's x offset; `segs` the (length) of each segment going `down`.
function rays(ctx, { base, down, xs, segs, r, split = 1 }) {
  const kids = [];
  xs.forEach((dx, f) => {
    let p = [base[0] + dx, base[1], base[2]];
    for (const len of segs[f]) {
      const q = [p[0] + dx * 0.1 * split, p[1] + down[1] * len, p[2] + down[2] * len];
      kids.push(bone(ctx, { from: p, to: q, r }));
      p = q;
    }
  });
  return group(ctx.THREE, ...kids);
}

// Hand (left, hanging, palm forward; thumb on the +x side) and foot (left; big toe towards the midline) bone sets.
function hand(ctx, { pos, part }) {
  const base = [pos[0], pos[1] - 0.1, pos[2]];
  const xs = [-0.2, -0.1, 0, 0.1, 0.22];
  if (part === 'metacarpals') return rays(ctx, { base, down: [0, -1, 0], xs, segs: [[0.7], [0.75], [0.8], [0.75], [0.55]], r: 0.05 });
  const fb = [pos[0], pos[1] - 0.85, pos[2]];
  return rays(ctx, { base: fb, down: [0, -1, 0], xs, segs: [[0.28, 0.2, 0.15], [0.33, 0.24, 0.17], [0.36, 0.26, 0.18], [0.32, 0.23, 0.16], [0.28, 0.2]], r: 0.04 });
}
function foot(ctx, { pos, part }) {
  const xs = [-0.3, -0.15, 0, 0.15, 0.3];
  if (part === 'metatarsals') return rays(ctx, { base: [pos[0], pos[1], pos[2] + 0.3], down: [0, -0.1, 1], xs, segs: [[0.7], [0.68], [0.64], [0.6], [0.56]], r: 0.06 });
  return rays(ctx, { base: [pos[0], pos[1] - 0.07, pos[2] + 1.0], down: [0, -0.1, 1], xs, segs: [[0.2, 0.15], [0.14, 0.1, 0.08], [0.13, 0.1, 0.08], [0.12, 0.09, 0.07], [0.1, 0.08, 0.06]], r: 0.04 });
}

const SHAPES = {
  skull, pelvis, ribs, costal,
  vertebrae: stack, discs: stack,
  hand, foot,
};

export function build(ctx, item) {
  const f = SHAPES[item.gen.shape];
  return f ? f(ctx, item.gen) : buildGeneric(ctx, item);
}
