# Writes src/layout.json for the island: the original lagoon's keys (kept or moved) plus the walkable island:
# landing, stepping-stone paths, caves, the hidden lagoon's pavilion and ring of cliffs, exhibits, guides and areas.
import json, math
import os
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(HERE)
L = json.load(open(os.path.join(HERE, 'layout_base.json')))   # the original lagoon (Water World)
L['_note'] = L['_note'] + ' Island additions: landing, platforms, stones (paths of stepping stones), caves (spine nodes [x, z, half-width, height]), walk, exhibits, guides, areas.'
L['shelf'] = {"x": 30, "z": -22, "rx": 132, "rz": 128}
L['p3'] = {"x": 78, "z": -112, "deck": 1.3, "rTop": 3.6, "clear": 9}
L['main']['terraceGap'] = 174
L['platforms'] = [
  {"name": "landing", "x": 5, "z": 40, "R": 3.4, "deck": 0.9, "open": [[4.8, 36.0]]},
  {"name": "fallview", "x": 22, "z": -64, "R": 3.2, "deck": 0.6, "open": [[19.0, -65.6], [22.4, -60.6], [25.2, -65.8]]},
]
L['pavGaps'] = {"p1": [[29.0, -32.0]], "p2": [[80.8, -34.0]], "p3": [[67.0, -107.5], [77.4, -104.0]]}
STONE_TOP = 0.35
L['stoneTop'] = STONE_TOP
L['stones'] = {
  "landing": [[4.8, 35.6], [3.6, 24.0], [2.6, 11.4]],
  "west": [[-13.4, -1.4], [-22.0, -8.0], [-28.5, -19.5], [-30.6, -25.0]],
  "tunnelOut": [[-11.6, -63.6], [0.0, -65.0], [12.0, -66.0], [18.8, -65.6]],
  "p1Falls": [[33.4, -21.0], [29.0, -32.0], [25.0, -48.0], [22.5, -60.4]],
  "toGrotto": [[25.4, -65.8], [31.0, -68.0], [36.4, -69.6]],
  "toP3": [[67.2, -107.6], [74.5, -110.6]],
  "causeway": [[77.5, -108.2], [77.0, -96.0], [76.0, -84.0], [76.0, -74.0], [77.0, -62.0], [79.0, -48.0], [80.8, -34.0], [82.2, -16.0]],
}
# A new terrace at the west foot of the previously unused eastern stack.
# Reuse the far pavilion's existing open Causeway exit; the new route forks beyond its rail.
L['multiplayer'] = {"x": 97.6, "z": 24.0, "r": 6.35, "deck": 1.30, "stack": "east", "bridge": [
  [82.2, -16.0, 0.414, 2.30], [84.35, -18.25, 0.53, 2.65], [88.1, -18.35, 0.80, 2.75],
  [92.3, -14.9, 1.22, 2.7], [94.8, -4.2, 1.29, 2.65], [97.3, 10.3, 1.29, 2.65],
  [97.2, 19.35, 1.27, 2.35],
]}
L['caves'] = [
  {"name": "tunnel", "thick": 2.6, "nodes": [[-30.8, -26.0, 1.7, 2.8], [-33.0, -37.0, 1.6, 2.6], [-31.0, -46.0, 1.7, 2.7],
     [-28.6, -52.0, 3.8, 3.8], [-25.6, -56.5, 4.3, 4.2], [-22.0, -59.8, 3.6, 3.8], [-17.0, -62.4, 1.7, 2.7], [-12.6, -63.6, 1.8, 2.9]]},
  {"name": "grotto", "thick": 3.0, "nodes": [[38.2, -70.0, 2.0, 3.3], [42.0, -76.0, 2.3, 3.5], [46.0, -82.0, 6.2, 5.4], [49.5, -87.0, 7.4, 6.0],
     [53.0, -92.0, 6.2, 5.4], [56.0, -97.0, 2.0, 3.0], [61.0, -102.0, 1.9, 3.0], [65.6, -106.0, 2.0, 3.2]]},
]
# rocks: the original stacks (the low one on the left moved out of the tunnel's way) and a ring of cliffs round the hidden lagoon
isl = [I for I in L['islets'] if I['name'] != 'left']
isl.append({"name": "left", "kind": "stack", "x": -40, "z": -76, "R": 5.5, "H": 10, "seed": 7, "palms": 1, "pink": 0})
ring = [("l1", 55, -127, 7.5, 17, 31, 2, 1), ("l2", 75, -141, 9.0, 21, 33, 3, 0), ("l3", 96, -131, 8.0, 18, 35, 2, 1), ("l4", 105, -108, 7.0, 15, 37, 2, 0),
        ("l5", 99, -87, 6.0, 13, 39, 1, 1), ("l6", 62.5, -87, 4.5, 11, 41, 1, 0), ("w3", -42, -45, 5.0, 9, 43, 1, 0)]
