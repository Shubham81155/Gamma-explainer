// Heartbeat and breathing: the heart and lungs are scaled about their own centres (each part sits in an anchor group positioned
// at its centre), and the diaphragm anchor drops as the lungs fill. Stopping restores the exact rest transform.

const bump = (phase, centre, width) => {            // a smooth hill of height 1, zero outside +-width (wraps around the cycle)
  const raw = Math.abs(phase - centre);
  const d = Math.min(raw, 1 - raw);
  return d < width ? 0.5 * (1 + Math.cos((Math.PI * d) / width)) : 0;
};

// Heart size over one beat (phase 0..1): a big "lub" at 0, a smaller "dub" at 0.25, resting at exactly 1 otherwise.
export const beatScale = (phase) => 1 + 0.22 * bump(phase, 0, 0.12) + 0.10 * bump(phase, 0.25, 0.1);
// How hard the heart is pushing at that moment (0..1): what the blood stream pulses to.
export const beatEnergy = (phase) => Math.min(1, bump(phase, 0, 0.12) + 0.4 * bump(phase, 0.25, 0.1));
// Lung fill over one breath: 0 empty, 1 full.
export const breathAmount = (phase) => (1 - Math.cos(2 * Math.PI * phase)) / 2;

const BPM = 72, BREATH_SECONDS = 4, LUNG_GROWTH = 0.14, DIAPHRAGM_DROP = 0.4;
const CHEST_LIFT = [0, 0.25, 0.15], SKIN_SWELL = [0.015, 0.004, 0.02];   // the ribs, sternum and skin shell follow the lungs

export function createHeartbeat({ anchors, layers, vitals = { beat: 0 } }) {
  const heart = anchors.get('heart');
  let phase = 0;                       // own clock: a tempo change never makes the heart jump
  return {
    id: 'heartbeat',
    start() { phase = 0; },
    update(dt, t, tempo) { phase = (phase + (dt * BPM * tempo) / 60) % 1; heart?.scale.setScalar(beatScale(phase)); vitals.beat = beatEnergy(phase); },
    idle: () => !layers.isItemVisible('heart'),
    stop() { heart?.scale.set(1, 1, 1); vitals.beat = 0; },
  };
}

export function createBreathing({ anchors, layers }) {
  const lungs = ['left-lung', 'right-lung'].map((id) => anchors.get(id)).filter(Boolean);
  const diaphragm = anchors.get('diaphragm');
  const chest = ['ribs', 'sternum'].map((id) => anchors.get(id)).filter(Boolean);
  const skin = anchors.get('skin');
  let chestRest = [], restY = diaphragm?.position.y ?? 0, phase = 0;
  const ids = ['left-lung', 'right-lung', 'diaphragm'];
  return {
    id: 'breathing',
    start() { restY = diaphragm?.position.y ?? 0; phase = 0; chestRest = chest.map((a) => a.position.clone()); },
    idle: () => !ids.some((id) => layers.isItemVisible(id)),
    update(dt, t, tempo) {
      phase = (phase + (dt * tempo) / BREATH_SECONDS) % 1;
      const b = breathAmount(phase);
      lungs.forEach((l) => l.scale.setScalar(1 + LUNG_GROWTH * b));
      if (diaphragm) diaphragm.position.y = restY - DIAPHRAGM_DROP * b;
      chest.forEach((a, i) => a.position.set(chestRest[i].x + CHEST_LIFT[0] * b, chestRest[i].y + CHEST_LIFT[1] * b, chestRest[i].z + CHEST_LIFT[2] * b));
      skin?.scale.set(1 + SKIN_SWELL[0] * b, 1 + SKIN_SWELL[1] * b, 1 + SKIN_SWELL[2] * b);
    },
    stop() {
      lungs.forEach((l) => l.scale.set(1, 1, 1));
      if (diaphragm) diaphragm.position.y = restY;
      chest.forEach((a, i) => chestRest[i] && a.position.copy(chestRest[i]));
      skin?.scale.set(1, 1, 1);
    },
  };
}
