// The die: four cores (core 0 shown in detail), the shared blocks and the cache. Die is 18 by 12 at y 0.8 to 0.95; parts sit on it up to y 1.15.
const P = (id, name, systems, gen, summary, facts, sizeMm, aliases = [], extra = {}) =>
  ({ id, name, type: 'component', systems, aliases, summary, facts, stats: {}, sizeMm, gen, under: 'lid', ...extra });
const slab = (pos, size) => ({ shape: 'slab', pos, size });
const box = (pos, size) => ({ shape: 'box', pos, size });
const CORE = { w: 6, d: 3.6, y: 1.0 };
const coreAt = { 0: [-5.7, -3.7], 1: [0.5, -3.7], 2: [-5.7, 0.0], 3: [0.5, 0.0] };
const ordinal = ['first', 'second', 'third', 'fourth'];

// Core 0's internals: 5 columns by 4 rows inside its footprint (x -8.5..-2.9, z -5.4..-2.0), each cell 1.12 by 0.85.
const cx = (i) => -8.5 + 0.56 + 1.12 * i;
const cz = (j) => -5.4 + 0.425 + 0.85 * j;
const cell = (i, j, span = 1) => box([span === 1 ? cx(i) : (cx(i) + cx(i + span - 1)) / 2, 1.1, cz(j)], [1.12 * span - 0.12, 0.1, 0.72]);

