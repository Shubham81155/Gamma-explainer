// The Living body: heartbeat, breathing and blood flow run together (the blood already pulses to the heart through env.vitals).
// It owns nothing visual itself. It starts the children it needs, and ends when none of them is running any more.
const CHILDREN = ['heartbeat', 'breathing', 'blood-flow'];

// controls: { animate(id, on): boolean, isRunning(id): boolean } (the topic's own, so each child's prerequisites still run)
export function createLiving({ controls }) {
  let started = [], begun = false;
  return {
    id: 'living-body',
    start() {
      started = CHILDREN.filter((id) => !controls.isRunning(id));   // children already running before are left alone on stop
      started.forEach((id) => controls.animate(id, true));
      begun = true;
    },
    update() {},
    idle: () => true,                                              // the children draw; this has nothing of its own
    done: () => begun && !CHILDREN.some((id) => controls.isRunning(id)),
    stop() {
      begun = false;
      started.filter((id) => controls.isRunning(id)).forEach((id) => controls.animate(id, false));
      started = [];
    },
  };
}
