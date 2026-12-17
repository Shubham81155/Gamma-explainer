// Skin: the see-through shell that shows the body's outline. It is never picked; it exists so the other layers have a silhouette.
import { buildGeneric, placeBetween } from '../shapes.js';

// Patient's left is +x; limbs are built on that side and mirrored.
const LIMBS = [
  { from: [2.55, 16.0, 0], to: [2.75, 12.6, 0], r: 0.52 },     // upper arm
  { from: [2.75, 12.6, 0], to: [2.85, 9.4, 0.15], r: 0.42 },   // forearm
  { from: [0.95, 10.0, 0], to: [1.05, 5.4, 0.05], r: 0.88 },   // thigh
  { from: [1.05, 5.4, 0.05], to: [1.1, 1.2, 0], r: 0.58 },     // shin
];
const SIDE_BLOBS = [
  { pos: [2.9, 8.4, 0.15], size: [0.55, 1.8, 0.95] },           // hand
  { pos: [1.1, 0.45, 0.7], size: [0.95, 0.8, 2.3] },            // foot
];
const CENTRE_BLOBS = [
  { pos: [0, 18.75, 0.1], size: [1.9, 2.5, 2.3] },              // head
  { pos: [0, 17.2, 0], size: [1.0, 1.4, 1.0] },                 // neck
  { pos: [0, 14.3, 0], size: [4.5, 3.9, 2.3] },                 // chest
  { pos: [0, 11.2, 0], size: [3.5, 4.3, 2.1] },                 // abdomen and pelvis
];

export function build(ctx, item) {
  if (item.gen.shape !== 'skin') return buildGeneric(ctx, item);
  const { THREE } = ctx;
  const g = new THREE.Group();
  const ghost = ctx.ghost();
  const sphere = ctx.geometry('sphere', () => new THREE.SphereGeometry(1, 20, 14));
  const capsule = ctx.geometry('capsule', () => new THREE.CapsuleGeometry(1, 1, 4, 12));   // total height 3 along y
  const blob = ({ pos, size }, mirror) => {
    const m = new THREE.Mesh(sphere, ghost);
    m.position.set(mirror ? -pos[0] : pos[0], pos[1], pos[2]);
    m.scale.set(size[0] / 2, size[1] / 2, size[2] / 2);
    g.add(m);
  };
  CENTRE_BLOBS.forEach((b) => blob(b, false));
  SIDE_BLOBS.forEach((b) => { blob(b, false); blob(b, true); });
  for (const mirror of [false, true]) {
    for (const l of LIMBS) {
      const m = new THREE.Mesh(capsule, ghost);
      const f = mirror ? [-l.from[0], l.from[1], l.from[2]] : l.from, t = mirror ? [-l.to[0], l.to[1], l.to[2]] : l.to;
      const len = placeBetween(THREE, m, f, t);
      m.scale.set(l.r, len / 3, l.r);
      g.add(m);
    }
  }
  return g;
}
