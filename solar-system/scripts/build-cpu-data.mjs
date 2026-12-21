// Writes src/data/cpu.json from the parts in scripts/cpu-data/. Usage:  node scripts/build-cpu-data.mjs src/data/cpu.json
import { writeFileSync } from 'node:fs';
import { layers } from './cpu-data/layers.mjs';
import { board, paths } from './cpu-data/board.mjs';
import { die } from './cpu-data/die.mjs';

const notes = 'This is a schematic, simplified model of a processor and its motherboard: the parts, their sizes and their layout are made up to teach the ideas, not copied from any real chip or board.';
writeFileSync(process.argv[2], JSON.stringify({ title: 'The CPU', notes, systems: layers, paths, bodies: [...board, ...die] }, null, 2) + '\n');
