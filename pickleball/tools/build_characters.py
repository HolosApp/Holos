#!/usr/bin/env python3
"""Builds the game's cast from MakeHuman data (CC0 base mesh, rig, weights, targets, system wardrobe).

usage: build_characters.py <mpfb2 data dir> <makehuman public/data dir> <out assets dir>
Every character becomes assets/chars/<id>.json (header + base64 buffers).
"""
import sys, json, gzip, os, base64, math
import numpy as np
from PIL import Image
from scipy.spatial import cKDTree
from scipy.ndimage import uniform_filter

MP, MH, OUT = sys.argv[1:4]
CH, TX = OUT + '/chars', OUT + '/tex'
os.makedirs(CH, exist_ok=True); os.makedirs(TX, exist_ok=True)
S = 0.1  # decimetres -> metres

# ---------- base mesh ----------
V, VT, G = [], [], {}
g = None
for l in open(MP + '/3dobjs/base.obj'):
    if l.startswith('v '): V.append([float(x) for x in l.split()[1:4]])
    elif l.startswith('vt '): VT.append([float(x) for x in l.split()[1:3]])
    elif l.startswith('g '): g = l.split()[1]
    elif l.startswith('f '):
        G.setdefault(g, []).append([tuple(int(y) - 1 for y in x.split('/')[:2]) for x in l.split()[1:]])
V, VT = np.array(V), np.array(VT)
RIG = json.load(open(MP + '/rigs/standard/rig.mixamo.json'))['bones']
WJ = json.load(open(MP + '/rigs/standard/weights.mixamo.json'))['weights']
BN = []
def add(b):
    if b in BN: return
    p = RIG[b]['parent']
    if p: add(p)
    BN.append(b)
for b in RIG: add(b)
BI = {b: i for i, b in enumerate(BN)}
SHORT = [b.replace('mixamorig:', '') for b in BN]
SI = {b: i for i, b in enumerate(SHORT)}
W = np.zeros((len(V), len(BN)))
for b, lst in WJ.items():
    for i, w in lst: W[i, BI[b]] = w
s = W.sum(1); print('unweighted verts', (s == 0).sum()); s[s == 0] = 1; W /= s[:, None]

def target(name):
    p = f'{MP}/targets/{name}.target.gz'
    d = np.zeros_like(V)
    for l in gzip.open(p, 'rt'):
        q = l.split()
        if len(q) == 4 and not l.startswith('#'): d[int(q[0])] = [float(x) for x in q[1:]]
    return d

def lohi(v, lo, mid, hi):
    return [(mid, 1 - (v - .5) * 2), (hi, (v - .5) * 2)] if v >= .5 else [(lo, 1 - v * 2), (mid, v * 2)]

def body(c):
    sex, P = c['sex'], V.copy()
    age = [('young', 1 - c.get('age', 0)), ('old', c.get('age', 0))]
    mus = lohi(c.get('muscle', .6), 'minmuscle', 'averagemuscle', 'maxmuscle')
    wei = lohi(c.get('weight', .45), 'minweight', 'averageweight', 'maxweight')
    hei = .5 + (c.get('height', .5) - .5) * .6
    for a, wa in age:
        if wa <= 0: continue
        for r, wr in c['race'].items(): P += wa * wr * target(f'macrodetails/{r}-{sex}-{a}')
        for m, wm in mus:
            for w, ww in wei:
                k = wa * wm * ww
                if k <= 0: continue
                P += k * target(f'macrodetails/universal-{sex}-{a}-{m}-{w}')
                h = abs(hei - .5) * 2
                if h: P += k * h * target(f'macrodetails/height/{sex}-{a}-{m}-{w}-' + ('maxheight' if hei > .5 else 'minheight'))
    for t, k in c.get('face', {}).items(): P += k * target(t)
    return P

# ---------- mesh helpers ----------
class Mesh:
    """tri soup with shared topology: pos (n,3), wts (n,b), uv per corner"""
    def __init__(s, pos, wts, tri, uvi, uv): s.pos, s.wts, s.tri, s.uvi, s.uv = pos, wts, np.array(tri, int).reshape(-1, 3), np.array(uvi, int).reshape(-1, 3), uv
    def keep(s, m): return Mesh(s.pos, s.wts, s.tri[m], s.uvi[m], s.uv)

