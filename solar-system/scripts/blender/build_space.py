"""Builds the Solar System's files in public/space from the maps in space-original (npm run space:fetch):
clouds, city lights, relief (normal maps) for Mercury, Mars and the Moon, the Milky Way, the stars, and sculpted asteroids.
Run: npm run space   (Blender 5.3)"""
import gzip, math, os, sys
import bpy, bmesh
import numpy as np
from mathutils import Vector, noise

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
SRC, OUT, MAPS = os.path.join(ROOT, "space-original"), os.path.join(ROOT, "public", "space"), os.path.join(ROOT, "public", "textures")
os.makedirs(OUT, exist_ok=True)


def load(path):
    """An image as rows x columns x 4 floats, top row first, values as stored in the file."""
    im = bpy.data.images.load(path)
    im.colorspace_settings.name = "Non-Color"
    w, h = im.size
    a = np.empty(w * h * 4, np.float32)
    im.pixels.foreach_get(a)
    bpy.data.images.remove(im)
    return a.reshape(h, w, 4)[::-1]


def save(name, rgb, quality):
    h, w = rgb.shape[:2]
    if rgb.ndim == 2:
        rgb = np.repeat(rgb[:, :, None], 3, 2)
    im = bpy.data.images.new(name, w, h, alpha=False)
    im.colorspace_settings.name = "Non-Color"
    px = np.ones((h, w, 4), np.float32)
    px[:, :, :3] = np.clip(rgb, 0, 1)
    im.pixels.foreach_set(px[::-1].ravel())
    im.file_format = "WEBP"
    path = os.path.join(OUT, name + ".webp")
    im.save(filepath=path, quality=quality)
    print(f"[space] {name}.webp {w}x{h} {os.path.getsize(path) / 1024:.0f} KB")


def resize(a, w, h):
    """Area average down to w x h (sizes need not divide), or bilinear up."""
    def axis(a, n, ax):
        m = a.shape[ax]
        a = np.moveaxis(a, ax, 0)
        if n < m:
            c = np.concatenate([np.zeros((1,) + a.shape[1:]), np.cumsum(a, 0, dtype=np.float64)])
            e = np.linspace(0, m, n + 1); i = np.minimum(e.astype(int), m - 1); f = (e - i).reshape((-1,) + (1,) * (a.ndim - 1))
            at = c[i] + (c[i + 1] - c[i]) * f
            a = (at[1:] - at[:-1]) * n / m
        else:
            x = np.clip((np.arange(n) + 0.5) * m / n - 0.5, 0, m - 1); i = np.minimum(x.astype(int), m - 2); f = (x - i).reshape((-1,) + (1,) * (a.ndim - 1))
            a = a[i] * (1 - f) + a[i + 1] * f
        return np.moveaxis(a, 0, ax)
    return axis(axis(a, h, 0), w, 1)


def blur(a, n):
    for _ in range(n):
        a = (np.roll(a, 1, 1) + 2 * a + np.roll(a, -1, 1)) / 4
        p = np.pad(a, ((1, 1), (0, 0)), "edge")
        a = (p[:-2] + 2 * a + p[2:]) / 4
    return a


step = lambda a, lo, hi: (lambda t: t * t * (3 - 2 * t))(np.clip((a - lo) / (hi - lo), 0, 1))


