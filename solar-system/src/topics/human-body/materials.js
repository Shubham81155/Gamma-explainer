// One material per system colour (plus optional tints), and a see-through "ghost" material for the skin shell.
export function makeMaterials(THREE, systems, track) {
  const colours = Object.fromEntries(systems.map((s) => [s.id, s.colour]));
  const cache = new Map();
  return {
    material(systemId, tint) {
      const key = `${systemId}|${tint ?? ''}`;
      if (!cache.has(key)) {
        cache.set(key, track(new THREE.MeshStandardMaterial({ color: tint ?? colours[systemId] ?? '#cccccc', roughness: 0.65, metalness: 0 })));
      }
      return cache.get(key);
    },
    ghost() {
      if (!cache.has('ghost')) {
        cache.set('ghost', track(new THREE.MeshStandardMaterial({
          color: colours.integumentary ?? '#e0b49a', emissive: colours.integumentary ?? '#e0b49a', emissiveIntensity: 0.28,
          roughness: 0.9, transparent: true, opacity: 0.22, depthWrite: false,
        })));
      }
      return cache.get('ghost');
    },
  };
}
