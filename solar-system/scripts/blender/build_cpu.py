"""Builds the CPU topic's model: every part named in src/data/cpu.json, in place, as one compressed GLB.
Run from solar-system:  npm run model        (or: blender -b -P scripts/blender/build_cpu.py -- [out.glb] [--preview shot.png])
One node per part id. Repeated parts share a mesh. Nothing is downloaded: shapes come from mesh.py and textures from paint.py."""
import json
import math
import sys
from pathlib import Path

import bpy
import numpy as np

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from mesh import Part, curve  # noqa: E402
import paint  # noqa: E402

ROOT = HERE.parent.parent
DATA = json.loads((ROOT / "src/data/cpu.json").read_text(encoding="utf-8"))
GEN = {b["id"]: b["gen"] for b in DATA["bodies"]}
LAYER = {b["id"]: b["systems"][0] for b in DATA["bodies"]}
PATHS = {p["id"]: p["points"] for p in DATA["paths"]}
args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
PREVIEW = args[args.index("--preview") + 1] if "--preview" in args else None
OUT = Path(next((a for a in args if a.endswith(".glb")), ROOT / "public/models/cpu.glb"))

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene

# ---------------------------------------------------------------- materials
srgb = lambda h: tuple(((v / 255 + 0.055) / 1.055) ** 2.4 if v > 10 else v / 255 / 12.92 for v in ((h >> 16) & 255, (h >> 8) & 255, h & 255)) + (1,)
PLAIN = {  # name: colour, metalness, roughness
    "copper": (0xC77B4A, 1, 0.28), "gold": (0xE0B25A, 1, 0.25), "nickel": (0xC9CCD1, 1, 0.24), "steel": (0xB4B8BE, 1, 0.34), "tin": (0xC4C7CB, 1, 0.4),
    "aluminium": (0xB9BEC6, 1, 0.38), "anodised": (0x3B4350, 0.9, 0.42), "black-plastic": (0x17191D, 0, 0.5), "grey-plastic": (0x3C4149, 0, 0.55),
    "white-plastic": (0xDAD8D0, 0, 0.45), "chip": (0x1B1D21, 0, 0.42), "ferrite": (0x3E4147, 0.25, 0.6), "ceramic": (0xB79A78, 0, 0.45),
    "resistor": (0x16181C, 0, 0.35), "fr4": (0x4E6B3C, 0, 0.7), "ram-pcb": (0x14593F, 0, 0.42), "paste": (0xA9ADB3, 0.2, 0.7), "label": (0xC9C9C2, 0, 0.7),
    "jack-green": (0x4FA65B, 0, 0.45), "jack-blue": (0x4A86C8, 0, 0.45), "jack-pink": (0xCF7F98, 0, 0.45), "usb-blue": (0x2B66B8, 0, 0.45),
    "fan-blade": (0x22252B, 0, 0.42), "dark": (0x060708, 0, 0.95), "trace": (0xD08A54, 1, 0.3),
}
materials = {}


def shader(name):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    m.use_backface_culling = True
    materials[name] = m
    return m, m.node_tree, next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")


for name, (colour, metal, rough) in PLAIN.items():
    _, _, b = shader(name)
    b.inputs["Base Color"].default_value = srgb(colour)
    b.inputs["Metallic"].default_value = metal
    b.inputs["Roughness"].default_value = rough


