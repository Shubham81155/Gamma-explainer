// Re-encodes textures-original/* into public/textures/*.webp with per-texture size caps,
// then checks the total against a budget. Run: npm run optimize
import sharp from 'sharp';
import { readdirSync, mkdirSync, statSync, rmSync } from 'node:fs';
import path from 'node:path';

const SRC = 'textures-original', OUT = 'public/textures';
const BUDGET_KB = 1800; // total texture budget
// max width in px (height = width/2 for equirectangular maps)
const MAX = { '2k_earth_daymap': 2048, '2k_jupiter': 2048, '2k_sun': 1024, '2k_saturn': 1024, '2k_moon': 1024 };
const DEFAULT_MAX = 1024;
const QUALITY = 78;

rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });
let total = 0;
for (const f of readdirSync(SRC)) {
  if (f.startsWith('2k_stars')) continue; // the sky now comes from public/space (scripts/blender/build_space.py)
  const { name, ext } = path.parse(f);
  if (ext === '.png') { // ring strip: keep as PNG, already tiny
    await sharp(path.join(SRC, f)).png({ compressionLevel: 9 }).toFile(path.join(OUT, f));
    const kb = statSync(path.join(OUT, f)).size / 1024; total += kb;
    console.log(`${f.padEnd(28)} png  ${kb.toFixed(0)} KB`); continue;
  }
  const w = MAX[name] ?? DEFAULT_MAX;
  const out = path.join(OUT, `${name}.webp`);
  await sharp(path.join(SRC, f)).resize({ width: w, withoutEnlargement: true }).webp({ quality: QUALITY, effort: 5 }).toFile(out);
  const before = statSync(path.join(SRC, f)).size / 1024, after = statSync(out).size / 1024; total += after;
  console.log(`${name.padEnd(28)} ${w}px  ${before.toFixed(0)} KB -> ${after.toFixed(0)} KB`);
}
console.log(`TOTAL ${total.toFixed(0)} KB (budget ${BUDGET_KB} KB) ${total <= BUDGET_KB ? 'OK' : 'OVER BUDGET'}`);
process.exit(total <= BUDGET_KB ? 0 : 1);
