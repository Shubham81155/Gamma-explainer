# Solar System Explainer

Interactive 3D solar system (Three.js + Vite). Phase 1 of the lightweight 3D explainer plan.

## Run
    npm install
    npm run dev        # http://localhost:5173
    npm run build      # production build in dist/

Deep link to a planet: `/#saturn`

## Lesson data
All planet facts live in `src/data/solar-system.json`. Add or edit facts there, no code changes needed.
Sizes and distances are compressed for visibility (not to scale); orbital periods use real ratios.

## Hook for the future AI orb
`window.solar.select('earth')`, `.setSpeed(0..100)`, `.pause(true)`, `.reset()`.
A `planet:selected` event fires on `window` when a planet is chosen.

## Texture credits
Planet, Moon, Sun and star-field textures from Solar System Scope (solarsystemscope.com/textures),
published under CC BY 4.0 (verify on their site). Attribution required if you publish.
