// Build mode for any topic: start from a bare scene and place each part in order (logic in build.js, steps in the topic's build data).
// The topic hands in what it owns (anchors, outlines, layers, hooks); this module owns the mode's state, panel and drop-in motion.
//
// buildData: { title, intro, complete, entryLabel, entryHint, layers: [layer ids shown while building], hidden: [part ids empty at the start],
//              power: { animate: animation id, caption }, steps: [...] }  (see data/cpu-build.json)
import { createBuild } from './build.js';
import { buildBuildPanel } from './build-panel.js';

export function createBuildMode({ items, anchors, homeY, highlight, layers, ui, buildData, reducedMotion = false, hooks, board = null }) {
  const build = createBuild(buildData);
  const startHidden = new Set(buildData.hidden ?? []);
  const drops = new Map();                // part id -> 0..1 progress of its drop onto the board
  const DROP_SECONDS = 0.5, DROP_HEIGHT = 7;
  let view = null;                        // Set of part ids shown while building; null in explore
  let panelUi = null;

  const visibleIds = () => (view ? [...view].filter((id) => items.find((i) => i.id === id)?.pickable !== false) : null);

  // With a board model loaded, parts sit on its real features and their heights come from the board's layout.
  const onBoard = () => !!board?.ready();
  const baseY = (id) => (onBoard() && board.has(id) ? board.homeY(id) : homeY.get(id));

  function sync(message, kind) {
    const before = view ?? new Set();
    let now;
    if (onBoard()) {
      now = new Set(board.proxyIds());                       // the model draws the bare board; the proxies stay clickable
      build.revealed().filter((id) => !board.isTrace(id)).forEach((id) => now.add(id));
    } else {
      now = new Set(items.filter((i) => i.systems.some((x) => buildData.layers.includes(x)) && !startHidden.has(i.id)).map((i) => i.id));
      build.revealed().forEach((id) => now.add(id));
    }
    view = now;
    board?.setShown(onBoard());
    for (const item of items) {
      const a = anchors.get(item.id);
      const v = now.has(item.id);
      a.visible = v;
      if (onBoard()) { if (v) board.place(item.id); else board.restore(item.id); }
      if (v && !before.has(item.id) && before.size && !reducedMotion) drops.set(item.id, 0);
      if (!v) { drops.delete(item.id); a.position.y = baseY(item.id); }
    }
    highlight.ghost(build.ghosts());
    highlight.done(build.doneTargets(), build.cableTargets());
    highlight.refresh();
    panelUi?.sync({ tray: build.tray(), holding: build.holding(), complete: build.complete() });
    if (message) panelUi?.message(message, kind);
    ui?.layersChanged?.();
  }

  function start() {
    if (build.isActive()) return true;
    hooks.onStart?.();
    buildData.layers.forEach((id) => layers.ensureBuilt(id));
    build.start();
    highlight.select(null); highlight.route([]);
    panelUi = buildBuildPanel(ui.panel.ownerDocument, ui.panel, {
      title: buildData.title, intro: buildData.intro,
      onPick: (id) => { if (build.hold(id)) sync(`Now click where the ${build.stepById(id).part} goes.`, 'info'); },
      onUndo: undo, onReset: reset, onPower: powerOn, onExit: exit,
    });
    panelUi.setTray(build.tray());
    sync();
    // The real board model loads in the background; when it arrives the scene switches over (nothing is dropped, so there is no jump).
    board?.load().then((ok) => { if (ok && build.isActive()) { view = null; sync(); } });
    return true;
  }
  function exit() {
    if (!build.isActive()) return false;
    build.exit();
    view = null;
    drops.clear();
    highlight.ghost([]); highlight.done([]);
    panelUi?.destroy(); panelUi = null;
    hooks.onExit?.();                      // the topic restores its explore panel and layers
    board?.setShown(false);
    for (const item of items) { board?.restore(item.id); const a = anchors.get(item.id); a.visible = layers.isItemVisible(item.id); a.position.y = homeY.get(item.id); }
    highlight.refresh();
    ui?.layersChanged?.();
    return true;
  }
  function place(stepId, slotId = null) {
    if (!build.isActive()) return { ok: false, message: 'Start building first.' };
    const r = build.place(stepId, slotId);
    sync(r.ok ? (build.complete() ? `${r.message} ${buildData.complete}` : r.message) : r.message, r.ok ? 'ok' : 'error');
    return r;
  }
  function undo() {
    if (!build.isActive()) return false;
    const s = build.undo();
    sync(s ? `Took the ${s.part} off. ${build.hint()}` : 'Nothing to undo yet.', 'info');
    return !!s;
  }
  function reset() {
    if (!build.isActive()) return false;
    build.reset();
    sync(buildData.intro, 'info');
    return true;
  }
  function powerOn() {
    if (!build.isActive() || !build.complete()) return false;
    exit();
    if (buildData.power?.caption) ui?.showCaption?.(buildData.power.caption);
    return buildData.power?.animate ? !!hooks.onPower?.(buildData.power.animate) : true;
  }
  // A click on a scene part while building: place the held part there, or (nothing held) the next part if this is its spot.
  function onSelect(id) {
    if (!build.isActive()) return false;
    const held = build.holding() ?? (build.ghosts().includes(id) ? build.current()?.id : null);
    if (!held) { panelUi?.message('Pick a part from the tray, then click the glowing spot where it goes.', 'info'); return true; }
    place(held, id);
    return true;
  }
  // Advance the drop-in motion; true while something moved (the caller redraws).
  function update(dt) {
    let moved = false;
    for (const [id, t] of drops) {
      const next = t + dt / DROP_SECONDS;
      const a = anchors.get(id);
      if (next >= 1) { drops.delete(id); a.position.y = baseY(id); }
      else { drops.set(id, next); a.position.y = baseY(id) + DROP_HEIGHT * (1 - next) * (1 - next); }
      moved = true;
    }
    return moved;
  }
  // The button that opens Build mode, appended to the topic's panel.
  function addEntryButton() {
    const btn = ui.panel.ownerDocument.createElement('button');
    btn.className = 'tp-buildbtn';
    btn.textContent = buildData.entryLabel ?? 'Build';
    btn.title = buildData.entryHint ?? 'Start from an empty scene and place each part';
    btn.addEventListener('click', start);
    ui.panel.querySelector?.('.tp-list')?.append(btn);
  }

  return {
    start, exit, place, undo, reset, powerOn, onSelect, update, addEntryButton,
    view: () => view, visibleIds, hint: () => (build.isActive() ? build.hint() : null),
    api: {
      start, exit, place, undo, reset, powerOn, hint: () => (build.isActive() ? build.hint() : null),
      active: () => build.isActive(), complete: () => build.complete(), current: () => build.current(), stepFor: build.stepForPart,
      holding: build.holding, placed: build.placed,
    },
  };
}
