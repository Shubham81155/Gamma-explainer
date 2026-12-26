"""Texture painting with numpy: colour, height (turned into a normal map), roughness and metalness, all drawn from the lesson data.
Rows run bottom to top, the way Blender stores images. Colours are 0-255 sRGB."""
import math
import os
import tempfile

import numpy as np


class Canvas:
    """Covers `size` = (width, depth) board units, centred on the origin; x runs right, the front (+z) edge is the bottom row."""

    def __init__(self, size, px, colour, rough=0.6, metal=0.0):
        self.w, self.d, self.s = size[0], size[1], px / size[0]
        self.W, self.H = px, int(round(size[1] * self.s))
        self.rgb = np.ones((self.H, self.W, 3), np.float32) * np.array(colour, np.float32)
        self.h = np.zeros((self.H, self.W), np.float32)
        self.r = np.full((self.H, self.W), rough, np.float32)
        self.m = np.full((self.H, self.W), metal, np.float32)

    def px(self, x, z):
        return (x + self.w / 2) * self.s, (self.d / 2 - z) * self.s

    def _put(self, box, a, colour, h, rough, metal):
        y0, y1, x0, x1 = box
        sl = np.s_[y0:y1, x0:x1]
        if colour is not None:
            self.rgb[sl] += (np.array(colour, np.float32) - self.rgb[sl]) * a[..., None]
        for arr, v in ((self.h, h), (self.r, rough), (self.m, metal)):
            if v is not None:
                arr[sl] += (v - arr[sl]) * a

    def _box(self, x0, y0, x1, y1):
        x0, x1 = max(0, int(x0)), min(self.W, int(x1) + 2)
        y0, y1 = max(0, int(y0)), min(self.H, int(y1) + 2)
        return (y0, y1, x0, x1) if x1 > x0 and y1 > y0 else None

    def rect(self, x, z, w, d, colour=None, h=None, rough=None, metal=None, alpha=1.0, r=0.0):
        cx, cy = self.px(x, z)
        hw, hd, r = w * self.s / 2, d * self.s / 2, r * self.s
        b = self._box(cx - hw - 1, cy - hd - 1, cx + hw + 1, cy + hd + 1)
        if not b:
            return
        yy, xx = np.mgrid[b[0]:b[1], b[2]:b[3]] + 0.5
        qx, qy = np.abs(xx - cx) - hw + r, np.abs(yy - cy) - hd + r
        dist = np.hypot(np.maximum(qx, 0), np.maximum(qy, 0)) + np.minimum(np.maximum(qx, qy), 0) - r
        self._put(b, np.clip(0.5 - dist, 0, 1) * alpha, colour, h, rough, metal)

    def frame(self, x, z, w, d, t, colour, **k):
        for a in ((x, z - d / 2, w + t, t), (x, z + d / 2, w + t, t), (x - w / 2, z, t, d), (x + w / 2, z, t, d)):
            self.rect(*a, colour, **k)

    def disc(self, x, z, r, colour=None, h=None, rough=None, metal=None, alpha=1.0):
        cx, cy = self.px(x, z)
        r *= self.s
        b = self._box(cx - r - 1, cy - r - 1, cx + r + 1, cy + r + 1)
        if not b:
            return
        yy, xx = np.mgrid[b[0]:b[1], b[2]:b[3]] + 0.5
        self._put(b, np.clip(r + 0.5 - np.hypot(xx - cx, yy - cy), 0, 1) * alpha, colour, h, rough, metal)

    def line(self, pts, w, colour, h=None, rough=None, metal=None, alpha=1.0):
        p = [self.px(*q) for q in pts]
        hw = w * self.s / 2
        for (x0, y0), (x1, y1) in zip(p, p[1:]):
            b = self._box(min(x0, x1) - hw - 1, min(y0, y1) - hw - 1, max(x0, x1) + hw + 1, max(y0, y1) + hw + 1)
            if not b:
                continue
            yy, xx = np.mgrid[b[0]:b[1], b[2]:b[3]] + 0.5
            dx, dy = x1 - x0, y1 - y0
            t = np.clip(((xx - x0) * dx + (yy - y0) * dy) / (dx * dx + dy * dy + 1e-9), 0, 1)
            self._put(b, np.clip(hw + 0.5 - np.hypot(xx - x0 - t * dx, yy - y0 - t * dy), 0, 1) * alpha, colour, h, rough, metal)

    def text(self, s, x, z, size, colour, h=None, rough=None, metal=None, alpha=1.0, turn=0):
        """Text centred on (x, z), `size` units tall. `turn` = quarter turns."""
        a = np.rot90(text_mask(s, max(6, int(size * self.s * 1.35))), turn)
        cx, cy = self.px(x, z)
        y0, x0 = int(cy - a.shape[0] / 2), int(cx - a.shape[1] / 2)
        ya, xa = max(0, -y0), max(0, -x0)
        a = a[ya:max(ya, min(a.shape[0], self.H - y0)), xa:max(xa, min(a.shape[1], self.W - x0))]
        if a.size:
            self._put((y0 + ya, y0 + ya + a.shape[0], x0 + xa, x0 + xa + a.shape[1]), a * alpha, colour, h, rough, metal)

    # ---- output: float arrays 0-1, rows bottom to top ----
    def maps(self, bump=1.0):
        gy, gx = np.gradient(self.h)
        n = np.dstack([-gx * bump, -gy * bump, np.ones_like(gx)])
        n /= np.linalg.norm(n, axis=2, keepdims=True)
        orm = np.dstack([np.ones_like(self.r), np.clip(self.r, 0.04, 1), np.clip(self.m, 0, 1)])
        return np.clip(self.rgb / 255, 0, 1), n * 0.5 + 0.5, orm


