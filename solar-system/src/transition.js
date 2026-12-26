// Topic transition controller. Pure logic with injected effects, so the sequence can be tested without a browser.
//   orb -> TRAVELLING, scene fades out, the topic is swapped, `ready()` is awaited (still hidden), scene fades in, orb goes back.
// A request made mid-transition replaces the target (no queue). `mode()` is 'instant' (XR), 'fade' (reduced motion) or 'full'.

export function createTransition({ swap, setPhase, orb, sleep, mode = () => 'full', ready = null, outMs = 400, inMs = 500 }) {
  let running = false;
  let target = null;

  async function go(id) {
    if (running) { target = id; return true; }      // retarget: the running transition swaps to the newest id
    const m = mode();
    if (m === 'instant') return swap(id) !== false;
    running = true;
    target = id;
    const scale = m === 'fade' ? 0.5 : 1;
    const entered = orb ? orb.setState('TRAVELLING', 'transition') : false;
    let ok = true;
    try {
      setPhase('out');
      await sleep(outMs * scale);
      let opened;
      do {                                            // again if another topic was asked for while this one got ready
        opened = target;
        ok = swap(opened) !== false;
        if (ready) await ready();
      } while (target !== opened);
      setPhase('in');
      await sleep(inMs * scale);
    } catch (e) {
      console.warn('[transition]', e);
      try { swap(target); } catch { /* the plain cut already failed once */ }
      ok = false;
    } finally {
      setPhase(null);
      running = false;
      target = null;
      // The voice layer may have moved the orb on (e.g. to SPEAKING): only undo our own state.
      if (entered && orb.getState() === 'TRAVELLING') orb.setState('IDLE', 'transition done');
    }
    return ok;
  }

  return { go, isRunning: () => running };
}
