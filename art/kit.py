# Modelling kit for the water world (Blender 5.3, headless). Everything is built as plain lists of points and faces
# with a colour per face: rgb = the surface's own colour (linear), a = kind (0 stone, 0.5 glazed tile, 1 gold) for the
# stone, or how loosely a leaf sways for the trees.
# Blender axes here: X right, Y away from the opening camera (the page's -z), Z up. Water surface at Z = 0.
import bpy, bmesh, math, random
from math import sin, cos, pi, sqrt
from mathutils import Vector


class Mesh:
    def __init__(self):
        self.v, self.f, self.c, self.sm = [], [], [], []

    def vert(self, p):
        self.v.append((float(p[0]), float(p[1]), float(p[2]))); return len(self.v) - 1

    def face(self, idx, col, smooth=False):
        """col: one colour for the face, or a list with one colour per corner."""
        per = isinstance(col[0], (tuple, list)); out, cc = [], []
        for n_, k in enumerate(idx):
            if not out or (k != out[-1]): out.append(k); cc.append(tuple(col[n_]) if per else None)
        if len(out) > 1 and out[0] == out[-1]: out.pop(); cc.pop()
        if len(out) < 3: return
        self.f.append(out); self.c.append(cc if per else tuple(col)); self.sm.append(smooth)

    def build(self, name, sharp_deg=38.0, cut_z=()):
        me = bpy.data.meshes.new(name)
        me.from_pydata(self.v, [], self.f)
        me.polygons.foreach_set('use_smooth', self.sm)
        att = me.color_attributes.new('albedo', 'FLOAT_COLOR', 'CORNER')
        flat = []
        for poly, c in zip(me.polygons, self.c):
            if isinstance(c, list):
                for q in c: flat.extend(q)
            else: flat.extend(list(c) * poly.loop_total)
        att.data.foreach_set('color', flat)
        me.update()
        if cut_z:
            # an edge at the waterline (and one below): the page moves each underwater point to where it is seen
            # through the water, so a face must not run from below the surface to above it
            bm = bmesh.new(); bm.from_mesh(me)
            for z in cut_z:
                bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], dist=1e-5, plane_co=(0, 0, z), plane_no=(0, 0, 1), clear_inner=False, clear_outer=False)
            bm.to_mesh(me); bm.free(); me.update()
        me.set_sharp_from_angle(angle=math.radians(sharp_deg))
        ob = bpy.data.objects.new(name, me)
        bpy.context.scene.collection.objects.link(ob)
        return ob


def shade(col, k):
    return (col[0] * k, col[1] * k, col[2] * k, col[3])


def lathe(m, profile, n, col, center=(0.0, 0.0), a0=0.0, a1=2 * pi, smooth=True):
    """Turn a profile [(r, z), ...] about the vertical through `center`. Walk the profile anticlockwise in the (r, z)
    plane (up the outside, in across the top, down the inside) and the faces look outward."""
    full = abs((a1 - a0) - 2 * pi) < 1e-6
    cols = n if full else n + 1
    cx, cy = center
    idx = []
    for (r, z) in profile:
        if r < 1e-6:
            k = m.vert((cx, cy, z)); idx.append([k] * cols)
        else:
            idx.append([m.vert((cx + r * cos(a0 + (a1 - a0) * j / n), cy + r * sin(a0 + (a1 - a0) * j / n), z)) for j in range(cols)])
    for i in range(len(profile) - 1):
        for j in range(n):
            j2 = (j + 1) % cols if full else j + 1
            c = col(i, j) if callable(col) else col
            m.face([idx[i][j], idx[i][j2], idx[i + 1][j2], idx[i + 1][j]], c, smooth)


def box(m, lo, hi, col, mapf=None, skip=()):
    """Axis box from lo to hi; with mapf(s, t, z) it is laid along a wall's own (along, across, up) axes."""
    f = mapf or (lambda s, t, z: (s, t, z))
    x0, y0, z0 = lo; x1, y1, z1 = hi
    p = [f(x0, y0, z0), f(x1, y0, z0), f(x1, y1, z0), f(x0, y1, z0), f(x0, y0, z1), f(x1, y0, z1), f(x1, y1, z1), f(x0, y1, z1)]
    k = [m.vert(q) for q in p]
    faces = {'bottom': [0, 3, 2, 1], 'top': [4, 5, 6, 7], 'front': [0, 1, 5, 4], 'back': [2, 3, 7, 6], 'left': [3, 0, 4, 7], 'right': [1, 2, 6, 5]}
    for name, q in faces.items():
        if name in skip: continue
        c = col(name) if callable(col) else col
        m.face([k[i] for i in q], c, False)