_cache = {}


def text_mask(s, px):
    if (s, px) in _cache:
        return _cache[(s, px)]
    import blf
    import bpy
    import imbuf
    blf.size(0, px)
    w, h = (int(math.ceil(v)) + 4 for v in blf.dimensions(0, s))
    w, h = max(w, 4), max(h, 4)
    buf = imbuf.new((w, h))
    with blf.bind_imbuf(0, buf):
        blf.color(0, 1, 1, 1, 1)
        blf.position(0, 2, 2, 0)
        blf.draw_buffer(0, s)
    path = os.path.join(tempfile.gettempdir(), "cpu_text.png")
    imbuf.write(buf, filepath=path)
    img = bpy.data.images.load(path, check_existing=False)
    a = np.empty(len(img.pixels), np.float32)
    img.pixels.foreach_get(a)
    a = a.reshape(img.size[1], img.size[0], 4)
    a = a[..., 0] * a[..., 3]
    bpy.data.images.remove(img)
    os.remove(path)
    _cache[(s, px)] = a
    return a


def noise(rng, shape, cell):
    """Smooth random values 0-1 with features about `cell` pixels wide."""
    H, W = shape
    g = rng.random((int(H / cell) + 3, int(W / cell) + 3), np.float32)
    y, x = np.arange(H) / cell, np.arange(W) / cell
    yi, xi = y.astype(int), x.astype(int)
    fy, fx = (y - yi)[:, None], (x - xi)[None]
    fy, fx = fy * fy * (3 - 2 * fy), fx * fx * (3 - 2 * fx)
    a, b = g[yi][:, xi], g[yi][:, xi + 1]
    c, d = g[yi + 1][:, xi], g[yi + 1][:, xi + 1]
    return (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy


def route(a, b):
    """A circuit-board path from a to b: straight, 45 degrees, straight."""
    dx, dz = b[0] - a[0], b[1] - a[1]
    d = min(abs(dx), abs(dz))
    if abs(dx) > abs(dz):
        r = (abs(dx) - d) / 2 * np.sign(dx)
        return [a, (a[0] + r, a[1]), (b[0] - r, b[1]), b]
    r = (abs(dz) - d) / 2 * np.sign(dz)
    return [a, (a[0], a[1] + r), (b[0], b[1] - r), b]


# ---------------------------------------------------------------- the board
MASK, TRACE, GOLD, TIN, SILK = (13, 52, 40), (24, 82, 60), (212, 170, 84), (190, 194, 198), (222, 228, 224)


def paint_board(foot, px=2048):
    """`foot`: {part id: (x, z, w, d)} footprints. Returns the canvas and the small surface parts to model on it."""
    rng = np.random.default_rng(7)
    c = Canvas((60, 40), px, MASK, rough=0.42)
    weave = noise(rng, (c.H, c.W), 5) * 0.6 + noise(rng, (c.H, c.W), 120)
    c.rgb *= (0.9 + 0.12 * weave)[..., None]
    c.r += (weave - 0.8) * 0.06

    def bundle(a, b, n, pitch=0.22, w=0.11, vias=True, wiggle=False):
        across = (0, 1) if abs(b[0] - a[0]) > abs(b[1] - a[1]) else (1, 0)
        for i in range(n):
            o = (i - (n - 1) / 2) * pitch
            p, q = (a[0] + across[0] * o, a[1] + across[1] * o), (b[0] + across[0] * o, b[1] + across[1] * o)
            path = route(p, q)
            if wiggle and i % 2 and abs(q[0] - p[0]) > 3:           # length matching, as on real memory lines
                (x0, z0), (x1, _) = path[2], path[3]
                k = max(2, int(abs(x1 - x0) / 0.5))
                path = path[:3] + [(x0 + (x1 - x0) * (j + e) / k, z0 + (0.09 if (j + e // 1) % 2 else -0.09)) for j in range(k) for e in (0, 0.5)] + path[3:]
            c.line(path, w, TRACE, h=0.8)
            if vias:
                for v in (p, q):
                    c.disc(*v, 0.13, GOLD, h=1.0, rough=0.35, metal=1)
                    c.disc(*v, 0.055, (8, 14, 12), h=-1, rough=0.9, metal=0)

    # power planes: wide copper areas under the mask, then signal bundles between the parts they really join
    for x, z, w, d in ((-20, 0, 11, 26), (-14, -14, 7, 5), (27, -8, 5, 15)):
        c.rect(x, z, w, d, (18, 68, 51), h=0.6, r=0.6)
    for z in np.linspace(-9, 9, 10):
        bundle((13.6, z * 0.9), (18.2, z * 0.8), 8, wiggle=True)
    for x in np.linspace(19.8, 25.6, 6):
        bundle((x, -9.5), (x + 0.6, 9.6), 3, vias=False)
    for i in range(8):
        bundle((-10 + i * 2.6, 13.6), (-14.5 + i * 2.6, 16.3), 6)
    bundle((13, 10), (13, 13.2), 10)
    bundle((15.8, 16), (20.5, 15.4), 8)
    bundle((13.6, 7), (19, 12.4), 8)
    bundle((14.4, -10.5), (10, -13.4), 8)
    bundle((-13.6, -8), (-26, -10), 10)
    bundle((-13, -12), (-25.8, -16), 6)
    bundle((3, -13.6), (-6, -15.4), 5)
    bundle((5, -13.6), (4, -17.4), 9)
    bundle((-17, 15), (-25, 15.6), 8)
    bundle((10, 17), (9, 18.6), 6)
    blocks = [(x - w / 2 - 0.3, x + w / 2 + 0.3, z - d / 2 - 0.3, z + d / 2 + 0.3) for x, z, w, d in foot.values()]
    free = lambda x, z, m=0.5: abs(x) < 29 and abs(z) < 19 and not any(a - m < x < b + m and e - m < z < f + m for a, b, e, f in blocks)
    for _ in range(150):                                            # filler routing
        x, z = rng.uniform(-28, 28), rng.uniform(-18, 18)
        bundle((x, z), (x + rng.uniform(-6, 6), z + rng.uniform(-5, 5)), int(rng.integers(1, 5)), vias=rng.random() < 0.6, w=0.08)
    for _ in range(700):
        x, z = rng.uniform(-29, 29), rng.uniform(-19, 19)
        c.disc(x, z, 0.08, (120, 128, 96), h=0.8, rough=0.4, metal=0.7)
        c.disc(x, z, 0.035, (8, 14, 12), h=-0.6)

    # soldered feet and outlines around the parts
    for pid, (x, z, w, d) in foot.items():
        c.rect(x, z, w + 0.35, d + 0.35, tuple(v * 0.8 for v in MASK), h=0.0, rough=0.5, r=0.15, metal=0)
        c.frame(x, z, w + 0.6, d + 0.6, 0.07, SILK, h=1.0, rough=0.7, metal=0)
        c.disc(x - w / 2 - 0.55, z - d / 2 - 0.55, 0.12, SILK, rough=0.7)
    # names, as printed on real boards; the small parts keep clear of them
    names = (("RAM 1", 19, 9.25, 0.42, 0), ("RAM 2", 21.4, 9.25, 0.42, 0), ("RAM 3", 23.8, 9.25, 0.42, 0), ("RAM 4", 26.2, 9.25, 0.42, 0),
             ("PCIE X16", 5.6, 15.8, 0.55, 0), ("PCIE X1", -24, 15.8, 0.55, 0), ("M.2", 20.4, 11.2, 0.55, 0), ("SATA", 24, 14.75, 0.5, 0),
             ("CPU POWER", -12, -15.7, 0.5, 0), ("CPU FAN", -6, -15.1, 0.5, 0), ("FRONT PANEL", 10.6, -18.6, 0.5, 0), ("BIOS", 13.9, -12, 0.5, 1),
             ("GAMMA LEARNING BOARD", -10, 14.5, 0.8, 0), ("REV 1.0", -1.6, 14.5, 0.5, 0))
    for s, x, z, size, t in names:
        w, d = len(s) * size * 0.85, size * 1.4
        w, d = (d, w) if t else (w, d)
        blocks.append((x - w / 2, x + w / 2, z - d / 2, z + d / 2))
    smd = []
    for _ in range(4000):
        if len(smd) >= 230:
            break
        x, z = rng.uniform(-28.6, 28.6), rng.uniform(-18.6, 18.6)
        if not free(x, z) or any(abs(x - s[0]) < 1.1 and abs(z - s[1]) < 0.9 for s in smd):
            continue
        kind = rng.choice(["r", "c", "ic"], p=[0.45, 0.45, 0.1])
        turn = bool(rng.random() < 0.5)
        L, w = {"r": (0.62, 0.34), "c": (0.66, 0.38), "ic": (1.0, 0.8)}[kind]
        smd.append((round(x, 2), round(z, 2), kind, turn, L, w))
        a, b = (w, L) if turn else (L, w)
        for s in (-1, 1):
            p = (x, z + s * L * 0.46) if turn else (x + s * L * 0.46, z)
            c.rect(*p, *((w * 1.15, 0.26) if turn else (0.26, w * 1.15)), TIN, h=1, rough=0.35, metal=1)
        if kind != "ic" and rng.random() < 0.6:
            c.text(f"{'RC'[kind == 'c']}{rng.integers(10, 999)}", x, z + b / 2 + 0.32, 0.3, SILK, rough=0.7, alpha=0.85)
        blocks.append((x - a, x + a, z - b, z + b))
    for s, x, z, size, t in names:
        c.text(s, x, z, size, SILK, h=1.0, rough=0.7, turn=t)
    for x, z in ((-28.3, -18.6), (28.3, -18.4), (-28.3, 18.4), (9.8, 18.4), (28.6, 11)):   # screw holes
        c.disc(x, z, 0.95, GOLD, h=1, rough=0.35, metal=1)
        c.disc(x, z, 0.55, (4, 6, 8), h=-2, rough=1, metal=0)
    return c, smd


# ---------------------------------------------------------------- the die
TINT = {"cores": (214, 128, 92), "core-internals": (222, 164, 104), "cache": (92, 178, 198), "memory": (122, 188, 128), "io": (172, 142, 214),
        "power-clock": (214, 188, 98), "package": (120, 132, 150)}
ARRAYS = {"l1i-cache", "l1-cache", "l2-cache", "l3-cache", "uop-cache", "registers", "tlb", "branch-predictor", "reorder-buffer"}
PADS = {"memory-phy", "pcie-controller"}


def paint_die(blocks, px=2048):
    """`blocks`: [(id, layer, x, z, w, d)], big ones first. Memory blocks get regular arrays, logic gets rows of cells, links get rows of pads."""
    rng = np.random.default_rng(11)
    c = Canvas((18, 12), px, (74, 82, 98), rough=0.34, metal=0.85)
    S = c.s
    c.rgb *= (0.85 + 0.3 * noise(rng, (c.H, c.W), 3))[..., None]
    for x in np.arange(-8.9, 9, 0.1):                               # the top metal grid between the blocks
        c.rect(x, 0, 0.03, 12, (128, 118, 96), h=0.5, alpha=0.5)
    c.frame(0, 0, 17.75, 11.75, 0.06, (196, 172, 116), h=1)         # seal ring
    c.frame(0, 0, 17.5, 11.5, 0.03, (150, 140, 120), h=1)

    def cells(shape, tint, unit, seed):
        g = np.random.default_rng(seed)
        H, W = shape
        rows, cols = max(1, int(H / (unit * S))), max(1, int(W / (unit * S * 0.5)))
        a = g.random((rows, cols), np.float32) ** 1.6
        yi, xi = np.minimum((np.arange(H) * rows / H).astype(int), rows - 1), np.minimum((np.arange(W) * cols / W).astype(int), cols - 1)
        v = a[yi][:, xi]
        v = 0.5 + 0.4 * v + 0.28 * noise(g, (H, W), max(6, 0.35 * S))
        gap = ((np.arange(H) * rows / H) % 1 < 0.2)[:, None]
        return np.where(gap, v * 0.62, v), np.where(gap, 0, a[yi][:, xi])

    def arrays(shape, unit):
        H, W = shape
        bh, bw = max(1, round(H / (unit * S))), max(1, round(W / (unit * 1.5 * S)))
        fy, fx = (np.arange(H) * bh / H) % 1, (np.arange(W) * bw / W) % 1
        bank = ((fy > 0.07) & (fy < 0.93))[:, None] & ((fx > 0.05) & (fx < 0.95) & (np.abs(fx - 0.5) > 0.03))[None]
        bit = 0.5 + 0.5 * np.sign(np.sin(np.arange(W) * math.pi / 2.0))[None] * np.sign(np.sin(np.arange(H) * math.pi / 3.0))[:, None]
        return np.where(bank, 0.74 + 0.16 * bit, 0.42), np.where(bank, 0.8, 0)

    for k, (bid, layer, x, z, w, d) in enumerate(blocks):
        x0, y0 = (int(round(v)) for v in c.px(x - w / 2, z + d / 2))
        x1, y1 = (int(round(v)) for v in c.px(x + w / 2, z - d / 2))
        shape = (y1 - y0, x1 - x0)
        tint = np.array(TINT[layer], np.float32)
        if bid in ARRAYS:
            v, h = arrays(shape, 0.62 if bid == "l3-cache" else 0.17)
        elif bid in PADS:
            v, h = cells(shape, tint, 0.09, k)
            for i in range(int(w / 0.2)):
                fx = (np.arange(shape[1]) / S - 0.1 - i * 0.2)
                strip = (np.abs(fx) < 0.055)[None] & ((np.arange(shape[0]) / S % 0.4) < 0.26)[:, None]
                v, h = np.where(strip, 1.1, v), np.where(strip, 1.2, h)
        elif bid == "integrated-graphics":
            v, h = cells(shape, tint, 0.07, k)
            tile = ((np.arange(shape[1]) / S % 0.72) < 0.05)[None] | ((np.arange(shape[0]) / S % 0.65) < 0.05)[:, None]
            v = np.where(tile, 0.35, v)
        else:
            v, h = cells(shape, tint, 0.075 if layer == "core-internals" else 0.1, 5 if bid.startswith("core-") else k)
        c.rgb[y0:y1, x0:x1] = tint * v[..., None] * 0.92
        c.h[y0:y1, x0:x1] = h
        c.r[y0:y1, x0:x1] = 0.42 - 0.14 * np.clip(v, 0, 1)
        c.frame(x, z, w - 0.03, d - 0.03, 0.035, tuple(tint * 0.35), h=-0.5)
    return c


def paint_lid(px=1024):
    """Nickel-plated copper: fine brushing, a laser-etched marking and a corner triangle."""
    rng = np.random.default_rng(3)
    c = Canvas((20, 20), px, (206, 209, 214), rough=0.36, metal=1.0)
    streak = np.repeat(rng.random((c.H, 1), np.float32), c.W, 1) * 0.5 + noise(rng, (c.H * 1, c.W), 2) * 0.15
    long = np.stack([np.roll(noise(rng, (1, c.W), 180)[0], int(rng.integers(c.W))) for _ in range(c.H)])
    streak = streak + long * 0.5
    c.rgb *= (0.93 + 0.1 * streak)[..., None]
    c.r += (streak - 0.55) * 0.16
    c.h = streak * 0.35
    etch = dict(colour=(52, 54, 60), h=-0.6, rough=0.75, metal=0.35)
    k = lambda s, x, z, size: c.text(s, x, z, size, etch["colour"], etch["h"], etch["rough"], etch["metal"])
    k("GAMMA", 0, -4.2, 2.3)
    k("LEARNING PROCESSOR", 0, -1.5, 0.95)
    k("4 CORES   3.60 GHZ", 0, 0.5, 0.95)
    k("G4-3600   L2026A   MADE FOR TEACHING", 0, 2.6, 0.62)
    for i in range(18):                                             # a data-matrix square, as on real lids
        for j in range(18):
            if i in (0,) or j in (0,) or rng.random() < 0.48:
                c.rect(-1.0 + i * 0.12, 4.4 + (17 - j) * 0.12, 0.12, 0.12, etch["colour"], -0.6, 0.75, 0.35)
    for i in range(12):
        c.rect(-8.2 + i * 0.05, 8.3 - i * 0.05, 0.1, 0.1 + 1.1 * (1 - i / 12), (206, 168, 84), rough=0.35)
    return c


def paint_substrate(px=1024):
    rng = np.random.default_rng(5)
    c = Canvas((22, 22), px, (22, 84, 58), rough=0.4)
    c.rgb *= (0.92 + 0.14 * noise(rng, (c.H, c.W), 60))[..., None]
    for i in range(300):
        a = 2 * math.pi * i / 300
        q = (math.cos(a), math.sin(a))
        k0, k1 = 8.7 / max(abs(q[0]), abs(q[1])), (10.0 + 0.6 * rng.random()) / max(abs(q[0]), abs(q[1]))
        c.line([(q[0] * k0, q[1] * k0), (q[0] * k1, q[1] * k1)], 0.07, (40, 118, 82), h=0.7)
        c.disc(q[0] * k1, q[1] * k1, 0.09, GOLD, h=1, rough=0.35, metal=1)
    c.frame(0, 0, 21.3, 21.3, 0.05, (52, 128, 92), h=0.6)
    for i in range(14):
        c.rect(-10.6 + i * 0.05, 10.5 - i * 0.03, 0.08, 0.9 * (1 - i / 14), GOLD, h=1, rough=0.35, metal=1)
    return c