def tris(faces):
    t, u = [], []
    for f in faces:
        for a, b, c in ((0, 1, 2), (0, 2, 3)) if len(f) == 4 else ((0, 1, 2),):
            t.append([f[a][0], f[b][0], f[c][0]]); u.append([f[a][1], f[b][1], f[c][1]])
    return t, u

PX = {}
def proxy(kind, name, P, H):
    if (kind, name) not in PX:
        d = json.load(open(f'{MH}/proxies/{kind}/{name}/{name}.json'))
        f, t, u, i = d['faces'], [], [], 0
        while i < len(f):
            assert f[i] == 11, f[i]
            v, uu = f[i+1:i+5], f[i+6:i+10]; i += 10
            t += [[v[0], v[1], v[2]], [v[0], v[2], v[3]]]; u += [[uu[0], uu[1], uu[2]], [uu[0], uu[2], uu[3]]]
        PX[kind, name] = (np.array(d['ref_vIdxs']), np.array(d['weights']), np.array(d['offsets']), t, u, np.array(d['uvs'][0]).reshape(-1, 2))
    r, w, o, t, u, uv = PX[kind, name]
    pos = (P[r] * w[:, :, None]).sum(1) + o * H
    return Mesh(pos, (W[r] * np.clip(w, 0, 1)[:, :, None]).sum(1), t, u, uv)

def components(tri, n):
    p = np.arange(n)
    def find(a):
        while p[a] != a: p[a] = p[p[a]]; a = p[a]
        return a
    for a, b, c in tri:
        ra, rb, rc = find(a), find(b), find(c); p[rb] = ra; p[find(rc)] = ra
    return np.array([find(i) for i in range(n)])

def weld(m):
    """merge coincident verts so components / normals behave"""
    k = np.round(m.pos, 4); _, first, inv = np.unique(k, axis=0, return_index=True, return_inverse=True)
    return Mesh(m.pos[first], m.wts[first], inv.reshape(-1)[m.tri], m.uvi, m.uv)

def clip(m, f):
    """keep where f(pos)>=0, cutting triangles cleanly"""
    pos, wts, uv = list(m.pos), list(m.wts), list(m.uv); d = f(m.pos); d = np.where(np.abs(d) < 1e-6, 1e-6, d)
    T, U, cp, cu = [], [], {}, {}
    def cut(a, b, ua, ub):
        k = (min(a, b), max(a, b)); t = d[a] / (d[a] - d[b])
        if k not in cp: cp[k] = len(pos); pos.append(m.pos[a] + (m.pos[b] - m.pos[a]) * t); wts.append(m.wts[a] + (m.wts[b] - m.wts[a]) * t)
        q = (min(ua, ub), max(ua, ub))
        if q not in cu: cu[q] = len(uv); uv.append(m.uv[ua] + (m.uv[ub] - m.uv[ua]) * t)
        return cp[k], cu[q]
    for t, u in zip(m.tri, m.uvi):
        ins = d[t] >= 0
        if ins.all(): T.append(list(t)); U.append(list(u)); continue
        if not ins.any(): continue
        poly = []
        for i in range(3):
            j = (i + 1) % 3
            if ins[i]: poly.append((t[i], u[i]))
            if ins[i] != ins[j]: poly.append(cut(t[i], t[j], u[i], u[j]))
        for i in range(1, len(poly) - 1):
            T.append([poly[0][0], poly[i][0], poly[i+1][0]]); U.append([poly[0][1], poly[i][1], poly[i+1][1]])
    return Mesh(np.array(pos), np.array(wts), T, U, np.array(uv))

def normals(m):
    a, b, c = (m.pos[m.tri[:, i]] for i in range(3)); fn = np.cross(b - a, c - a); n = np.zeros_like(m.pos)
    for i in range(3): np.add.at(n, m.tri[:, i], fn)
    return n / np.maximum(np.linalg.norm(n, axis=1), 1e-12)[:, None]

def smooth(m, it, lam=.5, mask=None):
    e = np.unique(np.sort(np.vstack([m.tri[:, [0, 1]], m.tri[:, [1, 2]], m.tri[:, [0, 2]]]), axis=1), axis=0)
    for _ in range(it):
        s, c = np.zeros_like(m.pos), np.zeros(len(m.pos))
        np.add.at(s, e[:, 0], m.pos[e[:, 1]]); np.add.at(s, e[:, 1], m.pos[e[:, 0]]); np.add.at(c, e[:, 0], 1); np.add.at(c, e[:, 1], 1)
        d = (s / np.maximum(c, 1)[:, None] - m.pos) * lam
        if mask is not None: d *= mask[:, None]
        m.pos = m.pos + np.where(c[:, None] > 0, d, 0)