def earth():
    day = load(os.path.join(SRC, "earth-day-2024-09-22.jpg"))[:, :, :3]
    ground = resize(load(os.path.join(MAPS, "2k_earth_daymap.webp"))[:, :, :3], 2048, 1024)
    h, w = day.shape[:2]
    lat = np.abs(90 - (np.arange(h) + 0.5) * 180 / h)[:, None]
    white = day.min(2)                                                   # clouds are white: bright in the darkest channel too
    bare = blur(ground.min(2), 3)
    sea = step(ground[:, :, 2] - ground[:, :, 0], 0.08, 0.2)
    low = 0.36 * sea + (0.28 + bare * 0.75) * (1 - sea)
    cloud = np.clip((white - low) / (1.02 - low), 0, 1) ** 1.25
    streak = sea * (1 - step(blur(white, 6), 0.35, 0.6)) * step(0.06 - blur(np.ptp(day, 2), 2), 0, 0.05)    # grey sun glint on the water
    cloud *= 1 - 0.7 * streak
    ice = step(bare, 0.55, 0.8) * step(lat + 0 * white, 55, 66)
    cloud *= 1 - 0.85 * ice                                              # snow is white too
    cloud *= 1 - step(lat, 70, 79)                                       # the satellite saw no sunlight past here
    save("earth-clouds", cloud, 72)
    night = load(os.path.join(SRC, "earth-night.jpg"))[:, :, :3]
    glow = step(night[:, :, 0] - 0.55 * night[:, :, 2], 0.03, 0.42)       # lamps are yellow; moonlit land is blue
    save("earth-night", glow[:, :, None] * np.array([1.0, 0.78, 0.48]), 80)


def relief(name, height, radius, strength, photo):
    """Heights in metres (top row north, any size) to a 1024 x 512 normal map, turned to match the photo's longitudes."""
    W, H = 1024, 512
    z = blur(resize(height.astype(np.float64), W, H), 1)
    lat = (0.5 - (np.arange(H) + 0.5) / H) * math.pi
    dx = 2 * math.pi * radius / W * np.maximum(np.cos(lat), 0.2)[:, None]
    dy = math.pi * radius / H
    east = (np.roll(z, -1, 1) - np.roll(z, 1, 1)) / (2 * dx)
    p = np.pad(z, ((1, 1), (0, 0)), "edge")
    north = (p[:-2] - p[2:]) / (2 * dy)
    # Which turn lines up with the photo? Compare the roughness of the ground and the photo's brightness detail at every longitude shift.
    im = resize(load(os.path.join(MAPS, photo))[:, :, :3].mean(2), W, H)
    detail = lambda a: a - blur(a, 40)
    best = {}
    for label, a in (("height", detail(z)), ("east", east), ("north", north)):
        f = np.fft.rfft(detail(im)[96:416] , axis=1); g = np.fft.rfft(a[96:416], axis=1)
        c = np.fft.irfft((f * np.conj(g)).sum(0), W)
        i = int(np.abs(c).argmax()); best[label] = (i * 360 / W, round(float(c[i] / c.std()), 1))
    print(f"[space] {name}: photo is turned (degrees, sigmas)", best)
    turn = max(best.values(), key=lambda v: abs(v[1]))[0]
    turn = round(turn / 180) * 180 % 360                                 # maps start at either 0 or 180 degrees
    east, north = (np.roll(a, int(turn * W / 360), 1) for a in (east, north))
    k = strength / np.sqrt((east ** 2 + north ** 2)[96:416].mean())
    n = np.dstack([-east * k, -north * k, np.ones_like(east)])
    n /= np.linalg.norm(n, axis=2, keepdims=True)
    save(name, n * 0.5 + 0.5, 82)


def milky_way():
    a = load(os.path.join(SRC, "milky-way.exr"))[:, :, :3]
    a = resize(a, 2048, 1024)
    a = a / np.percentile(a.max(2), 99.7)
    a = np.maximum(a - 0.02, 0)                                          # the faint grey between the stars
    save("milky-way", np.clip(a, 0, 1) ** (1 / 2.2), 70)


