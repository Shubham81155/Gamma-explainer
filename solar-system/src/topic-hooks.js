// Optional topic hooks, resolved with solar-system defaults so a topic only defines what it needs.

// Which body id is under the ray (already aimed by the caller)? A topic with its own `pick` decides; otherwise the body meshes.
export function pickBody(topic, bodies, raycaster) {
  if (!topic) return null;
  if (typeof topic.pick === 'function') return topic.pick(raycaster) ?? null;
  const hit = raycaster.intersectObjects(bodies.map((b) => b.mesh), false)[0];
  return hit ? hit.object.userData.id : null;
}

// Should this body's label be drawn? `labels: 'selected'` shows only the selected body's label.
export function showLabel(topic, body, selected) {
  return topic?.labels === 'selected' ? body === selected : true;
}
