// Orb state machine tables (pure data, so they can be tested without WebGL).
export const STATES = ['IDLE', 'LISTENING', 'PROCESSING', 'SPEAKING', 'INTERRUPTED', 'ERROR', 'RECONNECTING', 'TRAVELLING'];

export const ALLOWED = {
  IDLE: ['TRAVELLING', 'LISTENING', 'SPEAKING', 'ERROR', 'RECONNECTING'],
  LISTENING: ['TRAVELLING', 'IDLE', 'PROCESSING', 'ERROR', 'RECONNECTING'],
  PROCESSING: ['TRAVELLING', 'SPEAKING', 'IDLE', 'LISTENING', 'INTERRUPTED', 'ERROR', 'RECONNECTING'],
  SPEAKING: ['TRAVELLING', 'IDLE', 'LISTENING', 'INTERRUPTED', 'ERROR', 'RECONNECTING'],
  INTERRUPTED: ['LISTENING', 'IDLE', 'ERROR'],
  ERROR: ['IDLE', 'RECONNECTING'],
  RECONNECTING: ['IDLE', 'ERROR'],
  TRAVELLING: ['IDLE', 'LISTENING', 'SPEAKING', 'ERROR'],
};
// A stuck state is a bug. Every busy state has a time limit and a recovery path.
export const TIMEOUT_MS = { PROCESSING: 30000, SPEAKING: 90000, LISTENING: 600000, INTERRUPTED: 1500, ERROR: 4000, RECONNECTING: 15000, TRAVELLING: 3000 };
export const RECOVER_TO = { PROCESSING: 'ERROR', SPEAKING: 'ERROR', LISTENING: 'IDLE', INTERRUPTED: 'LISTENING', ERROR: 'IDLE', RECONNECTING: 'ERROR', TRAVELLING: 'IDLE' };

// Per-state look: color, ring spin speed, core pulse, how strongly audio level drives the core.
export const LOOK = {
  IDLE:         { color: 0x38bdf8, spin: 0.25, pulse: 0.15, react: 0.0 },
  LISTENING:    { color: 0x22e07a, spin: 0.7,  pulse: 0.25, react: 1.0 },
  PROCESSING:   { color: 0xa855f7, spin: 2.2,  pulse: 0.7,  react: 0.0 },
  SPEAKING:     { color: 0x2dd4bf, spin: 0.9,  pulse: 0.2,  react: 1.0 },
  INTERRUPTED:  { color: 0xfbbf24, spin: 1.4,  pulse: 0.6,  react: 0.0 },
  ERROR:        { color: 0xef4444, spin: 0.1,  pulse: 0.9,  react: 0.0 },
  RECONNECTING: { color: 0xf97316, spin: 1.0,  pulse: 0.8,  react: 0.0 },
  TRAVELLING:   { color: 0xf472b6, spin: 3.2,  pulse: 0.9,  react: 0.0 },
};

