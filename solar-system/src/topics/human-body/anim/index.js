import { createHeartbeat, createBreathing } from './pulse.js';
import { createBloodFlow, createNerveSignals } from './flow.js';
import { createJointRig, createJoints } from './joints.js';
import { createLiving } from './living.js';
import { createChoreo } from './choreo.js';

// The body's animations. ANIMATION_META feeds the panel strip; createAnimations builds the modules a topic runs and the joint rig.
export const ANIMATION_META = [
  { id: 'living-body', label: 'Living body' },
  { id: 'heartbeat', label: 'Heartbeat' },
  { id: 'breathing', label: 'Breathing' },
  { id: 'blood-flow', label: 'Blood flow' },
  { id: 'nerve-signals', label: 'Nerve signals' },
  { id: 'joints', label: 'Joints' },
  { id: 'walk', label: 'Walk' },
  { id: 'wave', label: 'Wave' },
];

// env: { THREE, root, anchors, parts, layers, data, context, prerequisites, vitals, controls: { animate(id, on), isRunning(id) }, pose: { enter(), exit() } }
export function createAnimations(env) {
  const { layers, prerequisites } = env;
  prerequisites.walk = () => {}; prerequisites.wave = () => {};        // posing isolates the skeleton by itself
  prerequisites['living-body'] = () => {};      // its children bring their own
  prerequisites.heartbeat = () => layers.reveal('heart');
  prerequisites.breathing = () => ['right-lung', 'left-lung', 'diaphragm'].forEach((id) => layers.reveal(id));
  prerequisites['blood-flow'] = () => layers.setLayer('circulatory', true);
  prerequisites['nerve-signals'] = () => layers.setLayer('nervous', true);
  const rig = createJointRig(env.THREE, env.data, env.parts);
  const joints = createJoints(env, rig);
  prerequisites.joints = () => joints.setDemo(true);   // started from the toggle or by voice: the demo loop; joint() bends without it
  return { modules: [createLiving(env), createHeartbeat(env), createBreathing(env), createBloodFlow(env), createNerveSignals(env), joints, createChoreo({ ...env, id: 'walk', rig }), createChoreo({ ...env, id: 'wave', rig })], rig };
}
