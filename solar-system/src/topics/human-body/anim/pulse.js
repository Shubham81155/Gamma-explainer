// Heartbeat and breathing: the heart and lungs are scaled about their own centres (each part sits in an anchor group positioned
// at its centre), and the diaphragm anchor drops as the lungs fill. Stopping restores the exact rest transform.

const bump = (phase, centre, width) => {            // a smooth hill of height 1, zero outside +-width (wraps around the cycle)
  const raw = Math.abs(phase - centre);
  const d = Math.min(raw, 1 - raw);
  return d < width ? 0.5 * (1 + Math.cos((Math.PI * d) / width)) : 0;
};

// Heart size over one beat (phase 0..1): a big "lub" at 0, a smaller "dub" at 0.25, resting at exactly 1 otherwise.
export const beatScale = (phase) => 1 + 0.10 * bump(phase, 0, 0.12) + 0.05 * bump(phase, 0.25, 0.1);
// Lung fill over one breath: 0 empty, 1 full.
export const breathAmount = (phase) => (1 - Math.cos(2 * Math.PI * phase)) / 2;

const BPM = 72, BREATH_SECONDS = 4, LUNG_GROWTH = 0.08, DIAPHRAGM_DROP = 0.4;

export function createHeartbeat({ anchors }) {
  const heart = anchors.get('heart');
  return {
    id: 'heartbeat',
    start() {},
    update(dt, t, tempo) { heart?.scale.setScalar(beatScale(((t * BPM * tempo) / 60) % 1)); },
    stop() { heart?.scale.set(1, 1, 1); },
  };
}

export function createBreathing({ anchors }) {
  const lungs = ['left-lung', 'right-lung'].map((id) => anchors.get(id)).filter(Boolean);
  const diaphragm = anchors.get('diaphragm');
  let restY = diaphragm?.position.y ?? 0;
  return {
    id: 'breathing',
    start() { restY = diaphragm?.position.y ?? 0; },
    update(dt, t, tempo) {
      const b = breathAmount(((t * tempo) / BREATH_SECONDS) % 1);
      lungs.forEach((l) => l.scale.setScalar(1 + LUNG_GROWTH * b));
      if (diaphragm) diaphragm.position.y = restY - DIAPHRAGM_DROP * b;
    },
    stop() {
      lungs.forEach((l) => l.scale.set(1, 1, 1));
      if (diaphragm) diaphragm.position.y = restY;
    },
  };
}
