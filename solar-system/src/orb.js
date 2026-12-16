import * as THREE from 'three';

// ---------------------------------------------------------------------------
// State machine. States change only through setState() so that the voice
// pipeline (added later) can drive the orb with real events.
// ---------------------------------------------------------------------------
export const STATES = ['IDLE', 'LISTENING', 'PROCESSING', 'SPEAKING', 'INTERRUPTED', 'ERROR', 'RECONNECTING'];

const ALLOWED = {
  IDLE: ['LISTENING', 'SPEAKING', 'ERROR', 'RECONNECTING'],
  LISTENING: ['IDLE', 'PROCESSING', 'ERROR', 'RECONNECTING'],
  PROCESSING: ['SPEAKING', 'IDLE', 'LISTENING', 'INTERRUPTED', 'ERROR', 'RECONNECTING'],
  SPEAKING: ['IDLE', 'LISTENING', 'INTERRUPTED', 'ERROR', 'RECONNECTING'],
  INTERRUPTED: ['LISTENING', 'IDLE', 'ERROR'],
  ERROR: ['IDLE', 'RECONNECTING'],
  RECONNECTING: ['IDLE', 'ERROR'],
};
// A stuck state is a bug. Every busy state has a time limit and a recovery path.
const TIMEOUT_MS = { PROCESSING: 30000, SPEAKING: 90000, LISTENING: 600000, INTERRUPTED: 1500, ERROR: 4000, RECONNECTING: 15000 };
const RECOVER_TO = { PROCESSING: 'ERROR', SPEAKING: 'ERROR', LISTENING: 'IDLE', INTERRUPTED: 'LISTENING', ERROR: 'IDLE', RECONNECTING: 'ERROR' };

// Per-state look: color, ring spin speed, core pulse, how strongly audio level drives the core.
const LOOK = {
  IDLE:         { color: 0x38bdf8, spin: 0.25, pulse: 0.15, react: 0.0 },
  LISTENING:    { color: 0x22e07a, spin: 0.7,  pulse: 0.25, react: 1.0 },
  PROCESSING:   { color: 0xa855f7, spin: 2.2,  pulse: 0.7,  react: 0.0 },
  SPEAKING:     { color: 0x2dd4bf, spin: 0.9,  pulse: 0.2,  react: 1.0 },
  INTERRUPTED:  { color: 0xfbbf24, spin: 1.4,  pulse: 0.6,  react: 0.0 },
  ERROR:        { color: 0xef4444, spin: 0.1,  pulse: 0.9,  react: 0.0 },
  RECONNECTING: { color: 0xf97316, spin: 1.0,  pulse: 0.8,  react: 0.0 },
};

const CORE_VERT = /* glsl */ `
  uniform float uTime; uniform float uLevel; uniform float uWave;
  varying vec3 vN; varying vec3 vView; varying float vDisp;
  void main(){
    vec3 p = position;
    // ripples travel over the surface; amplitude follows the audio level
    float w = sin(p.y*7.0 + uTime*4.0) * 0.5 + sin(p.x*5.0 - uTime*3.0) * 0.5;
    float d = w * (0.012 + uLevel * 0.055) * uWave;
    p += normal * d;
    vDisp = d;
    vec4 mv = modelViewMatrix * vec4(p,1.0);
    vN = normalize(normalMatrix * normal);
    vView = normalize(-mv.xyz);
    gl_Position = projectionMatrix * mv;
  }`;
const CORE_FRAG = /* glsl */ `
  uniform vec3 uColor; uniform float uTime; uniform float uPulse; uniform float uLevel;
  varying vec3 vN; varying vec3 vView; varying float vDisp;
  void main(){
    float fres = pow(1.0 - max(dot(normalize(vN), normalize(vView)), 0.0), 2.2);
    float pulse = 0.85 + 0.15 * sin(uTime * (2.0 + uPulse * 6.0)) * (0.4 + uPulse);
    vec3 inner = uColor * (0.35 + 0.55 * pulse + uLevel * 0.6);
    vec3 rim = uColor * 1.6 * fres;
    float alpha = clamp(0.35 + fres * 0.9 + uLevel * 0.3, 0.0, 1.0);
    gl_FragColor = vec4(inner + rim + vDisp * 6.0, alpha);
  }`;