def joint(P, spec):
    if spec['strategy'] == 'CUBE': return P[CUBE[spec['cube_name']]].mean(0)
    if spec['strategy'] == 'MEAN': return P[spec['vertex_indices']].mean(0)
    return P[spec['vertex_index']]
CUBE = {k: sorted({c[0] for f in v for c in f}) for k, v in G.items() if k.startswith('joint')}

# ---------- textures ----------
def tex(img, name, size=None, q=88):
    if size and img.size[0] != size: img = img.resize((size, size), Image.LANCZOS)
    p = f'{TX}/{name}'
    if name.endswith('.jpg'): img.convert('RGB').save(p, quality=q, optimize=True)
    else: img.save(p, optimize=True)
def bleed(img, it=12):
    """spread hair colour under transparent texels so mips don't go white"""
    a = np.array(img.convert('RGBA')).astype(float); al = a[..., 3:] / 255; rgb = a[..., :3] * al; w = al.copy()
    base, bw = rgb.copy(), w.copy()
    for r in (2, 4, 8, 16, 32):
        def blur(x): return uniform_filter(x, (2 * r + 1, 2 * r + 1, 1))
        b, c = blur(base), blur(bw); miss = np.clip(1 - w * 4, 0, 1); add_ = b / np.maximum(c, 1e-4)
        rgb = np.where(w > .05, rgb, add_ * .999); w = np.maximum(w, np.where(c > .002, .06, 0))
    out = np.where(al > .05, a[..., :3], rgb); return Image.fromarray(np.dstack([np.clip(out, 0, 255), a[..., 3]]).astype('uint8'), 'RGBA')

def neutral(img, mean=150, con=1.15):
    a = np.array(img.convert('RGBA')).astype(float); k = a[..., 3] > 128; l = a[..., :3].mean(2); m, d = l[k].mean(), l[k].std() + 1e-6
    l = np.clip(mean + (l - m) * min(con * 38 / d, 3.2), 12, 255); return Image.fromarray(np.dstack([l, l, l, a[..., 3]]).astype('uint8'), 'RGBA')

def raster(m, n):
    """bake object-space position into uv space"""
    img, cov = np.zeros((n, n, 3)), np.zeros((n, n), bool)
    for t, u in zip(m.tri, m.uvi):
        q = m.uv[u] * [n, -n] + [0, n]; lo, hi = np.floor(q.min(0)).astype(int) - 1, np.ceil(q.max(0)).astype(int) + 1
        lo, hi = np.clip(lo, 0, n - 1), np.clip(hi, 0, n - 1); xs, ys = np.meshgrid(np.arange(lo[0], hi[0] + 1), np.arange(lo[1], hi[1] + 1))
        (x0, y0), (x1, y1), (x2, y2) = q; det = (y1 - y2) * (x0 - x2) + (x2 - x1) * (y0 - y2)
        if abs(det) < 1e-9: continue
        a = ((y1 - y2) * (xs + .5 - x2) + (x2 - x1) * (ys + .5 - y2)) / det; b = ((y2 - y0) * (xs + .5 - x2) + (x0 - x2) * (ys + .5 - y2)) / det; c = 1 - a - b
        k = (a > -.08) & (b > -.08) & (c > -.08)
        p = a[..., None] * m.pos[t[0]] + b[..., None] * m.pos[t[1]] + c[..., None] * m.pos[t[2]]
        yy, xx = ys[k], xs[k]; img[yy, xx] = p[k]; cov[yy, xx] = True
    for _ in range(6):
        for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            r, c2 = np.roll(img, (dy, dx), (0, 1)), np.roll(cov, (dy, dx), (0, 1)); k = c2 & ~cov; img[k] = r[k]; cov |= k
    return img, cov

