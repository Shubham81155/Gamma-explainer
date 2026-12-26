"""Mesh building blocks. Coordinates are the app's board space (x right, y up, z towards the viewer).
Every vertex carries its own normal and UV: a bevelled box needs only 24 vertices and still catches the light on its edges."""
import math

import numpy as np


class Part:
    """One mesh with material slots. `at` shifts everything added inside a `with part.offset(...)` block."""

    def __init__(self, name):
        self.name, self.v, self.n, self.uv, self.f, self.m, self.mats = name, [], [], [], [], [], []
        self.o = np.zeros(3)

    def slot(self, mat):
        if mat not in self.mats:
            self.mats.append(mat)
        return self.mats.index(mat)

    def add(self, verts, normals, faces, mat, uvs=None):
        base, s = len(self.v), self.slot(mat)
        for i, p in enumerate(verts):
            self.v.append(tuple(np.asarray(p, float) + self.o))
            self.n.append(tuple(normals[i]))
            self.uv.append(tuple(uvs[i]) if uvs is not None else (0.5, 0.5))
        for f in faces:
            self.f.append(tuple(base + i for i in f))
            self.m.append(s)

    # ---- solids ----
    def box(self, pos, size, mat, bevel=0.04, uv=None, skip=()):
        """Bevelled box. `uv(x, y, z)` maps a point (part space) to texture space. `skip` drops faces nobody sees, e.g. ('-y',)."""
        h = np.asarray(size, float) / 2
        b = min(bevel, *(h * 0.9))
        verts, norms, faces, idx = [], [], [], {}
        for axis in range(3):
            for s in (-1, 1):
                a1, a2 = (axis + 1) % 3, (axis + 2) % 3
                for u in (-1, 1):
                    for w in (-1, 1):
                        p = np.zeros(3)
                        p[axis], p[a1], p[a2] = s * h[axis], u * (h[a1] - b), w * (h[a2] - b)
                        n = np.zeros(3)
                        n[axis] = s
                        c = [0, 0, 0]
                        c[axis], c[a1], c[a2] = s, u, w
                        idx[(axis, tuple(c))] = len(verts)
                        verts.append(p + pos)
                        norms.append(n)
        for axis in range(3):
            for s in (-1, 1):
                if f"{'-' if s < 0 else '+'}{'xyz'[axis]}" in skip:
                    continue
                a1, a2 = (axis + 1) % 3, (axis + 2) % 3
                ring = []
                for u, w in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
                    c = [0, 0, 0]
                    c[axis], c[a1], c[a2] = s, u, w
                    ring.append(idx[(axis, tuple(c))])
                faces.append(ring if s > 0 else ring[::-1])
        if b > 1e-4:
            for axis in range(3):                          # the 12 bevelled edges run along `axis`
                a1, a2 = (axis + 1) % 3, (axis + 2) % 3
                for u in (-1, 1):
                    for w in (-1, 1):
                        lo, hi = [0, 0, 0], [0, 0, 0]
                        lo[axis], hi[axis] = -1, 1
                        lo[a1] = hi[a1] = u
                        lo[a2] = hi[a2] = w
                        q = [idx[(a1, tuple(lo))], idx[(a1, tuple(hi))], idx[(a2, tuple(hi))], idx[(a2, tuple(lo))]]
                        faces.append(q if u * w < 0 else q[::-1])
            for c in ((x, y, z) for x in (-1, 1) for y in (-1, 1) for z in (-1, 1)):
                t = [idx[(a, c)] for a in range(3)]
                faces.append(t if c[0] * c[1] * c[2] > 0 else t[::-1])
        self.add(verts, norms, faces, mat, [uv(*p) for p in verts] if uv else None)

    def lathe(self, pos, profile, mat, seg=20, axis="y", cap=True):
        """Turn [(radius, height), ...] (bottom to top) about an axis. Each step has its own normals, so edges stay crisp."""
        verts, norms, faces = [], [], []
        for (r0, y0), (r1, y1) in zip(profile, profile[1:]):
            d = np.array([y1 - y0, r0 - r1], float)
            d /= np.linalg.norm(d) or 1
            base = len(verts)
            for i in range(seg):
                a = 2 * math.pi * i / seg
                c, s = math.cos(a), math.sin(a)
                verts += [(r0 * c, y0, r0 * s), (r1 * c, y1, r1 * s)]
                norms += [(d[0] * c, d[1], d[0] * s)] * 2
            for i in range(seg):
                j = (i + 1) % seg
                a, b, c, e = base + 2 * i, base + 2 * i + 1, base + 2 * j + 1, base + 2 * j
                if r0 < 1e-6:
                    faces.append((a, b, c))
                elif r1 < 1e-6:
                    faces.append((a, b, e))
                else:
                    faces.append((a, b, c, e))
        if cap and profile[-1][0] > 1e-6:
            r, y = profile[-1]
            base = len(verts)
            verts += [(r * math.cos(2 * math.pi * i / seg), y, r * math.sin(2 * math.pi * i / seg)) for i in range(seg)]
            norms += [(0, 1, 0)] * seg
            faces.append(tuple(base + i for i in reversed(range(seg))))
        turn = {"y": lambda p: p, "x": lambda p: (p[1], -p[0], p[2]), "z": lambda p: (p[0], -p[2], p[1])}[axis]
        self.add([np.add(turn(p), pos) for p in verts], [turn(n) for n in norms], faces, mat)

    def sweep(self, points, radius, mat, seg=10):
        """A round tube through points (heat pipes, levers)."""
        pts = [np.asarray(p, float) for p in points]
        verts, norms, faces = [], [], []
        up = None
        for i, p in enumerate(pts):
            t = pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]
            t /= np.linalg.norm(t)
            if up is None:
                up = np.array([0, 1, 0]) if abs(t[1]) < 0.9 else np.array([1, 0, 0])
            side = np.cross(t, up)
            side /= np.linalg.norm(side)
            up = np.cross(side, t)
            for k in range(seg):
                a = 2 * math.pi * k / seg
                n = side * math.cos(a) + up * math.sin(a)
                verts.append(p + n * radius)
                norms.append(n)
        for i in range(len(pts) - 1):
            for k in range(seg):
                a, b = i * seg + k, i * seg + (k + 1) % seg
                faces.append((a, a + seg, b + seg, b))
        for end, s in ((0, 1), (len(pts) - 1, -1)):
            ring = [end * seg + k for k in range(seg)]
            faces.append(tuple(ring if s > 0 else ring[::-1]))
        self.add(verts, norms, faces, mat)

    def sheet(self, grid, mat, thickness=0.0):
        """A smooth surface through a grid of points [rows][cols]; with thickness it gets a back and closed edges (fan blades)."""
        g = np.asarray(grid, float)
        rows, cols = g.shape[:2]
        du, dv = np.gradient(g, axis=1), np.gradient(g, axis=0)
        n = np.cross(dv, du)
        n /= np.linalg.norm(n, axis=2, keepdims=True)
        if n[..., 1].mean() < 0:
            n = -n
            order = lambda a, b, c, d: (d, c, b, a)
        else:
            order = lambda a, b, c, d: (a, b, c, d)
        quads = [order(i * cols + j, (i + 1) * cols + j, (i + 1) * cols + j + 1, i * cols + j + 1) for i in range(rows - 1) for j in range(cols - 1)]
        self.add(g.reshape(-1, 3), n.reshape(-1, 3), quads, mat)
        if thickness:
            back = g - n * thickness
            self.add(back.reshape(-1, 3), (-n).reshape(-1, 3), [q[::-1] for q in quads], mat)
            rim = [(0, j) for j in range(cols)] + [(i, cols - 1) for i in range(1, rows)] + [(rows - 1, j) for j in range(cols - 2, -1, -1)] + [(i, 0) for i in range(rows - 2, 0, -1)]
            c = g.mean(axis=(0, 1))
            v, nn, f = [], [], []
            for a, b in rim:
                o = g[a, b] - c
                o /= np.linalg.norm(o) or 1
                v += [g[a, b], back[a, b]]
                nn += [o, o]
            k = len(rim)
            for i in range(k):
                j = (i + 1) % k
                q = (2 * i, 2 * i + 1, 2 * j + 1, 2 * j)
                e = np.cross(v[q[1]] - v[q[0]], v[q[3]] - v[q[0]])
                f.append(q if np.dot(e, nn[2 * i]) > 0 else q[::-1])
            self.add(v, nn, f, mat)