for n, x, z, R, H, sd, palms, pink in ring: isl.append({"name": n, "kind": "stack", "x": x, "z": z, "R": R, "H": H, "seed": sd, "palms": palms, "pink": pink})
L['islets'] = isl
L['coral'] = [c for c in L['coral'] if not (abs(c[0] - 40) < 1 and abs(c[1] + 70) < 1) and not (abs(c[0] + 12) < 1 and abs(c[1] + 58) < 1)]
L['coral'] += [[70, -118, 6], [86, -100, 5], [84, -122, 6]]

# ---------- the walk network: discs (x, z, r, y) and segments (x1, z1, y1, x2, z2, y2, width) ----------
def lerp(a, b, t): return a + (b - a) * t
walk = {"discs": [], "segs": [], "obst": []}
D = lambda x, z, r, y: walk["discs"].append([x, z, r, y])
S = lambda a, b, w: walk["segs"].append([a[0], a[1], a[2], b[0], b[1], b[2], w])
D(5, 40, 3.0, 0.9)                               # landing
D(0, 0, 7.0, 1.3)                                # main deck
D(35, -17, 3.25, 1.3); D(60, -24, 2.7, 1.3); D(83, -12, 3.25, 1.3); D(78, -112, 3.25, 1.3)
D(L['multiplayer']['x'], L['multiplayer']['z'], L['multiplayer']['r'] - .16, L['multiplayer']['deck'])
D(22, -64, 2.85, 0.6)                            # waterfall view
# bridges (humped), from deck edge to deck edge
def bridge(a, b, ra, rb, w=2.0):
    ax, az = L[a]['x'], L[a]['z']; bx, bz = L[b]['x'], L[b]['z']; d = math.hypot(bx - ax, bz - az); ux, uz = (bx - ax) / d, (bz - az) / d
    p0 = (ax + ux * (ra - 0.4), az + uz * (ra - 0.4)); p2 = (bx - ux * (rb - 0.4), bz - uz * (rb - 0.4)); m = ((p0[0] + p2[0]) / 2, (p0[1] + p2[1]) / 2)
    S((p0[0], p0[1], 1.3), (m[0], m[1], 1.72), w); S((m[0], m[1], 1.72), (p2[0], p2[1], 1.3), w)