def ring_map(center, R, a0=0.0):
    """(along, across, up) on a circle: along = anticlockwise arc length, across = toward the middle."""
    cx, cy = center
    return lambda s, t, z: (cx + (R - t) * cos(a0 + s / R), cy + (R - t) * sin(a0 + s / R), z)


def line_map(o, d):
    """(along, across, up) on a straight run from o along the unit direction d; across = to the left of travel."""
    return lambda s, t, z: (o[0] + s * d[0] - t * d[1], o[1] + s * d[1] + t * d[0], z)


def strip_wall(m, mapf, samples, th, col, caps=(True, True), smooth_soffit=True, t0=0.0):
    """A wall of given thickness whose bottom and top edges follow samples [(s, z_lo, z_hi), ...]: arcades, bridges,
    rails. col(part, k) with part in front/back/top/bottom/cap."""
    C = (lambda part, k: col(part, k)) if callable(col) else (lambda part, k: col)
    vs = []
    for (s, lo, hi) in samples:
        vs.append((m.vert(mapf(s, t0 - th / 2, lo)), m.vert(mapf(s, t0 + th / 2, lo)), m.vert(mapf(s, t0 - th / 2, hi)), m.vert(mapf(s, t0 + th / 2, hi))))
    for k in range(len(samples) - 1):
        a, b = vs[k], vs[k + 1]
        if samples[k][2] - samples[k][1] < 1e-5 and samples[k + 1][2] - samples[k + 1][1] < 1e-5: continue
        m.face([a[0], b[0], b[2], a[2]], C('front', k))
        m.face([a[1], a[3], b[3], b[1]], C('back', k))
        m.face([a[2], b[2], b[3], a[3]], C('top', k))
        m.face([a[0], a[1], b[1], b[0]], C('bottom', k), smooth_soffit)
    if caps[0]: a = vs[0]; m.face([a[0], a[2], a[3], a[1]], C('cap', 0))
    if caps[1]: a = vs[-1]; m.face([a[0], a[1], a[3], a[2]], C('cap', len(samples) - 1))


def arch_samples(length, bays, pier, spring, rise, top, bottom, n=14, pointed=0.0):
    """Bottom and top edges of a wall with `bays` arched openings: solid piers of width `pier` between them going
    down to `bottom`, each arch springing at `spring` and rising `rise`. `top` may be a number or a function of s."""
    T = top if callable(top) else (lambda s: top)
    w = length / bays; a = (w - pier) / 2; out = []
    for b in range(bays):
        c = (b + 0.5) * w
        out.append((b * w, bottom, T(b * w)))
        out.append((c - a - 1e-3, bottom, T(c - a)))
        for i in range(n + 1):
            ph = pi * i / n; s = c - a * cos(ph)
            h = sin(ph) ** (1.0 - 0.35 * pointed) * (1.0 + pointed * 0.25 * (1 - abs(cos(ph))))
            out.append((s, spring + rise * h, T(s)))
        out.append((c + a + 1e-3, bottom, T(c + a)))
    out.append((length, bottom, T(length)))
    return out


def tube(m, pts, radii, n, col, smooth=True, cap=True):
    """A round bar through points, radius per point."""
    P = [Vector(p) for p in pts]; rings = []
    prev_u = None
    for i, p in enumerate(P):
        t = (P[min(i + 1, len(P) - 1)] - P[max(i - 1, 0)]).normalized()
        u = Vector((0, 0, 1)) if abs(t.z) < 0.95 else Vector((1, 0, 0))
        if prev_u is not None: u = prev_u
        s = t.cross(u).normalized(); u = s.cross(t).normalized(); prev_u = u
        r = radii[i] if hasattr(radii, '__len__') else radii
        rings.append([m.vert(p + (s * cos(2 * pi * j / n) + u * sin(2 * pi * j / n)) * r) for j in range(n)])
    for i in range(len(P) - 1):
        for j in range(n):
            j2 = (j + 1) % n
            m.face([rings[i][j], rings[i + 1][j], rings[i + 1][j2], rings[i][j2]], col(i, j) if callable(col) else col, smooth)
    if cap:
        c0 = col(0, 0) if callable(col) else col
        m.face(rings[0], c0); m.face(list(reversed(rings[-1])), c0)


