// Browser handlers for the actions the voice server sends (the list is data/actions.json; a test keeps the two in step).
// Each handler gets `s`, the window.solar API, and the action's args.
export const ACTION_HANDLERS = {
  topic: (s, a) => { if (typeof a?.id === 'string') s.setTopic(a.id); },
  select: (s, a) => { if (a?.id) s.select(a.id); },
  speed: (s, a) => s.speedBy(a?.direction === 'up' ? 1 : -1),
  pause: (s) => s.pause(true),
  play: (s) => s.pause(false),
  reset: (s) => s.reset(),
  layer: (s, a) => { if (a?.id) s.layer(a.id, !!a.visible); },
  isolate: (s, a) => { if (a?.id) s.isolate(a.id); },
  animate: (s, a) => s.animate(a?.id, !!a?.on),
  tempo: (s, a) => s.tempo(a?.direction),
  build: (s, a) => { if (a?.op) s.build(a.op, { part: a.part, slot: a.slot }); },
};

// Run one action. On the landing there is no scene, so only navigation applies.
export function runAction(s, name, args) {
  if (!s) return false;
  const handler = ACTION_HANDLERS[name];
  if (!handler) return false;
  if (name !== 'topic' && s.topic() === 'home') return false;
  handler(s, args);
  return true;
}