bridge('main', 'p1', 7.4, 3.6); bridge('p1', 'tower', 3.6, 3.0); bridge('tower', 'p2', 3.0, 3.6)
# the stairs down from the main deck to the stones, and the terrace steps out to the west
S((2.6, 11.4, STONE_TOP), (1.4, 6.6, 1.3), 3.4)
a = math.radians(174); dx, dz = math.cos(a), -math.sin(a)
S((dx * 6.6, dz * 6.6, 1.3), (dx * 8.2, dz * 8.2, 0.8), 1.8); S((dx * 8.2, dz * 8.2, 0.8), (dx * 11.9, dz * 11.9, 0.8), 1.8); S((dx * 11.9, dz * 11.9, 0.8), (-13.4, -1.4, STONE_TOP), 1.3)
# stepping stones, with a step at each end onto whatever they join
ends = {"landing": (0.9, None), "west": (None, None), "tunnelOut": (None, 0.6), "p1Falls": (1.3, 0.6), "toGrotto": (0.6, None), "toP3": (None, 1.3), "causeway": (1.3, 1.3)}
for name, pts in L['stones'].items():
    y0, y1 = ends[name]
    for i in range(len(pts) - 1):
        S((pts[i][0], pts[i][1], STONE_TOP), (pts[i + 1][0], pts[i + 1][1], STONE_TOP), 1.25)
    if name == 'landing': S((5, 37.2, 0.9), (pts[0][0], pts[0][1], STONE_TOP), 1.3)
    if name == 'tunnelOut': S((pts[-1][0], pts[-1][1], STONE_TOP), (19.6, -65.0, 0.6), 1.3)
    if name == 'p1Falls': S((34.0, -19.6, 1.3), (pts[0][0], pts[0][1], STONE_TOP), 1.3); S((pts[-1][0], pts[-1][1], STONE_TOP), (22.3, -61.6, 0.6), 1.3)
    if name == 'toGrotto': S((24.4, -64.9, 0.6), (pts[0][0], pts[0][1], STONE_TOP), 1.3)
    if name == 'toP3': S((pts[-1][0], pts[-1][1], STONE_TOP), (75.6, -111.2, 1.3), 1.3)
    if name == 'causeway': S((77.6, -109.0, 1.3), (pts[0][0], pts[0][1], STONE_TOP), 1.3); S((pts[-1][0], pts[-1][1], STONE_TOP), (82.6, -14.6, 1.3), 1.3)
S((-30.6, -25.0, STONE_TOP), (-30.8, -26.0, 0.25), 1.3); S((-12.6, -63.6, 0.25), (-11.6, -63.6, STONE_TOP), 1.3)
S((36.4, -69.6, STONE_TOP), (38.2, -70.0, 0.25), 1.3); S((65.6, -106.0, 0.25), (67.2, -107.6, STONE_TOP), 1.3)
# The multiplayer route defines its own matched render/walk heights, not legacy capsules.
L['stones']['multiplayer'] = [[x, z] for x, z, y, w in L['multiplayer']['bridge']]
# cave floors: a run of discs along the spine, each the width of the passage there
for C in L['caves']:
    N = C['nodes']
    for i in range(len(N) - 1):
        a, b = N[i], N[i + 1]; n = max(2, int(math.hypot(b[0] - a[0], b[1] - a[1]) / 0.8))
        for k in range(n + (1 if i == len(N) - 2 else 0)):
            t = k / n; walk["discs"].append([round(lerp(a[0], b[0], t), 2), round(lerp(a[1], b[1], t), 2), round(max(0.9, lerp(a[2], b[2], t) - 0.75), 2), 0.25])
# obstacles in the main rotunda: its columns and the fountain
a_b = math.atan2(17, 35)
for k in range(10):
    a = a_b - math.pi / 10 + 2 * math.pi * k / 10; walk["obst"].append([round(5.25 * math.cos(a), 2), round(-5.25 * math.sin(a), 2), 0.55])
walk["obst"].append([0, 0, 2.85])
L['walk'] = walk
# lanterns hung in the caves: lit in the bake (so the rock glows round them) and drawn as lamps in the page
lamps = []
for C in L['caves']:
    N = C['nodes']
    for i in range(1, len(N) - 1):
        x, z, w, h = N[i]; lamps.append([x, z, round(min(h - 0.7, 3.6) + 0.25, 2), 1.0 if w > 3 else 0.6])
L['caveLamps'] = lamps
L['start'] = {"x": 4.0, "z": 42.0, "yaw": 0.08}

# ---------- exhibits ----------
EX = []
def face(px, pz, tx, tz): return math.atan2(tx - px, tz - pz)   # yaw whose forward (sin, cos) points at the target
# the Cove: framed panels in seven of the rotunda's arches, facing the fountain
for k, deg in enumerate((61.9, 97.9, 133.9, 205.9, 313.9, 349.9, 241.9)):
    a = math.radians(deg); x, z = 4.55 * math.cos(a), -4.55 * math.sin(a)
    yaw = face(x,z,0,0)
    EX.append({"slot": "cove%d" % k, "x": round(x, 2), "z": round(z, 2), "y": 1.3, "yaw": round(yaw, 3), "kind": "frame", "view": 1.35 if k == 6 else 1.75})
    if k == 6:  # protect the new display without closing the arrival and terrace routes
        for offset in (-.58, 0, .58):
            walk["obst"].append([round(x + offset * math.cos(yaw),2), round(z - offset * math.sin(yaw),2), .37])