_ICO = {}
def _ico(sub):
    if sub not in _ICO:
        bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=sub, radius=1.0)
        bm.verts.ensure_lookup_table()
        _ICO[sub] = ([v.co.copy() for v in bm.verts], [[v.index for v in f.verts] for f in bm.faces]); bm.free()
    return _ICO[sub]


def blob(m, c, r, col, rnd, sub=1, squash=(1, 1, 1), rough=0.16, smooth=True):
    """A lumpy ball: foliage, blossom, a finial's ball (rough = 0)."""
    vs, fs = _ico(sub); c = Vector(c); base = len(m.v)
    for v in vs:
        k = r * (1 + rough * (rnd.random() - 0.5) * 2)
        m.vert((c.x + v.x * k * squash[0], c.y + v.y * k * squash[1], c.z + v.z * k * squash[2]))
    for f in fs:
        m.face([base + i for i in f], col(len(m.f)) if callable(col) else col, smooth)


def petals(m, c, r, count, size, col, rnd, squash=(1, 1, 0.8), tilt=0.55, up=0.25, floor=-0.5):
    """A shell of small leaf-shaped cards over a heap: each faces roughly outward, so the baked light models the heap,
    and their edges break its outline. col(depth 0..1, height -1..1) -> rgba."""
    c = Vector(c)
    for _ in range(count):
        d = Vector((rnd.gauss(0, 1), rnd.gauss(0, 1), rnd.gauss(up, 1))).normalized()
        if d.z < floor: d.z = -d.z
        k = 0.80 + 0.30 * rnd.random()
        p = c + Vector((d.x * squash[0], d.y * squash[1], d.z * squash[2])) * r * k
        n = (d + Vector((rnd.gauss(0, tilt), rnd.gauss(0, tilt), rnd.gauss(0, tilt)))).normalized()
        u = n.cross(Vector((rnd.gauss(0, 1), rnd.gauss(0, 1), rnd.gauss(0, 1)))).normalized(); v = n.cross(u)
        s = size * (0.7 + 0.6 * rnd.random())
        q = [m.vert(p + u * s + n * s * 0.12), m.vert(p + v * s * 0.62), m.vert(p - u * s + n * s * 0.12), m.vert(p - v * s * 0.62)]
        m.face(q, col((k - 0.80) / 0.30, d.z), False)


def frame(center, yaw):
    """mapf for an object standing at `center` turned by yaw about the vertical: local (x, y, z) -> world."""
    c, s = cos(yaw), sin(yaw)
    return lambda x, y, z: (center[0] + x * c - y * s, center[1] + x * s + y * c, center[2] + z if len(center) > 2 else z)


# ---------- rock: limestone stacks, an arch, boulders ----------
def _h3(i, j, k, s=0):
    n = ((i * 73856093) ^ (j * 19349663) ^ (k * 83492791) ^ (s * 2654435761)) & 0xffffffff
    n = ((n ^ (n >> 13)) * 1274126177) & 0xffffffff
    return ((n ^ (n >> 16)) & 0xffff) / 65535.0


def vnoise(x, y, z, s=0):
    i, j, k = math.floor(x), math.floor(y), math.floor(z); fx, fy, fz = x - i, y - j, z - k
    fx, fy, fz = fx * fx * (3 - 2 * fx), fy * fy * (3 - 2 * fy), fz * fz * (3 - 2 * fz)
    def row(jj, kk): a, b = _h3(i, jj, kk, s), _h3(i + 1, jj, kk, s); return a + (b - a) * fx
    def face(kk): a, b = row(j, kk), row(j + 1, kk); return a + (b - a) * fy
    a, b = face(k), face(k + 1); return a + (b - a) * fz


def fbm(p, s=0, octaves=4):
    v, amp, f, tot = 0.0, 0.5, 1.0, 0.0
    for o in range(octaves): v += amp * vnoise(p[0] * f, p[1] * f, p[2] * f, s + o * 17); tot += amp; amp *= 0.5; f *= 2.07
    return v / tot


LIME_A, LIME_B = (0.86, 0.71, 0.49), (0.62, 0.49, 0.33)
MOSS_A, MOSS_B = (0.070, 0.23, 0.045), (0.20, 0.40, 0.08)
def _ss(a, b, x): k = min(1.0, max(0.0, (x - a) / (b - a))); return k * k * (3 - 2 * k)


