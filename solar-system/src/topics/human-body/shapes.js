// Generic schematic shapes. Each takes the item's build context and its `gen` parameters and returns one Mesh in body space.
// Bones and muscles are lathe shapes of unit height, stretched between two points, so they share one geometry each.

const V = (THREE, a) => new THREE.Vector3(a[0], a[1], a[2]);

// Put a unit-height mesh (along +y) between two points; returns the length.
export function placeBetween(THREE, mesh, from, to) {
  const a = V(THREE, from), d = V(THREE, to).sub(a), len = d.length();
  mesh.position.copy(a).addScaledVector(d, 0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), len ? d.clone().divideScalar(len) : new THREE.Vector3(0, 1, 0));
  return len;
}

export function ellipsoid(ctx, { pos, size, rot }) {
  const { THREE } = ctx;
  const m = new THREE.Mesh(ctx.sphere(), ctx.material());
  m.position.set(...pos);
  m.scale.set(size[0] / 2, size[1] / 2, size[2] / 2);
  if (rot) m.rotation.set(...rot.map((d) => THREE.MathUtils.degToRad(d)));
  return m;
}

const lathe = (THREE, pts) => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), 20);
// A smooth curve through the control points, sampled to n+1 points (radius never below 0), so knobs and tapers read as rounded.
const smooth = (THREE, pts, n) => new THREE.SplineCurve(pts.map(([r, y]) => new THREE.Vector2(r, y))).getPoints(n).map((v) => [Math.max(0, v.x), v.y]);

// A long bone: narrow shaft, wider knobs at both ends.
const BONE_PROFILE = [[0, -0.5], [0.9, -0.49], [1.35, -0.44], [1.2, -0.36], [0.8, -0.25], [0.7, -0.1], [0.7, 0.1], [0.8, 0.25], [1.2, 0.36], [1.35, 0.44], [0.9, 0.49], [0, 0.5]];
export function bone(ctx, { from, to, r }) {
  const { THREE } = ctx;
  // Small bones (fingers, toes, the hand and foot) are tiny on screen: they share a lighter version so the triangle budget goes to the big ones.
  const small = Math.hypot(to[0] - from[0], to[1] - from[1], to[2] - from[2]) < 3;
  const geo = small ? ctx.geometry('bone-small', () => new THREE.LatheGeometry(BONE_PROFILE.map(([rr, y]) => new THREE.Vector2(rr, y)), 12)) : ctx.geometry('bone', () => lathe(THREE, smooth(THREE, BONE_PROFILE, 23)));
  const m = new THREE.Mesh(geo, ctx.material());
  const len = placeBetween(THREE, m, from, to);
  m.scale.set(r, len, r);
  return m;
}

// A fusiform (spindle) muscle belly: thickest in the middle, tapering to tendons.
export function spindle(ctx, { from, to, r }) {
  const { THREE } = ctx;
  const geo = ctx.geometry('spindle', () => {
    const pts = [];
    for (let i = 0; i <= 20; i++) { const t = i / 20; pts.push([Math.max(0.04, Math.pow(Math.sin(Math.PI * t), 0.8)), t - 0.5]); }
    return lathe(THREE, pts);
  });
  const m = new THREE.Mesh(geo, ctx.material());
  const len = placeBetween(THREE, m, from, to);
  m.scale.set(r, len, r);
  return m;
}

// A tube along a hand-defined waypoint path (vessels and nerves). The path is shared data, so later animation follows the same curve.
export function tube(ctx, { path, r }) {
  const { THREE } = ctx;
  const p = ctx.path(path);
  if (!p) throw new Error(`unknown path ${path}`);
  const radius = r ?? p.radius;
  const geo = ctx.geometry(`tube:${path}:${radius}`, () => new THREE.TubeGeometry(
    new THREE.CatmullRomCurve3(p.points.map((q) => V(THREE, q))), Math.max(8, p.points.length * 6), radius, 12, false));
  return new THREE.Mesh(geo, ctx.material());
}

export const SHAPES = { ellipsoid, bone, spindle, tube };
// Build one part from its `gen.shape` using only the generic shapes.
export function buildGeneric(ctx, item) {
  const f = SHAPES[item.gen.shape];
  if (!f) throw new Error(`${item.id}: unknown shape ${item.gen.shape}`);
  return f(ctx, item.gen);
}
