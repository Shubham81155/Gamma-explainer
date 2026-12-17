import { createHeartbeat, createBreathing } from './pulse.js';
import { createBloodFlow, createNerveSignals } from './flow.js';

// The body's animations. ANIMATION_META feeds the panel strip; createAnimationModules builds the modules a topic runs.
export const ANIMATION_META = [
  { id: 'heartbeat', label: 'Heartbeat' },
  { id: 'breathing', label: 'Breathing' },
  { id: 'blood-flow', label: 'Blood flow' },
  { id: 'nerve-signals', label: 'Nerve signals' },
  { id: 'joints', label: 'Joints' },
];

// env: { THREE, root, anchors, parts, layers, data, context }
export function createAnimationModules(env) {
  const { layers, prerequisites } = env;
  prerequisites.heartbeat = () => layers.reveal('heart');
  prerequisites.breathing = () => ['right-lung', 'left-lung', 'diaphragm'].forEach((id) => layers.reveal(id));
  prerequisites['blood-flow'] = () => layers.setLayer('circulatory', true);
  prerequisites['nerve-signals'] = () => layers.setLayer('nervous', true);
  return [createHeartbeat(env), createBreathing(env), createBloodFlow(env), createNerveSignals(env)];
}