def rock_skin(m, rings, centres, seed, R, top, green_z, rough=1.0, chute=None, apex=None):
    """Rings of points round a spine -> craggy rock. Each point is pushed along its spoke by layered noise: lumps,
    strata that step out and cut back, cracks, pits. Colour per point: tan limestone, darker where it is cut in, wet
    and weedy at the waterline, green wherever the rock looks up above green_z. chute = (dx, dy, z_lip): a groove
    for a waterfall. The rings must run anticlockwise seen from the spine's far end."""
    n = len(rings[0]); P = []; dis = []
    for ring, c in zip(rings, centres):
        row, drow = [], []
        for p in ring:
            e = (p - c); rr = e.length; e = e / max(rr, 1e-6); q = p / R
            d = 0.34 * (fbm(q * 1.15, seed) - 0.5) + 0.22 * (fbm(q * 3.4, seed + 3) - 0.5) + 0.09 * (fbm(q * 9.0, seed + 4, 2) - 0.5)
            st = p.z / max(1.1, 0.13 * top) + 2.6 * fbm(q * 0.55, seed + 7); f = st - math.floor(st)
            d += 0.12 * ((f / 0.78 if f < 0.78 else (1 - f) / 0.22) - 0.5)                      # ledges: out, then sharply back
            d -= 0.16 * max(0.0, 1 - abs(fbm((q.x * 2.4, q.y * 2.4, q.z * 0.45), seed + 11) - 0.5) * 11)   # cracks down the face
            d *= rough
            if chute:
                w = max(0.0, 1 - (math.acos(max(-1, min(1, e.x * chute[0] + e.y * chute[1]))) / 0.34) ** 2)
                d = d * (1 - 0.75 * w) + (-0.17 if p.z < chute[2] else 0.05) * w
            if p.z < -0.4: d = d * 0.4          # calmer under the sand line
            row.append(p + e * (d * R * min(1.0, rr / (0.25 * R)))); drow.append(d)
        P.append(row); dis.append(drow)
    nr = len(P); idx = [[m.vert(p) for p in row] for row in P]
    def colour(i, j):
        p = P[i][j]; a = P[i][(j + 1) % n] - P[i][(j - 1) % n]; b = P[min(i + 1, nr - 1)][j] - P[max(i - 1, 0)][j]
        nrm = a.cross(b); nz = nrm.z / max(nrm.length, 1e-9)
        t = fbm(p * (1.3 / max(R, 2.0)), seed + 5); k = (0.86 + 0.28 * fbm(p * 1.3, seed + 9, 2)) * (1 + 1.5 * dis[i][j])
        col = [(x + (y - x) * t) * k for x, y in zip(LIME_A, LIME_B)]
        if p.z < 0.5:
            w = min(1.0, (0.5 - p.z) / 0.5); wet = (0.30, 0.33, 0.23) if p.z > -0.15 else (0.52, 0.51, 0.40)
            col = [x + (y - x) * w * 0.85 for x, y in zip(col, wet)]
        g = fbm(p * (2.2 / max(R, 2.0)), seed + 13)
        green = _ss(0.30, 0.62, nz + 0.5 * (g - 0.5)) * _ss(-0.5, 0.5, (p.z - green_z) / max(1.0, 0.12 * top) + 3.0 * (g - 0.5))
        green = max(green, 0.55 * _ss(0.6, 0.85, nz) * _ss(1.0, 2.0, p.z))
        mk = fbm(p * 0.9, seed + 15, 2); moss = [x + (y - x) * mk for x, y in zip(MOSS_A, MOSS_B)]
        col = [x + (y - x) * green for x, y in zip(col, moss)]
        return (col[0], col[1], col[2], 0.0)
    C = [[colour(i, j) for j in range(n)] for i in range(nr)]
    for i in range(nr - 1):
        for j in range(n):
            j2 = (j + 1) % n
            m.face([idx[i][j], idx[i][j2], idx[i + 1][j2], idx[i + 1][j]], [C[i][j], C[i][j2], C[i + 1][j2], C[i + 1][j]], True)
    if apex is not None:
        a = m.vert(apex); ca = C[-1][0]
        for j in range(n): m.face([idx[-1][j], idx[-1][(j + 1) % n], a], [C[-1][j], C[-1][(j + 1) % n], ca], True)