export const die = [
  P('die', 'Die', ['package'], slab([0, 0.875, 0], [18, 0.15, 12]),
    'The small piece of silicon that holds the actual circuits.',
    ['The die is a thin slice of silicon, often smaller than a thumbnail.', 'Billions of tiny switches called transistors are built into it.', 'Everything you see on the die in this model is simplified.'], 15, ['silicon', 'chip', 'silicon die']),
  ...[0, 1, 2, 3].map((n) => P(`core-${n}`, `Core ${n}`, ['cores'], box([coreAt[n][0], CORE.y, coreAt[n][1]], [CORE.w, 0.1, CORE.d]),
    n === 0 ? 'The first core, shown enlarged so you can see what is inside a core.' : `The ${ordinal[n]} core. It has the same parts as Core 0.`,
    n === 0
      ? ['Each core can run its own stream of instructions.', 'Inside are a front end that fetches and decodes, units that execute, and registers and caches.', 'All four cores are identical; Core 1 to 3 are drawn with the same inside layout, without separate labels.']
      : ['Cores are identical copies so the work can be shared out.', 'It has the same internal parts as Core 0, but only Core 0 is labelled part by part.'],
    4, [`${ordinal[n]} core`, ...(n === 0 ? ['core zero'] : n === 1 ? ['core one'] : n === 2 ? ['core two'] : ['core three'])], n === 0 ? {} : { decor: 'core-internals' })),
  // --- front end ---
  P('fetch-unit', 'Fetch unit', ['core-internals'], cell(0, 0),
    'Fetches the next instructions from the instruction cache.',
    ['It reads several instructions at a time, following the program counter.', 'It is the start of the core\'s pipeline.'], 1, ['instruction fetch', 'fetch']),
  P('branch-predictor', 'Branch predictor', ['core-internals'], cell(1, 0),
    'Guesses which way an if-statement will go before the answer is known.',
    ['Guessing right keeps the pipeline full; a wrong guess means throwing work away and starting again.', 'Modern predictors are right far more often than not.'], 1, ['branch prediction', 'predictor']),
  P('l1i-cache', 'L1 instruction cache', ['cache', 'core-internals'], cell(2, 0),
    'A small, very fast cache that holds the instructions about to run.',
    ['Keeping instructions apart from data lets the core read both at the same moment.', 'It is tiny: tens of kilobytes.'], 1, ['instruction cache', 'l1 instruction cache', 'l1i']),
  P('uop-cache', 'Micro-op cache', ['core-internals'], cell(3, 0),
    'Remembers instructions that are already decoded.',
    ['Decoding takes effort; for loops that repeat, the core reuses the decoded form.', 'The decoded pieces are called micro-operations.'], 1, ['micro op cache', 'uop cache', 'decoded instruction cache']),
  P('instruction-decoder', 'Instruction decoder', ['core-internals'], cell(4, 0),
    'Turns an instruction into the signals that make it happen.',
    ['An instruction is stored as a pattern of ones and zeros.', 'The decoder works out what the pattern means: add, compare, load and so on.'], 1, ['decoder']),
  // --- scheduling ---
  P('rename', 'Register renamer', ['core-internals'], cell(0, 1),
    'Gives instructions private working registers so they do not wait on each other for no reason.',
    ['Two instructions may use the same register name for unrelated work; renaming separates them.', 'It is what lets the core run instructions out of order safely.'], 1, ['register renaming', 'renaming', 'rename unit']),
  P('scheduler', 'Scheduler', ['core-internals'], cell(1, 1),
    'Holds instructions until their inputs are ready, then sends them to a free unit.',
    ['An instruction waiting for data does not block the ones behind it.', 'This is why a core can run instructions out of order.'], 1, ['instruction scheduler', 'issue queue', 'dispatch']),
  P('reorder-buffer', 'Reorder buffer', ['core-internals'], cell(2, 1),
    'Lets instructions finish in any order but makes them final in program order.',
    ['The program must appear to run one instruction after another.', 'The buffer keeps results waiting until all earlier instructions are done.'], 1, ['rob', 'retirement']),
  P('control-unit', 'Control unit', ['core-internals'], cell(3, 1),
    'The part of a core that directs what happens next.',
    ['The control unit reads each instruction and tells the other parts what to do.', 'It acts like a conductor, timing the other parts of the core.'], 1, ['cu', 'controller']),
  P('program-counter', 'Program counter', ['core-internals'], cell(4, 1),
    'A register that remembers which instruction comes next.',
    ['After each instruction the program counter moves on to the next one.', 'A jump or a loop works by changing the program counter.'], 1, ['pc', 'instruction pointer']),
  // --- execution ---
  P('alu', 'ALU', ['core-internals'], cell(0, 2),
    'The arithmetic logic unit: it does the sums and comparisons.',
    ['ALU stands for arithmetic logic unit.', 'It adds, subtracts and compares whole numbers, and does logic such as AND and OR.', 'A core has several, so it can do more than one sum at a time.'], 1, ['arithmetic logic unit', 'arithmetic unit', 'integer unit']),
  P('fpu', 'Floating-point unit', ['core-internals'], cell(1, 2),
    'Does arithmetic on numbers with a decimal point.',
    ['Numbers such as 3.14 are stored in a special format called floating point.', 'Science, games and graphics lean on it heavily.'], 1, ['fpu', 'floating point unit', 'floating point']),
  P('vector-unit', 'Vector unit', ['core-internals'], cell(2, 2),
    'Does the same operation on many numbers at once.',
    ['One instruction can add eight or more pairs of numbers together.', 'It speeds up video, audio, images and AI.'], 1, ['simd', 'vector unit', 'vector', 'avx']),
  P('agu', 'Address unit', ['core-internals'], cell(3, 2),
    'Works out the memory address a load or store needs.',
    ['An address is usually a base plus an offset; this unit adds them.', 'AGU stands for address generation unit.'], 1, ['agu', 'address generation unit', 'address unit']),
  P('load-store', 'Load/store unit', ['core-internals'], cell(4, 2),
    'Moves data between the core and the caches.',
    ['A load reads data into a register; a store writes a result back out.', 'It keeps track of many memory accesses in flight.'], 1, ['load store unit', 'load unit', 'store unit', 'lsu']),
  // --- storage and memory management ---
  P('registers', 'Registers', ['core-internals'], cell(0, 3),
    'Tiny, very fast storage slots right inside the core.',
    ['Registers hold the numbers the ALU is working on right now.', 'A core has only a few dozen of them, but they are the fastest storage there is.'], 1, ['register', 'register file']),
  P('tlb', 'TLB and MMU', ['core-internals'], cell(1, 3),
    'Translates the addresses a program uses into real places in RAM.',
    ['Each program sees its own private addresses; the memory management unit (MMU) maps them to real memory.', 'The TLB is a small cache of recent translations so the lookup is fast.'], 1, ['mmu', 'memory management unit', 'translation lookaside buffer', 'address translation']),
  P('l1-cache', 'L1 data cache', ['cache', 'core-internals'], cell(2, 3),
    'The smallest and fastest cache for data, inside each core.',
    ['L1 holds only tens of kilobytes, but it can be read in just a few clock ticks.', 'Each core has its own L1 cache.'], 1, ['level 1 cache', 'l1', 'first level cache', 'l1 data cache']),
  P('l2-cache', 'L2 cache', ['cache', 'core-internals'], cell(3, 3, 2),
    'A larger, slightly slower cache next to each core.',
    ['L2 is bigger than L1 but a little slower.', 'If the core cannot find data in L1, it looks in L2 next.'], 2, ['level 2 cache', 'l2', 'second level cache']),
  // --- shared blocks ---
  P('ring-interconnect', 'Ring interconnect', ['cores'], box([-2.7, 1.0, 1.95], [12.2, 0.1, 0.25]),
    'The on-chip network that links the cores, the L3 cache and the other blocks.',
    ['Data hops along it like cars on a ring road.', 'Bigger chips use a grid, called a mesh, instead of a ring.'], 12, ['ring', 'ring bus', 'interconnect', 'mesh', 'on chip network']),
  P('l3-cache', 'L3 cache', ['cache'], box([-2.7, 1.0, 3.9], [12.2, 0.1, 3.6]),
    'The largest cache, shared by all the cores.',
    ['L3 is measured in megabytes and is shared between every core.', 'It is slower than L1 and L2 but much faster than main memory.', 'Cores can pass data to each other through it.'], 10, ['level 3 cache', 'l3', 'last level cache', 'shared cache']),
  P('memory-controller', 'Memory controller', ['memory'], box([6.5, 1.0, -4.95], [4.4, 0.1, 1.3]),
    'The part of the chip that talks to main memory.',
    ['When data is not in any cache, the memory controller fetches it from RAM.', 'It also writes data back out to RAM.'], 7, ['mc', 'memory interface', 'imc']),
  P('memory-phy', 'Memory PHY', ['memory'], box([6.5, 1.0, -3.63], [4.4, 0.1, 1.1]),
    'The circuits that send signals to the RAM along the wires.',
    ['RAM signals are fast and delicate; the PHY (physical layer) handles their voltages and timing.', 'It sits right at the edge of the die, next to the memory wires.'], 5, ['phy', 'memory phy', 'physical layer', 'ddr phy']),
  P('system-agent', 'System agent', ['io'], box([6.5, 1.0, -2.21], [4.4, 0.1, 1.5]),
    'The block that links the chip to the chipset and the display, and routes traffic.',
    ['It is like a traffic office for everything that leaves the cores.', 'It is also called the uncore or I/O hub.'], 6, ['uncore', 'io hub', 'i o hub', 'system agent']),
  P('pcie-controller', 'PCIe controller', ['io'], box([6.5, 1.0, -0.69], [4.4, 0.1, 1.3]),
    'Manages the PCIe lanes that go straight to the graphics card and fast drives.',
    ['PCIe lanes connect devices that need a lot of speed.', 'Having these lanes on the CPU keeps the delay low.'], 5, ['pcie', 'pci express controller', 'pcie lanes controller']),
  P('power-management', 'Power management unit', ['power-clock'], box([6.5, 1.0, 0.68], [4.4, 0.1, 1.2]),
    'Adjusts the voltage and speed of each part to save energy.',
    ['Idle cores can be turned down or off.', 'When the chip is cool and busy, it can run faster for a while.'], 4, ['pmu', 'power management', 'power controller']),
  P('integrated-graphics', 'Integrated graphics', ['io'], box([6.5, 1.0, 2.4], [4.4, 0.1, 2.0]),
    'Graphics cores on the same die as the CPU.',
    ['They can draw the screen without a separate graphics card.', 'They share main memory with the CPU.'], 6, ['igpu', 'integrated gpu', 'onboard graphics', 'graphics cores']),
  P('thermal-sensors', 'Thermal sensors', ['power-clock'], box([6.5, 1.0, 3.87], [4.4, 0.1, 0.7]),
    'Tiny sensors that measure how hot the chip is.',
    ['If the chip gets too hot it slows itself down to protect itself.', 'There are many sensors, spread over the die.'], 1, ['temperature sensors', 'thermal sensor', 'temperature sensor']),
  P('pll', 'PLL', ['power-clock'], box([6.5, 1.0, 4.69], [4.4, 0.1, 0.7]),
    'Turns the board\'s steady clock into the chip\'s much faster clock.',
    ['PLL stands for phase-locked loop.', 'It multiplies the slow board clock into billions of ticks a second.'], 1, ['phase locked loop', 'clock multiplier', 'pll']),
];
