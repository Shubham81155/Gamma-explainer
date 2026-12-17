// WebXR "immersive-ar" layer: hit-test a surface, tap to place the solar system, tap planets to select.
// Needs Android Chrome + ARCore and a secure context (https or localhost). Desktop is unaffected.
// getConfig() returns the active topic's AR settings: { scale, lift, label } (scale: metres per scene unit, lift: metres above the surface).
export function createAR({ renderer, scene, camera, world, THREE, getBodies, getConfig, onSelect, onEnter, onExit }) {
  const enterBtn = document.getElementById('enter-ar');
  const ui = document.getElementById('ar-ui');
  const hint = document.getElementById('ar-hint');
  let session = null, hitSource = null, placed = false;

  const reticle = new THREE.Mesh(
    new THREE.RingGeometry(0.07, 0.09, 32).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: 0x7fd4ff }),
  );
  reticle.matrixAutoUpdate = false; reticle.visible = false; scene.add(reticle);

  renderer.xr.enabled = true;
  renderer.xr.setReferenceSpaceType('local');
  const controller = renderer.xr.getController(0);
  scene.add(controller);

  const ray = new THREE.Raycaster();
  const m4 = new THREE.Matrix4();
  controller.addEventListener('select', () => {
    if (!placed) {
      if (!reticle.visible) return;
      const cfg = getConfig();
      world.position.setFromMatrixPosition(reticle.matrix).y += cfg.lift;
      world.scale.setScalar(cfg.scale);
      world.visible = true; placed = true; reticle.visible = false;
      hint.hidden = true;
      return;
    }
    m4.identity().extractRotation(controller.matrixWorld);
    ray.ray.origin.setFromMatrixPosition(controller.matrixWorld);
    ray.ray.direction.set(0, 0, -1).applyMatrix4(m4);
    const hit = ray.intersectObjects(getBodies().map((b) => b.mesh), false)[0];
    if (hit) onSelect(hit.object.userData.id);
  });

  // Taps on page buttons/panels must not also count as taps in the 3D scene.
  for (const id of ['controls', 'info', 'orb-wrap', 'ar-buttons']) {
    document.getElementById(id)?.addEventListener('beforexrselect', (e) => e.preventDefault());
  }

  function startPlacing() {
    placed = false; world.visible = false;
    hint.textContent = `Move your phone slowly to find a surface, then tap to place ${getConfig().label}`;
    hint.hidden = false;
  }
  document.getElementById('ar-move').onclick = startPlacing;
  document.getElementById('ar-exit').onclick = () => session?.end();

  async function start() {
    session = await navigator.xr.requestSession('immersive-ar', {
      requiredFeatures: ['hit-test'],
      optionalFeatures: ['dom-overlay'],
      domOverlay: { root: document.body },
    });
    await renderer.xr.setSession(session);
    const viewer = await session.requestReferenceSpace('viewer');
    hitSource = await session.requestHitTestSource({ space: viewer });
    session.addEventListener('end', () => {
      hitSource = null; session = null; reticle.visible = false;
      world.position.set(0, 0, 0); world.scale.setScalar(1); world.visible = true;
      document.documentElement.classList.remove('xr'); ui.hidden = true;
      enterBtn.textContent = 'Enter AR';
      onExit();
    });
    document.documentElement.classList.add('xr'); ui.hidden = false;
    onEnter(); startPlacing();
  }

  enterBtn.onclick = async () => {
    try { await start(); } catch (err) { console.error('[ar]', err); enterBtn.title = `AR failed: ${err.message}`; session?.end(); }
  };

  (async () => {
    if (!navigator.xr || !(await navigator.xr.isSessionSupported('immersive-ar').catch(() => false))) return;
    enterBtn.hidden = false;   // only offered where AR actually works
  })();

  return {
    update(frame) {
      if (!frame || !hitSource || placed) return;
      const hits = frame.getHitTestResults(hitSource);
      if (hits.length) {
        const pose = hits[0].getPose(renderer.xr.getReferenceSpace());
        reticle.visible = true; reticle.matrix.fromArray(pose.transform.matrix);
      } else reticle.visible = false;
    },
  };
}