def step(x, w=.02): return np.clip(x / w + .5, 0, 1)
def designs(m, ao, tag, n=1024):
    p, cov = raster(m, n); x, y, z = p[..., 0], p[..., 1], p[..., 2]; ax = np.abs(x)
    top = m.pos[np.unique(m.tri)]; y0, y1 = top[:, 1].min(), top[:, 1].max(); t = (y - y0) / (y1 - y0); slv = ax.max()
    shade = np.array(ao.convert('L').resize((n, n), Image.LANCZOS)).astype(float) / 255
    hem = np.maximum(step(slv - .22 - ax) * -1 + 1, step(.035 - t))  # sleeve + bottom trim
    neck = step(t - .955) * step(1.05 - ax)
    diag = t * 2.6 + x * .45 - 1.35
    D = {
        'plain': (neck * 0, np.maximum(hem, neck)),
        'side': (step(ax - 1.12) * step(1.62 - ax) * step(.78 - t), np.maximum(hem, neck)),
        'yoke': (step(t - .8 + .04 * np.cos(x * 2.2)), np.maximum(step(.012 - np.abs(t - .775 + .04 * np.cos(x * 2.2)), .008), hem)),
        'sash': (step(.2 - np.abs(diag - .3)), np.maximum(step(.035 - np.abs(diag - .56)), neck)),
        'hoops': (step(.055 - np.abs(((t * 5) % 1) - .5) * .32) * step(.86 - t), neck),
        'fade': (np.clip(1.15 - t * 1.9 + .10 * np.sin(x * 9 + t * 22) * (1 - t), 0, 1), np.maximum(hem, neck)),
        'chev': (step(.09 - np.abs(t - .60 - ax * .10)), np.maximum(step(.02 - np.abs(t - .47 - ax * .10)), neck)),
    }
    for k, (a, b) in D.items():
        tex(Image.fromarray(np.dstack([a * 255, b * 255, shade * 255]).astype('uint8')), f'kit_{tag}_{k}.jpg', q=90)

