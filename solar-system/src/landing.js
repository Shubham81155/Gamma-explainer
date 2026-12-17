// Landing page helpers with no Three.js or DOM dependency, so they can be unit-tested.

// What the landing offers. `available: false` topics show a disabled "coming soon" button and are never opened.
export const LANDING_TOPICS = [
  { id: 'solar-system', label: 'Solar System', available: true },
  { id: 'human-body', label: 'Human Body', available: false },
];

// True only for a listed, available topic that the app can actually build.
export function canOpen(id, builderIds) {
  const t = LANDING_TOPICS.find((x) => x.id === id);
  return !!t && t.available && builderIds.includes(id);
}

// Camera position for the fly-in: k=0 sits `far` times as far from `target` as `home` does, k=1 is exactly `home`.
// Same viewing direction throughout, cubic ease-out. Plain {x,y,z} objects in and out.
export function introPosition(home, target, k, far = 2.5) {
  const c = Math.min(1, Math.max(0, k));
  const eased = 1 - Math.pow(1 - c, 3);
  const s = 1 + (far - 1) * (1 - eased);
  return {
    x: target.x + (home.x - target.x) * s,
    y: target.y + (home.y - target.y) * s,
    z: target.z + (home.z - target.z) * s,
  };
}
