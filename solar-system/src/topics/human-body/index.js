// Human Body topic: schematic anatomy generated in code, as ten toggleable system layers. See docs/superpowers/specs/*human-body*.
// `data` is human-body.json (passed in so this module has no JSON import and can run under node tests).
import { createContext } from './context.js';
import { createLayerManager } from './layers.js';
import { buildPanel } from './panel.js';
import { buildGeneric } from './shapes.js';
import { GENERATORS } from './gen/index.js';
import { radiusOf } from './validate.js';
import { createDirector } from './anim/director.js';
import { createAnimator } from './anim/animator.js';
import { ANIMATION_META, createAnimations } from './anim/index.js';

const DEFAULT_LAYERS = ['integumentary', 'skeletal', 'circulatory'];
const BG = 0x0a1224;

export function createHumanBodyTopic({ THREE, world, scene, ui }, data) {
  const context = createContext(THREE, data);
  const root = new THREE.Group();
  world.add(root);
  const lights = [new THREE.HemisphereLight(0xffffff, 0x223355, 1.1), new THREE.DirectionalLight(0xffffff, 1.5)];
  lights[1].position.set(6, 14, 10);
  lights.forEach((l) => scene.add(l));
  const background = new THREE.Color(BG);
  scene.background = background;

  // One anchor group per part, positioned at the part's centre (the shell focuses and measures from it). Built lazily.
  const centreOf = (g) => {
    if (g.pos) return g.pos;
    if (g.from && g.to) return g.from.map((v, i) => (v + g.to[i]) / 2);
    const pts = context.base.path(g.path)?.points ?? [[0, 10, 0]];
    return [0, 1, 2].map((i) => pts.reduce((s, p) => s + p[i], 0) / pts.length);
  };
  const anchors = new Map();
  const bodies = data.bodies.map((item) => {
    const anchor = new THREE.Group();
    anchor.position.set(...centreOf(item.gen));
    anchor.userData.id = item.id;
    anchor.visible = false;
    root.add(anchor);
    anchors.set(item.id, anchor);
    // radius drives the focus distance and label hiding, so very long parts (the small intestine) are capped
    return { def: item, mesh: anchor, radius: Math.min(radiusOf(item), 6) };
  });
  const itemById = new Map(data.bodies.map((i) => [i.id, i]));
  const bodyById = new Map(bodies.map((b) => [b.def.id, b]));

  const parts = new Map();                       // item id -> { left, right }: the pose groups the joint rig moves
  function buildItem(item) {
    const ctx = context.forItem(item);
    const gen = GENERATORS[item.systems[0]];
    const obj = (gen ? gen.build : buildGeneric)(ctx, item);
    const holder = new THREE.Group();            // body-space parts live under a holder offset back from the anchor
    // Each side sits in its own pose group (identity until a joint moves it), so a pose never disturbs the part's own placement.
    const left = new THREE.Group(); left.add(obj); holder.add(left);
    // The shell puts the label and the camera follow on `focus`: a point at the part's centre that moves with the part's pose.
    const focus = new THREE.Object3D(); focus.position.copy(anchors.get(item.id).position); left.add(focus); bodyById.get(item.id).focus = focus;
    let right = null;
    // The other side of a paired part is a true reflection: a parent with a negative x scale (the renderer flips the winding).
    if (item.gen.mirror) { const twin = new THREE.Group(); twin.scale.x = -1; right = new THREE.Group(); right.add(obj.clone()); twin.add(right); holder.add(twin); }
    parts.set(item.id, { left, right });
    holder.position.copy(anchors.get(item.id).position).negate();
    anchors.get(item.id).add(holder);
  }

  const layers = createLayerManager({
    systems: data.systems, items: data.bodies, build: buildItem,
    setVisible: (item, v) => { anchors.get(item.id).visible = v; },
  });

  // ---- animations: opt-in, nothing runs until asked ----
  let panel = null;
  // Pose mode: while joints move only the skeleton is shown. The layers the user had come back afterwards, unless they changed
  // layers themselves in the meantime (then those are theirs and nothing is forced back).
  let pose = null;
  const layerKey = () => data.systems.map((s) => (layers.isOn(s.id) ? 1 : 0)).join('');
  const watch = (fn) => { const before = layerKey(); const r = fn(); if (pose && layerKey() !== before) pose.owned = false; return r; };
  function enterPose() {
    if (pose) return;
    pose = { snapshot: data.systems.map((s) => s.id).filter(layers.isOn), owned: true };
    layers.isolate('skeletal');
    changed();
    if (ui?.clearSelection) ui.clearSelection(); else ui?.hideInfo?.();   // a moving bone must not leave a label at its old place
  }
  function exitPose() {
    if (!pose) return;
    const p = pose; pose = null;
    if (!p.owned) return;
    const [first, ...rest] = p.snapshot.length ? p.snapshot : ['skeletal'];
    layers.isolate(first); rest.forEach((id) => layers.setLayer(id, true));
    if (!p.snapshot.length) layers.setLayer('skeletal', false);
    for (const id of animator.running()) if (!POSE_ANIMATIONS.includes(id)) prerequisites[id]?.();   // an animation started during the pose keeps what it needs (the poses themselves would restart the demo)
    changed();
  }
  const POSE_ANIMATIONS = ['joints', 'walk', 'wave'];
  const prerequisites = {};       // animation id -> () => void that shows what the animation needs (filled in by each animation)
  const syncAnimations = () => { panel?.syncAnimations(animator.isRunning, animator.tempo()); ui?.layersChanged?.(); };
  const vitals = { beat: 0 };               // shared between the heart and the blood stream (how hard the heart is pushing, 0..1)
  const { modules, rig } = createAnimations({ THREE, root, anchors, parts, layers, data, context, prerequisites, vitals, controls: { animate: (id, on) => animate(id, on), isRunning: (id) => animator.isRunning(id) }, pose: { enter: enterPose, exit: exitPose } });
  const reducedMotion = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const director = createDirector({ THREE, ui, root, data, anchors, reducedMotion });
  const animator = createAnimator({
    modules, reducedMotion,
    onChange: syncAnimations,
    onStart: (id) => director.started(id),
    onStop: (id) => director.stopped(id, animator.running()),
  });
  function animate(id, on) {
    if (!animator.has(id)) return false;
    if (on) { prerequisites[id]?.(); changed(); return animator.start(id); }
    animator.stop(id);
    return true;
  }
  function tempo(direction) {
    if (direction === 'up') return animator.faster();
    if (direction === 'down') return animator.slower();
    return animator.tempo();
  }
  const stopAnimations = () => animator.stopAll();
  const jointsModule = modules.find((m) => m.id === 'joints');
  function joint(name, side = 'both') {      // one smooth bend and return; accepts 'elbow' or 'elbow-joint'
    const id = data.joints.find((j) => j.id === name || j.id === `${name}-joint`)?.id;
    if (!id || !['left', 'right', 'both'].includes(side)) return false;
    if (!animator.isRunning('joints')) { jointsModule.setDemo(false); animator.start('joints'); }
    const ok = jointsModule.bend(id, side);
    if (ok) director.frameJoint(id, side);
    return ok;
  }
  const systemDef = (s) => ({
    id: s.id, name: s.name, type: 'System', summary: s.summary, facts: s.facts,
    stats: { Parts: String(data.bodies.filter((i) => i.systems.includes(s.id)).length) },
  });
  const changed = () => { panel?.sync(layers.isOn); ui?.layersChanged?.(); };

  function setLayer(id, visible) { const ok = watch(() => layers.setLayer(id, visible)); if (ok) changed(); return ok; }
  function isolate(id) {
    const ok = watch(() => layers.isolate(id));
    if (ok) { changed(); const s = data.systems.find((x) => x.id === id); ui?.showInfo?.(systemDef(s)); }
    return ok;
  }
  function reset() { stopAnimations(); layers.isolate(DEFAULT_LAYERS[0]); DEFAULT_LAYERS.slice(1).forEach((id) => layers.setLayer(id, true)); changed(); }
  reset();
  if (ui?.panel) {
    panel = buildPanel(ui.panel.ownerDocument, ui.panel, data.systems, {
      onToggle: setLayer, onIsolate: isolate, onAll: () => { watch(() => layers.showAll()); changed(); },
      animations: ANIMATION_META, onAnimate: animate,
      onTempo: () => animator.setTempo(animator.tempo() >= 2 ? 0.5 : animator.tempo() * 2),
    });
    panel.sync(layers.isOn);
    panel.syncAnimations(animator.isRunning, animator.tempo());
  }

  const ray = new THREE.Raycaster();
  function pick(raycaster) {
    const targets = layers.visibleIds().map((id) => anchors.get(id));
    for (const hit of raycaster.intersectObjects(targets, true)) {
      let o = hit.object;
      while (o && !o.userData.id) o = o.parent;
      if (o) return o.userData.id;
    }
    return null;
  }

  let disposed = false;
  function dispose() {
    if (disposed) return;
    disposed = true;
    animator.dispose();
    world.remove(root);
    lights.forEach((l) => { scene.remove(l); l.dispose?.(); });
    context.disposeAll();
    panel?.destroy();
    if (scene.background === background) scene.background = null;
  }

  return {
    id: 'human-body',
    title: data.title,
    notes: data.notes,
    data,
    bodies,
    home: { pos: new THREE.Vector3(0, 11, 33), target: new THREE.Vector3(0, 10, 0) },
    timeControls: false,
    labels: 'selected',
    infoRows: (d) => Object.entries(d.stats ?? {}),
    focusDistance: (b) => Math.max(4, b.radius * 3.2),
    update: (dt) => animator.update(dt),
    animate, tempo, stopAnimations, isAnimating: animator.isRunning, joint, rig,
    poseGroup: (id, side) => parts.get(id)?.[side === 'right' ? 'right' : 'left'] ?? null,   // read access for tests and tools
    pick, reveal: (id) => {
      for (const c of ['walk', 'wave']) if (animator.isRunning(c)) animate(c, false);   // a part picked mid-performance would swing the camera with it
      const ok = layers.reveal(id); if (ok) changed(); return ok;
    },
    reset, setLayer, isolate,
    isLayerOn: layers.isOn,
    isItemVisible: layers.isItemVisible,
    ar: {
      scale: 0.05,   // the 20-unit body becomes 1 m tall
      lift: 0,
      label: 'the human body',
      onEnter() { scene.background = null; },
      onExit() { scene.background = background; },
    },
    dispose,
  };
}
