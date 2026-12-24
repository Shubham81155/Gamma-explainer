// Build mode commands from the voice layer and buttons, applied to the active topic's `build` API (see topics/shared/build-mode.js).
// Returns the text Gamma or the page should say next (a hint), or null if the topic has no build mode.
export function buildOp(b, op, args = {}) {
  if (!b) return null;
  if (op === 'start') b.start();
  else if (op === 'exit') b.exit();
  else if (op === 'undo') b.undo();
  else if (op === 'reset') b.reset();
  else if (op === 'power') b.powerOn();
  else if (op === 'place') { const s = args.part ? b.stepFor(args.part) : b.current(); if (s) b.place(s.id, args.slot ?? null); }
  return b.hint();
}
