# Builds the water world's models and bakes their light.
#   Blender -b --factory-startup --python art/build.py -- [--preview out.png] [--bake] [--size 4096] [--samples 192]
# Output: art/world.blend, public/models/world.glb (stone "arch", balusters "det", trees "veg", two boats),
#         public/models/world_lm.webp (the light map), public/models/world.json.
# Positions come from src/layout.json (page axes: x right, y up, z toward the camera). Blender: (x, -z, y).
import bpy, bmesh, sys, os, json, math, random, time
from math import sin, cos, pi, sqrt, atan2, radians, degrees
from mathutils import Vector
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(HERE)
sys.path.insert(0, HERE)
import importlib, kit
importlib.reload(kit)
from kit import petals, rock_stack, rock_arch, rock_skin, Mesh, lathe, box, ring_map, line_map, strip_wall, arch_samples, tube, blob, frame, shade, LIME_A

ARGS = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
def opt(k, d=None):
    return ARGS[ARGS.index(k) + 1] if k in ARGS else d

L = json.load(open(os.path.join(ROOT, 'src', 'layout.json')))
PAD = L['pad']; BOTTOM = -(PAD + 0.35)          # everything standing in the water goes a little into the sand
def node(n): return (L[n]['x'], -L[n]['z']) if isinstance(n, str) else (n[0], -n[1])

# ---------- colours (linear) ----------
STONE = (0.83, 0.77, 0.665, 0.0); STONE_D = (0.71, 0.645, 0.54, 0.0); STONE_L = (0.89, 0.84, 0.75, 0.0)
GOLD = (1.0, 0.66, 0.20, 1.0)
TEAL = (0.035, 0.40, 0.40, 0.5); AQUA = (0.10, 0.60, 0.58, 0.5); DEEP = (0.02, 0.24, 0.34, 0.5); MINT = (0.36, 0.78, 0.72, 0.5)
NAVY = (0.03, 0.10, 0.26, 0.0); SOIL = (0.10, 0.07, 0.05, 0.0); POOL = (0.20, 0.72, 0.78, 0.5)
BARK = (0.17, 0.11, 0.075, 0.0)
PINKS = [(0.86, 0.07, 0.32), (0.93, 0.16, 0.44), (0.96, 0.33, 0.58), (0.98, 0.55, 0.72), (0.80, 0.05, 0.40)]
GREENS = [(0.07, 0.24, 0.06), (0.11, 0.33, 0.08), (0.05, 0.18, 0.06)]
CYP = [(0.022, 0.095, 0.040), (0.032, 0.125, 0.050), (0.018, 0.075, 0.038)]

def hsh(i, j=0, k=0):
    n = (i * 73856093) ^ (j * 19349663) ^ (k * 83492791); n = (n ^ (n >> 13)) * 1274126177
    return ((n ^ (n >> 16)) & 0xffff) / 65535.0
def var(col, h, amt=0.05):
    k = 1 + amt * (h - 0.5) * 2; return (col[0] * k, col[1] * k, col[2] * k, col[3])
def tile(i, j, seed=0):
    h = hsh(i, j, seed); base = TEAL if h < 0.46 else AQUA if h < 0.78 else DEEP if h < 0.93 else MINT
    return var(base, hsh(j, i, seed + 7), 0.14)
def stone(i, j=0, seed=0, amt=0.045): return var(STONE, hsh(i, j, seed), amt)
def run(length, step=0.5):
    n = max(1, int(math.ceil(length / step))); return [length * k / n for k in range(n + 1)]


# ---------- parts ----------
def column(m, x, y, z0, h, r, n=14):
    """Base, shaft with a slight swelling, gold collars, a flared capital and its square slab. Top at z0 + h."""
    prof = [(r * 1.75, z0), (r * 1.75, z0 + 0.10), (r * 1.42, z0 + 0.13), (r * 1.52, z0 + 0.20), (r * 1.20, z0 + 0.27), (r * 1.10, z0 + 0.36),
            (r * 1.0, z0 + 0.40), (r * 1.03, z0 + h * 0.36), (r * 0.86, z0 + h - 0.62), (r * 0.96, z0 + h - 0.60), (r * 0.96, z0 + h - 0.50),
            (r * 0.86, z0 + h - 0.48), (r * 1.05, z0 + h - 0.36), (r * 1.62, z0 + h - 0.16), (r * 1.70, z0 + h - 0.12)]
    gold = {4, 5, 9, 10}
    lathe(m, prof, n, lambda i, j: GOLD if i in gold else stone(int(x * 7 + y * 3), i, 3), center=(x, y))
    a = r * 1.85
    box(m, (x - a, y - a, z0 + h - 0.12), (x + a, y + a, z0 + h), STONE_L)
    box(m, (x - r * 1.9, y - r * 1.9, z0 - 0.0), (x + r * 1.9, y + r * 1.9, z0 + 0.05), STONE_D, skip=('bottom',))


def finial(m, x, y, z, f=1.0):
    prof = [(0.50 * f, z - 0.12 * f), (0.56 * f, z + 0.02 * f), (0.34 * f, z + 0.14 * f), (0.20 * f, z + 0.26 * f)]
    zc = z + 0.62 * f; rb = 0.40 * f
    prof += [(rb * sin(a), zc - rb * cos(a)) for a in [pi * k / 9 for k in range(2, 8)]]
    prof += [(0.13 * f, z + 1.02 * f), (0.20 * f, z + 1.16 * f), (0.12 * f, z + 1.32 * f), (0.07 * f, z + 1.45 * f), (0.0, z + 2.05 * f)]
    lathe(m, prof, 14, GOLD)