# ---------- pack ----------
def pack(c, meshes, P):
    bones = [{'n': SHORT[i], 'p': BI[RIG[b]['parent']] if RIG[b]['parent'] else -1, 'h': joint(P, RIG[b]['head']).round(4).tolist(), 't': joint(P, RIG[b]['tail']).round(4).tolist()} for i, b in enumerate(BN)]
    low = min(m.pos[np.unique(m.tri)][:, 1].min() for _, m, _ in meshes); out = []
    for b in bones:
        for k in 'ht': b[k] = [round(b[k][0] * S, 5), round((b[k][1] - low) * S, 5), round(b[k][2] * S, 5)]
    for name, m, extra in meshes:
        n = normals(m)
        if extra.pop('flipn', 0): n = -n
        key = m.tri.reshape(-1).astype(np.int64) * 1000003 + m.uvi.reshape(-1); _, first, inv = np.unique(key, return_index=True, return_inverse=True)
        vi, ui = m.tri.reshape(-1)[first], m.uvi.reshape(-1)[first]
        pos = (m.pos[vi] - [0, low, 0]) * S; w = m.wts[vi]; idx = np.argsort(-w, 1)[:, :4]; ww = np.take_along_axis(w, idx, 1); ww /= np.maximum(ww.sum(1), 1e-9)[:, None]
        uv = m.uv[ui]; q = np.round(ww * 255).astype(int); q[:, 0] += 255 - q.sum(1)
        lo, hi = pos.min(0), pos.max(0)
        enc = lambda a: base64.b64encode(a.tobytes()).decode()
        out.append({'name': name, 'n': len(vi), 'lo': lo.round(5).tolist(), 'hi': hi.round(5).tolist(),
                    'pos': enc(np.round((pos - lo) / np.maximum(hi - lo, 1e-9) * 65535).astype('<u2')), 'nor': enc(np.round(n[vi] * 127).astype('i1')),
                    'uv': enc(uv.astype('<f4')) if (uv.max() > 1 or uv.min() < 0) else enc(np.round(uv * 65535).astype('<u2')), 'uvf': int(uv.max() > 1 or uv.min() < 0),
                    'si': enc(idx.astype('u1')), 'sw': enc(q.astype('u1')), 'ix': enc(inv.reshape(-1).astype('<u2' if len(vi) < 65536 else '<u4')), **extra})
    meta = {k: c[k] for k in ('id', 'sex')}
    json.dump({**meta, 'height': round(float((P[:13380, 1].max() - low) * S), 3), 'bones': bones, 'meshes': out}, open(f'{CH}/{c["id"]}.json', 'w'), separators=(',', ':'))
    print(c['id'], sum(o['n'] for o in out), 'verts', os.path.getsize(f'{CH}/{c["id"]}.json') // 1024, 'KB', 'h', round(float((P[:13380, 1].max() - low) * S), 2))

def covered(P, N, meshes, reach):
    hit = np.zeros(13380, bool); pts = []
    for m, r in meshes:
        a, b, c = (m.pos[m.tri[:, i]] for i in range(3)); k = np.random.default_rng(1).random((len(a), 14, 2)); k = np.where(k.sum(2, keepdims=True) > 1, 1 - k, k)
        pts = (a[:, None] + (b - a)[:, None] * k[..., :1] + (c - a)[:, None] * k[..., 1:]).reshape(-1, 3); T = cKDTree(pts)
        for t in np.arange(-.18, r, .06): hit |= T.query(P[:13380] + N[:13380] * t, distance_upper_bound=.13)[0] < .13
    return hit

BODYT, BODYU = tris(G['body']); BODYT, BODYU = np.array(BODYT), np.array(BODYU)
DONE = set()

def build(c):
    P = body(c); H = P[:13380, 1].max() - P[:13380, 1].min(); H = H / 16.6
    J = {n: joint(P, RIG[b]['head']) for n, b in zip(SHORT, BN)}
    male = c['sex'] == 'male'; B = Mesh(P, W, BODYT, BODYU, VT); N = normals(B); meshes, cover = [], []
    # --- suit: tee + pants from the MakeHuman system wardrobe
    suit = 'male_casualsuit04' if male else 'female_casualsuit01'
    s = weld(proxy('clothes', suit, P, H)); comp = components(s.tri, len(s.pos)); hipy = J['Hips'][1]
    ids = {k: s.pos[comp == k] for k in np.unique(comp[s.tri[:, 0]])}
    topk = [k for k, q in ids.items() if q[:, 1].max() > J['Spine2'][1]]; istop = np.isin(comp[s.tri[:, 0]], topk)
    top, pants = s.keep(istop), s.keep(~istop)
    d = f'{MH}/proxies/clothes/{suit}/textures/{suit}'; tag = 'm' if male else 'f'
    ax = lambda q: np.abs(q[:, 0])
    if c.get('top') == 'tank':
        arm = top.wts[:, [SI[a + b] for a in ('Left', 'Right') for b in ('Arm', 'ForeArm', 'Hand')]].sum(1); top = clip(top, lambda q: .40 - arm); tag += 't'
    if c.get('top') == 'long': tag += ''
    if male:  # looser athletic fit
        n = normals(top); k = np.clip((J['Spine2'][1] - top.pos[:, 1]) / 4, 0, 1); top.pos = top.pos + n * (.05 + .10 * k)[:, None]
    else: top.pos = top.pos + normals(top) * .07
    if tag not in DONE:
        DONE.add(tag); ref = Mesh(top.pos, top.wts, top.tri, top.uvi, top.uv); designs(ref, Image.open(d + '_ao.png'), tag)
        tex(Image.open(d + '_normal.png'), f'kit_{tag[0]}_n.jpg', 512)
    kn, cr = J['LeftLeg'][1], J['LeftUpLeg'][1]; L, R = J['LeftUpLeg'], J['RightUpLeg']
    bot = c.get('bottom', 'shorts'); cuty = {'shorts': kn + (cr - kn) * .20, 'short': kn + (cr - kn) * .52, 'skirt': kn + (cr - kn) * .74, 'long': -99, 'capri': kn - 1.6}[bot]
    pt = clip(pants, lambda q: q[:, 1] - cuty) if bot != 'long' else pants
    if bot in ('shorts', 'short'):
        q = pt.pos; smooth(pt, 3); q = pt.pos; side = np.sign(q[:, 0]); k = np.clip((cr + .1 - q[:, 1]) / (cr - cuty), 0, 1)
        cx, cz = side * (L[0] + .12), L[2]; dx, dz = q[:, 0] - cx, q[:, 2] - cz; f = 1 + (.34 if bot == 'shorts' else .2) * k ** .8
        nx = cx + dx * f; nx = np.where(k > 0, side * np.maximum(np.abs(nx), .06), nx); pt.pos = np.column_stack([nx, q[:, 1], cz + dz * f]); n = normals(pt); pt.pos += n * .06 * (1 - k)[:, None]
    meshes.append(('top', top, {'mat': 'kit', 'map': f'kit_{tag}_', 'nm': f'kit_{tag[0]}_n.jpg'})); meshes.append(('bottom', pt, {'mat': 'pants'}))
    cover += [(top, 1.0 if male else .7), (pt, 1.5 if bot != 'long' else .8)]
    if bot == 'skirt':
        yw, yh = J['Hips'][1] + .75, kn + (cr - kn) * .50; na, nr = 192, 14; th = np.linspace(0, 2 * np.pi, na, endpoint=False); q = pt.pos; ce = np.array([0, q[:, 2][q[:, 1] > cr].mean()])
        ang = np.arctan2(q[:, 2] - ce[1], q[:, 0]); rad = np.hypot(q[:, 0], q[:, 2] - ce[1]); pos, wt, uv = [], [], []; prev = None
        for j in range(nr):
            f = j / (nr - 1); y = yw + (yh - yw) * f; k = np.abs(q[:, 1] - y) < .35; r = np.array([rad[k & (np.abs((ang - t + np.pi) % (2 * np.pi) - np.pi) < .22)].max(initial=0) for t in th])
            r = np.where(r == 0, prev if prev is not None else 1.2, r); r = np.real(np.fft.ifft(np.fft.fft(r) * (np.abs(np.fft.fftfreq(na, 1 / na)) < 5)))
            r = r + .07; r = r if prev is None else np.maximum(r, prev + .015); prev = r; pl = (np.abs(((th * 24 / np.pi) % 2) - 1) - .5) * .30 * f ** 1.2; rr = r + f * .72 + pl
            for i, t in enumerate(th):
                X = rr[i] * np.cos(t); pos.append([X, y - .05 * f * np.cos(24 * t), ce[1] + rr[i] * np.sin(t)]); lw = np.clip(.5 + X / 1.1, 0, 1); w = np.zeros(len(BN)); a = np.clip(f * 1.5 - .1, 0, 1) * .86
                w[SI['Hips']] = 1 - a; w[SI['LeftUpLeg']] = a * lw; w[SI['RightUpLeg']] = a * (1 - lw); wt.append(w); uv.append([i / na, 1 - f])
        T = [];
        for j in range(nr - 1):
            for i in range(na): a, b = j * na + i, j * na + (i + 1) % na; T += [[a, b, a + na], [b, b + na, a + na]]
        meshes.append(('skirt', Mesh(np.array(pos), np.array(wt), T, T, np.array(uv)), {'mat': 'skirt'}))
    # --- shoes
    sh = proxy('clothes', c.get('shoes', 'shoes06'), P, H); meshes.append(('shoes', sh, {'mat': 'shoes', 'map': c.get('shoes', 'shoes06') + '.jpg'})); cover.append((sh, .5))
    # --- skin, minus whatever the clothes hide
    hid = covered(P, N, cover, 1); allh = hid[BODYT].all(1)
    for _ in range(2):
        e = np.ones(13380, bool); e[np.unique(BODYT[~allh])] = False; allh = e[BODYT].all(1)
    foot = P[:, 1] < J['LeftFoot'][1] + .05; allh |= foot[BODYT].all(1)
    meshes.insert(0, ('body', B.keep(~allh), {'mat': 'skin', 'map': 'skin_' + c['skin'] + '.jpg'}))
    # --- face bits
    meshes.append(('eyes', proxy('eyes', 'Low-Poly', P, H), {'mat': 'eyes', 'map': f'eye_{c.get("eyes", "brown")}.jpg'}))
    meshes.append(('brows', proxy('eyebrows', c.get('brows', 'eyebrow001'), P, H), {'mat': 'brows', 'map': c.get('brows', 'eyebrow001') + '.png'}))
    meshes.append(('lashes', proxy('eyelashes', 'eyelashes02', P, H), {'mat': 'lashes', 'map': 'lashes.png'}))
    # --- hair + headwear
    hd = P[:13380][W[:13380, SI['Head']] > .9]; hy0, hy1 = J['Head'][1], hd[:, 1].max(); ey = P[14598:14670].mean(0)[1]; brow = ey + (hy1 - ey) * .36; hat = c.get('hat')
    zc = (hd[:, 2].max() + hd[:, 2].min()) / 2
    line = lambda q: q[:, 1] - (brow + .12 - np.clip((zc + .5 - q[:, 2]) / 2, 0, 1) * .42)   # cap edge dips to the nape
    if c.get('hair'):
        h = proxy('hair', c['hair'], P, H)
        if hat == 'cap': h = clip(h, lambda q: -line(q) + .02)
    if hat:
        cap = B.keep((W[BODYT, SI['Head']] > .5).all(1) & (P[BODYT][:, :, 1].min(1) > ey)); 
        cap = clip(cap, line); lift = .16 if hat == 'cap' else .20
        if hat != 'cap': cap = clip(cap, lambda q: (.40 if hat == 'visor' else .36) - line(q)); lift = .24 if c.get('hair') else .12
        ln = line(cap.pos); smooth(cap, 14 if hat == 'cap' else 4, .5, np.clip((ln - .08) / .35, 0, 1) if hat == 'cap' else np.zeros(len(cap.pos))); n = normals(cap); cap.pos = cap.pos + n * lift
        if hat == 'cap': cap.pos[:, 1] += .06
        if c.get('hair'):  # tuck the hair under the hat
            ci = np.unique(cap.tri); T_ = cKDTree(cap.pos[ci]); ds, ii = T_.query(h.pos); out = ((h.pos - cap.pos[ci][ii]) * n[ci][ii]).sum(1) + .05; k = np.clip(1 - (ds - .10) / .30, 0, 1) * np.maximum(out, 0) * (ds < .4); h.pos = h.pos - n[ci][ii] * k[:, None]
        cap.wts = np.zeros_like(cap.wts); cap.wts[:, SI['Head']] = 1; cap.uv = np.zeros_like(cap.uv); meshes.append(('hat', cap, {'mat': 'hat'}))
        if hat != 'band':
            q = cap.pos[np.unique(cap.tri)]; fr = q[q[:, 1] < brow + .5]; zf = fr[:, 2].max(); wx = np.abs(fr[:, 0]).max(); nu, nv = 28, 9; pos = []; front = fr[fr[:, 2] > zc]
            for side in (0, 1):
                for j in range(nv):
                    f = j / (nv - 1)
                    for i in range(nu):
                        a = (i / (nu - 1) - .5) * 2; X0 = a * wx * .93; near = front[np.argsort(np.abs(front[:, 0] - X0))[:8]]; Z0 = near[:, 2].max(); Y0 = brow + .13
                        L_ = (1.02 - .55 * abs(a) ** 2.6) if hat == 'cap' else (.95 - .5 * abs(a) ** 2.6)
                        pos.append([X0 * (1 + .03 * f), Y0 - f * .16 * (1 if a == 0 else 1) - (a * a) * .34 * (.35 + .65 * f) - side * .035, Z0 - .10 + f * L_])
            T = []
            for sd in (0, 1):
                for j in range(nv - 1):
                    for i in range(nu - 1):
                        a = sd * nu * nv + j * nu + i; q4 = [[a, a + nu, a + 1], [a + 1, a + nu, a + nu + 1]]; T += q4 if not sd else [x[::-1] for x in q4]
            j = nv - 1
            for i in range(nu - 1): a = j * nu + i; b = a + nu * nv; T += [[a, b, a + 1], [a + 1, b, b + 1]]
            w = np.zeros((len(pos), len(BN))); w[:, SI['Head']] = 1; meshes.append(('brim', Mesh(np.array(pos), w, T, T, np.zeros((len(pos), 2))), {'mat': 'brim'}))
    if c.get('hair'): meshes.append(('hair', h, {'mat': 'hair', 'map': c['hair'] + '.png'}))
    if c.get('shades'):
        E = [P[14598:14670].mean(0), P[14670:14742].mean(0)]; pos, T, F, FT = [], [], [], []; nz = P[:13380][np.abs(P[:13380, 1] - E[0][1]) < .25]; zf = nz[np.abs(nz[:, 0]) < .12][:, 2].max(); ez = max(E[0][2], E[1][2]) + .30
        for e in E:
            o = len(pos); sx = np.sign(e[0]); pos.append([e[0] + sx * .02, e[1] + .02, ez + .1])
            for i in range(40):
                t = i / 40 * 2 * np.pi; ca, sa = np.cos(t), np.sin(t); x = np.sign(ca) * abs(ca) ** .72 * .315; y = np.sign(sa) * abs(sa) ** .8 * .205; X = e[0] + sx * .02 + x; pos.append([X, e[1] + .02 + y, ez + .1 - (X * X) * .22])
            T += [[o, o + 1 + i, o + 1 + (i + 1) % 40] for i in range(40)]
            for i in range(40): F.append(o + 1 + i)
        w1 = np.zeros((len(pos), len(BN))); w1[:, SI['Head']] = 1; meshes.append(('lens', Mesh(np.array(pos), w1, T, T, np.zeros((len(pos), 2))), {'mat': 'lens'}))
        fp, ft = [], []
        def tube(path, r, closed):
            o = len(fp); m = len(path); path = np.array(path)
            for i in range(m):
                a, b = path[(i - 1) % m] if closed or i else path[i], path[(i + 1) % m] if closed or i < m - 1 else path[i]; d_ = b - a; d_ /= np.linalg.norm(d_); u = np.cross(d_, [0, 1, .01]); u /= np.linalg.norm(u); v = np.cross(u, d_)
                for k in range(6): fp.append(path[i] + r * (u * np.cos(k * np.pi / 3) + v * np.sin(k * np.pi / 3)))
            for i in range(m if closed else m - 1):
                for k in range(6): a, b, c_, d_ = o + i * 6 + k, o + i * 6 + (k + 1) % 6, o + (i + 1) % m * 6 + k, o + (i + 1) % m * 6 + (k + 1) % 6; ft.extend([[a, b, c_], [b, d_, c_]])
        pos = np.array(pos); tube(pos[1:41], .026, True); tube(pos[42:82], .026, True); tube([[-.12, E[0][1] + .06, ez + .11], [0, E[0][1] + .09, ez + .13], [.12, E[0][1] + .06, ez + .11]], .024, False)
        ear = np.abs(hd[(np.abs(hd[:, 1] - ey) < .15) & (np.abs(hd[:, 2] - zc) < .3)][:, 0]).max()
        for sx in (1, -1): xo = abs(E[0][0]) + .33; tube([[sx * xo, ey + .05, ez + .1 - xo * xo * .22], [sx * (ear + .03), ey + .05, ez - .45], [sx * (ear + .02), ey + .02, zc + .1], [sx * ear, ey - .15, zc - .3]], .024, False)
        w2 = np.zeros((len(fp), len(BN))); w2[:, SI['Head']] = 1; meshes.append(('frame', Mesh(np.array(fp), w2, ft, ft, np.zeros((len(fp), 2))), {'mat': 'frame'}))
    # --- wristband
    if c.get('wrist', 1):
        e, h = J['RightForeArm'], J['RightHand']; ax_ = (h - e) / np.linalg.norm(h - e); al = lambda q: (q - e) @ ax_ / np.linalg.norm(h - e)
        wb = B.keep((W[BODYT, SI['RightForeArm']] > .3).all(1)); wb = clip(clip(wb, lambda q: al(q) - .70), lambda q: .93 - al(q)); n = normals(wb); wb.pos = wb.pos + n * .07; wb.uv = np.zeros_like(wb.uv); meshes.append(('wrist', wb, {'mat': 'wrist'}))
    pack(c, meshes, P)

exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'cast.py')).read())

