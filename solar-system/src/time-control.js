// Pause state for the simulation clock, tied to the active topic: topics without time controls can never be paused,
// and switching topics clears the state so the new topic never starts frozen with its Play button hidden.
export function createTimeControl(getTopic) {
  let paused = false;
  const allowed = () => !!getTopic()?.timeControls;
  return {
    get paused() { return paused; },
    setPaused(p) { if (allowed()) paused = !!p; },
    toggle() { if (allowed()) paused = !paused; return paused; },
    reset() { paused = false; },
    canChangeSpeed: allowed,
  };
}
