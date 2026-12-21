// Label placement with no Three.js or DOM dependency, so it can be unit-tested.
// A candidate is { id, x, y, w, h, priority, selected? }: the label's centre (screen pixels) and size. The result maps each shown id to
// { x, y, dx, dy }: the anchor and the offset the label was moved by (non-zero means draw a leader line back to the anchor).
export function placeLabels(candidates, viewport, { maxLabels = 40, gap = 4 } = {}) {
  const order = [...candidates].sort((a, b) => (b.selected ? 1 : 0) - (a.selected ? 1 : 0) || b.priority - a.priority);
  const placed = [];
  const out = new Map();
  const rect = (c, dx, dy) => ({ l: c.x + dx - c.w / 2 - gap / 2, r: c.x + dx + c.w / 2 + gap / 2, t: c.y + dy - c.h / 2 - gap / 2, b: c.y + dy + c.h / 2 + gap / 2 });
  const clash = (r) => placed.some((p) => r.l < p.r && p.l < r.r && r.t < p.b && p.t < r.b);
  const onScreen = (r) => r.r > 0 && r.l < viewport.width && r.b > 0 && r.t < viewport.height;
  for (const c of order) {
    if (out.size >= maxLabels) break;
    if (!onScreen(rect(c, 0, 0))) continue;
    const slots = [[0, 0], [0, -(c.h + gap)], [0, c.h + gap], [c.w + gap, 0], [-(c.w + gap), 0]];
    for (const [dx, dy] of slots) {
      const r = rect(c, dx, dy);
      if (!onScreen(r) || clash(r)) continue;
      placed.push(r);
      out.set(c.id, { x: c.x, y: c.y, dx, dy });
      break;
    }
  }
  return out;
}
