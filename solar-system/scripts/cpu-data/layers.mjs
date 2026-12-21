const L = (id, name, colour, summary, facts, aliases = []) => ({ id, name, aliases, summary, facts, colour });
export const layers = [
  L('package', 'Package', '#9aa5b1', 'The chip\'s outer shell and what holds it: the metal lid, the die under it, the socket and the board.',
    ['The package protects the tiny die and carries its signals to the outside world.', 'The metal lid spreads heat towards the cooler.'], ['packaging', 'shell', 'casing', 'chip package']),
  L('cores', 'Cores', '#e5734b', 'The cores read instructions and carry them out. Each core is a small processor of its own.',
    ['Modern chips have several cores working side by side.', 'A core fetches, decodes and executes instructions.'], ['core', 'processing cores']),
  L('core-internals', 'Core internals', '#f0a35e', 'What is inside one core: the front end that fetches and decodes, the units that execute, and the registers and small caches.',
    ['A core is a pipeline: instructions flow through fetch, decode, execute and write-back.', 'Real cores overlap many instructions at once to stay busy.'], ['internals', 'inside the core', 'core insides', 'inside a core']),
  L('cache', 'Cache', '#4fb6c9', 'Small, very fast memory close to the cores that keeps recently used data handy.',
    ['Cache is much faster than main memory but far smaller.', 'It comes in levels: L1 is the smallest and fastest, L3 the largest and slowest.'], ['caches', 'cache memory']),
  L('memory', 'Memory and buses', '#6fbf73', 'How the chip talks to main memory: the memory controller, the bus and the RAM sticks.',
    ['Programs and data wait in RAM until the CPU needs them.', 'A bus is a set of wires that carries data between parts.'], ['memory', 'buses', 'bus', 'ram and buses']),
  L('io', 'I/O', '#b68cf0', 'How the chip talks to everything else: graphics cards, storage drives, USB and the network.',
    ['Fast devices such as the graphics card connect over PCIe lanes.', 'Slower devices connect through the chipset, which links to the CPU.'], ['io', 'input output', 'input and output', 'i o', 'connections']),
  L('power-clock', 'Power and clock', '#e8c547', 'What keeps the chip running: steady power and a clock that sets the pace.',
    ['Every part needs a steady, correct voltage.', 'The clock ticks billions of times a second so all the parts stay in step.'], ['power', 'power and clock', 'power clock']),
  L('cooling', 'Cooling', '#6cc3f5', 'The heatsink and fan that carry heat away from the chip.',
    ['A busy chip makes a lot of heat and slows itself down if it gets too hot.', 'A heatsink spreads the heat into metal fins; a fan blows it away.'], ['cooler', 'cooling system', 'heat']),
];