# the Causeway: tablets beside the stones between the far pavilion and the arch
cw = L['stones']['causeway']
def along(pts, s):
    for i in range(len(pts) - 1):
        a, b = pts[i], pts[i + 1]; d = math.hypot(b[0] - a[0], b[1] - a[1])
        if s <= d: t = s / d; return (lerp(a[0], b[0], t), lerp(a[1], b[1], t), (b[0] - a[0]) / d, (b[1] - a[1]) / d)
        s -= d
    return (pts[-1][0], pts[-1][1], 0, 1)
tot = sum(math.hypot(cw[i + 1][0] - cw[i][0], cw[i + 1][1] - cw[i][1]) for i in range(len(cw) - 1))
for k in range(6):
    s = tot - 12 - k * 8.5; x, z, ux, uz = along(cw, s); side = 1 if k % 2 == 0 else -1
    px, pz = x + uz * 2.7 * side, z - ux * 2.7 * side
    EX.append({"slot": "cause%d" % k, "x": round(px, 2), "z": round(pz, 2), "y": 0, "yaw": round(face(px, pz, x, z), 3), "kind": "tablet", "view": 3.0})
    walk["obst"].append([round(px, 2), round(pz, 2), 1.4])
# the Grotto: arcade cabinets along both walls of the chamber, facing the middle
def cave_at(C, s):
    N = C['nodes']
    for i in range(len(N) - 1):
        a, b = N[i], N[i + 1]; d = math.hypot(b[0] - a[0], b[1] - a[1])
        if s <= d: t = s / d; return (lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t), (b[0] - a[0]) / d, (b[1] - a[1]) / d)
        s -= d
grot = L['caves'][1]; N = grot['nodes']
s0 = sum(math.hypot(N[i + 1][0] - N[i][0], N[i + 1][1] - N[i][1]) for i in range(3))   # distance to the chamber's middle
for k in range(10):
    side = 1 if k < 5 else -1; q = (k % 5 - 2) * 2.3
    x, z, w, ux, uz = cave_at(grot, s0 + q); off = w - 1.15
    px, pz = x + uz * off * side, z - ux * off * side
    if k == 9: continue  # Feature Creep moved to the multiplayer terrace.
    EX.append({"slot": "grotto%d" % k, "x": round(px, 2), "z": round(pz, 2), "y": 0.25, "yaw": round(face(px, pz, x, z), 3), "kind": "cabinet", "view": 2.6})
    walk["obst"].append([round(px, 2), round(pz, 2), 0.95])
tun = L['caves'][0]; N = tun['nodes']
s0 = sum(math.hypot(N[i + 1][0] - N[i][0], N[i + 1][1] - N[i][1]) for i in range(4))
for k, (q, side) in enumerate(((-1.6, 1), (1.6, 1), (0.0, -1))):
    x, z, w, ux, uz = cave_at(tun, s0 + q); off = w - 1.15
    px, pz = x + uz * off * side, z - ux * off * side
    if k == 1: continue  # Liability Grid now has a live multiplayer deployment.
    EX.append({"slot": "workshop%d" % k, "x": round(px, 2), "z": round(pz, 2), "y": 0.25, "yaw": round(face(px, pz, x, z), 3), "kind": "cabinet", "view": 2.6})
    walk["obst"].append([round(px, 2), round(pz, 2), 0.95])
# Arcade cabinets are set back from the walking line, facing the middle of the terrace.
for k, (x,z,tx,tz) in enumerate(((99.7,21.7,96.5,22.6), (98.5,25.25,95.1,23.3), (97.12,28.1,96.2,24.25), (94.3,26.55,96.0,23.9))):
    EX.append({"slot": "multi%d" % k, "x": x, "z": z, "y": L['multiplayer']['deck'],
               "yaw": round(face(x,z,tx,tz),3), "kind": "cabinet", "view": 2.7})
    walk["obst"].append([x,z,0.85])
