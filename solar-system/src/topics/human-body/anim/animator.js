// Starts, stops and times the body's animations. Each module is { id, start(), stop(), update(dt, t, tempo), dispose?() }.
// `update(dt)` is called by the shell every frame and returns true only while something runs, so an idle body never redraws.
const TEMPOS = [0.5, 1, 2];

export function createAnimator({ modules, reducedMotion = false, onChange = () => {}, onStart = () => {}, onStop = () => {} }) {
  const byId = new Map(modules.map((m) => [m.id, m]));
  const running = new Map();               // id -> seconds since it started
  let step = 1;                            // index into TEMPOS
  const effective = () => TEMPOS[step] * (reducedMotion ? 0.5 : 1);

  function start(id) {
    const m = byId.get(id);
    if (!m) return false;
    if (!running.has(id)) { running.set(id, 0); m.start(); onStart(id); onChange(); }
    return true;
  }
  function stop(id) {
    if (!running.has(id)) return;
    running.delete(id);
    byId.get(id).stop();
    onStop(id);
    onChange();
  }
  function stopAll() { [...running.keys()].forEach(stop); }
  function setStep(i) { step = Math.min(TEMPOS.length - 1, Math.max(0, i)); onChange(); return TEMPOS[step]; }

  return {
    start, stop, stopAll,
    has: (id) => byId.has(id),
    isRunning: (id) => running.has(id),
    running: () => [...running.keys()],
    tempo: () => TEMPOS[step],
    setTempo: (n) => setStep(Math.max(0, TEMPOS.indexOf(n))),
    faster: () => setStep(step + 1),
    slower: () => setStep(step - 1),
    update(dt) {
      if (!running.size) return false;
      const tempo = effective();
      const ran = [...running.keys()];
      for (const [id, t0] of [...running]) {
        const t = t0 + dt;
        running.set(id, t);
        byId.get(id).update(dt, t, tempo);
      }
      for (const id of [...running.keys()]) if (byId.get(id).done?.()) stop(id);   // a module that has finished ends itself after its last frame
      // Ask for a redraw only if something that runs has something visible to draw (a hidden heart needs no frames).
      return ran.some((id) => !byId.get(id).idle?.());
    },
    dispose() { stopAll(); modules.forEach((m) => m.dispose?.()); },
  };
}
