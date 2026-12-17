// Layer manager: which systems are shown, and lazy building of their parts.
// Pure logic (no Three.js): `build(item)` makes one part, `setVisible(item, bool)` shows or hides a built one.
// A part is visible while ANY of its systems is on; its first listed system is its "home".
export function createLayerManager({ systems, items, build, setVisible }) {
  const on = new Set();
  const built = new Set();
  const byId = new Map(items.map((i) => [i.id, i]));
  const known = new Set(systems.map((s) => s.id));
  const shownNow = new Map();           // item id -> last visibility passed to setVisible

  const itemOn = (it) => it.systems.some((s) => on.has(s));

  function ensureBuilt(systemId) {
    for (const it of items) {
      if (!built.has(it.id) && it.systems.includes(systemId)) { build(it); built.add(it.id); }
    }
  }
  function refresh() {
    for (const it of items) {
      if (!built.has(it.id)) continue;
      const v = itemOn(it);
      if (shownNow.get(it.id) !== v) { shownNow.set(it.id, v); setVisible(it, v); }
    }
  }
  function setLayer(systemId, visible) {
    if (!known.has(systemId)) return false;
    if (visible) { on.add(systemId); ensureBuilt(systemId); } else on.delete(systemId);
    refresh();
    return true;
  }
  function isolate(systemId) {
    if (!known.has(systemId)) return false;
    on.clear();
    return setLayer(systemId, true);
  }
  function showAll() { systems.forEach((s) => { on.add(s.id); ensureBuilt(s.id); }); refresh(); }
  function reveal(itemId) {
    const it = byId.get(itemId);
    if (!it) return false;
    if (!itemOn(it)) setLayer(it.systems[0], true);
    return true;
  }
  return {
    ensureBuilt, setLayer, isolate, showAll, reveal,
    isOn: (id) => on.has(id),
    isItemVisible: (id) => { const it = byId.get(id); return !!it && built.has(id) && itemOn(it); },
    visibleIds: () => items.filter((it) => built.has(it.id) && itemOn(it) && it.pickable !== false).map((it) => it.id),
  };
}