# Prevent cutting into the baked stack next to the terrace without altering the stack.
east = next(I for I in L['islets'] if I['name'] == L['multiplayer']['stack'])
walk["obst"].append([east['x'], east['z'], east['R'] + .28])
# the Hidden Lagoon: lanterns floating off the small pavilion
for k, deg in enumerate((40, 90, 140)):
    a = math.radians(deg); x, z = 78 + 7.2 * math.cos(a), -112 - 7.2 * math.sin(a)
    EX.append({"slot": "lantern%d" % k, "x": round(x, 2), "z": round(z, 2), "y": 0, "yaw": round(face(x, z, 78, -112), 3), "kind": "lantern", "view": 4.6})
L['exhibits'] = EX

# ---------- guides: welcome board, area boards and fingerposts (yaw = the way the board faces) ----------
L['guides'] = [
  {"id": "welcome", "kind": "board", "x": 7.4, "z": 40.6, "y": 0.9, "yaw": round(face(7.4, 40.6, 3.6, 42.4), 3)},
  {"id": "cove", "kind": "board", "x": -2.6, "z": 6.3, "y": 1.3, "yaw": round(face(-2.6, 6.3, 1.4, 9.5), 3)},
  {"id": "post-cove", "kind": "post", "x": 5.6, "z": 3.2, "y": 1.3},
  {"id": "post-p1", "kind": "post", "x": 36.2, "z": -14.6, "y": 1.3},
  {"id": "lighthouse", "kind": "board", "x": 61.6, "z": -21.8, "y": 1.3, "yaw": round(face(61.6, -21.8, 57, -22), 3)},
  {"id": "causeway", "kind": "board", "x": 84.9, "z": -15.0, "y": 1.3, "yaw": round(face(84.9, -15.0, 82, -20), 3)},
  {"id": "post-multiplayer", "kind": "post", "x": 81.24, "z": -16.4, "y": 0.425},
  {"id": "multiplayer", "kind": "board", "x": 93.45, "z": 22.25, "y": 1.3, "yaw": round(face(93.45,22.25,96.0,19.2),3)},
  {"id": "post-arch", "kind": "post", "x": 74.0, "z": -66.0, "y": 0.0},
  {"id": "falls", "kind": "board", "x": 20.2, "z": -62.6, "y": 0.6, "yaw": round(face(20.2, -62.6, 23, -66), 3)},
  {"id": "post-falls", "kind": "post", "x": 23.6, "z": -62.4, "y": 0.6},
  {"id": "grotto", "kind": "board", "x": 39.6, "z": -73.0, "y": 0.25, "yaw": round(face(39.6, -73.0, 37, -69), 3)},
  {"id": "lagoon", "kind": "board", "x": 80.2, "z": -109.6, "y": 1.3, "yaw": round(face(80.2, -109.6, 76, -113), 3)},
  {"id": "tunnel", "kind": "board", "x": -28.0, "z": -22.6, "y": 0.0, "yaw": round(face(-28.0, -22.6, -25, -15), 3)},
  {"id": "workshop", "kind": "board", "x": -24.2, "z": -53.6, "y": 0.25, "yaw": round(face(-24.2, -53.6, -26.2, -57), 3)},
]
for g in L['guides']: walk["obst"].append([g['x'], g['z'], 0.45])
L['areas'] = [
  {"id": "landing", "x": 5, "z": 40, "r": 7}, {"id": "cove", "x": 0, "z": 0, "r": 12}, {"id": "lighthouse", "x": 50, "z": -20, "r": 20},
  {"id": "causeway", "x": 78, "z": -52, "r": 26}, {"id": "falls", "x": 22, "z": -62, "r": 9}, {"id": "grotto", "x": 50, "z": -88, "r": 16},
  {"id": "multiplayer", "x": 97.6, "z": 24.0, "r": 8.0},
  {"id": "lagoon", "x": 76, "z": -112, "r": 18}, {"id": "tunnel", "x": -31, "z": -38, "r": 14}, {"id": "workshop", "x": -25, "z": -56, "r": 7},
]
json.dump(L, open(os.path.join(ROOT, 'src', 'layout.json'), 'w'), indent=1)
print('exhibits', len(EX), 'discs', len(walk['discs']), 'segs', len(walk['segs']), 'obst', len(walk['obst']))