def curve(points, n):
    """Centripetal Catmull-Rom through points: the same curve three.js uses for the pulses, so they stay on the copper."""
    p = [np.asarray(q, float) for q in points]
    p = [2 * p[0] - p[1]] + p + [2 * p[-1] - p[-2]]
    out = []
    for i in range(1, len(p) - 2):
        a, b, c, d = p[i - 1:i + 3]
        t0 = 0.0
        t1 = t0 + max(np.linalg.norm(b - a) ** 0.5, 1e-4)
        t2 = t1 + max(np.linalg.norm(c - b) ** 0.5, 1e-4)
        t3 = t2 + max(np.linalg.norm(d - c) ** 0.5, 1e-4)
        for k in range(n):
            t = t1 + (t2 - t1) * k / n
            a1 = (t1 - t) / (t1 - t0) * a + (t - t0) / (t1 - t0) * b
            a2 = (t2 - t) / (t2 - t1) * b + (t - t1) / (t2 - t1) * c
            a3 = (t3 - t) / (t3 - t2) * c + (t - t2) / (t3 - t2) * d
            b1 = (t2 - t) / (t2 - t0) * a1 + (t - t0) / (t2 - t0) * a2
            b2 = (t3 - t) / (t3 - t1) * a2 + (t - t1) / (t3 - t1) * a3
            out.append((t2 - t) / (t2 - t1) * b1 + (t - t1) / (t2 - t1) * b2)
    out.append(p[-2])
    return out
