// The real sky: the 9,096 stars of the Bright Star Catalogue (public/space/stars.bin, see scripts/blender/build_space.py), drawn as sharp points.
// They are infinitely far away: turning the camera moves them, travelling does not.
export function decodeStars(buffer) {
  const count = Math.floor(buffer.byteLength / 8), view = new DataView(buffer);
  const direction = new Float32Array(count * 3), magnitude = new Float32Array(count), bv = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    for (let k = 0; k < 3; k++) direction[i * 3 + k] = view.getInt16(i * 8 + k * 2, true) / 32767;
    magnitude[i] = (view.getUint8(i * 8 + 6) / 255) * 9.5 - 1.5;       // smaller is brighter
    bv[i] = (view.getUint8(i * 8 + 7) / 255) * 2.4 - 0.4;              // blue-white to red
  }
  return { count, direction, magnitude, bv };
}

export function createStars(THREE, buffer, pixelRatio = 1) {
  const { count, direction, magnitude, bv } = decodeStars(buffer);
  const look = new Float32Array(count * 4), c = new THREE.Color();
  const blue = new THREE.Color(0.62, 0.75, 1), white = new THREE.Color(1, 0.97, 0.93), red = new THREE.Color(1, 0.62, 0.36);
  for (let i = 0; i < count; i++) {
    const t = bv[i];
    if (t < 0.4) c.copy(blue).lerp(white, Math.max(0, (t + 0.3) / 0.7)); else c.copy(white).lerp(red, Math.min(1, (t - 0.4) / 1.4));
    const light = Math.pow(10, -0.4 * (magnitude[i] - 3.2));           // 1 for a star that is easy to see
    const size = Math.min(4.2, 1.5 + 1.1 * Math.pow(light, 0.38));
    c.multiplyScalar(Math.min(2.2, 0.16 + 0.75 * Math.pow(light, 0.55)));
    look.set([c.r, c.g, c.b, size], i * 4);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(direction, 3));
  g.setAttribute('look', new THREE.BufferAttribute(look, 4));
  const points = new THREE.Points(g, new THREE.ShaderMaterial({
    uniforms: { ratio: { value: pixelRatio } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `
      attribute vec4 look; uniform float ratio; varying vec3 vLight;
      void main() {
        vLight = look.rgb;
        gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
        gl_Position.z = gl_Position.w * 0.99999;
        gl_PointSize = look.a * ratio;
      }`,
    fragmentShader: `
      varying vec3 vLight;
      void main() {
        float d = length(gl_PointCoord - 0.5) * 2.0;
        gl_FragColor = vec4(vLight * smoothstep(1.0, 0.25, d), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  points.name = 'stars';
  points.frustumCulled = false;
  points.renderOrder = -1;
  return points;
}
