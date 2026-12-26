// Outlines for the hovered part, the selected part and a bus route. An outline is a box of thin lines parented to the part's own anchor,
// so it follows the part (explode, layers) and never touches its materials, which the animations also use.
export function createHighlight({ THREE, anchors, isShown }) {
  const COLOURS = { hover: 0x9fd0ff, select: 0xffffff, route: 0x66ffb2, done: 0x66ffb2, ghost: 0xffc857 };
  const outlines = new Map();            // `${kind}:${id}` -> LineSegments
  const state = { hover: null, selected: null, route: [], ghost: [], done: [] };
  const box = new THREE.Box3(), inv = new THREE.Matrix4(), tmp = new THREE.Box3();

  // Bounds of everything under the anchor, measured in the anchor's own space (outlines themselves are skipped).
  function localBounds(anchor) {
    box.makeEmpty();
    anchor.updateWorldMatrix(true, true);
    inv.copy(anchor.matrixWorld).invert();
    anchor.traverse((o) => {
      if (!o.isMesh || o.userData.highlight) return;
      if (o.isInstancedMesh) { o.computeBoundingBox(); tmp.copy(o.boundingBox); }
      else { if (!o.geometry.boundingBox) o.geometry.computeBoundingBox(); tmp.copy(o.geometry.boundingBox); }
      tmp.applyMatrix4(inv.clone().multiply(o.matrixWorld));
      box.union(tmp);
    });
    return box.isEmpty() ? null : box.clone();
  }
  function make(kind, id) {
    const anchor = anchors.get(id);
    const b = anchor && localBounds(anchor);
    if (!b) return null;
    const pad = kind === 'select' || kind === 'ghost' ? 0.18 : 0.1;
    const size = b.getSize(new THREE.Vector3()).addScalar(pad * 2), centre = b.getCenter(new THREE.Vector3());
    const geometry = new THREE.EdgesGeometry(new THREE.BoxGeometry(size.x, size.y, size.z));
    // Outlines show through whatever covers them, except finished build steps (see done): a filled slot must not be drawn over its part.
    const material = new THREE.LineBasicMaterial({ color: COLOURS[kind], transparent: true, opacity: 0.95, depthTest: kind === 'done' });
    const line = new THREE.LineSegments(geometry, material);
    line.position.copy(centre);
    line.renderOrder = 999;
    line.userData.highlight = kind;
    line.userData.partId = null;
    anchor.add(line);
    return line;
  }
  function drop(key) {
    const l = outlines.get(key);
    if (!l) return;
    l.parent?.remove(l);
    l.geometry.dispose(); l.material.dispose();
    outlines.delete(key);
  }
  const show = (kind, id) => { const key = `${kind}:${id}`; if (!outlines.has(key)) { const l = make(kind, id); if (l) outlines.set(key, l); } };
  const apply = () => { for (const [key, l] of outlines) l.visible = isShown(key.slice(key.indexOf(':') + 1)); };

  function set(kind, id) {
    const key = kind === 'hover' ? 'hover' : 'selected';
    if (state[key] === id) return false;
    if (state[key]) drop(`${kind}:${state[key]}`);
    state[key] = id;
    if (id) show(kind, id);
    apply();
    return true;
  }
  return {
    hover: (id) => set('hover', id),
    select: (id) => set('select', id),
    route(ids) {
      for (const id of state.route) drop(`route:${id}`);
      state.route = [...ids];
      for (const id of state.route) show('route', id);
      apply();
    },
    // Build mode: parts that may take the next piece glow amber.
    ghost(ids) {
      for (const id of state.ghost) drop(`ghost:${id}`);
      state.ghost = [...ids];
      for (const id of state.ghost) show('ghost', id);
      apply();
    },
    // Build mode: the spots already filled. Those in `through` have nothing on top and stay fully visible.
    done(ids, through = []) {
      for (const id of state.done) drop(`done:${id}`);
      state.done = [...ids];
      for (const id of state.done) {
        show('done', id);
        const l = outlines.get(`done:${id}`);
        if (l) l.material.depthTest = !through.includes(id);
      }
      apply();
    },
    refresh: apply,
    highlighted: () => ({
      hover: state.hover, selected: state.selected, route: [...state.route],
      visible: [...new Set([...outlines].filter(([, l]) => { let o = l; while (o) { if (!o.visible) return false; o = o.parent; } return true; }).map(([k]) => k.slice(k.indexOf(':') + 1)))],
    }),
    dispose() { for (const key of [...outlines.keys()]) drop(key); state.hover = state.selected = null; state.route = []; state.ghost = []; state.done = []; },
  };
}
