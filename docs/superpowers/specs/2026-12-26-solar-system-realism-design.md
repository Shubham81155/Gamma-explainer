# Solar System realism: design

**Why:** the CPU topic became realistic; the Solar System should match it. It already opened quickly, so this is about how it looks.

**Goals:** a living, glowing Sun; clouds, city lights, sea glint and air on Earth; measured relief on Mercury, Mars and the Moon; haze on Venus, Mars and
the giants; Saturn and its rings shading each other; an asteroid belt; sharp real stars. No freeze on opening; slower devices step down.

**Non-goals:** changing sizes, orbits, facts or voice answers. The belt is scenery: not clickable, not in the lessons. AR shows only the planets.

**Approaches considered:** generate every map in Blender (no download, but invented cities and craters: wrong for teaching); or build them from public
NASA data (chosen, about 1.1 MB). Blender turns heights into relief and sculpts the asteroids; the rest is Three.js shaders.

**Decisions:** clouds are one real day (22 September 2024). Air is drawn far thicker than it is, and relief is exaggerated, so that both can be seen.
OpenStreetMap's water map was not used because of its licence; the sea is found by colour in the day photo.