def dome(m, c, zb, R, n, rings, seed, nrib=16, Ri=None):
    """A slightly tall dome of small glazed tiles with gold ribs, a gold foot ring and collar; deep blue inside."""
    H = 1.10 * R; z1 = zb + 0.30
    prof = [(R + 0.10, zb), (R + 0.10, zb + 0.10), (R + 0.02, zb + 0.14), (R + 0.02, z1)]
    phis = [(pi / 2 - 0.085) * k / rings for k in range(rings + 1)]
    curve = [(R * cos(p), z1 + H * sin(p)) for p in phis]
    prof += curve[1:]
    rt, zt = curve[-1]
    prof += [(rt + 0.06, zt + 0.02), (rt + 0.06, zt + 0.16), (0.0, zt + 0.16)]
    def col(i, j):
        if i < 3: return GOLD if i != 1 else var(GOLD, 0.2, 0.2)
        if i >= 3 + rings: return GOLD
        t = (i - 3) / max(1, rings - 1); h = hsh(i, j, seed)
        base = tuple(a + (b - a) * t ** 0.8 for a, b in zip((0.028, 0.30, 0.36), (0.10, 0.60, 0.57))) + (0.5,)
        if h > 0.94: base = tuple(a + (b - a) * 0.35 for a, b in zip(base, MINT))
        elif h < 0.08: base = tuple(a + (b - a) * 0.40 for a, b in zip(base, DEEP))
        return var(base, hsh(j, i, seed + 7), 0.07)
    lathe(m, prof, n, col)
    for k in range(nrib):
        a = 2 * pi * (k + 0.5) / nrib
        pts = [(c[0] + (r + 0.035) * cos(a), c[1] + (r + 0.035) * sin(a), z) for (r, z) in [(R, z1 - 0.02)] + curve[1:]]
        tube(m, pts, [0.075] * (len(pts) - 3) + [0.06, 0.05, 0.04], 6, GOLD, cap=False)
    Ri = Ri or R - 0.28
    inner = [(0.0, zt - 0.25)] + [(Ri * cos(p), zb - 0.04 + (H - 0.1) * sin(p)) for p in reversed(phis)] + [(Ri, zb - 0.10)]
    lathe(m, inner, n // 2, lambda i, j: var(NAVY, hsh(i, j, seed), 0.25))
    return zt + 0.16


def shift(m, n0, c):
    """Move every point added since n0 by c (parts are written round the origin, then set in place)."""
    for k in range(n0, len(m.v)):
        v = m.v[k]; m.v[k] = (v[0] + c[0], v[1] + c[1], v[2] + (c[2] if len(c) > 2 else 0.0))


def rotunda(m, c, zf, rc, ncol, ch, cr, dome_R, a0, seed, tiles_n=96, rings=20, fin=1.0, wall=0.55):
    """Ring of columns carrying round arches, a tiled frieze under a cornice, and the dome."""
    n0 = len(m.v)
    for k in range(ncol):
        a = a0 + 2 * pi * k / ncol; column(m, rc * cos(a), rc * sin(a), zf, ch, cr)
    zc = zf + ch; w = 2 * pi * rc / ncol; pier = cr * 3.9; rise = (w - pier) / 2 * 1.0; zt = zc + rise + 0.42
    strip_wall(m, ring_map((0, 0), rc, a0), arch_samples(2 * pi * rc, ncol, pier, zc, rise, zt, zc, n=14), wall,
               lambda part, k: stone(k // 3, 1, seed) if part != 'bottom' else var(STONE_L, hsh(k, 2, seed), 0.03), caps=(False, False))
    ro, ri = rc + wall / 2 + 0.10, rc - wall / 2 - 0.10; s = fin
    prof = [(ri, zt + 0.97 * s), (ri, zt), (ro, zt), (ro, zt + 0.22 * s), (ro + 0.04, zt + 0.24 * s), (ro + 0.04, zt + 0.70 * s),
            (ro + 0.26 * s, zt + 0.80 * s), (ro + 0.31 * s, zt + 0.84 * s), (ro + 0.31 * s, zt + 0.97 * s), (dome_R, zt + 0.97 * s)]
    nf = ncol * 14
    def ecol(i, j):
        if i == 4: return GOLD if j % 7 == 0 else tile(j, 0, seed + 5)
        if i in (3, 6): return GOLD
        return stone(j // 4, i, seed + 9, 0.03)
    lathe(m, prof, nf, ecol)
    top = dome(m, (0, 0), zt + 0.97 * s, dome_R, tiles_n, rings, seed, Ri=ri + 0.03)
    finial(m, 0, 0, top, fin)
    shift(m, n0, c)
    return zt


def baluster(det, x, y, z0, h):
    prof = [(0.078, 0.0), (0.078, 0.05), (0.046, 0.10), (0.088, 0.30), (0.050, 0.70), (0.072, 0.90), (0.072, 1.0)]
    lathe(det, [(r, z0 + z * h) for r, z in prof], 6, STONE, center=(x, y))


def balustrade(m, det, mapf, length, z0, h=0.80, post_every=2.8, t0=0.0, posts=(True, True), balls=True):
    """Foot rail, hand rail, turned balusters and square posts with gold balls. z0 may follow the deck (a function)."""
    Z = z0 if callable(z0) else (lambda s: z0)
    if length < 0.5: return
    ss = run(length, 0.45)
    strip_wall(m, mapf, [(s, Z(s), Z(s) + 0.085) for s in ss], 0.24, STONE_D, t0=t0)
    strip_wall(m, mapf, [(s, Z(s) + h - 0.11, Z(s) + h) for s in ss], 0.30, STONE_L, t0=t0)
    np_ = max(1, int(round(length / post_every))); ps = [length * k / np_ for k in range(np_ + 1)]
    for k, s in enumerate(ps):
        if (k == 0 and not posts[0]) or (k == np_ and not posts[1]): continue
        box(m, (s - 0.17, t0 - 0.17, Z(s)), (s + 0.17, t0 + 0.17, Z(s) + h + 0.12), STONE, mapf=mapf, skip=('bottom',))
        box(m, (s - 0.20, t0 - 0.20, Z(s) + h + 0.12), (s + 0.20, t0 + 0.20, Z(s) + h + 0.17), STONE_L, mapf=mapf)
        if balls: blob(m, mapf(s, t0, Z(s) + h + 0.31), 0.15, GOLD, random.Random(1), sub=2, rough=0.0)
    for k in range(np_):
        a, b = ps[k] + 0.17, ps[k + 1] - 0.17; nb = max(1, int(round((b - a) / 0.30)))
        for q in range(nb):
            s = a + (q + 0.5) * (b - a) / nb; p = mapf(s, t0, Z(s) + 0.085); baluster(det, p[0], p[1], p[2], h - 0.195)


def arc_gaps(gaps, n=1440):
    """Angles round a deck that stay open (list of (centre, half-width)) -> the arcs in between, as (start, span)."""
    open_ = [False] * n
    for a, w in gaps:
        for k in range(int(math.floor((a - w) / (2 * pi) * n)), int(math.ceil((a + w) / (2 * pi) * n)) + 1): open_[k % n] = True
    if not any(open_): return [(0.0, 2 * pi)]
    start = next(k for k in range(n) if open_[k] and not open_[(k + 1) % n]) + 1; out = []; k = 0
    while k < n:
        if not open_[(start + k) % n]:
            j = k
            while j < n and not open_[(start + j) % n]: j += 1
            out.append((2 * pi * ((start + k) % n) / n, 2 * pi * (j - k) / n)); k = j
        else: k += 1
    return out


def sector_cap(m, c, r0, r1, z0, z1, a, sign, col):
    p = lambda r, z: m.vert((c[0] + r * cos(a), c[1] + r * sin(a), z))
    q = [p(r0, z0), p(r1, z0), p(r1, z1), p(r0, z1)]
    m.face(q if sign < 0 else list(reversed(q)), col)


def profile_cap(m, c, prof, r_in, r_wall, a, sign, col):
    """Closes the end of a part-turned lathe: the flat wall from r_in to r_wall, plus every band and lip of the profile
    that stands proud of r_wall. Left open, those ends show the dark inside as thin black slots that flicker."""
    P = lambda r, z: m.vert((c[0] + r * cos(a), c[1] + r * sin(a), z))
    put = lambda pts: (lambda q: m.face(q if sign < 0 else list(reversed(q)), col))([P(*p) for p in pts])
    put([(r_in, prof[0][1]), (r_wall, prof[0][1]), (r_wall, prof[-1][1]), (r_in, prof[-1][1])])
    for (ra, za), (rb, zb) in zip(prof, prof[1:]):
        if abs(zb - za) < 1e-6 or max(ra, rb) <= r_wall + 1e-6: continue
        pts = [(r_wall, za)] + ([(ra, za)] if ra > r_wall + 1e-6 else []) + ([(rb, zb)] if rb > r_wall + 1e-6 else []) + [(r_wall, zb)]
        if len(pts) >= 3: put(pts)


def planter(m, c, yaw, w, d, z0, h, seed):
    f = frame((c[0], c[1], 0.0), yaw)
    n = max(2, int(round(w / 0.4))); nd = max(2, int(round(d / 0.4)))
    box(m, (-w / 2 - 0.06, -d / 2 - 0.06, z0), (w / 2 + 0.06, d / 2 + 0.06, z0 + 0.10), STONE_D, mapf=f, skip=('bottom',))
    for k in range(n):       # tiled faces, front and back
        x0, x1 = -w / 2 + w * k / n, -w / 2 + w * (k + 1) / n
        box(m, (x0, -d / 2, z0 + 0.10), (x1, d / 2, z0 + h - 0.10), lambda part: tile(k, 1 if part == 'front' else 2, seed) if part in ('front', 'back') else STONE, mapf=f, skip=('bottom', 'top', 'left', 'right'))
    for k in range(nd):
        y0, y1 = -d / 2 + d * k / nd, -d / 2 + d * (k + 1) / nd
        box(m, (-w / 2, y0, z0 + 0.10), (w / 2, y1, z0 + h - 0.10), lambda part: tile(k, 3 if part == 'left' else 4, seed), mapf=f, skip=('bottom', 'top', 'front', 'back'))
    box(m, (-w / 2 - 0.09, -d / 2 - 0.09, z0 + h - 0.10), (w / 2 + 0.09, d / 2 + 0.09, z0 + h), STONE_L, mapf=f)
    box(m, (-w / 2 + 0.12, -d / 2 + 0.12, z0 + h - 0.02), (w / 2 - 0.12, d / 2 - 0.12, z0 + h + 0.015), SOIL, mapf=f, skip=('bottom',))
    return z0 + h


def pot(m, x, y, z0, r=0.42, h=0.62, seed=0):
    prof = [(r * 0.62, z0), (r * 0.70, z0 + 0.05), (r * 1.0, z0 + h * 0.62), (r * 0.94, z0 + h * 0.9), (r * 1.06, z0 + h * 0.93), (r * 1.06, z0 + h), (r * 0.86, z0 + h), (r * 0.86, z0 + h - 0.05), (0.0, z0 + h - 0.05)]
    lathe(m, prof, 14, lambda i, j: tile(j // 2, i, seed) if i == 2 else SOIL if i >= 7 else STONE_L, center=(x, y))
    return z0 + h - 0.05


# ---------- trees ----------
def cypress(veg, x, y, z0, H, R, seed):
    """A dark flame of a tree: narrow, a little ragged, streaked up its height."""
    rnd = random.Random(seed); n = 14; rows = 13
    tube(veg, [(x, y, z0), (x, y, z0 + H * 0.14)], [0.07, 0.06], 6, BARK)
    idx = []; wob = [rnd.uniform(0, 6.28) for _ in range(4)]
    for i in range(rows + 1):
        t = i / rows; r = (t + 0.02) ** 0.42 * (1 - t) ** 0.62 / 0.56
        if i == rows: k = veg.vert((x + 0.04 * R * sin(wob[0]), y + 0.04 * R * cos(wob[0]), z0 + H)); idx.append([k] * n); continue
        row = []
        for j in range(n):
            a = 2 * pi * (j + 0.5 * (i % 2)) / n + t * 1.3
            rr = R * r * (0.86 + 0.20 * rnd.random() + 0.10 * sin(a * 3 + wob[1] + t * 5) + 0.06 * sin(a * 5 + wob[2]))
            row.append(veg.vert((x + rr * cos(a), y + rr * sin(a), z0 + H * (0.07 + 0.93 * t) + 0.03 * H * (rnd.random() - 0.5))))
        idx.append(row)
    for i in range(rows):
        for j in range(n):
            j2 = (j + 1) % n; c = CYP[(j + i // 2) % 3]; k = 0.85 + 0.35 * rnd.random()
            veg.face([idx[i][j], idx[i][j2], idx[i + 1][j2], idx[i + 1][j]], (c[0] * k, c[1] * k, c[2] * k, 0.10 + 0.45 * i / rows), True)


def pink(rnd, depth, hz, green=0.0):
    """Blossom colour: paler at the tips and on top, deeper inside and underneath."""
    if rnd.random() < green: c = GREENS[rnd.randrange(3)]; k = 0.9 + 0.5 * rnd.random(); return (c[0] * k, c[1] * k, c[2] * k, 0.7)
    t = min(1.0, max(0.0, 0.25 + 0.45 * depth + 0.22 * hz + rnd.gauss(0, 0.16)))
    lo, mid, hi = (0.70, 0.045, 0.27), (0.93, 0.17, 0.45), (0.985, 0.50, 0.70)
    c = [a + (b - a) * (t * 2) for a, b in zip(lo, mid)] if t < 0.5 else [a + (b - a) * (t * 2 - 1) for a, b in zip(mid, hi)]
    return (c[0], c[1], c[2], 0.55 + 0.45 * depth)


def blossom(veg, x, y, z0, H, seed, spread=0.50, green=0.07, lumps=20, florets=5200):
    """A small flowering tree: a bent trunk, a few boughs, and layered pads of blossom, each a cloud of petals round
    a dark heart."""
    rnd = random.Random(seed); lean = Vector((rnd.uniform(-0.25, 0.25), rnd.uniform(-0.25, 0.25), 0))
    base = Vector((x, y, z0)); fork = base + Vector((lean.x * H, lean.y * H, H * 0.42))
    tube(veg, [base, base + Vector((lean.x * 0.35 * H, lean.y * 0.2 * H, H * 0.2)), fork], [0.050 * H, 0.040 * H, 0.032 * H], 8, BARK)
    tips = []; nb = 4 + rnd.randrange(2)
    for k in range(nb):
        a = 2 * pi * (k + rnd.random() * 0.6) / nb; out = spread * H * (0.65 + 0.5 * rnd.random())
        tip = fork + Vector((out * cos(a), out * sin(a), H * (0.30 + 0.28 * rnd.random())))
        mid = fork.lerp(tip, 0.5) + Vector((0, 0, H * 0.10))
        tube(veg, [fork, mid, tip], [0.028 * H, 0.020 * H, 0.010 * H], 5, BARK[:3] + (0.05,), cap=False)
        tips += [tip, mid.lerp(tip, 0.55)]
    tips.append(fork + Vector((0, 0, H * 0.52)))
    heaps = []
    for k in range(lumps):
        t = tips[k % len(tips)]; r = H * (0.095 + 0.07 * rnd.random())
        p = t + Vector((rnd.gauss(0, 0.085) * H, rnd.gauss(0, 0.085) * H, rnd.gauss(0.03, 0.045) * H))
        blob(veg, p, r * 0.72, (0.50, 0.03, 0.20, 0.4), rnd, sub=2, squash=(1, 1, 0.62), rough=0.2); heaps.append((p, r))
    tot = sum(r * r for _, r in heaps)
    for p, r in heaps:
        petals(veg, p, r, int(florets * r * r / tot), H * 0.030, lambda d, hz: pink(rnd, d, hz, green), rnd, squash=(1, 1, 0.66))


def shrub(veg, x, y, z0, R, seed, pinks=0.35, count=170, leaf_size=0.085, lumps=5):
    rnd = random.Random(seed)
    def leaf(d, hz):
        if rnd.random() < pinks * (0.4 + 0.6 * d): return pink(rnd, d, hz)
        c = GREENS[rnd.randrange(3)]; k = 0.8 + 0.9 * d * rnd.random() + 0.3 * max(hz, 0); return (c[0] * k, c[1] * k, c[2] * k, 0.6)
    for k in range(lumps):
        a = rnd.uniform(0, 2 * pi); d = R * 0.35 * rnd.random(); p = (x + d * cos(a), y + d * sin(a), z0 + R * (0.45 + 0.2 * rnd.random()))
        blob(veg, p, R * 0.42, tuple(v * 0.5 for v in GREENS[2]) + (0.3,), rnd, sub=1, squash=(1, 1, 0.8), rough=0.12)
        petals(veg, p, R * 0.60, count, R * leaf_size, leaf, rnd, floor=-0.2)


def leafy(rnd, d, hz):
    c = GREENS[rnd.randrange(3)]; k = 0.9 + 1.0 * d * rnd.random() + 0.35 * max(hz, 0); return (c[0] * k, c[1] * k * 1.1, c[2] * k, 0.6)


def drape(veg, pts, seed, n=60, size=0.20, hang=1.2, col=None, heart=(0.48, 0.03, 0.20, 0.4), leaf=0.055, per=34):
    """Bougainvillea (or, with col=leafy, creeper) spilling over an edge: sprays of petals along a line, thinning as they hang."""
    rnd = random.Random(seed); P = [Vector(p) for p in pts]; col = col or (lambda r, dd, hz: pink(r, dd, hz, 0.10))
    for k in range(n):
        u = rnd.random() * (len(P) - 1); i = int(u); p = P[i].lerp(P[min(i + 1, len(P) - 1)], u - i)
        d = rnd.random() ** 1.7 * hang; r = size * (1.5 - 0.8 * d / hang) * (0.7 + 0.6 * rnd.random())
        q = p + Vector((rnd.gauss(0, 0.14), rnd.gauss(0, 0.14), 0.12 - d))
        if d < hang * 0.5: blob(veg, q, r * 0.6, heart, rnd, sub=1, squash=(1, 1, 0.8), rough=0.2)
        petals(veg, q, r, per, leaf, lambda dd, hz: col(rnd, dd, hz), rnd, squash=(1, 1, 0.9), floor=-0.9)


# ---------- the main pavilion ----------
def main_pavilion(m, det, veg):
    P = L['main']; c = node('main'); R = P['rTop']; deck = P['deck']; rnd = random.Random(4)
    toward = lambda n: atan2(node(n)[1] - c[1], node(n)[0] - c[0])
    a_bridge = toward('p1')
    ST0, ST1 = radians(208), radians(364)          # the stair fan faces the camera and the open lagoon to the right
    TE0, TE1 = radians(136), radians(208)          # the planted terrace, front left
    riser, tread = 0.185, 0.44
    ns = int(round((deck - BOTTOM) / riser)); riser = (deck - BOTTOM) / ns
    # drum and deck
    lathe(m, [(R, BOTTOM), (R, deck - 0.34), (R + 0.07, deck - 0.30), (R + 0.07, deck - 0.05), (R, deck)], 120, lambda i, j: stone(j // 3, i, 1))
    radii = [R, R - 0.55, R - 0.70, R - 1.25, R - 1.9, R - 2.5, R - 3.1, 3.7, 3.1, 2.75, 2.6, 0.0]
    def deck_col(i, j):
        if i in (1, 8): return GOLD if j % 6 == 0 else tile(j, i, 2)
        return var(STONE if (i + j // 4) % 2 else STONE_D, hsh(i, j // 4, 3), 0.04)
    lathe(m, [(r, deck) for r in radii], 120, deck_col)
    # stairs: a fan of steps that carries on down under the water
    prof = [(R + ns * tread, BOTTOM)]
    r, z = R + ns * tread, BOTTOM
    for k in range(ns):
        z += riser; prof.append((r, z)); r -= tread; prof.append((r, z))
    nseg = 150
    lathe(m, prof, nseg, lambda i, j: var(STONE_L if i % 2 else STONE, hsh(i, j // 5, 5), 0.05), a0=ST0, a1=ST1)
    for a, sgn in ((ST0, -1), (ST1, 1)):   # cheek walls close the fan's ends, stepping down with it
        d = (cos(a), sin(a)); o = (c[0] + (R - 0.35) * d[0], c[1] + (R - 0.35) * d[1])
        top = lambda s: deck + 0.62 - max(0.0, s - 0.9) * riser / tread
        ss = run(ns * tread + 0.35, 0.44)
        n0 = len(m.v)
        strip_wall(m, line_map((0, 0), d), [(s, BOTTOM, max(top(s), BOTTOM + 0.05)) for s in ss], 0.5, lambda part, k: stone(k, 2, 6) if part != 'top' else STONE_L, t0=0.22 * sgn)   # 3 cm past the fan's end plane: the terrace's end wall lies in that plane, and two faces in one plane flicker
        shift(m, n0, o)
        px = (o[0] + 0.45 * d[0] - sgn * 0.25 * d[1], o[1] + 0.45 * d[1] + sgn * 0.25 * d[0])
        box(m, (px[0] - 0.36, px[1] - 0.36, deck - 0.1), (px[0] + 0.36, px[1] + 0.36, deck + 1.0), STONE, skip=('bottom',))
        box(m, (px[0] - 0.42, px[1] - 0.42, deck + 1.0), (px[0] + 0.42, px[1] + 0.42, deck + 1.07), STONE_L)
        blob(m, (px[0], px[1], deck + 1.30), 0.24, GOLD, rnd, sub=2, rough=0.0)
    # the terrace
    Rt = R + 4.7; zt = deck - 0.5
    tp = [(Rt, BOTTOM), (Rt, 0.16), (Rt + 0.03, 0.18), (Rt + 0.03, 0.56), (Rt, 0.58), (Rt, zt - 0.10), (Rt + 0.08, zt - 0.08), (Rt + 0.08, zt), (R - 0.1, zt)]
    lathe(m, tp, 44, lambda i, j: (GOLD if j % 4 == 0 else tile(j, 0, 11)) if i == 3 else var(STONE if (i < 8 or (j // 3) % 2) else STONE_D, hsh(i, j // 3, 12), 0.04), a0=TE0, a1=TE1)
    for a, sgn in ((TE0, -1), (TE1, 1)): profile_cap(m, c, tp, R - 0.1, Rt, a, sgn, STONE)
    lathe(m, [(R + 0.84, zt), (R + 0.84, zt + 0.25), (R + 0.42, zt + 0.25), (R + 0.42, zt + 0.5), (R, zt + 0.5)], 14, STONE_L, a0=radians(158), a1=radians(190))
    for a, sgn in ((radians(158), -1), (radians(190), 1)):
        sector_cap(m, c, R, R + 0.84, zt, zt + 0.25, a, sgn, STONE); sector_cap(m, c, R, R + 0.42, zt + 0.25, zt + 0.5, a, sgn, STONE)
    n0 = len(m.v); nd0 = len(det.v)
    tg = radians(P.get('terraceGap', 999)); tgw = 0.10
    for ta, tb in ((TE0, tg - tgw), (tg + tgw, TE1)) if TE0 < tg < TE1 else ((TE0, TE1),):
        balustrade(m, det, ring_map((0, 0), Rt - 0.24, ta), (Rt - 0.24) * (tb - ta), zt, post_every=2.6)
    for a, sgn in ((TE0, -1),):          # (the other end is the stair's cheek wall)
        d = (cos(a), sin(a)); balustrade(m, det, line_map((d[0] * (R + 0.25) + sgn * 0.24 * d[1], d[1] * (R + 0.25) - sgn * 0.24 * d[0]), d), Rt - R - 0.66, zt, post_every=2.2, posts=(True, False))
    # the deck's own rail, open at the bridge, the stairs and the terrace steps
    half = lambda w: math.asin(min(0.99, w / R))
    gaps = [(a_bridge, half(L['bridgeWidth'] / 2 + 0.25)), ((ST0 + ST1) / 2, (ST1 - ST0) / 2 + 0.07), (radians(174), radians(17))]
    for a0, span in arc_gaps(gaps):
        balustrade(m, det, ring_map((0, 0), R - 0.24, a0), (R - 0.24) * span, deck, post_every=2.7)
    # planters and what grows in them
    a1p, a2p = radians(196), radians(147)
    p1 = ((R + 3.0) * cos(a1p), (R + 3.0) * sin(a1p)); p2 = ((R + 3.0) * cos(a2p), (R + 3.0) * sin(a2p))
    z1 = planter(m, p1, a1p, 2.2, 2.2, zt, 0.72, 21); z2 = planter(m, p2, a2p, 2.6, 1.7, zt, 0.72, 22)
    shift(m, n0, c); shift(det, nd0, c)
    blossom(veg, c[0] + p1[0], c[1] + p1[1], z1, 4.8, 31, lumps=24, florets=7000)
    cypress(veg, c[0] + p2[0] - 0.55, c[1] + p2[1] + 0.2, z2, 7.4, 0.78, 32); cypress(veg, c[0] + p2[0] + 0.75, c[1] + p2[1] - 0.25, z2, 5.6, 0.66, 33)
    shrub(veg, c[0] + p1[0] + 0.9, c[1] + p1[1] - 0.2, z1 - 0.1, 0.75, 34)
    # pots on the deck by the bridge
    for a, h, sd in ((a_bridge + 0.62, 3.4, 41),):
        x, y = c[0] + (R - 1.25) * cos(a), c[1] + (R - 1.25) * sin(a); zp = pot(m, x, y, deck, 0.50, 0.70, sd); blossom(veg, x, y, zp, h, sd, lumps=16, florets=3800)
    for a, h, sd in ((a_bridge - 0.52, 4.6, 43), (radians(122), 5.4, 44)):
        x, y = c[0] + (R - 1.0) * cos(a), c[1] + (R - 1.0) * sin(a); zp = pot(m, x, y, deck, 0.42, 0.6, sd); cypress(veg, x, y, zp, h, 0.5, sd)
    # the rotunda
    rc, ncol = 5.25, 10; a_col0 = a_bridge - pi / ncol
    zt_wall = rotunda(m, (c[0], c[1]), deck, rc, ncol, 4.5, 0.27, 5.55, a_col0, 50, tiles_n=192, rings=36, fin=1.0)
    # bougainvillea over the front-left arches
    for k, a in enumerate((radians(214), radians(250), radians(142))):
        pts = [(c[0] + (rc + 0.55) * cos(a + da), c[1] + (rc + 0.55) * sin(a + da), zt_wall + 0.15) for da in (-0.22, -0.07, 0.07, 0.22)]
        drape(veg, pts, 60 + k, n=90 if k == 0 else 60, hang=2.6 if k == 0 else 1.7)
    # the fountain: a low pool and a bowl on a stem
    fp = [(2.6, deck), (2.6, deck + 0.42), (2.52, deck + 0.46), (2.30, deck + 0.46), (2.30, deck + 0.30), (0.0, deck + 0.30)]
    lathe(m, fp, 48, lambda i, j: POOL if i == 4 else (tile(j, 0, 70) if i == 0 and j % 2 else STONE_L), center=c)
    bp = [(0.50, deck + 0.30), (0.34, deck + 0.42), (0.20, deck + 0.95), (0.30, deck + 1.18), (1.20, deck + 1.42), (1.28, deck + 1.52), (1.16, deck + 1.52), (1.10, deck + 1.47), (0.0, deck + 1.47)]
    lathe(m, bp, 32, lambda i, j: POOL if i == 7 else STONE_L, center=c)
    lathe(m, [(0.11, deck + 1.47), (0.09, deck + 1.80), (0.15, deck + 1.86), (0.0, deck + 1.98)], 10, GOLD, center=c)
    return c


def small_pavilion(m, det, veg, name, seed, toward):
    P = L[name]; c = node(name); R = P['rTop']; deck = P['deck']
    prof = [(R + 0.55, BOTTOM), (R + 0.55, 0.22), (R + 0.30, 0.26), (R + 0.30, 0.50), (R + 0.03, 0.54), (R + 0.03, 0.92), (R, 0.94), (R, deck - 0.14), (R + 0.09, deck - 0.11), (R + 0.09, deck), (R - 0.4, deck), (R - 0.55, deck), (1.2, deck), (0.0, deck)]
    def col(i, j):
        if i == 5: return GOLD if j % 5 == 0 else tile(j, 0, seed)
        if i == 10: return tile(j, 1, seed) if j % 2 else GOLD
        return var(STONE if (i < 11 or (j // 4) % 2) else STONE_D, hsh(i, j // 3, seed), 0.045)
    lathe(m, prof, 72, col, center=c)
    toward = list(toward) + [tuple(q) for q in L.get('pavGaps', {}).get(name, [])]
    angs = [atan2(node(t)[1] - c[1], node(t)[0] - c[0]) for t in toward]
    half = math.asin(min(0.99, (L['bridgeWidth'] / 2 + 0.25) / R))
    n0, nd0 = len(m.v), len(det.v)
    for a0, span in arc_gaps([(a, half) for a in angs]) if len(angs) > 1 else [((angs[0] + half) % (2 * pi), 2 * pi - 2 * half)]:
        balustrade(m, det, ring_map((0, 0), R - 0.22, a0), (R - 0.22) * span, deck, h=0.74, post_every=2.4)
    shift(m, n0, c); shift(det, nd0, c)
    rc, ncol = 2.35, 6
    zw = rotunda(m, c, deck, rc, ncol, 3.1, 0.19, 2.62, angs[0] - pi / ncol, seed, tiles_n=104, rings=22, fin=0.62, wall=0.42)
    a = radians(262 if name == 'p1' else 248)      # bougainvillea over the arch that faces the open lagoon
    drape(veg, [(c[0] + (rc + 0.42) * cos(a + da), c[1] + (rc + 0.42) * sin(a + da), zw + 0.12) for da in (-0.34, -0.11, 0.11, 0.34)], seed + 40, n=44, size=0.17, hang=1.25)
    # cypress and blossom toward the camera
    for k, (a, kind) in enumerate(((radians(245), 'c'), (radians(292), 'b'), (radians(205), 'c'))):
        if any(abs((a - b + pi) % (2 * pi) - pi) < half + 0.25 for b in angs): a += 0.6
        x, y = c[0] + (R - 0.62) * cos(a), c[1] + (R - 0.62) * sin(a); zp = pot(m, x, y, deck, 0.34, 0.5, seed + k)
        if kind == 'c': cypress(veg, x, y, zp, 3.6 - 0.7 * k * 0.5, 0.36, seed + 10 + k)
        else: blossom(veg, x, y, zp, 2.5, seed + 20 + k, spread=0.42, lumps=10, florets=1700)
    return c


def tower(m, det, veg, toward):
    P = L['tower']; c = node('tower'); R = P['rTop']; deck = P['deck']; A0 = radians(22.5)
    lathe(m, [(R + 0.4, BOTTOM), (R + 0.4, 0.22), (R + 0.15, 0.27), (R + 0.03, 0.5), (R + 0.03, 0.9), (R, 0.93), (R, deck - 0.12), (R + 0.08, deck - 0.1), (R + 0.08, deck), (0.0, deck)], 8,
          lambda i, j: (AQUA if j % 2 else TEAL) if i == 4 else stone(j, i, 80), center=c, a0=A0, a1=A0 + 2 * pi)
    rs = 1.72; H = 11.0; zb = deck + H
    lathe(m, [(rs + 0.22, deck), (rs + 0.22, deck + 0.5), (rs, deck + 0.62), (rs, zb - 0.75), (rs + 0.95, zb - 0.22), (rs + 1.02, zb - 0.18), (rs + 1.02, zb), (1.2, zb)], 8,
          lambda i, j: GOLD if i == 5 else stone(j, i, 81), center=c, a0=A0, a1=A0 + 2 * pi)
    ap = rs * cos(pi / 8)
    for k in range(8):           # tiled panels and narrow arched lights on each face
        f = frame((c[0], c[1], 0.0), radians(45) * k)
        for (z0, z1, kind) in ((deck + 1.3, deck + 3.6, 'tile'), (deck + 4.6, deck + 7.2, 'light'), (deck + 8.1, deck + 9.5, 'tile')):
            w = 0.46
            if kind == 'tile':
                nz = 5
                for q in range(nz):
                    box(m, (ap - 0.02, -w, z0 + (z1 - z0) * q / nz), (ap + 0.035, w, z0 + (z1 - z0) * (q + 1) / nz), tile(k, q, 85 + int(z0)), mapf=f, skip=('left',))
                box(m, (ap - 0.02, -w - 0.07, z0 - 0.07), (ap + 0.055, w + 0.07, z0), GOLD, mapf=f, skip=('left',)); box(m, (ap - 0.02, -w - 0.07, z1), (ap + 0.055, w + 0.07, z1 + 0.07), GOLD, mapf=f, skip=('left',))
            else:
                box(m, (ap - 0.02, -0.26, z0), (ap + 0.03, 0.26, z1), NAVY, mapf=f, skip=('left',))
                box(m, (ap - 0.02, -0.34, z0 - 0.1), (ap + 0.06, 0.34, z0), STONE_L, mapf=f, skip=('left',)); box(m, (ap - 0.02, -0.34, z1), (ap + 0.06, 0.34, z1 + 0.1), STONE_L, mapf=f, skip=('left',))
    n0, nd0 = len(m.v), len(det.v)
    balustrade(m, det, ring_map((0, 0), rs + 0.72, 0.0), 2 * pi * (rs + 0.72), zb, h=0.72, post_every=1.9, balls=False, posts=(True, False))
    half = math.asin(min(0.99, (L['bridgeWidth'] / 2 + 0.25) / R)); angs = [atan2(node(t)[1] - c[1], node(t)[0] - c[0]) for t in toward]
    angs += [atan2(-q[1] - c[1], q[0] - c[0]) for q in L.get('pavGaps', {}).get('tower', [])]
    for a0, span in arc_gaps([(a, half) for a in angs]):
        balustrade(m, det, ring_map((0, 0), R - 0.22, a0), (R - 0.22) * span, deck, h=0.74, post_every=2.2)
    shift(m, n0, c); shift(det, nd0, c)
    rotunda(m, c, zb, 1.38, 8, 2.5, 0.115, 1.72, A0, 90, tiles_n=72, rings=15, fin=0.5, wall=0.30)
    a = radians(262); x, y = c[0] + (R - 0.6) * cos(a), c[1] + (R - 0.6) * sin(a); zp = pot(m, x, y, deck, 0.36, 0.52, 95); cypress(veg, x, y, zp, 4.2, 0.4, 96)
    a = radians(300); x, y = c[0] + (R - 0.6) * cos(a), c[1] + (R - 0.6) * sin(a); zp = pot(m, x, y, deck, 0.36, 0.52, 97); shrub(veg, x, y, zp, 0.6, 98)
    return c


def bridge(m, det, a, b, seed):
    ca, cb = node(a), node(b); d = Vector((cb[0] - ca[0], cb[1] - ca[1])); dist = d.length; d = d / dist
    s0 = L[a]['rTop'] - 0.30; length = dist - s0 - (L[b]['rTop'] - 0.30)
    o = (ca[0] + d.x * s0, ca[1] + d.y * s0); deck = L[a]['deck']; W = L['bridgeWidth']
    bays = max(2, int(round(length / 6.6))); hump = 0.42
    top = lambda s: deck + hump * sin(pi * min(1, max(0, s / length))) ** 1.2
    mp = line_map(o, (d.x, d.y))
    sm = arch_samples(length, bays, 1.15, -0.02, 1.02, top, BOTTOM, n=16)
    def col(part, k):
        if part == 'top': return var(STONE if (k // 3) % 2 else STONE_D, hsh(k // 3, 1, seed), 0.04)
        if part == 'bottom': return var(STONE_D, hsh(k, 2, seed), 0.04)
        return stone(k // 2, 3, seed)
    strip_wall(m, mp, sm, W, col)
    # a gold-edged string course under the rail, pier posts and the rails
    for side in (-1, 1):
        t = side * (W / 2 + 0.03)
        strip_wall(m, mp, [(s, top(s) - 0.16, top(s) - 0.06) for s in run(length, 0.6)], 0.10, lambda part, k: (GOLD if k % 2 == 0 else AQUA) if part in ('front', 'back') else STONE_L, t0=t)
        balustrade(m, det, mp, length, top, h=0.74, post_every=length / bays / 2, t0=side * (W / 2 - 0.17))
    w = length / bays
    for k in range(1, bays):       # cutwaters: the piers come to a point up and down the lagoon
        for side in (-1, 1):
            s = k * w; tip = mp(s, side * (W / 2 + 0.85), 0); a0 = mp(s - 0.575, side * W / 2, 0); a1 = mp(s + 0.575, side * W / 2, 0)
            vs = [m.vert((p[0], p[1], z)) for z in (BOTTOM, 0.42) for p in (a0, a1, tip)]
            q = [[0, 2, 5, 3], [2, 1, 4, 5]] if side < 0 else [[0, 3, 5, 2], [2, 5, 4, 1]]
            for f in q: m.face([vs[i] for i in f], stone(k, side, seed))
            m.face([vs[3], vs[5], vs[4]] if side < 0 else [vs[3], vs[4], vs[5]], STONE_L)
    return length



# ---------- the island's additions: platforms, stepping stones, caves ----------
def platform(m, det, veg, P, seed):
    """A round stone landing: a plinth in the water, a tiled band, a paved top and a balustrade open where paths arrive."""
    c = (P['x'], -P['z']); R = P['R']; deck = P['deck']
    prof = [(R + 0.45, BOTTOM), (R + 0.45, 0.10), (R + 0.25, 0.14), (R + 0.25, deck - 0.36), (R + 0.03, deck - 0.32), (R + 0.03, deck - 0.12), (R, deck - 0.10), (R + 0.08, deck - 0.06), (R + 0.08, deck), (R - 0.5, deck), (1.0, deck), (0.0, deck)]
    def col(i, j):
        if i == 4: return GOLD if j % 5 == 0 else tile(j, 0, seed)
        if i == 9: return tile(j, 1, seed) if j % 2 else GOLD
        return var(STONE if (i < 10 or (j // 4) % 2) else STONE_D, hsh(i, j // 3, seed), 0.045)
    lathe(m, prof, 64, col, center=c)
    angs = [atan2(-q[1] - c[1], q[0] - c[0]) for q in P.get('open', [])]
    half = math.asin(min(0.99, 0.95 / R)); n0, nd0 = len(m.v), len(det.v)
    for a0, span in arc_gaps([(a, half) for a in angs]):
        balustrade(m, det, ring_map((0, 0), R - 0.22, a0), (R - 0.22) * span, deck, h=0.74, post_every=2.2)
    shift(m, n0, c); shift(det, nd0, c)
    rnd = random.Random(seed)
    for k in range(2):
        a = rnd.uniform(0, 2 * pi)
        if any(abs((a - b + pi) % (2 * pi) - pi) < half + 0.4 for b in angs): a += 1.2
        x, y = c[0] + (R - 0.6) * cos(a), c[1] + (R - 0.6) * sin(a); zp = pot(m, x, y, deck, 0.32, 0.46, seed + k)
        (cypress(veg, x, y, zp, 3.0, 0.34, seed + 10 + k) if k == 0 else shrub(veg, x, y, zp, 0.55, seed + 20 + k))


def stones(m, pts, top, seed, gap=1.75, r=0.52):
    """Round stepping stones along a path: plinths of stone with a band of tile at the waterline, a little off line."""
    P = [Vector((p[0], -p[1])) for p in pts]; rnd = random.Random(seed); out = []
    for i in range(len(P) - 1):
        a, b = P[i], P[i + 1]; d = (b - a).length; n = max(1, int(round(d / gap)))
        for k in range(n + (1 if i == len(P) - 2 else 0)):
            q = a.lerp(b, k / n); out.append(q)
    for k, q in enumerate(out):
        side = Vector((rnd.uniform(-1, 1), rnd.uniform(-1, 1))) * 0.10; rr = r * rnd.uniform(0.92, 1.12); h = top + rnd.uniform(-0.02, 0.02)
        prof = [(rr + 0.22, BOTTOM), (rr + 0.22, -0.10), (rr + 0.12, 0.0), (rr + 0.12, 0.13), (rr + 0.02, 0.16), (rr + 0.02, h - 0.05), (rr - 0.04, h), (0.0, h)]
        lathe(m, prof, 18, lambda i, j, kk=k: (tile(j, kk, seed) if i == 3 else (GOLD if i == 4 and j % 6 == 0 else var(STONE_L if i >= 6 else STONE, hsh(kk, j // 3, seed), 0.05))), center=(q.x + side.x, q.y + side.y))


def cave(rock, veg, C, seed):
    """A passage through rock along a spine of nodes [x, z, half-width, height]: a rough inner vault you walk under,
    a thick outer hull that stands out of the lagoon like the other stacks, rims at both mouths and a sandy floor."""
    N = C['nodes']; T = C.get('thick', 2.6); FLOOR = 0.25; n = 30
    S = []
    for i in range(len(N) - 1):
        a, b = N[i], N[i + 1]; d = math.hypot(b[0] - a[0], b[1] - a[1]); k = max(2, int(d / 0.65))
        for q in range(k): t = q / k; S.append([a[j] + (b[j] - a[j]) * t for j in range(4)])
    S.append(list(N[-1]))
    for _ in range(3):      # soften the changes of width
        S = [S[0]] + [[(S[i - 1][j] + 2 * S[i][j] + S[i + 1][j]) / 4 if j >= 2 else S[i][j] for j in range(4)] for i in range(1, len(S) - 1)] + [S[-1]]
    pos = [Vector((s[0], -s[1], FLOOR)) for s in S]
    def frame_at(i):
        d = (pos[min(i + 1, len(pos) - 1)] - pos[max(i - 1, 0)]); d.z = 0; d.normalize(); side = Vector((-d.y, d.x, 0)); return d, side
    def ring(i, w, h, below):
        d, side = frame_at(i); c = pos[i]; out = []
        for j in range(n):
            ph = 2 * pi * j / n; cx, sz = cos(ph), sin(ph)
            z = FLOOR + h * (sz ** 0.85) if sz >= 0 else FLOOR + below * (-sz)
            out.append(c + side * (cx * w) + Vector((0, 0, z - FLOOR)))
        return out, d
    def make(scale_w, scale_h, add, below, inward, green_z, R, sd):
        rings, cs = [], []
        for i, s in enumerate(S):
            r_, d = ring(i, s[2] * scale_w + add, s[3] * scale_h + add, below); rings.append(r_); cs.append(pos[i] + Vector((0, 0, 0.0)))
        # winding: outer faces must face away from the spine, inner ones toward it
        a, b = rings[0][1] - rings[0][0], rings[1][0] - rings[0][0]; nrm = a.cross(b); outward = (rings[0][0] - cs[0]).dot(nrm) > 0
        rev = outward == inward
        if rev: rings = [list(reversed(r_)) for r_ in rings]
        base = len(rock.v)
        rock_skin(rock, rings, cs, sd, R, max(s[3] for s in S) + add, green_z, rough=0.8)
        return base, rev
    bi, ri = make(1.0, 1.0, 0.0, -1.6, True, 1e9, 1.7, seed)
    bo, ro = make(1.0, 1.0, T, BOTTOM - FLOOR, False, max(s[3] for s in S) * 0.55 + T * 0.5, 3.2, seed + 1)
    nr = len(S)
    for end in (0, nr - 1):     # rims: join the vault to the hull at each mouth
        for j in range(n):
            j2 = (j + 1) % n; I = lambda q: (n - 1 - q) if ri else q; O = lambda q: (n - 1 - q) if ro else q
            a, b = bi + end * n + I(j), bi + end * n + I(j2); c_, d_ = bo + end * n + O(j2), bo + end * n + O(j)
            colr = (LIME_A[0] * 0.8, LIME_A[1] * 0.8, LIME_A[2] * 0.8, 0.0)
            rock.face([a, b, c_, d_] if end == 0 else [d_, c_, b, a], colr, True)
    # the floor: damp sand, paler down the middle where people walk; one sheet of shared points so the light runs smoothly
    sand = (0.62, 0.53, 0.38, 0.0); damp = (0.42, 0.36, 0.26, 0.0); cols = [damp, sand, sand, damp]
    rows = []
    for i in range(nr):
        d, sd_ = frame_at(i); w = S[i][2] + 0.4
        rows.append([rock.vert(pos[i] + sd_ * (f * w) + Vector((0, 0, 0.002))) for f in (-1.0, -0.35, 0.35, 1.0)])
    for i in range(nr - 1):
        for j in range(3):
            q = [rows[i][j], rows[i][j + 1], rows[i + 1][j + 1], rows[i + 1][j]]
            rock.face(list(reversed(q)), [cols[j], cols[j + 1], cols[j + 1], cols[j]], True)
    # green on top of the hull and creeper over the mouths
    rnd = random.Random(seed)
    for i in range(0, nr, 6):
        s = S[i]; top = s[3] + T * 0.85
        shrub(veg, pos[i].x + rnd.uniform(-0.8, 0.8), pos[i].y + rnd.uniform(-0.8, 0.8), top, rnd.uniform(1.4, 2.2), seed * 50 + i, pinks=0.06, count=70, leaf_size=0.16, lumps=3)
    for end in (0, nr - 1):
        d, side = frame_at(end); s = S[end]; h = s[3] + T * 0.55
        drape(veg, [pos[end] + side * (s[2] * f) + Vector((0, 0, h - FLOOR)) for f in (-1.1, -0.4, 0.4, 1.1)], seed * 3 + end, n=40, size=0.5, hang=1.6, col=leafy, heart=DARK_LEAF, leaf=0.14, per=16)

def cave_lights(sc):
    """Warm lanterns hung in the caves: lit in the bake so the rock round them glows."""
    for o in [o for o in bpy.data.objects if o.name.startswith('cavelamp')]: bpy.data.objects.remove(o, do_unlink=True)
    for k, (x, z, y, s) in enumerate(L.get('caveLamps', [])):
        ld = bpy.data.lights.new('cavelamp%d' % k, 'POINT'); ld.energy = 85 * s; ld.color = (1.0, 0.58, 0.28); ld.shadow_soft_size = 0.25
        o = bpy.data.objects.new('cavelamp%d' % k, ld); o.location = (x, -z, y); sc.collection.objects.link(o)


# ---------- the rocks of the lagoon ----------
DARK_LEAF = (0.03, 0.10, 0.03, 0.3)
def islets(rock, veg):
    """Limestone stacks with green heads, one with a groove for a waterfall, an arch, a few boulders (layout.json)."""
    for I in L['islets']:
        c = (I['x'], -I['z']); R, H, sd = I['R'], I['H'], I['seed']; rnd = random.Random(sd * 31)
        if I['kind'] == 'boulder':
            rock_stack(rock, c, R, H, sd, -1.35, boulder=True); continue
        if I['kind'] == 'arch':
            spine = rock_arch(rock, c, R, H, I['span'], sd, BOTTOM)
            tops = [(p, r) for p, r in spine if p.z + r > H * 0.66]
            for k, (p, r) in enumerate(tops[::2]):
                for side in (-1, 1):
                    if rnd.random() < 0.8: shrub(veg, p.x + rnd.uniform(-0.4, 0.4), p.y + side * r * rnd.uniform(0.15, 0.7), p.z + r * 0.86 - 0.3, rnd.uniform(1.7, 2.7), sd * 100 + k * 2 + side, pinks=0.06, count=95, leaf_size=0.17, lumps=4)
            mid = [p for p, r in tops]; r0 = tops[len(tops) // 2][1]
            for side in (-1, 1):
                drape(veg, [(p.x, p.y + side * r0 * 1.05, p.z + r0 * 0.45) for p in mid[2:-2:4]], sd * 7 + side, n=64, size=0.62, hang=3.4, col=leafy, heart=DARK_LEAF, leaf=0.16, per=22)
            if I.get('pink'):
                p, r = tops[len(tops) // 3]; blossom(veg, p.x, p.y + 0.4, p.z + r * 0.9 - 0.2, 4.6, sd * 5, lumps=14, florets=1900)
            continue
        ch = None
        if 'fall' in I: d = Vector((I['fall'][0], -I['fall'][1])).normalized(); ch = (d.x, d.y, H - 1.3)
        rock_stack(rock, c, R, H, sd, BOTTOM, chute=ch)
        # a head of green: cushions of leaf, creeper over the rim, now and then a tree in flower
        for k in range(int(R * 2.2)):
            a = rnd.uniform(0, 2 * pi); q = R * 0.80 * sqrt(rnd.random())
            if ch and (cos(a) * ch[0] + sin(a) * ch[1]) > 0.86 and q > R * 0.25: continue      # the stream's bed stays clear
            shrub(veg, c[0] + q * cos(a), c[1] + q * sin(a), H + 0.05, rnd.uniform(1.3, 2.3) * min(1.0, R / 6 + 0.35), sd * 100 + k, pinks=0.05, count=60, leaf_size=0.15, lumps=3)
        a0 = rnd.uniform(0, 2 * pi)
        for k in range(3):
            aa = a0 + k * 2.1; arc = [(c[0] + R * 0.99 * cos(aa + da), c[1] + R * 0.99 * sin(aa + da), H - 0.1) for da in (-0.5, -0.25, 0, 0.25, 0.5)]
            if ch and any(cos(aa + da) * ch[0] + sin(aa + da) * ch[1] > 0.8 for da in (-0.5, 0, 0.5)): continue
            drape(veg, arc, sd * 9 + k, n=int(10 + R * 3), size=0.55, hang=min(4.5, H * 0.3), col=leafy, heart=DARK_LEAF, leaf=0.15, per=13)
        if I.get('pink'):
            a = a0 + 1.0; blossom(veg, c[0] + R * 0.45 * cos(a), c[1] + R * 0.45 * sin(a), H + 0.15, 5.0 if R > 7 else 3.8, sd * 5, lumps=16, florets=2000)


# ---------- boats (lit live in the page: not baked) ----------
def boat(name, sail, stripe):
    m = Mesh(); LEN, B = 5.4, 0.92; nu, nv = 18, 8
    def sect(u):
        x = (u - 0.5) * LEN
        b = B * (1 - u ** 2.4) ** 0.62 * (0.70 + 0.30 * min(1, u / 0.18))
        zk = -0.30 * (1 - (2 * u - 1) ** 4) - 0.02; zs = 0.40 + 0.34 * u ** 2.2 + 0.05 * (1 - u) ** 2
        return x, max(b, 0.012), zk, zs
    rows = []
    for i in range(nu + 1):
        x, b, zk, zs = sect(i / nu); row = []
        for j in range(-nv, nv + 1):
            ph = (abs(j) / nv) * pi / 2; y = b * sin(ph) ** 0.82 * (1 if j >= 0 else -1); z = zk + (zs - zk) * (1 - cos(ph) ** 1.5)
            row.append(m.vert((x, y, z)))
        rows.append(row)
    WHITE = (0.86, 0.85, 0.82, 0.0); WOOD = (0.36, 0.20, 0.09, 0.0); DECK = (0.55, 0.36, 0.18, 0.0)
    for i in range(nu):
        for j in range(2 * nv):
            edge = j in (0, 2 * nv - 1); band = j in (1, 2 * nv - 2)
            m.face([rows[i][j], rows[i][j + 1], rows[i + 1][j + 1], rows[i + 1][j]], WOOD if edge else stripe if band else WHITE, True)
    m.face([rows[0][j] for j in reversed(range(2 * nv + 1))], WHITE)                                  # transom
    for i in range(nu):                                                                       # deck, a little below the gunwale
        a, b_, c_, d_ = rows[i][0], rows[i + 1][0], rows[i + 1][-1], rows[i][-1]
        pa = [m.vert((m.v[k][0], m.v[k][1] * 0.94, m.v[k][2] - 0.07)) for k in (a, b_, c_, d_)]
        m.face([pa[0], pa[1], pa[2], pa[3]], var(DECK, hsh(i, 0, 5), 0.10))
    mx = 0.10 * LEN - 0.0; mh = 6.4
    tube(m, [(mx, 0, 0.2), (mx, 0, mh)], [0.055, 0.035], 8, WOOD)
    boom_end = (mx - 2.55, 0.10, 0.98)
    tube(m, [(mx, 0, 0.95), boom_end], [0.04, 0.03], 6, WOOD)
    def sail_mesh(p_top, p_tack, p_clew, belly, n=9):
        P = [Vector(p_top), Vector(p_tack), Vector(p_clew)]; g = {}
        for i in range(n + 1):
            for j in range(n + 1 - i):
                a, b_ = i / n, j / n; p = P[0] * a + P[2] * b_ + P[1] * (1 - a - b_)
                p.y += belly * 4 * a * b_ + belly * 2.2 * b_ * (1 - a - b_) + belly * 1.2 * a * (1 - a - b_)
                g[(i, j)] = m.vert(p)
        for i in range(n):
            for j in range(n - i):
                c = var(sail, hsh(i, 0, 9), 0.10)
                m.face([g[(i, j)], g[(i, j + 1)], g[(i + 1, j)]], c, True)
                if j < n - i - 1: m.face([g[(i, j + 1)], g[(i + 1, j + 1)], g[(i + 1, j)]], c, True)
    sail_mesh((mx - 0.03, 0, mh - 0.15), (mx - 0.06, 0, 1.05), (boom_end[0] + 0.1, boom_end[1], boom_end[2] + 0.07), 0.42)
    sail_mesh((mx + 0.05, 0, mh * 0.86), (LEN / 2 - 0.12, 0, 0.72), (mx + 0.25, 0.18, 0.95), 0.30)
    return m.build(name, 50)


# ---------- scene ----------
def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene; sc.unit_settings.system = 'METRIC'
    return sc


def albedo_material(name='stone'):
    mat = bpy.data.materials.new(name); mat.use_nodes = True; nt = mat.node_tree; nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputMaterial'); bsdf = nt.nodes.new('ShaderNodeBsdfDiffuse'); att = nt.nodes.new('ShaderNodeAttribute')
    att.attribute_name = 'albedo'; att.attribute_type = 'GEOMETRY'
    nt.links.new(att.outputs['Color'], bsdf.inputs['Color']); nt.links.new(bsdf.outputs['BSDF'], out.inputs['Surface'])
    return mat


def light_rig(sc):
    """The page's sun and a sky that gives blue shade; the lagoon's bright floor bounces turquoise up under the arches."""
    s = Vector((L['sun'][0], -L['sun'][2], L['sun'][1])).normalized()
    sun = bpy.data.lights.new('sun', 'SUN'); sun.energy = 4.5; sun.angle = radians(1.6); sun.color = (1.0, 0.965, 0.9)
    so = bpy.data.objects.new('sun', sun); sc.collection.objects.link(so)
    so.rotation_euler = s.to_track_quat('Z', 'Y').to_euler()
    w = bpy.data.worlds.new('sky'); sc.world = w; w.use_nodes = True; nt = w.node_tree; nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputWorld'); bg = nt.nodes.new('ShaderNodeBackground'); geo = nt.nodes.new('ShaderNodeTexCoord')
    sep = nt.nodes.new('ShaderNodeSeparateXYZ'); ramp = nt.nodes.new('ShaderNodeValToRGB'); mp = nt.nodes.new('ShaderNodeMapRange')
    nt.links.new(geo.outputs['Generated'], sep.inputs[0]); mp.inputs['From Min'].default_value = -1; mp.inputs['From Max'].default_value = 1
    nt.links.new(sep.outputs['Z'], mp.inputs['Value']); nt.links.new(mp.outputs['Result'], ramp.inputs['Factor'])
    e = ramp.color_ramp.elements; e[0].position = 0.0; e[0].color = (0.10, 0.40, 0.46, 1); e[1].position = 1.0; e[1].color = (0.10, 0.20, 0.62, 1)
    for pos, colr in ((0.47, (0.12, 0.46, 0.52, 1)), (0.505, (0.62, 0.74, 0.95, 1)), (0.62, (0.38, 0.52, 0.92, 1))):
        el = ramp.color_ramp.elements.new(pos); el.color = colr
    nt.links.new(ramp.outputs['Color'], bg.inputs['Color']); bg.inputs['Strength'].default_value = 0.62
    nt.links.new(bg.outputs['Background'], out.inputs['Surface'])
    # the sea bed as the sun sees it through clear water: pale turquoise
    me = bpy.data.meshes.new('floor'); r = 600
    zf = BOTTOM - 0.03      # just under the lowest stone, so nothing that shows is baked as buried
    me.from_pydata([(-r, -r, zf), (r, -r, zf), (r, r, zf), (-r, r, zf)], [], [[0, 1, 2, 3]])
    fo = bpy.data.objects.new('floor', me); sc.collection.objects.link(fo)
    fm = bpy.data.materials.new('floor'); fm.use_nodes = True; fm.node_tree.nodes.clear()
    o2 = fm.node_tree.nodes.new('ShaderNodeOutputMaterial'); d2 = fm.node_tree.nodes.new('ShaderNodeBsdfDiffuse'); d2.inputs['Color'].default_value = (0.16, 0.47, 0.50, 1)
    fm.node_tree.links.new(d2.outputs['BSDF'], o2.inputs['Surface']); me.materials.append(fm)
    return so, fo


def cycles(sc, samples):
    sc.render.engine = 'CYCLES'
    try:
        prefs = bpy.context.preferences.addons['cycles'].preferences; prefs.compute_device_type = 'METAL'; prefs.get_devices()
        for dv in prefs.devices: dv.use = dv.type == 'METAL'
        sc.cycles.device = 'GPU'
    except Exception as ex: print('cycles on CPU:', ex)
    sc.cycles.samples = samples; sc.cycles.use_adaptive_sampling = False; sc.cycles.use_denoising = True
    sc.cycles.max_bounces = 4; sc.cycles.diffuse_bounces = 3; sc.cycles.sample_clamp_indirect = 6.0; sc.cycles.caustics_reflective = False; sc.cycles.caustics_refractive = False


def build_all(sc):
    random.seed(7)
    m, det, veg = Mesh(), Mesh(), Mesh()
    main_pavilion(m, det, veg)
    small_pavilion(m, det, veg, 'p1', 110, ['main', 'tower'])
    tower(m, det, veg, ['p1', 'p2'])
    small_pavilion(m, det, veg, 'p2', 130, ['tower'])
    if 'p3' in L: small_pavilion(m, det, veg, 'p3', 150, [])
    for k, P in enumerate(L.get('platforms', [])): platform(m, det, veg, P, 160 + k)
    for k, (nm, pts) in enumerate(L.get('stones', {}).items()): stones(m, pts, L.get('stoneTop', 0.35), 170 + k)
    for k, (a, b) in enumerate((('main', 'p1'), ('p1', 'tower'), ('tower', 'p2'))): bridge(m, det, a, b, 140 + k)
    mat = albedo_material()
    rock = Mesh(); islets(rock, veg)
    for k, C in enumerate(L.get('caves', [])): cave(rock, veg, C, 200 + k * 7)
    obs = {'arch': m.build('arch', cut_z=(0.0, -0.75)), 'det': det.build('det', 50), 'veg': veg.build('veg', 80), 'rock': rock.build('rock', 44, cut_z=(0.0,))}
    obs['boat_saffron'] = boat('boat_saffron', (0.95, 0.50, 0.08, 0.0), (0.03, 0.25, 0.45, 0.0)); obs['boat_coral'] = boat('boat_coral', (0.90, 0.20, 0.20, 0.0), (0.75, 0.50, 0.12, 0.0))
    for o in obs.values(): o.data.materials.append(mat)
    for n, o in obs.items(): print(n, len(o.data.vertices), 'verts', len(o.data.polygons), 'faces')
    return obs


def preview(sc, obs, path, cam_pos=(31.0, -51.0, 9.9), cam_at=(22.0, 6.0, 3.6), lens=30, res=(1280, 720), samples=24):
    obs['boat_saffron'].location = (46, -22, 0); obs['boat_coral'].location = (28, 42, 0); obs['boat_coral'].rotation_euler = (0, 0, 2.6)
    cam = bpy.data.cameras.new('cam'); cam.lens = lens; cam.clip_end = 5000; co = bpy.data.objects.new('cam', cam); sc.collection.objects.link(co)
    co.location = cam_pos; co.rotation_euler = (Vector(cam_at) - Vector(cam_pos)).to_track_quat('-Z', 'Y').to_euler(); sc.camera = co
    cycles(sc, samples); sc.render.resolution_x, sc.render.resolution_y = res; sc.render.filepath = path
    sc.view_settings.view_transform = 'Standard'; sc.view_settings.look = 'None'; sc.view_settings.exposure = -0.35
    bpy.ops.render.render(write_still=True)
    bpy.data.objects.remove(co)
    obs['boat_saffron'].location = (0, 0, 0); obs['boat_coral'].location = (0, 0, 0); obs['boat_coral'].rotation_euler = (0, 0, 0)


if __name__ == '__main__':
    t0 = time.time(); sc = reset(); obs = build_all(sc); light_rig(sc); cave_lights(sc)
    print('built in %.1f s' % (time.time() - t0))
    if opt('--preview'):
        p = opt('--preview'); preview(sc, obs, p)
        if '--views' in ARGS:
            base = p[:-4]
            preview(sc, obs, base + '-main.png', (4, -30, 7), (0, 0, 5), 28)
            preview(sc, obs, base + '-left.png', (-28, -18, 5), (0, 0, 4.5), 30)
            preview(sc, obs, base + '-far.png', (62, -52, 14), (60, 20, 6), 35)
            preview(sc, obs, base + '-top.png', (40, -40, 75), (40, 10, 0), 30)
            preview(sc, obs, base + '-fall.png', (12, 30, 14), (30, 85, 12), 30)
            preview(sc, obs, base + '-archrock.png', (70, 36, 8), (76, 76, 7), 28)
            preview(sc, obs, base + '-west.png', (-20, -10, 9), (-46, 18, 6), 30)
            preview(sc, obs, base + '-boulders.png', (14, -56, 3.5), (17, -43, 0.5), 35)
    if '--bake' in ARGS:
        import bake; importlib.reload(bake); bake.run(sc, obs, int(opt('--size', 4096)), int(opt('--samples', 192)), ROOT, cycles)
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(HERE, 'world.blend'))
    print('done in %.1f s' % (time.time() - t0))
