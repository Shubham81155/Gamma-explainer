# CPU topic, second pass: full component set, real motherboard, labels, realism

Approved by the user: "this is very less visually interactive, improve it and make it realistic, there is no labelling", "I want all the components of CPU",
"how does the board look like, also need to be integrated", then "go" after the design below was shown.

## Intent
Make the CPU topic read as a real, explorable computer part: every component of a CPU and of the board it sits on, clearly labelled, with hover and
click feedback, an Explode view and a realistic (but generated in code) look. For someone learning how a computer works.

## Design (as approved)
- **Parts (~60+).** Inside each of the four cores: instruction fetch, branch predictor, decoder, micro-op cache, reorder buffer, register renaming,
  scheduler, integer ALUs, FPU, vector unit, address generation, load/store unit, register file, control unit, program counter, L1 instruction and
  data caches, L2, TLB/MMU. Shared on the die: L3, ring interconnect, memory controller and PHY, PCIe controller, system agent, power management unit,
  thermal sensors, integrated graphics, PLL/clock generator. Package: lid, thermal paste, substrate, pads/pins, decoupling capacitors, socket and
  retention lever, optional heatsink and fan.
- **Layers:** Package, Cores, Core internals, Cache, Memory and buses, I/O, Power and clock, Cooling.
- **Motherboard (integrated, not a slab):** CPU socket with lever; VRM block (MOSFETs, chokes, capacitors) with heatsink; 8-pin CPU power; four RAM slots
  with clips, two filled; PCIe x16 and x1; M.2 slot; SATA ports; chipset with heatsink; BIOS chip; coin battery; 24-pin power; rear I/O (USB, Ethernet,
  audio); fan and front-panel headers. Copper traces fan out from the socket to RAM, PCIe and chipset and are real parts: tapping "Memory bus" or "PCIe"
  lights the route, and the animation pulses travel those same traces.
- **Labels:** every visible part has a label; zoomed out only the main ones, zoomed in the die parts too, with a thin leader line; hidden when the
  layer is off or the lid covers the part; never overlapping.
- **Interaction:** hover highlight and name, click glow outline, an **Explode** slider (lid, die, substrate lift apart), pulses with trails and a short
  caption naming the stage. Animations still run only when asked.
- **Realism, all generated:** PBR materials; canvas-drawn textures (copper traces and solder pads on the board, circuit layers on the die, brushed metal
  and bevelled lid, gold contacts); capacitors, small chips, soft shadows, a generated environment map for metal reflections.

## Goals / non-goals / anti-goals
- Goals: accurate beginner-level lessons for every part; labels that stay readable; smooth on phones (under 150,000 triangles with every layer on).
- Non-goals: a specific real chip or board model, brand names or logos, transistor-level detail, downloaded models or textures.
- Anti-goals: wrong facts; label clutter; breaking the Solar System topic or the voice features already built.

## Approaches
One sensible way: extend the existing generated-shapes topic (`src/topics/cpu/`) with more shape generators, a label layer in the shell, and canvas
textures. Rejected: downloaded 3D models (licence, credits, size); a separate app.

## Delivery
Step one: all parts and layers, the integrated board, labels, hover/click, Explode. Step two: realistic materials and textures, shadows, the Cooler.

## Left to the builder
Exact coordinates and sizes; texture drawing; wording of the lessons; label placement algorithm details.
