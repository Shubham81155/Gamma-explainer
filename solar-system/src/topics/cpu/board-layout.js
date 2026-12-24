// Where each generated part goes when the real motherboard model is the board (pure maths, no Three.js).
// Each layout entry: { members: [part ids], ref, at: [x mm, z mm] on the model, target: [width mm, depth mm], rotY: 0 | 90 }.
// The members keep their positions relative to `ref`; the whole group is turned, scaled (one uniform factor, so nothing is squashed)
// until `ref`'s footprint fits `target`, and placed at `at`. `origin(id)` is a part's centre {x,y,z} in the generated board's space and
// `footprint(id)` its {w, d} (x and z extent) there, `height(id)` its y extent. An entry with `stretch: true` (parts whose proportions differ from the
// real thing, like a RAM stick) is scaled separately along its length and width, and to `heightMm` tall.
// Returns Map id -> { pos: [x,y,z], rotY (radians), scale: [sx,sy,sz] (in the part's own axes, before the turn) }.
export function computeLayout({ layout, unitsPerMetre, origin, footprint, height = () => 1 }) {
  const K = unitsPerMetre;
  const out = new Map();
  for (const e of layout) {
    const f = footprint(e.ref), o = origin(e.ref);
    const turned = e.rotY === 90;
    const tw = (e.target[0] / 1000) * K, td = (e.target[1] / 1000) * K;    // the target in scene units
    let sx, sy, sz;
    if (e.stretch) {
      sx = (turned ? td : tw) / f.w;                       // the part's own x ends up along the target's depth when turned
      sz = (turned ? tw : td) / f.d;
      sy = e.heightMm ? ((e.heightMm / 1000) * K) / height(e.ref) : Math.min(sx, sz);
    } else {
      const w = turned ? f.d : f.w, d = turned ? f.w : f.d;     // the reference footprint after the turn
      sx = sy = sz = Math.min(tw / w, td / d);
    }
    const th = (e.rotY * Math.PI) / 180, c = Math.cos(th), s = Math.sin(th);
    for (const id of e.members) {
      const p = origin(id);
      const dx = p.x - o.x, dz = p.z - o.z;
      out.set(id, {
        pos: [(e.at[0] / 1000) * K + (sx * dx) * c + (sz * dz) * s, sy * p.y, (e.at[1] / 1000) * K - (sx * dx) * s + (sz * dz) * c],
        rotY: th, scale: [sx, sy, sz],
      });
    }
  }
  return out;
}
