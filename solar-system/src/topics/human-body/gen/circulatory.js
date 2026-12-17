// Circulatory system: a stylised heart and the vessels, which are tubes along the hand-defined waypoint paths in the data.
import { buildGeneric, ellipsoid } from '../shapes.js';

// Four chambers from three blobs: the two ventricles slope down and to the patient's left (+x), the atria sit on top.
function heart(ctx) {
  const g = new ctx.THREE.Group();
  g.add(
    ellipsoid(ctx, { pos: [0.4, 13.1, 0.4], size: [1.5, 1.9, 1.3], rot: [0, 0, -25] }),    // ventricles
    ellipsoid(ctx, { pos: [-0.1, 14.1, 0.25], size: [1.3, 0.75, 0.9] }),                    // atria
    ellipsoid(ctx, { pos: [0.1, 14.4, 0.5], size: [0.5, 0.6, 0.5] }));                      // root of the great vessels
  return g;
}

export function build(ctx, item) {
  return item.gen.shape === 'heart' ? heart(ctx) : buildGeneric(ctx, item);
}
