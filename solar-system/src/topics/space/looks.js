// How each body looks, apart from its photo (which is in data/solar-system.json with the facts).
// relief: normal map made from measured heights. air: colour, strength at the edge of the disc, and height as a share of the radius
// (all drawn far thicker than in reality, or they could not be seen).
export const LOOKS = {
  mercury: { relief: '/space/mercury-relief.webp' },
  venus: { air: { colour: 0xffd9a0, amount: 0.55, height: 0.05 } },
  earth: { air: { colour: 0x6fb0ff, amount: 0.9, height: 0.07 }, clouds: '/space/earth-clouds.webp', night: '/space/earth-night.webp' },
  mars: { relief: '/space/mars-relief.webp', air: { colour: 0xe8a27a, amount: 0.22, height: 0.03 } },
  jupiter: { air: { colour: 0xf2d3ae, amount: 0.2, height: 0.02 } },
  saturn: { air: { colour: 0xf5dfae, amount: 0.22, height: 0.02 } },
  uranus: { air: { colour: 0xb5f0f5, amount: 0.35, height: 0.03 } },
  neptune: { air: { colour: 0x7aa2ff, amount: 0.45, height: 0.03 } },
  moon: { relief: '/space/moon-relief.webp' },
};
export const SKY = '/space/milky-way.webp';
export const RING = { inner: 1.25, outer: 2.3 };       // in planet radii
export const EARTH_TILT = 23.4393 * Math.PI / 180;     // between the sky map (Earth's equator) and the plane of Earth's orbit
