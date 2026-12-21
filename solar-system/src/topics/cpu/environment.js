// Soft studio lighting for reflections on the metal parts. The environment map is generated from three.js's own room scene.
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

export function createEnvironment(THREE, renderer, scene, { Generator = THREE.PMREMGenerator, Room = RoomEnvironment } = {}) {
  const before = { environment: scene.environment, intensity: scene.environmentIntensity };
  const generator = new Generator(renderer);
  const room = new Room();
  const target = generator.fromScene(room, 0.04);
  room.dispose?.();
  generator.dispose();
  scene.environment = target.texture;
  scene.environmentIntensity = 0.6;
  let done = false;
  return {
    dispose() {
      if (done) return;
      done = true;
      if (scene.environment === target.texture) scene.environment = before.environment ?? null;
      scene.environmentIntensity = before.intensity ?? 1;
      target.dispose();
    },
  };
}
