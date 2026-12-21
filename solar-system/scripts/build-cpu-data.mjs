// Writes src/data/cpu.json from the parts in scripts/cpu-data/. Usage:  node scripts/build-cpu-data.mjs src/data/cpu.json
import { readFileSync, writeFileSync } from 'node:fs';
import { layers } from './cpu-data/layers.mjs';
import { board, paths } from './cpu-data/board.mjs';

const die = JSON.parse(readFileSync(new URL('./cpu-data/die-legacy.json', import.meta.url), 'utf8')).map((b) => ({
  ...b,
  systems: b.systems.map((s) => (s === 'cores' && /^(control-unit|instruction-decoder|alu|registers|program-counter)$/.test(b.id) ? 'core-internals' : s)),
  ...(b.gen.pos && b.id !== 'lid' && b.gen.pos[1] >= 0.8 && b.gen.pos[1] < 1.2 ? { under: 'lid' } : {}),
}));
const notes = 'This is a schematic, simplified model of a processor and its motherboard: the parts, their sizes and their layout are made up to teach the ideas, not copied from any real chip or board.';
writeFileSync(process.argv[2], JSON.stringify({ title: 'The CPU', notes, systems: layers, paths, bodies: [...board, ...die] }, null, 2) + '\n');
