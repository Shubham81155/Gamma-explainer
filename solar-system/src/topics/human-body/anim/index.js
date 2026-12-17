// The body's animations. ANIMATION_META feeds the panel strip; createAnimationModules builds the modules a topic runs.
export const ANIMATION_META = [
  { id: 'heartbeat', label: 'Heartbeat' },
  { id: 'breathing', label: 'Breathing' },
  { id: 'blood-flow', label: 'Blood flow' },
  { id: 'nerve-signals', label: 'Nerve signals' },
  { id: 'joints', label: 'Joints' },
];

// env: { THREE, root, anchors, parts, layers, data, context }
export function createAnimationModules(env) { // eslint-disable-line no-unused-vars
  return [];
}
