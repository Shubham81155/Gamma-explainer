// Build mode logic: pure, no Three.js. Tracks which steps are placed and decides what a click on a board part does.
// `data` is cpu-build.json. `bodyIds` (optional) lets the caller check every id exists.
export function createBuild(data) {
  const steps = data.steps;
  const byId = new Map(steps.map((s) => [s.id, s]));
  let active = false;
  let placed = [];            // step ids, in the order they were placed
  let holding = null;         // tray part (step id) the learner picked up

  const isPlaced = (id) => placed.includes(id);
  const missing = (s) => s.requires.filter((r) => !isPlaced(r));
  const nextStep = () => steps.find((s) => !isPlaced(s.id) && missing(s).length === 0) ?? null;
  const complete = () => placed.length === steps.length;
  const nameOfStep = (id) => byId.get(id)?.part ?? id;

  function placeResult(ok, message, step = null) { return { ok, message, step }; }

  return {
    start() { active = true; placed = []; holding = null; },
    exit() { active = false; placed = []; holding = null; },
    isActive: () => active,
    reset() { placed = []; holding = null; },
    placed: () => [...placed],
    isPlaced,
    complete,
    holding: () => holding,
    tray: () => steps.map((s) => ({ id: s.id, label: s.part, placed: isPlaced(s.id) })),
    current: nextStep,
    // Body ids shown in build mode: the bare board (everything not hidden) is handled by the caller; this is what has been placed.
    revealed: () => placed.flatMap((id) => byId.get(id).reveal),
    // Body ids that were placed as targets (outlined green as "done").
    doneTargets: () => placed.flatMap((id) => byId.get(id).targets.slice(0, 1)),
    // Of those, the plugged-in cables: no part is drawn for them, so their outline must stay visible.
    cableTargets: () => placed.filter((id) => byId.get(id).cable).flatMap((id) => byId.get(id).targets.slice(0, 1)),
    // Where the held part (or, with nothing held, the next step's part) can go: ids to glow.
    ghosts() {
      const s = holding ? byId.get(holding) : nextStep();
      return s && !isPlaced(s.id) && missing(s).length === 0 ? [...s.targets] : [];
    },
    hold(stepId) {
      const s = byId.get(stepId);
      if (!active || !s || isPlaced(stepId)) return false;
      holding = stepId;
      return true;
    },
    // Try to put `stepId` on `slotId` (a body id). With no slot, the part goes to its first correct target (voice: "place the CPU").
    place(stepId, slotId = null) {
      const s = byId.get(stepId);
      if (!active || !s) return placeResult(false, "I don't know that part.");
      if (isPlaced(stepId)) return placeResult(false, `The ${s.part} is already in place.`);
      const need = missing(s);
      if (need.length) return placeResult(false, s.wrongOrder || `Place the ${nameOfStep(need[0])} first.`);
      const slot = slotId ?? s.targets[0];
      if (!s.targets.includes(slot)) {
        return placeResult(false, s.wrong[slot] || `The ${s.part} doesn't go there. Look for the glowing spot.`);
      }
      placed.push(stepId);
      if (holding === stepId) holding = null;
      return placeResult(true, s.lesson, s);
    },
    undo() {
      const id = placed.pop();
      holding = null;
      return id ? byId.get(id) : null;
    },
    hint() {
      const s = nextStep();
      return s ? `Next: ${s.title}. ${s.lesson}` : data.complete;
    },
    stepById: (id) => byId.get(id),
    stepForPart: (text) => {
      const t = String(text).toLowerCase();
      return steps.find((s) => s.part.toLowerCase() === t || s.id === t) ?? null;
    },
  };
}
