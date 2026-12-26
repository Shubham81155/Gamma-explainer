// Studio lighting for the reflections: a dark room with soft light panels, the way products are photographed. Metal looks like metal only
// when it has bright and dark things to reflect. Drawn once into an environment map; nothing is downloaded.
import * as T from 'three';

// position, size [width, height], brightness, tint. Each panel faces the centre.
const PANELS = [
  [[0, 9, -3], [9, 5], 5, 0xffffff],        // large overhead softbox, a little behind
  [[-9, 4, 3], [2, 8], 9, 0xdfeaff],        // cool strip on the left
  [[9, 5, 1], [3, 6], 6, 0xfff0dc],         // warm window on the right
  [[0, 3, -10], [14, 1.2], 7, 0xffffff],    // thin strip at the back, for edge highlights
  [[3, 6, 9], [5, 2], 3, 0xffffff],         // soft fill from the front
];

export class StudioRoom extends T.Scene {
  constructor() {
    super();
    const add = (geometry, material) => { const m = new T.Mesh(geometry, material); this.add(m); return m; };
    add(new T.SphereGeometry(20, 24, 16), new T.MeshBasicMaterial({ color: 0x2a3242, side: T.BackSide }));
    const floor = add(new T.CircleGeometry(20, 24), new T.MeshBasicMaterial({ color: 0x0b0e14 }));
    floor.rotation.x = -Math.PI / 2; floor.position.y = -3;
    for (const [at, size, power, colour] of PANELS) {
      const p = add(new T.PlaneGeometry(...size), new T.MeshBasicMaterial({ color: new T.Color(colour).multiplyScalar(power), side: T.DoubleSide }));
      p.position.set(...at); p.lookAt(0, 0, 0);
    }
  }
  dispose() { this.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); }); }
}

export function createEnvironment(THREE, renderer, scene, { Generator = THREE.PMREMGenerator, Room = StudioRoom } = {}) {
  const before = { environment: scene.environment, intensity: scene.environmentIntensity };
  const generator = new Generator(renderer);
  const room = new Room();
  const target = generator.fromScene(room, 0.03);
  room.dispose?.();
  generator.dispose();
  scene.environment = target.texture;
  scene.environmentIntensity = 0.85;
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
