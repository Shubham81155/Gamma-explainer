// The Solar System's materials. The Sun is the only light, so everything here works out "which way is the Sun" for each point:
// the standard material from the point light at the Sun's centre, the others from `sunAt` (the Sun's place in the world, kept up to date by the topic).
import { RING } from './looks.js';

const NOISE = `
  float hash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float noise(vec3 x) {
    vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
               mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);
  }
  float layers(vec3 p) { return 0.55 * noise(p) + 0.29 * noise(p * 2.1 + 7.0) + 0.16 * noise(p * 4.3 + 3.0); }`;
const OUTPUT = `
        #include <tonemapping_fragment>
        #include <colorspace_fragment>`;

// The Sun's face: the photo, slowly stirred, darker and redder towards the edge as on the real Sun. Bright enough to glow.
export function sunMaterial(THREE, { map, time }) {
  return new THREE.ShaderMaterial({
    uniforms: { map: { value: map }, time },
    vertexShader: `varying vec2 vUv; varying vec3 vAt, vN, vEye;
      void main() { vUv = uv; vAt = position; vN = normalize(normalMatrix * normal); vec4 e = modelViewMatrix * vec4(position, 1.0); vEye = -e.xyz; gl_Position = projectionMatrix * e; }`,
    fragmentShader: `uniform sampler2D map; uniform float time; varying vec2 vUv; varying vec3 vAt, vN, vEye; ${NOISE}
      void main() {
        vec3 flow = vec3(noise(vAt * 3.0 + time * 0.05), noise(vAt * 3.0 + 5.0 - time * 0.04), noise(vAt * 3.0 + 9.0 + time * 0.03)) - 0.5;
        float cells = layers(vAt * 9.0 + flow * 2.2 + vec3(0.0, time * 0.06, 0.0)), fine = noise(vAt * 38.0 + flow * 5.0 - time * 0.15);
        vec3 photo = texture2D(map, vUv + flow.xy * 0.012).rgb;
        float facing = clamp(dot(normalize(vN), normalize(vEye)), 0.0, 1.0);
        vec3 c = photo * (0.6 + 1.0 * cells) * (0.86 + 0.28 * fine) + vec3(0.5, 0.26, 0.05) * smoothstep(0.6, 0.8, cells);
        c *= mix(vec3(0.72, 0.36, 0.14), vec3(1.0, 0.94, 0.8), pow(facing, 0.55));
        gl_FragColor = vec4(c * 1.12, 1.0); ${OUTPUT}
      }`,
  });
}