def painted(name, canvas, bump, detail=1):
    """A material from a canvas: colour, normal and roughness/metalness maps. `detail` > 1 stores the last two smaller."""
    _, t, b = shader(name)
    colour, normal, orm = canvas.maps(bump)

    def image(kind, a, data):
        H, W = a.shape[:2]
        img = bpy.data.images.new(f"{name}-{kind}", W, H, alpha=False, is_data=data)
        img.pixels.foreach_set(np.dstack([a, np.ones((H, W), np.float32)]).astype(np.float32).ravel())
        if data and detail > 1:
            img.scale(W // detail, H // detail)
        img.pack()
        n = t.nodes.new("ShaderNodeTexImage")
        n.image = img
        return n

    t.links.new(image("colour", colour, False).outputs["Color"], b.inputs["Base Color"])
    sep = t.nodes.new("ShaderNodeSeparateColor")
    t.links.new(image("orm", orm, True).outputs["Color"], sep.inputs["Color"])
    t.links.new(sep.outputs["Green"], b.inputs["Roughness"])
    t.links.new(sep.outputs["Blue"], b.inputs["Metallic"])
    nm = t.nodes.new("ShaderNodeNormalMap")
    t.links.new(image("normal", normal, True).outputs["Color"], nm.inputs["Color"])
    t.links.new(nm.outputs["Normal"], b.inputs["Normal"])


# ---------------------------------------------------------------- objects
nodes = {}


def emit(part, name=None, at=(0, 0, 0), parent=None):
    """Turns a Part into an object. Board space (x, y up, z front) becomes Blender's (x, -z, y); the exporter turns it back."""
    me = bpy.data.meshes.new(part.name)
    v, n = np.array(part.v), np.array(part.n)
    faces = []
    for f in part.f:                                  # face every polygon the way its normals point
        p = v[list(f)]
        g = sum((np.cross(p[i] - p[0], p[i + 1] - p[0]) for i in range(1, len(f) - 1)), np.zeros(3))
        faces.append(f if np.dot(g, n[list(f)].sum(axis=0)) >= 0 else f[::-1])
    me.from_pydata([(x, -z, y) for x, y, z in v], [], faces)
    for m in part.mats:
        me.materials.append(materials[m])
    me.polygons.foreach_set("material_index", part.m)
    me.polygons.foreach_set("use_smooth", [True] * len(faces))
    uv = me.uv_layers.new(name="UVMap")
    li = np.empty(len(me.loops), np.int32)
    me.loops.foreach_get("vertex_index", li)
    uv.data.foreach_set("uv", np.array(part.uv, np.float32)[li].ravel())
    me.normals_split_custom_set_from_vertices([(x, -z, y) for x, y, z in n])
    return place(me, name or part.name, at, parent)


def place(mesh, name, at=(0, 0, 0), parent=None):
    o = bpy.data.objects.new(name, mesh)
    o.location = (at[0], -at[2], at[1])
    scene.collection.objects.link(o)
    o.parent = parent
    nodes[name] = o
    return o


flat = lambda w, d: (lambda x, y, z: (x / w + 0.5, 0.5 - z / d))
span = lambda a, b, n: [a + (b - a) * i / (n - 1) for i in range(n)]

# ---------------------------------------------------------------- board, socket and package
foot = {}
for pid, g in GEN.items():
    if pid in ("motherboard", "socket", "substrate", "pins", "die", "lid", "thermal-paste", "decoupling-caps", "retention-lever", "heatsink", "fan", "vrm-heatsink", "chipset-heatsink") \
            or g["shape"] == "trace" or LAYER[pid] in ("cores", "core-internals", "cache"):
        continue
    if pid.startswith("ram") and "slot" not in pid or abs(g["pos"][0]) < 9 and abs(g["pos"][2]) < 6:
        continue
    if g["shape"] == "composite":
        for it in g["items"]:
            if it["shape"] == "box":
                x, _, z = np.add(g["pos"], it["pos"])
                foot[f"{pid}{len(foot)}"] = (x, z, it["size"][0], it["size"][2])
            elif it.get("axis") is None and it["shape"] == "cyl":
                x, _, z = np.add(g["pos"], it["pos"])
                foot[f"{pid}{len(foot)}"] = (x, z, it["radius"] * 2, it["radius"] * 2)
    else:
        foot[pid] = (g["pos"][0], g["pos"][2], g["size"][0], g["size"][2])
foot["socket"] = (0, 0, 26, 26)
board, smd = paint.paint_board(foot)
painted("board", board, 0.9, 2)
p = Part("motherboard")
p.box((0, -0.4, 0), (60, 0.8, 40), "board", 0.06, flat(60, 40), skip=("-y", "-x", "+x", "-z", "+z"))
p.box((0, -0.41, 0), (59.99, 0.78, 39.99), "fr4", 0.05, skip=("+y",))
for x, z, kind, turn, L, w in smd:
    size = lambda l, h, d: (d, h, l) if turn else (l, h, d)
    if kind == "ic":
        p.box((x, 0.17, z), size(L * 0.8, 0.26, w * 0.8), "chip", 0.03, skip=("-y",))
        for s in (-1, 1):
            for k in (-0.25, 0, 0.25):
                q = (x + k, 0.07, z + s * L * 0.45) if turn else (x + s * L * 0.45, 0.07, z + k)
                p.box(q, size(0.16, 0.05, 0.09), "tin", 0, skip=("-y",))
    else:
        p.box((x, 0.13, z), size(L * 0.6, 0.2, w * 0.9), "ceramic" if kind == "c" else "resistor", 0.02, skip=("-y",))
        for s in (-1, 1):
            q = (x, 0.13, z + s * L * 0.4) if turn else (x + s * L * 0.4, 0.13, z)
            p.box(q, size(L * 0.2, 0.22, w * 0.95), "tin", 0.02, skip=("-y",))
emit(p)

p = Part("socket")
p.box((0, 0.1, 0), (25.6, 0.2, 25.6), "black-plastic", 0.04, skip=("-y",))
for s in (-1, 1):
    p.box((0, 0.42, s * 12), (25.6, 0.6, 1.6), "black-plastic", 0.08)
    p.box((s * 12, 0.42, 0), (1.6, 0.6, 22.4), "black-plastic", 0.08)
    p.box((0, 0.8, s * 12.1), (25.9, 0.16, 1.5), "steel", 0.05)
    p.box((s * 12.1, 0.8, 0), (1.5, 0.16, 22.7), "steel", 0.05)
    for t in (-1, 1):
        p.lathe((s * 12.1, 0.86, t * 12.1), [(0.52, 0), (0.52, 0.12), (0.44, 0.2), (0.24, 0.2), (0.2, 0.1)], "nickel", 14)
p.box((0, 0.9, -12.6), (9, 0.26, 0.7), "steel", 0.1)
emit(p)

g = GEN["retention-lever"]
x, y, z = g["pos"]
p = Part("retention-lever")
p.sweep([(x - 0.35, y, z - 9.9), (x - 0.15, y, z - 10), (x, y, z - 9.5), (x, y, z), (x, y, z + 9.4), (x + 0.12, y + 0.05, z + 10.2), (x + 0.15, y + 0.12, z + 11)], 0.2, "nickel", 10)
p.sweep([(x + 0.15, y + 0.12, z + 10.2), (x + 0.15, y + 0.15, z + 12)], 0.34, "black-plastic", 12)
p.box((x, y - 0.35, z - 6), (0.7, 0.5, 0.8), "steel", 0.06)
emit(p)

painted("substrate", paint.paint_substrate(), 0.8, 2)
p = Part("substrate")
p.box((0, 0.65, 0), (22, 0.3, 22), "substrate", 0.05, flat(22, 22))
emit(p)

p = Part("pins")
g = GEN["pins"]
for i, x in enumerate(span(-9.7, 9.7, 32)):
    for j, z in enumerate(span(-9.7, 9.7, 32)):
        if 11 <= i <= 20 and 11 <= j <= 20:            # the middle of a real socket is empty
            continue
        a, b, h0, h1 = 0.19, 0.12, 0.2, 0.42
        v = [(x + sx * r, h, z + sz * r) for r, h in ((a, h0), (b, h1)) for sx, sz in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
        c = np.array([(sx * k, u, sz * k) for k, u in ((0.8, 0.6), (0.3, 0.95)) for sx, sz in ((-1, -1), (1, -1), (1, 1), (-1, 1))])
        p.add(v, c / np.linalg.norm(c, axis=1, keepdims=True), [(4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)], "gold")
emit(p)

painted("lid", paint.paint_lid(), 0.5, 1)
p = Part("lid")                                         # one material, because the app fades it
uv = flat(20, 20)
p.box((0, 1.42, 0), (17.6, 0.36, 17.6), "lid", 0.12, uv, skip=("-y",))
p.box((0, 1.2, 0), (18.7, 0.2, 18.7), "lid", 0.06, uv)
for s in (-1, 1):
    p.box((0, 0.97, s * 9.15), (18.7, 0.34, 0.4), "lid", 0.04, uv, skip=("+y",))
    p.box((s * 9.15, 0.97, 0), (0.4, 0.34, 17.9), "lid", 0.04, uv, skip=("+y",))
emit(p)

p = Part("thermal-paste")
grid = []
for i in range(13):
    row = []
    for j in range(19):
        a, b = j / 18 * 2 - 1, i / 12 * 2 - 1
        e = 0.94 + 0.035 * math.sin(5 * a + 3 * b) + 0.02 * math.sin(11 * b - 4 * a)
        row.append((9 * a * e, 1.175 + 0.012 * math.sin(7 * a) * math.cos(6 * b), 6 * b * e))
    grid.append(row)
p.sheet(grid, "paste", 0.03)
emit(p)

p = Part("decoupling-caps")
g = GEN["decoupling-caps"]
for it in g["items"]:
    x, _, z = np.add(g["pos"], it["pos"])
    s = 1 if z > 0 else -1
    z = s * 10.0
    p.box((x, 0.98, z), (0.62, 0.34, 0.5), "ceramic", 0.04, skip=("-y",))
    for e in (-1, 1):
        p.box((x + e * 0.38, 0.98, z), (0.18, 0.37, 0.54), "tin", 0.04, skip=("-y",))
emit(p)

# ---------------------------------------------------------------- the die
blocks = [(b["id"], b["systems"][0], b["gen"]["pos"][0], b["gen"]["pos"][2], b["gen"]["size"][0], b["gen"]["size"][2])
          for b in DATA["bodies"] if b["gen"]["shape"] == "box" and 0.99 < b["gen"]["pos"][1] < 1.11 and b["gen"]["size"][1] <= 0.11]
layer_of = {"l1i-cache": "cache", "l1-cache": "cache", "l2-cache": "cache"}
blocks = [(i, layer_of.get(i, l), x, z, w, d) for i, l, x, z, w, d in blocks]
core0 = next(b for b in blocks if b[0] == "core-0")
inside = [b for b in blocks if b[1] == "core-internals" or b[0] in layer_of]
drawn = [b for b in blocks if b not in inside] + inside
for c in ("core-1", "core-2", "core-3"):
    o = next(b for b in blocks if b[0] == c)
    drawn += [(i, l, x + o[2] - core0[2], z + o[3] - core0[3], w, d) for i, l, x, z, w, d in inside]
painted("die", paint.paint_die(drawn), 0.6, 2)
uv = flat(18, 12)
p = Part("die")
p.box((0, 0.875, 0), (18, 0.15, 12), "die", 0.02, uv, skip=("-y",))
emit(p)
for i, _, x, z, w, d in blocks:
    y, h = GEN[i]["pos"][1], GEN[i]["size"][1]
    p = Part(i)
    p.box((x, y, z), (w, h, d), "die", 0.02, uv, skip=("-y",))
    emit(p)
for c in ("core-1", "core-2", "core-3"):
    o = next(b for b in blocks if b[0] == c)
    p = Part(f"decor-{c}")
    for i, _, x, z, w, d in inside:
        p.box((x + o[2] - core0[2], GEN[i]["pos"][1], z + o[3] - core0[3]), (w, GEN[i]["size"][1], d), "die", 0.02, uv, skip=("-y",))
    emit(p)

# ---------------------------------------------------------------- copper routes: bundles of thin tracks along the lesson's paths
for pid, g in GEN.items():
    if g["shape"] != "trace":
        continue
    pts = curve(PATHS[g["path"]], 12)
    n = 1 if g["width"] < 0.3 else 3 if pid == "power-delivery" else 6
    p = Part(pid)
    pitch = g["width"] / n
    for k in range(n):
        o = (k - (n - 1) / 2) * pitch
        w = pitch * (0.62 if n > 1 else 0.9) / 2
        rows = []
        for i, q in enumerate(pts):
            t = pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]
            side = np.cross(t, (0, 1, 0))
            side /= np.linalg.norm(side)
            rows.append([q + side * (o - w) + (0, 0.03, 0), q + side * (o + w) + (0, 0.03, 0)])
        p.sheet(rows, "trace", 0.05)
    emit(p)

# ---------------------------------------------------------------- power
p = Part("vrm-mosfets")
g = GEN["vrm-mosfets"]
for it in g["items"]:
    x, y, z = np.add(g["pos"], it["pos"])
    p.box((x, 0.36, z), (1.4, 0.56, 1.3), "chip", 0.05, skip=("-y",))
    p.box((x, 0.1, z - 0.7), (1.2, 0.12, 0.3), "tin", 0.02, skip=("-y",))
    for k in (-0.45, -0.15, 0.15, 0.45):
        p.box((x + k, 0.1, z + 0.72), (0.14, 0.12, 0.3), "tin", 0.02, skip=("-y",))
emit(p)

p = Part("vrm-chokes")
g = GEN["vrm-chokes"]
for it in g["items"]:
    x, y, z = np.add(g["pos"], it["pos"])
    p.box((x, 0.54, z), (1.8, 0.96, 1.7), "ferrite", 0.12, skip=("-y",))
    for s in (-1, 1):
        p.box((x, 0.3, z + s * 0.87), (0.8, 0.6, 0.08), "copper", 0.02)
        p.box((x, 0.05, z + s * 0.95), (0.9, 0.08, 0.35), "tin", 0.02, skip=("-y",))
emit(p)

p = Part("vrm-caps")
g = GEN["vrm-caps"]
for it in g["items"]:
    x, _, z = np.add(g["pos"], it["pos"])
    p.box((x, 0.08, z), (1.64, 0.16, 1.64), "black-plastic", 0.05, skip=("-y",))
    p.lathe((x, 0.14, z), [(0.76, 0), (0.76, 0.12), (0.69, 0.18), (0.69, 0.26), (0.76, 0.32), (0.76, 1.55), (0.7, 1.64), (0.6, 1.62)], "aluminium", 24)
    p.box((x, 1.775, z), (0.9, 0.02, 0.05), "dark", 0)
    p.box((x, 1.775, z), (0.05, 0.02, 0.9), "dark", 0)
emit(p)


def finned(name, pos, base, fins, mat, h, thick, cut=0):
    """An extruded heatsink: a base plate and thin fins, split across the middle `cut` times."""
    p = Part(name)
    x, y, z = pos
    p.box((x, y, z), base, mat, 0.08)
    L = base[2] - 0.6
    seg = L / (cut + 1)
    for fx in span(-base[0] / 2 + 0.3, base[0] / 2 - 0.3, fins):
        for k in range(cut + 1):
            p.box((x + fx, y + base[1] / 2 + h / 2, z - L / 2 + seg * (k + 0.5)), (thick, h, seg - (0.5 if cut else 0)), mat, 0.05, skip=("-y",))
    for s in (-1, 1):
        for t in (-1, 1):
            p.lathe((x + s * (base[0] / 2 - 0.3), y + base[1] / 2, z + t * (base[2] / 2 - 0.16)), [(0.14, 0), (0.14, 0.1), (0.08, 0.12)], "nickel", 10)
    emit(p)


finned("vrm-heatsink", (-21.2, 1.6, 0), (4.6, 0.4, 24), 9, "anodised", 1.35, 0.16, 3)
finned("chipset-heatsink", (13, 1.2, 16), (5.4, 0.4, 5.4), 9, "anodised", 1.0, 0.2, 1)


def power_socket(name, pos, size, nx, nz, latch):
    p = Part(name)
    x, y, z = pos
    w, h, d = size
    base = y - h / 2
    p.box((x, base + h * 0.2, z), (w, h * 0.4, d), "black-plastic", 0.05, skip=("-y",))
    cx, cz = (w - 0.12) / nx, (d - 0.12) / nz
    for i in range(nx + 1):
        p.box((x - w / 2 + 0.06 + i * cx, base + h * 0.7, z), (0.12, h * 0.6, d), "black-plastic", 0.03, skip=("-y",))
    for j in range(nz + 1):
        p.box((x, base + h * 0.7, z - d / 2 + 0.06 + j * cz), (w, h * 0.6, 0.12), "black-plastic", 0.03, skip=("-y",))
    for i in range(nx):
        for j in range(nz):
            p.box((x - w / 2 + 0.06 + (i + 0.5) * cx, base + h * 0.62, z - d / 2 + 0.06 + (j + 0.5) * cz), (0.24, h * 0.5, 0.24), "gold", 0.05, skip=("-y",))
    p.box(np.add(pos, latch[0]), latch[1], "black-plastic", 0.05)
    emit(p)


power_socket("cpu-power-8pin", (-12, 0.9, -17.5), (5, 1.8, 2.2), 4, 2, ((0, 0.3, 1.2), (1.2, 0.9, 0.3)))
power_socket("atx-24pin", (28.6, 1, -8), (2.2, 2, 13), 2, 12, ((-1.2, 0.3, 0), (0.3, 1, 1.6)))

p = Part("battery")
p.box((16, 0.6, -16.6), (4, 0.3, 4), "black-plastic", 0.1, skip=("-y",))
for s in (-1, 1):
    p.box((16 + s * 1.8, 0.95, -16.6), (0.3, 0.6, 1.4), "black-plastic", 0.08)
p.lathe((16, 0.8, -16.6), [(1.45, 0), (1.45, 0.1), (1.6, 0.14), (1.6, 0.52), (1.52, 0.6), (1.3, 0.6), (1.27, 0.58)], "nickel", 36)
p.box((16, 1.385, -16.6), (0.9, 0.02, 0.14), "steel", 0)
p.box((16, 1.385, -16.6), (0.14, 0.02, 0.9), "steel", 0)
p.box((16, 1.2, -14.9), (0.7, 0.5, 0.2), "nickel", 0.05)
emit(p)

p = Part("clock")
p.box((3, 0.08, -15.6), (3, 0.14, 1.7), "nickel", 0.05, skip=("-y",))
p.box((3, 0.46, -15.6), (2.7, 0.66, 1.4), "nickel", 0.24, skip=("-y",))
for s in (-1, 1):
    p.box((3 + s * 0.9, 0.05, -14.5), (0.3, 0.08, 0.7), "tin", 0.02)
emit(p)

# ---------------------------------------------------------------- memory: one slot and one stick, each used more than once
p = Part("ram-slot")
for s in (-1, 1):
    p.box((s * 0.4, 0.05, 0), (0.36, 1.1, 14.6), "black-plastic", 0.05, skip=("-y",))
p.box((0, -0.35, 0), (0.6, 0.4, 14.6), "black-plastic", 0.02, skip=("-y",))
p.box((0, 0, 1.1), (0.5, 0.9, 0.18), "black-plastic", 0.02)
for z in span(-6.9, 6.9, 40):
    for s in (-1, 1):
        p.box((s * 0.2, 0.2, z), (0.05, 0.6, 0.14), "gold", 0, skip=("-y",))
for s in (-1, 1):
    p.box((0, 0.1, s * 7.6), (1.2, 1.3, 0.8), "black-plastic", 0.1, skip=("-y",))
    p.box((0, 0.65, s * 7.78), (0.8, 0.7, 0.4), "grey-plastic", 0.1)
slot = None
for i in range(1, 5):
    pid = f"ram-slot-{i}"
    slot = place(slot.data, pid, GEN[pid]["pos"]) if slot else emit(p, pid, GEN[pid]["pos"])

p = Part("ram-stick")
p.box((0, 0.1, 0), (0.26, 5.8, 15.0), "ram-pcb", 0.03)
for s in (-1, 1):
    for i in range(8):
        z = -6.6 + i * 1.75 + (0.95 if i > 3 else 0)
        p.box((s * 0.24, 0.6, z), (0.24, 2.5, 1.36), "chip", 0.04)
        for k in (-0.4, 0, 0.4):
            p.box((s * 0.155, -1.1, z + k), (0.08, 0.16, 0.24), "ceramic", 0.015)
    p.box((s * 0.24, 0.5, 0.1), (0.2, 1.1, 0.8), "chip", 0.04)
    p.box((s * 0.15, 2.45, -3.4), (0.03, 0.7, 5.6), "label", 0)
    for z in span(-7.1, 7.1, 56):
        if abs(z - 1.1) > 0.2:
            p.box((s * 0.135, -2.55, z), (0.03, 0.42, 0.17), "gold", 0)
stick = emit(p, "ram", GEN["ram"]["pos"])
place(stick.data, "ram-2", GEN["ram-2"]["pos"])

# ---------------------------------------------------------------- expansion slots, storage and ports


def pcie(name, armour):
    x, y, z = GEN[name]["pos"]
    w, h, d = GEN[name]["size"]
    p = Part(name)
    key = x - w / 2 + min(3.6, w * 0.4)
    for s in (-1, 1):
        p.box((x, y, z + s * 0.42), (w - 0.3, h, 0.44), "black-plastic", 0.05, skip=("-y",))
        if armour:
            p.box((x, y - 0.02, z + s * 0.72), (w - 0.6, h - 0.1, 0.12), "steel", 0.04, skip=("-y",))
        for cx in span(x - w / 2 + 0.6, x + w / 2 - 0.6, int(w * 2.6)):
            if abs(cx - key) > 0.3:
                p.box((cx, y + 0.1, z + s * 0.19), (0.16, 0.8, 0.05), "gold", 0, skip=("-y",))
    p.box((x, y - 0.4, z), (w - 0.3, 0.4, 0.5), "black-plastic", 0.02, skip=("-y",))
    p.box((key, y, z), (0.3, h - 0.1, 0.5), "black-plastic", 0.03)
    for s in (-1, 1):
        p.box((x + s * (w / 2 - 0.25), y, z), (0.5, h, 1.5), "black-plastic", 0.08, skip=("-y",))
    if armour:
        p.box((x + w / 2 + 0.25, y + 0.1, z), (0.5, 1.0, 1.0), "grey-plastic", 0.12, skip=("-y",))
        p.box((x + w / 2 + 0.3, y + 0.35, z + 0.8), (0.4, 0.4, 0.7), "grey-plastic", 0.08)
    emit(p)


pcie("pcie-x16", True)
pcie("pcie-x1", False)

x, y, z = GEN["m2-slot"]["pos"]
p = Part("m2-slot")
p.box((x - 3.6, 0.32, z), (0.8, 0.64, 2.1), "black-plastic", 0.06, skip=("-y",))
p.box((x + 0.1, 0.38, z), (7.4, 0.08, 1.9), "ram-pcb", 0.02)
for cx, w in ((-2.1, 1.3), (-0.2, 1.7), (1.9, 1.7)):
    p.box((x + cx, 0.52, z), (w, 0.2, 1.5), "chip", 0.04, skip=("-y",))
p.box((x + 0.9, 0.627, z), (3.4, 0.012, 1.1), "label", 0)
for k in span(-0.8, 0.8, 14):
    p.box((x - 3.1, 0.425, z + k), (0.4, 0.02, 0.07), "gold", 0)
p.lathe((x + 3.75, 0, z), [(0.3, 0), (0.3, 0.42), (0.42, 0.42), (0.42, 0.56), (0.36, 0.62), (0.16, 0.62), (0.14, 0.52)], "gold", 16)
emit(p)

p = Part("sata-ports")
g = GEN["sata-ports"]
for it in g["items"]:
    x, y, z = np.add(g["pos"], it["pos"])
    p.box((x, y, z - 0.5), (1.6, 1.4, 2), "black-plastic", 0.06, skip=("-y",))
    for s in (-1, 1):
        p.box((x + s * 0.72, y, z + 1), (0.16, 1.4, 1), "black-plastic", 0.03)
        p.box((x, y + s * 0.62, z + 1), (1.6, 0.16, 1), "black-plastic", 0.03)
    p.box((x - 0.05, y + 0.02, z + 0.95), (1.05, 0.16, 0.9), "grey-plastic", 0.02)
    p.box((x + 0.45, y - 0.12, z + 0.95), (0.14, 0.4, 0.9), "grey-plastic", 0.02)
    for k in span(-0.45, 0.3, 7):
        p.box((x + k, y + 0.11, z + 0.95), (0.06, 0.03, 0.8), "gold", 0)
emit(p)

p = Part("chipset")
p.box((13, 0.13, 16), (5, 0.24, 5), "ram-pcb", 0.04, skip=("-y",))
p.box((13, 0.36, 16), (2.8, 0.24, 2.8), "chip", 0.03, skip=("-y",))
for i in range(6):
    for s in (-1, 1):
        p.box((11.1 + i * 0.76, 0.32, 16 + s * 2), (0.36, 0.16, 0.24), "ceramic", 0.02, skip=("-y",))
emit(p)

p = Part("bios-chip")
p.box((16, 0.32, -12), (1.7, 0.42, 2.2), "chip", 0.06, skip=("-y",))
p.lathe((15.45, 0.53, -11.2), [(0.12, 0), (0.1, 0.006)], "grey-plastic", 12)
p.box((16.1, 0.535, -12.2), (0.9, 0.01, 0.7), "label", 0)
for k in span(-0.8, 0.8, 4):
    for s in (-1, 1):
        p.box((16 + s * 0.95, 0.24, -12 + k), (0.3, 0.08, 0.2), "tin", 0.02)
        p.box((16 + s * 1.1, 0.08, -12 + k), (0.26, 0.14, 0.2), "tin", 0.02)
emit(p)

p = Part("rear-io")
bx, by, bz = GEN["rear-io"]["pos"]


def shell(x, y, z, size, tongue, lining="dark"):
    """A metal port, open towards the back edge of the board (-x)."""
    w, h, d = size
    t = 0.1
    for s in (-1, 1):
        p.box((x, y + s * (h / 2 - t / 2), z), (w, t, d), "steel", 0.03)
        p.box((x, y, z + s * (d / 2 - t / 2)), (w, h, t), "steel", 0.03)
    p.box((x + w / 2 - t / 2, y, z), (t, h, d), "steel", 0.03)
    p.box((x + 0.15, y, z), (w - 0.5, h - 2 * t, d - 2 * t), lining, 0)
    if tongue:
        p.box((x - w / 2 + 0.5, y, z), (0.9, h * 0.2, d * 0.7), tongue, 0.03)


for dy in (-0.7, 0.9):
    shell(bx, by + dy, bz - 3.6, (4, 1.5, 2), "usb-blue")
shell(bx, by, bz, (4, 2.6, 3), None)
p.box((bx - 1.95, by + 1.0, bz - 1.1), (0.1, 0.25, 0.4), "jack-green", 0.02)
p.box((bx - 1.95, by + 1.0, bz + 1.1), (0.1, 0.25, 0.4), "gold", 0.02)
p.box((bx + 0.3, by - 0.2, bz + 3.2), (3.2, 2.9, 1.3), "black-plastic", 0.08)
for dy, m in ((-0.9, "jack-pink"), (0, "jack-green"), (0.9, "jack-blue")):
    p.lathe((bx - 1.3, by + dy, bz + 3.2), [(0.2, 0), (0.24, 0.35), (0.4, 0.4), (0.42, 0.1), (0.42, 0)][::-1], m, 18, axis="x", cap=False)
emit(p)


def header(name, base, nx, nz, mat, wall):
    x, y, z = GEN[name]["pos"]
    w, h, d = GEN[name]["size"]
    p = Part(name)
    p.box((x, base / 2, z), (w, base, d), mat, 0.06, skip=("-y",))
    for i in span(-w / 2 + w / nx / 2, w / 2 - w / nx / 2, nx):
        for j in (span(-d / 2 + d / nz / 2, d / 2 - d / nz / 2, nz) if nz > 1 else (0.15,)):
            p.box((x + i, base + 0.4, z + j), (0.17, 0.95, 0.17), "gold", 0.05, skip=("-y",))
    if wall:
        p.box((x, 0.65, z - d / 2 + 0.12), (w * 0.6, 1.1, 0.24), mat, 0.05)
    emit(p)


header("front-panel-header", 0.42, 10, 2, "black-plastic", False)
header("fan-header", 0.42, 4, 1, "white-plastic", True)

# ---------------------------------------------------------------- the cooler
p = Part("heatsink")
p.box((0, 1.78, 0), (13, 0.36, 13), "copper", 0.08)
p.box((0, 2.12, 0), (15, 0.36, 15), "nickel", 0.08)
for z in (-7.2, -2.4, 2.4, 7.2):
    lo, hi, e = 2.55, 6.0, 9.6
    arc = [(e + 0.95 * math.sin(a), (lo + hi) / 2 - (hi - lo) / 2 * math.cos(a), z) for a in span(0, math.pi, 11)]
    left = [(-q[0], q[1], q[2]) for q in arc]
    p.sweep([(-e + 0.4, hi, z), *([(0, hi, z)]), (e - 0.4, hi, z)], 0.42, "copper", 12)
    p.sweep(arc, 0.42, "copper", 12)
    p.sweep([(-e + 0.4, lo, z), (0, lo, z), (e - 0.4, lo, z)], 0.42, "copper", 12)
    p.sweep(left, 0.42, "copper", 12)
for x in span(-9.3, 9.3, 44):
    p.box((x, 4.72, 0), (0.09, 4.7, 21.4), "aluminium", 0.02)
for s in (-1, 1):
    p.box((s * 10.2, 2.1, 0), (1.4, 0.24, 3), "steel", 0.06)
    p.lathe((s * 10.4, 2.2, 0), [(0.62, 0), (0.62, 0.35), (0.5, 0.45), (0.2, 0.45)], "nickel", 18)
emit(p)

p = Part("fan")
seg, R, y0, y1 = 64, 10.0, 7.2, 8.5
ring = []
for i in range(seg):                                    # a square frame with a round opening
    a = 2 * math.pi * i / seg
    c, s = math.cos(a), math.sin(a)
    k = 10.95 / max(abs(c), abs(s))
    q = np.array([c * k, s * k])
    lim = 10.95 - 1.1
    e = np.maximum(np.abs(q) - lim, 0)
    if np.all(e > 0):
        q = np.sign(q) * (lim + e / np.linalg.norm(e) * 1.1)
    ring.append(((c * R, s * R), tuple(q)))
for y, n in ((y1, 1), (y0, -1)):
    v = [(q[0], y, q[1]) for pair in ring for q in pair]
    p.add(v, [(0, n, 0)] * len(v), [(2 * i, 2 * i + 1, (2 * i + 3) % (2 * seg), (2 * i + 2) % (2 * seg)) for i in range(seg)], "black-plastic")
for k, sign in ((0, -1), (1, 1)):
    v, n = [], []
    for pair in ring:
        d = np.array(pair[k]) / np.linalg.norm(pair[k])
        if k and max(abs(pair[1][0]), abs(pair[1][1])) > 10.94:
            d = np.array([np.sign(pair[1][0]) if abs(pair[1][0]) > 10.94 else 0, np.sign(pair[1][1]) if abs(pair[1][1]) > 10.94 else 0]) / (1 if min(abs(pair[1][0]), abs(pair[1][1])) < 10.94 else math.sqrt(2))
        v += [(pair[k][0], y0, pair[k][1]), (pair[k][0], y1, pair[k][1])]
        n += [(d[0] * sign, 0, d[1] * sign)] * 2
    p.add(v, n, [(2 * i, 2 * i + 1, (2 * i + 3) % (2 * seg), (2 * i + 2) % (2 * seg)) for i in range(seg)], "black-plastic")
for sx in (-1, 1):
    for sz in (-1, 1):
        p.lathe((sx * 9.6, y1, sz * 9.6), [(0.55, 0), (0.55, 0.08), (0.4, 0.14), (0.2, 0.14), (0.18, 0.05)], "nickel", 14)
for i in range(4):                                      # the arms that hold the motor
    a = math.pi / 4 + i * math.pi / 2 + 0.3
    p.sweep([(1.6 * math.cos(a), 7.25, 1.6 * math.sin(a)), (10.1 * math.cos(a + 0.12), 7.25, 10.1 * math.sin(a + 0.12))], 0.16, "black-plastic", 6)
p.lathe((0, 7.15, 0), [(1.9, 0), (1.9, 0.25)], "black-plastic", 24)
fan = emit(p)
p = Part("fan-rotor")
p.lathe((0, 7.42, 0), [(1.95, 0), (1.95, 0.85), (1.8, 1.0), (1.35, 1.0)], "fan-blade", 32)
p.lathe((0, 8.421, 0), [(1.3, 0), (1.28, 0.012)], "label", 28)
for i in range(9):
    grid = []
    for r in span(1.85, 9.6, 9):
        u = (r - 1.85) / 7.75
        a0 = 2 * math.pi * i / 9 + 0.32 * u * u         # swept back towards the tip
        width = 0.62 - 0.16 * u
        row = []
        for t in span(0, 1, 6):
            a = a0 + width * t
            row.append((r * math.cos(a), 8.3 - (0.95 - 0.3 * u) * t + 0.12 * math.sin(math.pi * t), r * math.sin(a)))
        grid.append(row)
    p.sheet(grid, "fan-blade", 0.09)
emit(p, parent=fan)

missing = set(GEN) - set(nodes)
assert not missing, f"parts without a model: {missing}"
tris = sum(sum(len(f.vertices) - 2 for f in o.data.polygons) for o in nodes.values())

# ---------------------------------------------------------------- export
OUT.parent.mkdir(parents=True, exist_ok=True)
bpy.ops.export_scene.gltf(filepath=str(OUT), export_format="GLB", export_yup=True, export_apply=False, export_animations=False, export_cameras=False, export_lights=False,
                          export_image_format="WEBP", export_image_quality=82, export_meshopt_compression_enable=True, export_materials="EXPORT", export_attributes=False)
print(f"[model] {OUT.name}: {len(nodes)} nodes, {tris} triangles, {OUT.stat().st_size / 1e6:.2f} MB")

if PREVIEW:
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    scene.collection.objects.link(cam)
    scene.camera = cam
    import mathutils
    cam.location = (0, -46, 34)
    cam.rotation_euler = (mathutils.Vector((0, 0, 1)) - cam.location).to_track_quat("-Z", "Y").to_euler()
    cam.data.angle = math.radians(66)
    sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
    sun.data.energy, sun.data.angle = 3, 0.2
    sun.rotation_euler = (0.6, 0.3, 0.4)
    scene.collection.objects.link(sun)
    scene.world = bpy.data.worlds.new("w")
    scene.world.use_nodes = True
    next(n for n in scene.world.node_tree.nodes if n.type == "BACKGROUND").inputs[0].default_value = (0.5, 0.55, 0.62, 1)
    scene.render.engine = "CYCLES"
    scene.cycles.samples, scene.cycles.use_denoising = 24, True
    scene.render.resolution_x, scene.render.resolution_y = 1280, 800
    for hide in ("heatsink", "fan", "fan-rotor"):
        nodes[hide].hide_render = True
    scene.render.filepath = PREVIEW
    bpy.ops.render.render(write_still=True)
