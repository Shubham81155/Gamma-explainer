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

// Should this body's label be drawn, and how important is it? A topic with `labelInfo(body, camera, distance)` decides (null = hidden);
// otherwise the older rules apply (`labels: 'selected'`, and no label while the camera is inside the body). The selected body always wins.
export function labelState(topic, body, selected, camera, distance) {
  if (body === selected && selected) return { show: true, priority: 1000 + (topic?.labelInfo?.(body, camera, distance)?.priority ?? 0) };
  if (typeof topic?.labelInfo === 'function') {
    const info = topic.labelInfo(body, camera, distance);
    return info ? { show: !!info.show, priority: info.priority ?? 1 } : { show: false, priority: 0 };
  }
  return { show: distance > body.radius * 1.5 && showLabel(topic, body, selected), priority: 1 };
}
