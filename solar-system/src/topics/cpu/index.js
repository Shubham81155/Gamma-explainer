// CPU topic: a schematic processor on a motherboard, generated in code, as five toggleable layers.
// `data` is cpu.json (passed in so this module has no JSON import and can run under node tests). See docs/superpowers/specs/*cpu*.
import { createLayerManager } from '../shared/layers.js';
import { buildPanel } from '../shared/panel.js';
import { createAnimator } from '../shared/animator.js';
import { createShapes } from './shapes.js';
import { partBounds } from './validate.js';
import { createHighlight } from './highlight.js';
import { createBuildMode } from '../shared/build-mode.js';
import { createBoard } from './board.js';
import { createTextures } from './textures.js';
import { createEnvironment as makeEnvironment } from './environment.js';
import { ANIMATION_PARTS, CPU_ANIMATIONS, createCpuAnimations } from './anim.js';
import { createModelParts } from './model.js';

// Selecting a bus or trace lights it together with the parts it joins.
export const ROUTES = {
  'memory-bus': ['memory-controller', 'ram'],
  'pcie-bus': ['pcie-controller', 'pcie-x16'],
  'chipset-link': ['system-agent', 'chipset'],
  'm2-bus': ['pcie-controller', 'm2-slot'],
  'power-delivery': ['vrm-mosfets', 'socket'],
};
// The cooler is off at first: it hides the chip. Turn on the Cooling layer to fit it.
export const DEFAULT_LAYERS = ['package', 'cores', 'core-internals', 'cache', 'memory', 'io', 'power-clock'];
const BG = 0x0a1224, BG_TONED = 0x111a2e;     // the second looks like the first after tone mapping
const CHIP = [0, 1, 0];                 // centre of the chip, which the lid fade measures the camera's distance from
const FAR = 22, NEAR = 12;              // lid fully closed beyond FAR units, fully open inside NEAR units

// 1 when the camera is far from the chip, 0 when it is close, smooth in between.
export function lidOpacity(distance) {
  const t = Math.min(1, Math.max(0, (distance - NEAR) / (FAR - NEAR)));
  return t * t * (3 - 2 * t);
}

// Rough half-size of a part: it sets how far the camera stands when the part is selected and when its label hides.
const radiusOf = (item, paths) => {
  const { min, max } = partBounds(item.gen, paths);
  return Math.min(6, Math.max(...max.map((v, i) => v - min[i])) / 2);
};