// The glow around the Sun: a sheet that always faces the camera. `reach` is its half-width in Sun radii.
export function coronaMaterial(THREE, { time, reach }) {
  return new THREE.ShaderMaterial({
    uniforms: { time, reach: { value: reach } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `uniform float reach; varying vec2 vP;
      void main() { vP = position.xy * reach; float s = length(modelMatrix[0].xyz); vec4 e = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0); e.xy += vP * s; gl_Position = projectionMatrix * e; }`,
    fragmentShader: `uniform float time, reach; varying vec2 vP; ${NOISE}
      void main() {
        float r = length(vP); vec2 d = vP / max(r, 0.001);
        float rays = 0.6 + 0.8 * layers(vec3(d * 2.6, time * 0.05 - r * 0.25));
        float glow = (0.5 * exp(-(r - 1.0) * 5.0) + 0.09 * exp(-(r - 1.0) * 1.9) * rays) * smoothstep(reach, reach * 0.45, r) * smoothstep(0.9, 1.0, r);
        gl_FragColor = vec4(mix(vec3(1.0, 0.4, 0.12), vec3(1.0, 0.72, 0.34), exp(-(r - 1.0) * 1.6)) * glow, 1.0); ${OUTPUT}
      }`,
  });
}

// A planet's surface: the photo lit by the Sun, plus what the planet has of: relief, haze at the edge of the disc, clouds and city lights
// (with sunlight glinting off the sea), and the shadow of a ring. `cloudTurn`: how far the clouds have turned past the ground (0..1 = once round).
export function surfaceMaterial(THREE, { map, relief = null, air = null, clouds = null, night = null, ring = null, cloudTurn, sunAt }) {
  const m = new THREE.MeshStandardMaterial({ map, normalMap: relief, roughness: 1, metalness: 0 });
  m.defines = { ...m.defines, ...(air && { AIR: '' }), ...(clouds && { CLOUDS: '' }), ...(ring && { RINGED: '' }) };
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { sunAt: { value: sunAt }, airColour: { value: new THREE.Color(air?.colour ?? 0) }, airAmount: { value: air?.amount ?? 0 },
      cloudMap: { value: clouds }, nightMap: { value: night }, cloudTurn: cloudTurn ?? { value: 0 }, ringMap: { value: ring } });
    shader.vertexShader = `uniform vec3 sunAt; varying vec3 vAt, vSun;\n${shader.vertexShader}`
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvAt = position; vSun = (inverse(modelMatrix) * vec4(sunAt, 1.0)).xyz;');
    shader.fragmentShader = `uniform vec3 airColour; uniform float airAmount, cloudTurn; uniform sampler2D cloudMap, nightMap, ringMap; varying vec3 vAt, vSun;\n${shader.fragmentShader}`
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        #ifdef CLOUDS
          roughnessFactor = mix(1.0, 0.42, smoothstep(0.03, 0.09, diffuseColor.b - diffuseColor.r));     // the sea is the blue part
        #endif`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        {
          vec3 toSun = normalize(pointLights[0].position - geometryPosition);
          float up = dot(nonPerturbedNormal, toSun);                         // 1 at noon, 0 at sunrise, below 0 at night
          #ifdef CLOUDS
            float cover = texture2D(cloudMap, vMapUv + vec2(cloudTurn, 0.0)).g;
            reflectedLight.directDiffuse *= 1.0 - 0.45 * cover;
            reflectedLight.directSpecular *= 1.0 - cover;
            totalEmissiveRadiance += texture2D(nightMap, vMapUv).rgb * 1.5 * smoothstep(0.1, -0.15, up) * (1.0 - 0.7 * cover);
          #endif
          #ifdef RINGED
            vec3 ray = normalize(vSun - vAt); float along = -vAt.y / ray.y;
            if (along > 0.0) {
              float ringAt = (length((vAt + ray * along).xz) - ${RING.inner.toFixed(3)}) / ${(RING.outer - RING.inner).toFixed(3)};
              if (ringAt > 0.0 && ringAt < 1.0) reflectedLight.directDiffuse *= 1.0 - 0.8 * texture2D(ringMap, vec2(ringAt, 0.5)).a;
            }
          #endif
          #ifdef AIR
            float rim = 1.0 - max(dot(nonPerturbedNormal, geometryViewDir), 0.0);
            totalEmissiveRadiance += airColour * airAmount * pow(rim, 3.0) * smoothstep(-0.2, 0.5, up);
          #endif
        }`);
  };
  return m;
}

// The air seen past the edge of a planet: a slightly bigger shell, drawn from the inside, brightest close to the ground and only on the day side.
export function airMaterial(THREE, { colour, amount, height, sunAt }) {
  return new THREE.ShaderMaterial({
    uniforms: { sunAt: { value: sunAt }, colour: { value: new THREE.Color(colour) }, amount: { value: amount }, ground: { value: 1 / (1 + height) } },
    side: THREE.BackSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `uniform vec3 sunAt; varying vec3 vAt, vSun, vEye;
      void main() { mat4 back = inverse(modelMatrix); vAt = position; vSun = (back * vec4(sunAt, 1.0)).xyz; vEye = (back * vec4(cameraPosition, 1.0)).xyz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `uniform vec3 colour; uniform float amount, ground; varying vec3 vAt, vSun, vEye;
      void main() {
        vec3 ray = normalize(vAt - vEye), low = vEye - ray * dot(vEye, ray);              // the lowest point of this line of sight
        float depth = clamp((1.0 - length(low)) / (1.0 - ground), 0.0, 1.0);
        float day = smoothstep(-0.25, 0.45, dot(normalize(low), normalize(vSun)));
        gl_FragColor = vec4(colour * amount * pow(depth, 2.6) * day, 1.0); ${OUTPUT}
      }`,
  });
}

// Saturn's rings, with the planet's shadow across them. The mesh lies in its own xy plane; `radius` is the planet's, in the same units.
export function ringMaterial(THREE, { map, radius, sunAt }) {
  return new THREE.ShaderMaterial({
    uniforms: { map: { value: map }, radius: { value: radius }, sunAt: { value: sunAt } },
    side: THREE.DoubleSide, transparent: true, depthWrite: false,
    vertexShader: `uniform vec3 sunAt; varying vec2 vUv; varying vec3 vAt, vSun;
      void main() { vUv = uv; vAt = position; vSun = (inverse(modelMatrix) * vec4(sunAt, 1.0)).xyz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `uniform sampler2D map; uniform float radius; varying vec2 vUv; varying vec3 vAt, vSun;
      void main() {
        vec3 ray = normalize(vSun - vAt); float along = dot(-vAt, ray);
        float miss = length(vAt + ray * along) / radius;                                 // how close the line to the Sun passes the planet's centre
        float lit = along > 0.0 ? smoothstep(0.97, 1.03, miss) : 1.0;
        vec4 c = texture2D(map, vUv);
        gl_FragColor = vec4(c.rgb * (0.04 + 1.05 * lit), c.a); ${OUTPUT}
      }`,
  });
}
