// Writes src/data/cpu.json from the parts in scripts/cpu-data/. Usage:  node scripts/build-cpu-data.mjs src/data/cpu.json
import { writeFileSync } from 'node:fs';
import { layers } from './cpu-data/layers.mjs';
import { board, paths } from './cpu-data/board.mjs';
import { die } from './cpu-data/die.mjs';

// Small or fiddly parts only get a label when the camera is near them (the shell would otherwise drown in 70 labels).
const NEAR = new Set(['decoupling-caps', 'thermal-paste', 'pins', 'vrm-mosfets', 'vrm-chokes', 'vrm-caps', 'clock-tree', 'power-delivery', 'ram-slot-2', 'ram-slot-3', 'ram-slot-4',
  'fan-header', 'front-panel-header', 'bios-chip', 'battery', 'ring-interconnect']);
const bodies = [...board, ...die].map((b) => (b.sizeMm <= 8 || NEAR.has(b.id) ? { ...b, label: 'near' } : b));
const notes = 'This is a schematic, simplified model of a processor and its motherboard: the parts, their sizes and their layout are made up to teach the ideas, not copied from any real chip or board.';
writeFileSync(process.argv[2], JSON.stringify({ title: 'The CPU', notes, systems: layers, paths, bodies }, null, 2) + '\n');