def stars():
    """8 bytes a star: direction x, y, z (int16), brightness and colour (uint8). y is up from the plane of Earth's orbit."""
    lines = gzip.open(os.path.join(SRC, "stars.tdat.gz"), "rt", encoding="latin-1").read().split("\n")
    names = next(l for l in lines if l.startswith("line[1]")).split("=")[1].split()
    ra, dec, mag, bv = (names.index(k) for k in ("ra", "dec", "vmag", "bv_color"))
    rows = []
    for l in lines[lines.index("<DATA>") + 1:]:
        c = l.split("|")
        if len(c) <= max(ra, dec, mag, bv) or not c[ra] or not c[mag]:
            continue
        rows.append((float(c[ra]), float(c[dec]), float(c[mag]), float(c[bv] or 0.5)))
    r = np.array(sorted(rows, key=lambda s: s[2]))
    a, d, tilt = np.radians(r[:, 0]), np.radians(r[:, 1]), math.radians(23.4393)
    X, Y, Z = np.cos(d) * np.cos(a), np.cos(d) * np.sin(a), np.sin(d)
    v = np.stack([X, Z * math.cos(tilt) - Y * math.sin(tilt), -(Y * math.cos(tilt) + Z * math.sin(tilt))], 1)
    out = np.zeros(len(r), np.dtype([("d", "<i2", 3), ("m", "u1"), ("c", "u1")]))
    out["d"] = np.round(v * 32767)
    out["m"] = np.clip((r[:, 2] + 1.5) / 9.5 * 255, 0, 255)               # magnitude -1.5 (brightest) to 8
    out["c"] = np.clip((r[:, 3] + 0.4) / 2.4 * 255, 0, 255)               # B-V -0.4 (blue) to 2 (red)
    out.tofile(os.path.join(OUT, "stars.bin"))
    print(f"[space] stars.bin {len(r)} stars, {out.nbytes / 1024:.0f} KB; brightest {r[0]}")


def asteroids():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    mat = bpy.data.materials.new("rock")
    rng = np.random.default_rng(7)
    for i in range(3):
        bm = bmesh.new()
        bmesh.ops.create_icosphere(bm, subdivisions=5, radius=1)
        squash = Vector((1, 0.62 + 0.13 * i, 0.74 - 0.08 * i))
        pits = [(Vector(rng.normal(size=3)).normalized(), rng.uniform(0.25, 0.7)) for _ in range(14)]
        for v in bm.verts:
            d = v.co.normalized()
            r = 1 + 0.38 * noise.noise(d * 1.1 + Vector((9 * i, 3, 1))) + 0.16 * noise.noise(d * 2.7 + Vector((1, 7 * i, 4))) + 0.05 * noise.noise(d * 7)
            for at, size in pits:                                        # craters: a bowl with a raised rim
                q = (d - at).length / size
                if q < 1.4:
                    r += size * (0.22 * (q * q - 1) if q < 1 else 0.1 * (1.4 - q) * (q - 1) * 4)
            v.co = Vector(a * b for a, b in zip(d * r, squash))
        me = bpy.data.meshes.new(f"rock-{i}")
        bm.to_mesh(me); bm.free()
        me.materials.append(mat)
        ob = bpy.data.objects.new(f"rock-{i}", me)
        bpy.context.collection.objects.link(ob)
        mod = ob.modifiers.new("d", "DECIMATE"); mod.ratio = 130 / len(me.polygons)
        big = max(v.co.length for v in me.vertices)
        for v in me.vertices:
            v.co /= big
        me.polygons.foreach_set("use_smooth", [True] * len(me.polygons))
    path = os.path.join(OUT, "asteroids.glb")
    bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", export_apply=True, export_texcoords=False, export_materials="NONE",
                              export_animations=False, export_meshopt_compression_enable=True)
    print(f"[space] asteroids.glb {os.path.getsize(path) / 1024:.0f} KB")


earth()
relief("moon-relief", load(os.path.join(SRC, "moon-height.jpg"))[:, :, 0], 1737e3, 0.30, "2k_moon.webp")
relief("mars-relief", np.fromfile(os.path.join(SRC, "mars-height.img"), ">i2").reshape(720, 1440), 3390e3, 0.22, "2k_mars.webp")
relief("mercury-relief", np.fromfile(os.path.join(SRC, "mercury-height.raw"), "<i2").reshape(512, 23040), 2440e3, 0.28, "2k_mercury.webp")
milky_way()
stars()
asteroids()