def textures():
    for k, v in SKINS.items():
        im = Image.open(f'{MH}/skins/{v}').convert('RGB').resize((1024, 1024), Image.LANCZOS); tex(im, f'skin_{k}.jpg', q=86)
    for e in ('brown', 'blue', 'green', 'brownlight', 'grey'): tex(Image.open(f'{MH}/proxies/eyes/Low-Poly/textures/{e}_eye.png'), f'eye_{e}.jpg', 256)
    for h in {c.get('hair') for c in CAST} - {None}:
        f = [x for x in os.listdir(f'{MH}/proxies/hair/{h}/textures') if 'diff' in x][0]; tex(neutral(bleed(Image.open(f'{MH}/proxies/hair/{h}/textures/{f}'))), h + '.png')
    for b in {c.get('brows', 'eyebrow001') for c in CAST}:
        f = os.listdir(f'{MH}/proxies/eyebrows/{b}/textures')[0]; tex(Image.open(f'{MH}/proxies/eyebrows/{b}/textures/{f}').convert('RGBA'), b + '.png', 256)
    f = os.listdir(f'{MH}/proxies/eyelashes/eyelashes02/textures')[0]; tex(Image.open(f'{MH}/proxies/eyelashes/eyelashes02/textures/{f}').convert('RGBA'), 'lashes.png', 256)
    for s_ in {c.get('shoes', 'shoes06') for c in CAST}:
        a = np.array(Image.open(f'{MH}/proxies/clothes/{s_}/textures/{s_}_diffuse.png').convert('RGB')).astype(float); l = a.mean(2, keepdims=True); a = l + (a - l) * .0
        a = np.clip(196 + (a - a.mean()) * 1.1, 20, 255); tex(Image.fromarray(a.astype('uint8')), s_ + '.jpg', 512)
only = sys.argv[4:]
if not only or 'textures' in only: textures()
for c in CAST:
    if not only or c['id'] in only: build(c)
