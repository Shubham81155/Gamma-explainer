// Post-processing for topics that ask for it (`topic.effects`), in three quality steps:
//   2  soft contact shadows (ambient occlusion), focus blur on a selected part, and glow
//   1  glow only
//   0  the plain picture
// The step goes down when the device cannot keep up, and stays down. AR and the Solar System never come through here.
export function createQuality({ start = 2, fixed = false, slowMs = 45, frames = 20, warmUp = 5 } = {}) {
  let level = start, slow = 0, skip = 0;
  return {
    level: () => level,
    // Call when a topic opens: its first frames are slow on any device, because the graphics card is still preparing materials and textures.
    settle() { skip = warmUp; slow = 0; },
    // Time between two frames drawn in a row. Only a run of slow ones counts, so a pause (another tab, a load) changes nothing;
    // frames that take a quarter of a second or more count for more, so a very slow device does not wait long.
    sample(ms) {
      if (fixed || level === 0) return;
      if (skip > 0) { skip--; return; }
      slow = ms > slowMs ? slow + (ms >= 250 ? frames / 3 : 1) : 0;
      if (slow >= frames) { level--; slow = 0; }
    },
  };
}

// True when there is no graphics card at work and the processor draws everything.
export const isSoftwareRenderer = (name) => /swiftshader|llvmpipe|softpipe|basic render/i.test(name ?? '');

export async function createEffects({ THREE, renderer, scene, camera, quality }) {
  const [{ EffectComposer }, { RenderPass }, { GTAOPass }, { UnrealBloomPass }, { BokehPass }, { OutputPass }] = await Promise.all([
    import('three/examples/jsm/postprocessing/EffectComposer.js'), import('three/examples/jsm/postprocessing/RenderPass.js'),
    import('three/examples/jsm/postprocessing/GTAOPass.js'), import('three/examples/jsm/postprocessing/UnrealBloomPass.js'),
    import('three/examples/jsm/postprocessing/BokehPass.js'), import('three/examples/jsm/postprocessing/OutputPass.js'),
  ]);
  const size = renderer.getSize(new THREE.Vector2());
  const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
  const composer = new EffectComposer(renderer, target);
  composer.addPass(new RenderPass(scene, camera));
  const occlusion = new GTAOPass(scene, camera, 1, 1);
  occlusion.updateGtaoMaterial({ radius: 1.6, distanceExponent: 1.4, thickness: 1.2, scale: 1.15, samples: 12 });
  composer.addPass(occlusion);
  const GLOW = [0.4, 0.5, 2];                    // strength, spread, and how bright a thing must be to glow (1 = white paper)
  const glow = new UnrealBloomPass(new THREE.Vector2(1, 1), ...GLOW);
  composer.addPass(glow);
  const blur = new BokehPass(scene, camera, { focus: 10, aperture: 0.0006, maxblur: 0.006 });
  composer.addPass(blur);
  composer.addPass(new OutputPass());

  // What the open topic wants of the effects: `true` for all, or { occlusion, blur, glow: [strength, spread, brightness] }.
  let wants = { occlusion: true, blur: true };
  function use(options) {
    wants = { occlusion: true, blur: true, glow: GLOW, ...(options === true ? {} : options) };
    [glow.strength, glow.radius, glow.threshold] = wants.glow;
  }

  function setSize(w, h) { composer.setPixelRatio(renderer.getPixelRatio()); composer.setSize(w, h); }
  setSize(size.x, size.y);

  // Starts building every shader the next picture needs, without waiting for the graphics driver; resolves when they are all ready.
  // Drawing before that makes the page stand still until the driver is done (close to a second on a laptop).
  async function prepare() {
    if (quality.level() === 0) { await renderer.compileAsync(scene, camera); return; }
    // Shaders differ between drawing to the screen and to a texture, so ask while the texture the passes draw to is in place.
    const jobs = [], before = renderer.getRenderTarget();
    const part = new THREE.PlaneGeometry(), screen = part.clone().deleteAttribute('normal'), forPasses = new THREE.Scene(), forParts = new THREE.Scene();
    for (const pass of composer.passes) {
      if ((pass === occlusion && !wants.occlusion) || (pass === blur && !wants.blur)) continue;
      for (const m of Object.values(pass).flat()) {
        if (!m?.isMaterial) continue;
        const onParts = m.isMeshNormalMaterial || m.isMeshDepthMaterial;      // drawn on the parts; the others on a plain shape that fills the screen
        (onParts ? forParts : forPasses).add(new THREE.Mesh(onParts ? part : screen, m));
      }
    }
    try {
      renderer.setRenderTarget(composer.readBuffer);
      jobs.push(renderer.compileAsync(scene, camera), renderer.compileAsync(forPasses, camera), renderer.compileAsync(forParts, camera, scene));
    } finally { renderer.setRenderTarget(before); }
    await Promise.all(jobs);
    screen.dispose(); part.dispose();
  }
  return {
    setSize, use, prepare,
    // `focus`: distance to the part in focus, or null for no blur.
    render(focus = null) {
      const level = quality.level();
      if (level === 0) { renderer.render(scene, camera); return; }
      occlusion.enabled = level === 2 && wants.occlusion;
      blur.enabled = level === 2 && wants.blur && focus !== null;
      if (blur.enabled) blur.uniforms.focus.value = focus;
      composer.render();
    },
    dispose() { composer.passes.forEach((p) => p.dispose?.()); composer.dispose(); target.dispose(); },
  };
}