export function createCpuTopic({ THREE, world, scene, camera, ui, renderer, model = null, glowing = () => false, loadGltf = null, createEnvironment = makeEnvironment }, data, buildData = null) {
  // Parts come from the Blender model; any it lacks (all of them if it failed to load) are generated from the lesson data.
  const parts = model ? createModelParts(THREE, model, {
    own: [...ANIMATION_PARTS, 'lid', 'thermal-paste'],
    tint: new Map(data.bodies.filter((i) => i.gen.shape === 'trace').map((i) => [i.id, new THREE.Color(data.systems.find((s) => s.id === i.systems[0]).colour)])),
  }) : null;
  const textures = parts ? null : createTextures(THREE);
  const shapes = createShapes(THREE, data, { textures });
  const materialOf = (id) => parts?.materialOf(id) ?? shapes.materialOf(id);
  const root = new THREE.Group();
  world.add(root);
  const lights = [new THREE.HemisphereLight(0xffffff, 0x223355, parts ? 0.35 : 1.2), new THREE.DirectionalLight(0xfff4e6, parts ? 1.8 : 1.6)];
  lights[1].position.set(...(parts ? [-18, 34, 12] : [10, 30, 20]));
  lights.forEach((l) => scene.add(l));
  // Realism needs a renderer: shadows from the key light and an environment map for reflections on metal.
  const shadowsBefore = renderer?.shadowMap?.enabled;
  const toneBefore = renderer?.toneMapping;
  let environment = null;
  if (renderer) {
    if (parts) renderer.toneMapping = THREE.NeutralToneMapping;     // keeps highlights on metal from burning out
    renderer.shadowMap.enabled = true;
    const key = lights[1];
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    Object.assign(key.shadow.camera, { left: -45, right: 45, top: 45, bottom: -45, near: 1, far: 140 });
    key.shadow.bias = -0.0005; key.shadow.normalBias = 0.05;
    environment = createEnvironment(THREE, renderer, scene);
  }
  const background = new THREE.Color(parts ? BG_TONED : BG);
  scene.background = background;

  const centreOf = (g) => { const { min, max } = partBounds(g, data.paths); return min.map((v, i) => (v + max[i]) / 2); };
  // Parts that sit under the lid: only visible once the lid has faded.
  const underLid = new Set(data.bodies.filter((i) => i.under === 'lid').map((i) => i.id));

  const anchors = new Map();
  const bodies = data.bodies.map((item) => {
    const anchor = new THREE.Group();
    anchor.position.set(...centreOf(item.gen));
    anchor.userData.id = item.id;
    anchor.visible = false;
    root.add(anchor);
    anchors.set(item.id, anchor);
    const body = { def: item, mesh: anchor, radius: radiusOf(item, data.paths) };
    if (item.labelAt) {                   // big flat parts are labelled at an edge, so the label does not sit on the chip
      const point = new THREE.Object3D();
      point.position.set(...item.labelAt).sub(anchor.position);
      anchor.add(point);
      body.labelAnchor = point;
    }
    return body;
  });

  // The internals of core 0 (box parts inside its footprint) are copied onto the other cores as decoration.
  const core0 = data.bodies.find((i) => i.id === 'core-0');
  const core0Internals = core0 ? data.bodies.filter((i) => i.systems.includes('core-internals') && i.gen.shape === 'box'
    && Math.abs(i.gen.pos[0] - core0.gen.pos[0]) <= core0.gen.size[0] / 2 && Math.abs(i.gen.pos[2] - core0.gen.pos[2]) <= core0.gen.size[2] / 2) : [];
  const decorations = new Map();          // core id -> its decoration mesh

  function buildItem(item) {
    const holder = new THREE.Group();     // parts are generated in board space, so the holder is offset back from the anchor
    holder.add(parts?.has(item.id) ? parts.build(item.id) : shapes.build(item));
    if (item.id === 'lid' || item.id === 'thermal-paste') materialOf(item.id).transparent = true;     // they fade as the camera comes close
    const inside = item.decor === 'core-internals' ? parts?.decor(item.id) : null;
    if (inside) {
      decorations.set(item.id, inside);
      holder.add(inside);
    } else if (item.decor === 'core-internals') {
      const offset = item.gen.pos.map((v, i) => v - core0.gen.pos[i]);
      const d = shapes.decorate(item.id, core0Internals, offset);
      decorations.set(item.id, d);
      holder.add(d);
    }
    holder.traverse((o) => {
      if (!o.isMesh) return;
      o.receiveShadow = true;
      o.castShadow = item.id !== 'lid' && item.id !== 'thermal-paste' && item.gen.shape !== 'trace';   // the faded lid must not shade the die
    });
    holder.position.copy(anchors.get(item.id).position).negate();
    anchors.get(item.id).add(holder);
  }
  let panel = null;
  const layers = createLayerManager({
    systems: data.systems, items: data.bodies, build: buildItem,
    setVisible: (item, v) => { anchors.get(item.id).visible = v; },
  });

  // ---- explode: the chip's layers lift apart (lid highest, then paste, die and what is on it, then the substrate) ----
  const LIFT = { lid: 14, 'thermal-paste': 11, substrate: 3, heatsink: 24, fan: 24 };
  const liftOf = (id) => LIFT[id] ?? (underLid.has(id) ? 7 : 0);
  const homeY = new Map(bodies.map((b) => [b.def.id, b.mesh.position.y]));
  let explodeNow = 0;

  // ---- outlines: hover, selection and bus routes ----
  let lidNow = 1;
  const covered = (id) => underLid.has(id) && lidNow > 0.5 && explodeNow < 0.15;   // under a closed lid, not yet lifted clear
  // Build mode shows its own set of parts (the bare board plus what has been placed); `null` means the layers decide, as in explore.
  const itemVisible = (id) => { const v = buildMode?.view(); return v ? v.has(id) : layers.isItemVisible(id); };
  const shown = (id) => itemVisible(id) && !covered(id);
  const highlight = createHighlight({ THREE, anchors, isShown: shown });

  // ---- the lid ----
  let lidForced = false;                  // a part under the lid was asked for: keep the lid open until reset
  const chip = new THREE.Vector3(...CHIP);
  // Distance is measured in the chip's own units, so it still works in AR where the whole `world` is scaled down to table size.
  const chipWorld = new THREE.Vector3();
  const lidTarget = () => {
    if (explodeNow > 0.02) return 1;      // a lifted lid is drawn solid: it has moved out of the way instead
    if (lidForced) return 0;
    root.updateWorldMatrix(true, false);
    chipWorld.copy(chip).applyMatrix4(root.matrixWorld);
    return lidOpacity(camera.position.distanceTo(chipWorld) / (root.getWorldScale(new THREE.Vector3()).x || 1));
  };
  function applyLid(v) {
    lidNow = v;
    highlight.refresh();
    for (const id of ['lid', 'thermal-paste']) {
      const m = materialOf(id);
      if (!m) continue;
      m.opacity = v;
      m.depthWrite = v >= 0.99;
      const a = anchors.get(id);
      if (a) a.children.forEach((c) => { c.visible = v > 0.01; });
    }
  }
  const openLid = () => { lidForced = true; };

  let disposed = false;
  const syncDecor = () => { for (const d of decorations.values()) d.visible = layers.isOn('core-internals'); };
  const changed = () => { syncDecor(); highlight.refresh(); panel?.sync(layers.isOn); ui?.layersChanged?.(); };

  // ---- animations: opt-in, nothing runs until asked ----
  const { modules, prerequisites } = createCpuAnimations({
    THREE, root, anchors, materialOf, boost: () => (glowing() ? { part: 1.25, pulse: 2.4 } : { part: 1, pulse: 1 }), pathPoints: shapes.pathPoints, openLid,
    nameOf: (id) => bodies.find((b) => b.def.id === id)?.def.name ?? id, caption: (t) => ui?.showCaption?.(t),
    setLayer: (id, v) => layers.setLayer(id, v),
  });
  const reducedMotion = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const animator = createAnimator({
    modules, reducedMotion,
    onChange: () => { panel?.syncAnimations(animator.isRunning, animator.tempo()); ui?.layersChanged?.(); },
    // The first animation frames the chip so the pulses are big enough to follow; the last one to stop gives the view back.
    onStart: () => { if (animator.running().length === 1) ui?.frameView?.({ x: CHIP[0], y: CHIP[1], z: CHIP[2] }, 26, 1.2); },
    onStop: () => { if (!disposed && animator.running().length === 0) ui?.releaseView?.(1); },
  });
  function animate(id, on) {
    if (!animator.has(id)) return false;
    if (on) { prerequisites[id](); changed(); return animator.start(id); }
    animator.stop(id);
    return true;
  }
  function tempo(direction) {
    if (direction === 'up') return animator.faster();
    if (direction === 'down') return animator.slower();
    return animator.tempo();
  }
  const stopAnimations = () => animator.stopAll();
  const setLayer = (id, visible) => { const ok = layers.setLayer(id, visible); if (ok) changed(); return ok; };
  const infoOfSystem = (s) => ({
    id: s.id, name: s.name, type: 'Layer', summary: s.summary, facts: s.facts,
    stats: { Parts: String(data.bodies.filter((i) => i.systems.includes(s.id)).length) },
  });
  function isolate(id) {
    const ok = layers.isolate(id);
    if (ok) {
      if (id === 'cores' || id === 'cache' || id === 'core-internals') openLid();
      changed();
      const s = data.systems.find((x) => x.id === id);
      ui?.showInfo?.(infoOfSystem(s));
    }
    return ok;
  }
  function setExplode(v) {
    const next = Math.min(1, Math.max(0, v));
    if (next === explodeNow) return false;
    explodeNow = next;
    for (const b of bodies) { const l = liftOf(b.def.id); if (l) b.mesh.position.y = homeY.get(b.def.id) + l * explodeNow; }
    applyLid(lidTarget());
    panel?.syncSlider(explodeNow);
    changed();
    return true;
  }
  function showAll() { layers.showAll(); changed(); }
  function reset() {
    stopAnimations();
    setExplode(0);
    lidForced = false;
    layers.isolate(DEFAULT_LAYERS[0]);
    DEFAULT_LAYERS.slice(1).forEach((id) => layers.setLayer(id, true));
    applyLid(lidTarget());
    changed();
  }
  reset();
  function showLayerPanel() {
    if (!ui?.panel) return;
    panel = buildPanel(ui.panel.ownerDocument, ui.panel, data.systems, {
      onToggle: setLayer, onIsolate: isolate, onAll: showAll,
      animations: CPU_ANIMATIONS, onAnimate: animate,
      onTempo: () => animator.setTempo(animator.tempo() >= 2 ? 0.5 : animator.tempo() * 2),
      slider: { label: 'Explode', onInput: setExplode },
    });
    panel.sync(layers.isOn);
    panel.syncAnimations(animator.isRunning, animator.tempo());
    buildMode?.addEntryButton();   // the entry to Build mode sits under the layer list
  }

  // ---- build mode: the shared module owns the state, panel and drop-in; the topic supplies its parts and hooks ----
  // The real motherboard model is optional: without a glTF loader (tests) or if it fails to load, build mode uses the generated board.
  const board = buildData?.board && loadGltf ? createBoard({ THREE, root, anchors, items: data.bodies, paths: data.paths, boardData: buildData.board, loadGltf, partBounds }) : null;
  const buildMode = buildData ? createBuildMode({
    items: data.bodies, anchors, homeY, highlight, layers, ui, buildData, reducedMotion, board,
    hooks: {
      onStart: () => { stopAnimations(); setExplode(0); lidForced = false; },
      onExit: () => { showLayerPanel(); reset(); },
      onPower: (animationId) => animate(animationId, true),
    },
  }) : null;
  const visibleIds = () => (buildMode?.view() ? buildMode.visibleIds() : layers.visibleIds());

  showLayerPanel();

  function pick(raycaster) {
    root.updateMatrixWorld(true);
    const targets = visibleIds().map((id) => anchors.get(id));
    let paste = null;
    for (const hit of raycaster.intersectObjects(targets, true)) {
      const id = hit.object.userData.partId;
      if (id === 'lid' && lidNow < 0.5) continue;      // a faded lid lets taps through to the die
      if (id === 'thermal-paste') { paste ??= id; continue; }   // the paste is a thin film: whatever lies under it is what was meant
      if (id) return id;
    }
    return paste;
  }

  // The fan only turns while the clock animation runs.
  let rotor = null;
  function spinFan(dt) {
    if (!animator.isRunning('clock') || !itemVisible('fan')) return false;
    rotor ??= (() => { let r = null; anchors.get('fan').traverse((o) => { if (o.userData.spin) r = o; }); return r; })();
    if (!rotor) return false;
    rotor.rotation.y += dt * 12 * animator.tempo();
    return true;
  }

  function update(dt) {
    let redraw = false;
    if (spinFan(dt)) redraw = true;
    const v = lidTarget();
    if (Math.abs(v - lidNow) >= 1e-3) { applyLid(v); redraw = true; }
    if (animator.update(dt)) redraw = true;
    if (buildMode?.update(dt)) redraw = true;
    return redraw;
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    animator.dispose();
    world.remove(root);
    lights.forEach((l) => { scene.remove(l); l.dispose?.(); });
    highlight.dispose();
    environment?.dispose();
    if (renderer) { renderer.shadowMap.enabled = shadowsBefore; if (parts) renderer.toneMapping = toneBefore; }
    parts?.dispose();
    shapes.dispose();
    textures?.dispose();
    panel?.destroy();
    board?.dispose();
    if (scene.background === background) scene.background = null;
  }

  return {
    id: 'cpu',
    title: data.title,
    notes: data.notes,
    data,
    bodies,
    home: { pos: new THREE.Vector3(0, 34, 46), target: new THREE.Vector3(0, 1, 0) },
    timeControls: false,
    infoRows: (d) => [...Object.entries(d.stats ?? {}), ...(d.sizeMm ? [['Real size (about)', `${d.sizeMm} mm`]] : [])],
    focusDistance: (b) => Math.max(4, b.radius * 3.2),
    // Every visible part is labelled: the big ones always, the small ones only when the camera is close (in the chip's own units).
    labelInfo: (body, _camera, distance) => {
      const item = body.def;
      if (!itemVisible(item.id)) return null;
      if (covered(item.id)) return null;
      if (item.id === 'lid' && lidNow < 0.5) return null;      // a faded lid has nothing to label
      if (highlight.highlighted().hover === item.id) return { show: true, priority: 500 };
      const scale = root.getWorldScale(new THREE.Vector3()).x || 1;
      if (item.label === 'near' && distance / scale > 30) return null;
      return { show: true, priority: Math.min(60, Math.sqrt(item.sizeMm ?? 4) * 3) };
    },
    update,
    pick,
    reveal: (id) => {
      if (id === 'lid') lidForced = false;
      else if (underLid.has(id)) openLid();
      const ok = layers.reveal(id);
      if (ok) changed();
      return ok;
    },
    hover: (id) => highlight.hover(id ?? null),
    setSelected: (id) => { const changedSel = highlight.select(id ?? null); highlight.route(ROUTES[id] ? [id, ...ROUTES[id]] : []); return changedSel; },
    highlighted: highlight.highlighted,
    setExplode, explode: () => explodeNow,
    reset, setLayer, isolate, showAll,
    isOn: layers.isOn,
    isLayerOn: layers.isOn,
    isItemVisible: itemVisible,
    visibleIds,
    materialOf,
    effects: !!parts,
    openLid,
    animate, tempo, stopAnimations, isRunning: animator.isRunning, isAnimating: animator.isRunning,
    ar: {
      scale: 0.012,   // the 60-unit board becomes about 70 cm wide
      lift: 0,
      label: 'the CPU',
      onEnter() { scene.background = null; },
      onExit() { scene.background = background; },
    },
    onSelect: (id) => buildMode?.onSelect(id) ?? false,
    build: buildMode?.api ?? null,
    dispose,
  };
}