export function createOrb(container, { size = 190 } = {}) {
  const canvas = document.createElement('canvas');
  canvas.style.cssText = `width:${size}px;height:${size}px;display:block`;
  canvas.setAttribute('aria-hidden', 'true');
  container.appendChild(canvas);

  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(size, size, false);
  renderer.setClearColor(0x000000, 0);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 20);
  camera.position.set(0, 0, 5.2);

  const color = new THREE.Color(LOOK.IDLE.color);
  const uniforms = {
    uTime: { value: 0 }, uLevel: { value: 0 }, uWave: { value: 0 }, uPulse: { value: LOOK.IDLE.pulse },
    uColor: { value: color },
  };
  const core = new THREE.Mesh(
    new THREE.SphereGeometry(1, 48, 32),
    new THREE.ShaderMaterial({ uniforms, vertexShader: CORE_VERT, fragmentShader: CORE_FRAG, transparent: true, depthWrite: false }),
  );
  scene.add(core);

  // Rings: thin line loops at different tilts (cheap to draw, no lighting)
  const ringMat = new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.85 });
  function ring(radius, tiltX, tiltZ, arc = 1) {
    const pts = [];
    const n = 96, end = Math.PI * 2 * arc;
    for (let i = 0; i <= n; i++) pts.push(new THREE.Vector3(Math.cos((i / n) * end) * radius, 0, Math.sin((i / n) * end) * radius));
    const g = new THREE.Group();
    g.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), ringMat));
    g.rotation.set(tiltX, 0, tiltZ);
    scene.add(g);
    return g;
  }
  const rings = [ring(1.45, 1.2, 0.2), ring(1.7, 0.4, -0.9, 0.8), ring(1.95, -0.7, 0.5, 0.6)];
  const ringSpeed = [1, -0.7, 0.5];

  // ---- state ----
  let state = 'IDLE';
  let timer = null;
  let level = 0, targetLevel = 0;      // smoothed audio level 0..1
  const listeners = new Set();
  const target = { color: new THREE.Color(LOOK.IDLE.color), spin: LOOK.IDLE.spin, pulse: LOOK.IDLE.pulse, react: 0 };
  let spin = LOOK.IDLE.spin, react = 0;

  function setState(next, reason = '') {
    if (next === state) return true;
    if (!STATES.includes(next)) return false;
    if (!ALLOWED[state].includes(next)) {
      console.warn(`[orb] blocked ${state} -> ${next}`);
      return false;
    }
    const prev = state;
    state = next;
    const look = LOOK[next];
    target.color.setHex(look.color); target.spin = look.spin; target.pulse = look.pulse; target.react = look.react;
    clearTimeout(timer);
    if (TIMEOUT_MS[next]) {
      timer = setTimeout(() => {
        console.warn(`[orb] ${next} timed out`);
        const to = RECOVER_TO[next];
        // go via ERROR if the direct path is not allowed
        if (!setState(to, 'timeout')) setState('IDLE', 'timeout');
      }, TIMEOUT_MS[next]);
    }
    for (const fn of listeners) fn({ state, prev, reason });
    return true;
  }

  // ---- render loop (pauses when the tab is hidden) ----
  const clock = new THREE.Clock();
  let raf = 0, running = true;
  function frame() {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(clock.getDelta(), 0.1);
    const t = (uniforms.uTime.value += dt);

    level += (targetLevel - level) * Math.min(1, dt * 14);
    color.lerp(target.color, Math.min(1, dt * 6));
    spin += (target.spin - spin) * Math.min(1, dt * 4);
    react += (target.react - react) * Math.min(1, dt * 5);
    uniforms.uPulse.value += (target.pulse - uniforms.uPulse.value) * Math.min(1, dt * 4);
    uniforms.uLevel.value = level * react;
    uniforms.uWave.value = 0.4 + react * 0.6;

    const breathe = 1 + Math.sin(t * (1.5 + uniforms.uPulse.value * 3)) * 0.02 * (0.5 + uniforms.uPulse.value) + level * react * 0.12;
    core.scale.setScalar(breathe);
    rings.forEach((r, i) => { r.rotation.y += dt * spin * ringSpeed[i]; });
    renderer.render(scene, camera);
  }
  frame();
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { cancelAnimationFrame(raf); running = false; }
    else if (!running) { clock.getDelta(); running = true; frame(); }
  });

  return {
    setState,
    getState: () => state,
    /** audio level 0..1 (later: from the Web Audio analyser). Ignored visually in states that do not react. */
    setLevel: (v) => { targetLevel = Math.max(0, Math.min(1, v)); },
    onChange: (fn) => { listeners.add(fn); return () => listeners.delete(fn); },
    dispose: () => { cancelAnimationFrame(raf); clearTimeout(timer); renderer.dispose(); canvas.remove(); },
  };
}