def rock_stack(m, c, R, H, seed, bottom, chute=None, boulder=False):
    """A sea stack standing at c = (x, y): undercut at the waterline, bulging above, a nearly flat top."""
    rnd = random.Random(seed); n = max(14, min(96, int(2 * pi * R / 0.55))); p1, p2 = rnd.uniform(0, 6.28), rnd.uniform(0, 6.28)
    def rf(z):
        if boulder: return 1.06 if z < 0 else max(0.05, 1 - (z / H) ** 2) ** 0.62
        if z < -0.5: f = 1.10
        elif z < 0.0: f = 1.10 - 0.18 * (z + 0.5) / 0.5
        elif z < 0.8: f = 0.92
        elif z < 2.4: f = 0.92 + 0.08 * (z - 0.8) / 1.6
        else: f = 1.0 + 0.06 * sin(pi * (z - 2.4) / max(H - 2.4, 0.1))
        zr = H - z
        return f * (0.80 + 0.20 * sqrt(max(zr, 0.0) / 0.8)) if zr < 0.8 else f
    zs = []; z = bottom; step = max(0.22 if boulder else 0.45, H / 44)
    while z < H - 1e-3: zs.append(z); z += step
    if not boulder: zs.append(H)
    prof = [(zz, rf(zz), 1.0) for zz in zs]
    if not boulder: prof += [(H + 0.30 * (1 - f * f), rf(H) * f, f) for f in (0.84, 0.62, 0.38, 0.14)]
    else: prof += [(H * (1 - 0.02 * k), rf(H * 0.985) * f, f) for k, f in ((1, 0.6), (0, 0.25))]
    rings, cs = [], []
    for (zz, f, top_f) in prof:
        ring = []
        for j in range(n):
            a = 2 * pi * j / n; lob = 1 + (0.16 * sin(2 * a + p1) + 0.09 * sin(3 * a + p2)) * (0.5 if boulder else 1.0)
            if chute: lob = 1 + (lob - 1) * (1 - max(0.0, 1 - (math.acos(max(-1, min(1, cos(a) * chute[0] + sin(a) * chute[1]))) / 0.7) ** 2))
            ring.append(Vector((c[0] + R * f * lob * cos(a), c[1] + R * f * lob * sin(a), zz)))
        rings.append(ring); cs.append(Vector((c[0], c[1], zz)))
    rock_skin(m, rings, cs, seed, R, H, 1e9 if boulder else H * 0.45, rough=0.45 if boulder else 1.0, chute=chute,
              apex=(c[0], c[1], H + (0.0 if boulder else 0.31)))


def rock_arch(m, c, R, H, span, seed, bottom):
    """Two legs and the bridge of rock between them, along local x. Returns the spine of the span (for planting)."""
    z0 = 1.5; path, rad = [], []
    for k in range(int((z0 - bottom) / 0.5) + 1):
        z = bottom + k * 0.5; path.append(Vector((-span, 0, z))); rad.append(R * (1.12 if z < -0.4 else 0.93 if z < 0.9 else 1.0))
    na = 44; hc = H - 0.74 * R - z0
    for k in range(1, na):
        th = pi * k / na; path.append(Vector((-span * cos(th), 0, z0 + hc * sin(th) ** 0.85))); rad.append(R * (1 - 0.26 * sin(th)))
    for k in range(int((z0 - bottom) / 0.5), -1, -1):
        z = bottom + k * 0.5; path.append(Vector((span, 0, z))); rad.append(R * (1.12 if z < -0.4 else 0.93 if z < 0.9 else 1.0))
    n = max(20, int(2 * pi * R / 0.55)); rings = []; prev_u = None; rnd = random.Random(seed); p1 = rnd.uniform(0, 6.28)
    for i, p in enumerate(path):
        t = (path[min(i + 1, len(path) - 1)] - path[max(i - 1, 0)]).normalized()
        u = Vector((1, 0, 0)) if prev_u is None else prev_u
        s_ = t.cross(u).normalized(); u = s_.cross(t).normalized(); prev_u = u
        rings.append([Vector((c[0], c[1], 0)) + p + (s_ * cos(2 * pi * j / n) * 1.18 - u * sin(2 * pi * j / n)) * rad[i] * (1 + 0.12 * sin(2 * (2 * pi * j / n) + p1 + i * 0.07)) for j in range(n)])
    cs = [Vector((c[0], c[1], 0)) + p for p in path]
    rock_skin(m, rings, cs, seed, R, H, H * 0.55, rough=0.85)
    return [(cc, r) for cc, r in zip(cs, rad)]
