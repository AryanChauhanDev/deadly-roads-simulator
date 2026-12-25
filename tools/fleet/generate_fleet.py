#!/usr/bin/env python3
"""DEADLY ROADS fleet generator v2 (Milestone 5): 50 trucks + 50 buses +
50 tractors, rebuilt to Blender-grade parametric standards.

Honesty note: Blender was not installed on the build machine and a
downloaded Blender tarball was blocked by an execution-risk check, so the
shipped GLBs are produced by this parametric generator, NOT by Blender.
tools/blender/rebuild_fleet.py rebuilds the identical fleet inside Blender
(same geometry core, materials, textures, node contract) so any model can
be opened, refined and re-exported from Blender; tools/blender/
render_fleet_samples.py renders studio shots of the GLBs in Blender.

Geometry: chamfered (beveled) bodywork, profile-prism shells with beveled
caps, hollow cabs/bus bodies with visible interiors behind tinted glass,
lathe tyres with rotated chevron tread lugs, dished rims with vent holes
and hex lug nuts, wheel-arch rings/flares, mudflaps, detailed lights,
grilles, mirrors, tanks, exhausts and archetype equipment. PBR materials
carry embedded generated textures (panel/livery detail, wood, tarp, crate,
gravel, seat fabric, tyre tread, grille mesh, roughness variation and a
detail normal map); vertex colours bake dirt/AO gradients. UVs are in
metres (box projection) so textures tile at real-world scale.

Deterministic: seeded RNG, stable ordering, no timestamps in payloads.
Coordinates: origin ground-center, +Y up, +Z forward, meters.
Wheel nodes: wheel_a{axle}_{L|R}, origin at wheel center, axle along X.
Catalog dims/axles/names/colours are unchanged from v1.
"""
import hashlib, json, math, os, random, struct, sys, zlib

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
OUT = os.path.join(ROOT, "public", "models")

# ------------------------------------------------------------------ textures
def _png(rgb, w, h):
    """rgb: bytes w*h*3 -> PNG bytes (deterministic)."""
    raw = b"".join(b"\0" + rgb[y * w * 3:(y + 1) * w * 3] for y in range(h))
    def chunk(tag, data):
        c = struct.pack(">I", len(data)) + tag + data
        return c + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)
    return (b"\x89PNG\r\n\x1a\n"
            + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0))
            + chunk(b"IDAT", zlib.compress(raw, 9))
            + chunk(b"IEND", b""))

def _noise_grid(seed, n):
    rng = random.Random(seed)
    return [[rng.random() for _ in range(n)] for _ in range(n)]

def _sample(grid, u, v):
    n = len(grid)
    x, y = (u % 1.0) * n, (v % 1.0) * n
    x0, y0 = int(x) % n, int(y) % n
    x1, y1 = (x0 + 1) % n, (y0 + 1) % n
    fx, fy = x - int(x), y - int(y)
    fx, fy = fx * fx * (3 - 2 * fx), fy * fy * (3 - 2 * fy)
    return ((grid[y0][x0] * (1 - fx) + grid[y0][x1] * fx) * (1 - fy)
            + (grid[y1][x0] * (1 - fx) + grid[y1][x1] * fx) * fy)

def _make_textures():
    """Generated PBR detail textures. Albedo maps for tinted materials
    (paint/accent/white) are near-white so baseColorFactor carries colour."""
    tex = {}
    g1, g2 = _noise_grid(11, 8), _noise_grid(23, 16)
    # panel: clean coachwork with very soft tonal variation (seams are geometry)
    S, px = 64, bytearray()
    for y in range(S):
        for x in range(S):
            val = 0.975 + 0.025 * _sample(g1, x / S, y / S)
            px += bytes((int(253 * val), int(253 * val), int(252 * val)))
    tex["panel"] = _png(bytes(px), S, S)
    # metallic-roughness: G = roughness variation, B = metallic (full)
    S, px = 128, bytearray()
    for y in range(S):
        for x in range(S):
            u, v = x / S, y / S
            rough = 0.78 + 0.22 * _sample(g1, u * 2, v * 2)
            if x % 32 < 2:
                rough = min(1.0, rough + 0.15)  # seams rougher
            px += bytes((255, int(255 * rough), 255))
    tex["mr"] = _png(bytes(px), S, S)
    # detail normal map from blurred height noise (subtle)
    S, px = 128, bytearray()
    hgt = [[_sample(g2, x / S * 2, y / S * 2) for x in range(S)] for y in range(S)]
    for y in range(S):
        for x in range(S):
            dx = (hgt[y][(x + 1) % S] - hgt[y][(x - 1) % S]) * 0.55
            dy = (hgt[(y + 1) % S][x] - hgt[(y - 1) % S][x]) * 0.55
            inv = 1.0 / math.sqrt(dx * dx + dy * dy + 1.0)
            px += bytes((int(255 * (0.5 - 0.5 * dx * inv)) // 4 * 4,
                         int(255 * (0.5 + 0.5 * dy * inv)) // 4 * 4,
                         int(255 * inv) // 4 * 4))
    tex["normal"] = _png(bytes(px), S, S)
    # wood planks (coloured; material colour is white)
    S, px = 128, bytearray()
    for y in range(S):
        plank = y // 32
        for x in range(S):
            u, v = x / S, y / S
            grain = 0.82 + 0.28 * _sample(g2, u * 1.5, v * 14 + plank)
            knot = 0.75 if ((x - 20 - plank * 27) % 128) ** 2 + (y % 32 - 16) ** 2 < 30 else 1.0
            gap = 0.45 if y % 32 < 2 else 1.0
            base = (0.52, 0.38, 0.24)
            px += bytes(tuple(min(255, int(255 * c * grain * knot * gap) // 6 * 6) for c in base))
    tex["wood"] = _png(bytes(px), S, S)
    # tarp canvas: weave + seams + faded patches (coloured)
    S, px = 128, bytearray()
    for y in range(S):
        for x in range(S):
            u, v = x / S, y / S
            weave = 0.94 + 0.06 * ((x + y) % 2)
            fade = 0.85 + 0.3 * _sample(g1, u, v)
            seam = 0.7 if x % 64 < 2 or y % 64 < 2 else 1.0
            base = (0.30, 0.40, 0.32)
            px += bytes(tuple(min(255, int(255 * c * weave * fade * seam) // 8 * 8) for c in base))
    tex["tarp"] = _png(bytes(px), S, S)
    # crate: framed panels (coloured)
    S, px = 128, bytearray()
    for y in range(S):
        for x in range(S):
            u, v = x / S, y / S
            frame = x < 10 or x > S - 11 or y < 10 or y > S - 11 or abs(x - y) < 7
            n = 0.85 + 0.25 * _sample(g2, u * 3, v * 3)
            base = (0.46, 0.34, 0.21) if frame else (0.54, 0.42, 0.28)
            px += bytes(tuple(min(255, int(255 * c * n) // 8 * 8) for c in base))
    tex["crate"] = _png(bytes(px), S, S)
    # gravel / dirt load (coloured)
    S, px = 128, bytearray()
    g3 = _noise_grid(37, 32)
    for y in range(S):
        for x in range(S):
            u, v = x / S, y / S
            n = 0.55 + 0.65 * _sample(g3, u, v)
            base = (0.48, 0.42, 0.36)
            px += bytes(tuple(min(255, int(255 * c * n) // 10 * 10) for c in base))
    tex["gravel"] = _png(bytes(px), S, S)
    # seat fabric: woven stripes (coloured)
    S, px = 128, bytearray()
    for y in range(S):
        for x in range(S):
            stripe = 1.15 if (x // 16) % 2 == 0 else 0.85
            weave = 0.92 + 0.08 * ((x + y) % 2)
            base = (0.52, 0.55, 0.66)
            px += bytes(tuple(min(255, int(255 * c * stripe * weave)) for c in base))
    tex["seat"] = _png(bytes(px), S, S)
    # tyre: dark rubber with chevron tread shading (multiplied by grey)
    S, px = 128, bytearray()
    for y in range(S):
        for x in range(S):
            chev = abs((x % 64) - 32) + abs(y - 64) * 0.55
            groove = 0.62 if chev % 32 < 7 else 1.0
            n = 0.9 + 0.15 * _sample(g2, x / S * 4, y / S * 4)
            val = int(255 * 0.62 * groove * n)
            px += bytes((val, val, val))
    tex["tyre"] = _png(bytes(px), S, S)
    # grille mesh (coloured dark)
    S, px = 64, bytearray()
    for y in range(S):
        for x in range(S):
            hole = (x % 8 in (3, 4, 5)) and (y % 8 in (3, 4, 5))
            val = 18 if hole else 78
            px += bytes((val, val, val + 6))
    tex["grille"] = _png(bytes(px), S, S)
    # diamond plate for steps/decks (near-white, tinted by material)
    S, px = 128, bytearray()
    for y in range(S):
        for x in range(S):
            lug = ((x + y) % 32 < 4) or ((x - y) % 32 < 4)
            val = 218 if lug else 196
            px += bytes((val, val, val))
    tex["plate"] = _png(bytes(px), S, S)
    return tex

def _load_textures():
    """Textures are cached as PNGs next to this script (regenerated only
    if missing) so fleet builds and the Blender rebuild stay fast."""
    cache = os.path.join(os.path.dirname(os.path.abspath(__file__)), "textures")
    names = ["panel", "mr", "normal", "wood", "tarp", "crate", "gravel",
             "seat", "tyre", "grille", "plate"]
    if all(os.path.exists(os.path.join(cache, n + ".png")) for n in names):
        return {n: open(os.path.join(cache, n + ".png"), "rb").read()
                for n in names}
    tex = _make_textures()
    os.makedirs(cache, exist_ok=True)
    for n, data in tex.items():
        with open(os.path.join(cache, n + ".png"), "wb") as f:
            f.write(data)
    return tex

TEXTURES = _load_textures()

# ------------------------------------------------------------------ materials
def hexrgb(h):
    h = h.lstrip("#")
    return tuple(int(h[i:i + 2], 16) / 255.0 for i in (0, 2, 4))

class Mat:
    def __init__(self, name, color, metallic=0.0, roughness=0.6, emissive=None,
                 alpha=1.0, albedo=None, mr=False, normal=False, uv_scale=0.5):
        self.name, self.color, self.metallic, self.roughness = name, color, metallic, roughness
        self.emissive, self.alpha = emissive, alpha
        self.albedo, self.mr, self.normal = albedo, mr, normal
        self.uv_scale = uv_scale

def palette(primary, accent):
    p, a = hexrgb(primary), hexrgb(accent)
    return {
        "paint": Mat("paint", p, 0.12, 0.34, albedo="panel"),
        "accent": Mat("accent", a, 0.1, 0.42, albedo="panel"),
        "white": Mat("white", (0.93, 0.93, 0.91), 0.05, 0.42, albedo="panel"),
        "glass": Mat("glass", (0.09, 0.13, 0.15), 0.0, 0.05, alpha=0.50),
        "glass_dark": Mat("glass_dark", (0.04, 0.06, 0.08), 0.0, 0.06, alpha=0.86),
        "tyre": Mat("tyre", (0.30, 0.30, 0.30), 0.0, 0.94, albedo="tyre", uv_scale=1.6),
        "rim": Mat("rim", (0.46, 0.47, 0.49), 0.85, 0.42),
        "metal": Mat("metal", (0.40, 0.41, 0.43), 0.85, 0.45, albedo="plate", mr=True, uv_scale=2.6),
        "dark": Mat("dark", (0.055, 0.057, 0.062), 0.0, 0.62, albedo="panel"),
        "grille": Mat("grille", (0.9, 0.9, 0.92), 0.6, 0.55, albedo="grille", uv_scale=2.2),
        "chrome": Mat("chrome", (0.85, 0.87, 0.90), 1.0, 0.14),
        "cargo": Mat("cargo", (1, 1, 1), 0.0, 0.88, albedo="crate", uv_scale=0.55),
        "tarp": Mat("tarp", (1, 1, 1), 0.0, 0.92, albedo="tarp", uv_scale=0.7),
        "wood": Mat("wood", (1, 1, 1), 0.0, 0.85, albedo="wood", uv_scale=0.55),
        "gravel": Mat("gravel", (1, 1, 1), 0.0, 1.0, albedo="gravel", uv_scale=0.9),
        "seat": Mat("seat", tuple(0.45 + 0.55 * c for c in a), 0.0, 0.92,
                    albedo="seat", uv_scale=1.4),
        "skin": Mat("skin", (0.48, 0.31, 0.21), 0.0, 0.7),
        "interior": Mat("interior", (0.16, 0.15, 0.17), 0.05, 0.85, albedo="panel"),
        "light_head": Mat("light_head", (1.0, 0.96, 0.84), 0.1, 0.2, emissive=(1.0, 0.9, 0.62)),
        "light_tail": Mat("light_tail", (0.72, 0.06, 0.06), 0.1, 0.3, emissive=(0.85, 0.04, 0.04)),
        "light_amber": Mat("light_amber", (0.92, 0.52, 0.06), 0.1, 0.3, emissive=(0.92, 0.46, 0.03)),
        "light_white": Mat("light_white", (0.95, 0.97, 1.0), 0.0, 0.4, emissive=(0.75, 0.8, 0.9)),
    }

UV_SCALE = {name: m.uv_scale for name, m in palette("#888888", "#444444").items()}
# UVs are stored int16-normalized; the real UV is recovered with
# KHR_texture_transform scale = UV_RANGE[mat] (loader applies uScale).
UV_RANGE = {name: max(8.0, m.uv_scale * 16.0)
            for name, m in palette("#888888", "#444444").items()}
# Vertex colours only where dirt/AO reads (body paintwork & cargo).
COLOR_MATS = {"paint", "accent", "white", "dark", "metal", "wood", "tarp",
              "cargo", "gravel", "seat", "interior", "grille"}
TEXTURED = {name for name, m in palette("#888888", "#444444").items() if m.albedo or m.mr or m.normal}

# ------------------------------------------------------------------ geometry
def _rx(a):
    c, s = math.cos(a), math.sin(a)
    return ((1, 0, 0), (0, c, -s), (0, s, c))
def _ry(a):
    c, s = math.cos(a), math.sin(a)
    return ((c, 0, s), (0, 1, 0), (-s, 0, c))
def _rz(a):
    c, s = math.cos(a), math.sin(a)
    return ((c, -s, 0), (s, c, 0), (0, 0, 1))
def _mmul(A, B):
    return tuple(tuple(sum(A[i][k] * B[k][j] for k in range(3)) for j in range(3))
                 for i in range(3))
def _mapply(R, p):
    return tuple(sum(R[i][k] * p[k] for k in range(3)) for i in range(3))

def _clamp(v, lo=0.0, hi=1.0):
    return max(lo, min(hi, v))

def _area(pts):
    return sum(pts[i - 1][0] * p[1] - p[0] * pts[i - 1][1] for i, p in enumerate(pts)) / 2

def _inset(pts, d):
    """Move edge i of a CCW outline inwards by d[i] (mitred corners)."""
    n, out = len(pts), []
    def normal(i):
        a, b = pts[i % n], pts[(i + 1) % n]
        ln = math.hypot(b[0] - a[0], b[1] - a[1]) or 1.0
        return ((b[1] - a[1]) / ln, -(b[0] - a[0]) / ln)
    for i, p in enumerate(pts):
        n1, n2, d1, d2 = normal(i - 1), normal(i), d[i - 1], d[i]
        det = n1[0] * n2[1] - n1[1] * n2[0]
        if abs(det) < 0.05:
            m = (d1 + d2) / 2
            out.append((p[0] - n1[0] * m, p[1] - n1[1] * m))
        else:
            c1 = n1[0] * p[0] + n1[1] * p[1] - d1
            c2 = n2[0] * p[0] + n2[1] * p[1] - d2
            out.append(((c1 * n2[1] - c2 * n1[1]) / det, (n1[0] * c2 - n2[0] * c1) / det))
    return out

def _triangulate(pts):
    """Ear clipping for a simple polygon."""
    pts = list(pts if _area(pts) > 0 else pts[::-1])
    def cross(a, b, c):
        return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
    out = []
    while len(pts) > 3:
        for i in range(len(pts)):
            a, b, c = pts[i - 1], pts[i], pts[(i + 1) % len(pts)]
            if cross(a, b, c) <= 1e-12:
                continue
            if any(cross(a, b, q) >= 0 and cross(b, c, q) >= 0 and cross(c, a, q) >= 0
                   for q in pts if q not in (a, b, c)):
                continue
            out.append((a, b, c))
            pts.pop(i)
            break
        else:  # only collinear points left
            pts.pop(0)
    out.append(tuple(pts))
    return out

class Geo:
    """Triangle soup per material with normals, metre UVs and baked
    vertex-colour dirt/AO. kind='body' bakes ground dirt by height;
    kind='wheel' bakes radial grime. tint multiplies vertex colour."""
    def __init__(self, kind="body"):
        self.kind = kind
        self.by_mat = {}  # mat -> [pos, nor, uv, col, idx]
        self._centre = None  # set while emitting a convex solid

    def _slot(self, mat):
        return self.by_mat.setdefault(mat, [[], [], [], [], []])

    def _vcolor(self, p, n, tint):
        if isinstance(tint, (int, float)):
            tr = tg = tb = float(tint)
        else:
            tr, tg, tb = tint
        if self.kind == "body":
            dirt = _clamp((1.15 - p[1]) / 1.15) ** 1.4
            r = 1.0 - 0.42 * dirt
            g = 1.0 - 0.48 * dirt
            b = 1.0 - 0.55 * dirt
            if n[1] < -0.4:  # undersides
                r *= 0.5; g *= 0.5; b *= 0.52
            elif n[1] > 0.7:  # sun-bleached tops
                r *= 1.04; g *= 1.04; b *= 1.02
        else:
            rad = math.hypot(p[1], p[2])
            f = 0.72 + 0.28 * _clamp(rad / 0.55)
            r = g = b = f
        return (_clamp(r * tr), _clamp(g * tg), _clamp(b * tb))

    def tri(self, mat, a, b, c, normals=None, uvs=None, tint=1.0):
        pos, nor, uv, col, idx = self._slot(mat)
        ux, uy, uz = b[0] - a[0], b[1] - a[1], b[2] - a[2]
        vx, vy, vz = c[0] - a[0], c[1] - a[1], c[2] - a[2]
        nx, ny, nz = uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx
        ln = math.sqrt(nx * nx + ny * ny + nz * nz)
        if ln < 1e-9:
            return
        # Winding must agree with the shading normal, or face away from the
        # solid's centre: otherwise two-sided lighting shades panels inside out.
        if normals:
            ref = [sum(n[k] for n in normals) for k in range(3)]
        elif self._centre:
            ref = [(a[k] + b[k] + c[k]) / 3 - self._centre[k] for k in range(3)]
        else:
            ref = (nx, ny, nz)
        if nx * ref[0] + ny * ref[1] + nz * ref[2] < 0:
            b, c = c, b
            nx, ny, nz = -nx, -ny, -nz
            if normals:
                normals = (normals[0], normals[2], normals[1])
            if uvs:
                uvs = (uvs[0], uvs[2], uvs[1])
        fn = (nx / ln, ny / ln, nz / ln)
        scale = UV_SCALE.get(mat, 0.5)
        base = len(pos) // 3
        for i, p in enumerate((a, b, c)):
            n = normals[i] if normals else fn
            pos.extend(p); nor.extend(n)
            if uvs:
                uv.extend(uvs[i])
            else:  # box projection in metres
                ax = max(range(3), key=lambda k: abs(fn[k]))
                others = [k for k in range(3) if k != ax]
                uv.extend((p[others[0]] * scale, p[others[1]] * scale))
            col.extend(self._vcolor(p, n, tint))
        idx.extend((base, base + 1, base + 2))

    def quad(self, mat, a, b, c, d, normals=None, uvs=None, tint=1.0):
        if normals:
            self.tri(mat, a, b, c, normals[:3],
                     uvs[:3] if uvs else None, tint)
            self.tri(mat, a, c, d, (normals[0], normals[2], normals[3]),
                     (uvs[0], uvs[2], uvs[3]) if uvs else None, tint)
        else:
            self.tri(mat, a, b, c, uvs=uvs[:3] if uvs else None, tint=tint)
            self.tri(mat, a, c, d, uvs=(uvs[0], uvs[2], uvs[3]) if uvs else None, tint=tint)

    def merge(self, other, R=None, t=(0, 0, 0), tint=1.0):
        for mat, (pos, nor, uv, col, idx) in other.by_mat.items():
            slot = self._slot(mat)
            base = len(slot[0]) // 3
            for i in range(len(pos) // 3):
                p = pos[i * 3:i * 3 + 3]; n = nor[i * 3:i * 3 + 3]
                if R:
                    p = _mapply(R, p); n = _mapply(R, n)
                p = (p[0] + t[0], p[1] + t[1], p[2] + t[2])
                slot[0].extend(p); slot[1].extend(n)
                slot[2].extend(uv[i * 2:i * 2 + 2])
                c = col[i * 3:i * 3 + 3]
                if isinstance(tint, (int, float)):
                    slot[3].extend((c[0] * tint, c[1] * tint, c[2] * tint))
                else:
                    slot[3].extend((c[0] * tint[0], c[1] * tint[1], c[2] * tint[2]))
            if R and (R[0][0] * (R[1][1] * R[2][2] - R[1][2] * R[2][1])
                      - R[0][1] * (R[1][0] * R[2][2] - R[1][2] * R[2][0])
                      + R[0][2] * (R[1][0] * R[2][1] - R[1][1] * R[2][0])) < 0:
                for k in range(0, len(idx), 3):
                    slot[4].extend((base + idx[k], base + idx[k + 2],
                                    base + idx[k + 1]))
            else:
                slot[4].extend(base + j for j in idx)

    # ---- primitives -------------------------------------------------------
    def box(self, mat, cx, cy, cz, sx, sy, sz, taper=0.0, tint=1.0, bottom=True):
        x0, x1 = cx - sx / 2, cx + sx / 2
        y0, y1 = cy - sy / 2, cy + sy / 2
        z0, z1 = cz - sz / 2, cz + sz / 2
        tx, tz = sx * taper / 2, sz * taper / 2
        self._centre = (cx, cy, cz)
        b = [(x0, y0, z0), (x1, y0, z0), (x1, y0, z1), (x0, y0, z1)]
        t = [(x0 + tx, y1, z0 + tz), (x1 - tx, y1, z0 + tz),
             (x1 - tx, y1, z1 - tz), (x0 + tx, y1, z1 - tz)]
        if bottom:
            self.quad(mat, b[3], b[2], b[1], b[0], tint=tint)
        self.quad(mat, t[0], t[1], t[2], t[3], tint=tint)
        self.quad(mat, b[0], b[1], t[1], t[0], tint=tint)
        self.quad(mat, b[2], b[3], t[3], t[2], tint=tint)
        self.quad(mat, b[1], b[2], t[2], t[1], tint=tint)
        self.quad(mat, b[3], b[0], t[0], t[3], tint=tint)
        self._centre = None

    def rbox(self, mat, cx, cy, cz, sx, sy, sz, bev=0.05, taper=0.0, tint=1.0):
        """Chamfered box: inset faces + edge chamfers + corner facets.
        taper shrinks the top ring (roof/hood slope)."""
        bev = min(bev, sx * 0.24, sy * 0.24, sz * 0.24)
        if bev < 0.008:
            self.box(mat, cx, cy, cz, sx, sy, sz, taper, tint)
            return
        # 8 corner points of the chamfered solid: each corner becomes a tri
        # of 3 points offset along each axis. Build via 6 faces + 12 edges.
        hx, hy, hz = sx / 2, sy / 2, sz / 2
        def pt(sx_, sy_, sz_, shrink_top=False):
            x = cx + sx_ * hx
            z = cz + sz_ * hz
            if shrink_top and sy_ > 0:
                x = cx + (x - cx) * (1 - taper)
                z = cz + (z - cz) * (1 - taper)
            return (x, cy + sy_ * hy, z)
        # faces: (axis, sign) -> inset rectangle corners (CCW from outside)
        faces = [
            ((0, 0, 1), [(-1, -1), (1, -1), (1, 1), (-1, 1)]),    # front +z
            ((0, 0, -1), [(1, -1), (-1, -1), (-1, 1), (1, 1)]),   # rear
            ((1, 0, 0), [(1, -1), (-1, -1), (-1, 1), (1, 1)]),     # right +x (z,y)
            ((-1, 0, 0), [(-1, -1), (1, -1), (1, 1), (-1, 1)]),    # left
            ((0, 1, 0), [(-1, 1), (1, 1), (1, -1), (-1, -1)]),     # top (x,z)
            ((0, -1, 0), [(-1, -1), (1, -1), (1, 1), (-1, 1)]),    # bottom
        ]
        corners = {}  # (sx,sy,sz,axis) -> point where face `axis` meets corner
        face_pts = []
        for axis, rect in faces:
            pts = []
            for u, v in rect:
                if axis[2]:
                    s = (u, v, axis[2])
                    p = [cx + u * (hx - bev), cy + v * (hy - bev), cz + axis[2] * hz]
                    if v > 0:
                        p[0] = cx + (p[0] - cx) * (1 - taper)
                    p = tuple(p)
                elif axis[0]:
                    s = (axis[0], v, u)
                    p = [cx + axis[0] * hx, cy + v * (hy - bev), cz + u * (hz - bev)]
                    if v > 0:
                        p[2] = cz + (p[2] - cz) * (1 - taper)
                        p[0] = cx + (p[0] - cx) * (1 - taper)
                    p = tuple(p)
                else:
                    s = (u, axis[1], v)
                    shrink = (1 - taper) if axis[1] > 0 else 1.0
                    p = (cx + u * (hx - bev) * shrink, cy + axis[1] * hy,
                         cz + v * (hz - bev) * shrink)
                corners[(s, axis)] = p
                pts.append(p)
            face_pts.append(pts)
            self.quad(mat, pts[0], pts[1], pts[2], pts[3], tint=tint)
        # edge chamfers: pairs of faces sharing an edge
        axes = [f[0] for f in faces]
        for i in range(6):
            for j in range(i + 1, 6):
                a1, a2 = axes[i], axes[j]
                if sum(a1[k] * a2[k] for k in range(3)) != 0:
                    continue  # opposite faces
                shared = [s for (s, ax) in corners if ax == a1
                          and (s, a2) in corners]
                if len(shared) != 2:
                    continue
                s1, s2 = shared
                # order so winding faces outward: normal ~ a1+a2
                p = [corners[(s1, a1)], corners[(s2, a1)],
                     corners[(s2, a2)], corners[(s1, a2)]]
                # check orientation via cross product vs a1+a2
                ux = [p[1][k] - p[0][k] for k in range(3)]
                vx = [p[3][k] - p[0][k] for k in range(3)]
                n = (ux[1] * vx[2] - ux[2] * vx[1],
                     ux[2] * vx[0] - ux[0] * vx[2],
                     ux[0] * vx[1] - ux[1] * vx[0])
                if sum(n[k] * (a1[k] + a2[k]) for k in range(3)) < 0:
                    p = [p[0], p[3], p[2], p[1]]
                self.quad(mat, p[0], p[1], p[2], p[3], tint=tint)
        # corner facets
        for sx_ in (-1, 1):
            for sy_ in (-1, 1):
                for sz_ in (-1, 1):
                    s = (sx_, sy_, sz_)
                    p = [corners[(s, (sx_, 0, 0))], corners[(s, (0, sy_, 0))],
                         corners[(s, (0, 0, sz_))]]
                    ux = [p[1][k] - p[0][k] for k in range(3)]
                    vx = [p[2][k] - p[0][k] for k in range(3)]
                    n = (ux[1] * vx[2] - ux[2] * vx[1],
                         ux[2] * vx[0] - ux[0] * vx[2],
                         ux[0] * vx[1] - ux[1] * vx[0])
                    if sum(n[k] * s[k] for k in range(3)) < 0:
                        p = [p[0], p[2], p[1]]
                    self.tri(mat, p[0], p[1], p[2], tint=tint)

    def prism(self, mat, profile, width, xoff=0.0, bev=0.0, tint=1.0):
        """Extrude (z,y) profile across X, optional beveled side caps.
        Profile CCW seen from +X."""
        n = len(profile)
        self._centre = (xoff, sum(q[1] for q in profile) / n, sum(q[0] for q in profile) / n)
        if bev > 0.01 and width > bev * 3:
            cz = sum(p[0] for p in profile) / n
            cy = sum(p[1] for p in profile) / n
            def inset(p):
                dz, dy = p[0] - cz, p[1] - cy
                ln = math.hypot(dz, dy) or 1.0
                f = max(0.0, ln - bev) / ln
                return (cz + dz * f, cy + dy * f)
            rings = [(xoff - width / 2, [inset(p) for p in profile]),
                     (xoff - width / 2 + bev, profile),
                     (xoff + width / 2 - bev, profile),
                     (xoff + width / 2, [inset(p) for p in profile])]
        else:
            rings = [(xoff - width / 2, profile), (xoff + width / 2, profile)]
        for r in range(len(rings) - 1):
            x_a, prof_a = rings[r]; x_b, prof_b = rings[r + 1]
            for i in range(n):
                za, ya = prof_a[i]; zb, yb = prof_a[(i + 1) % n]
                za2, ya2 = prof_b[i]; zb2, yb2 = prof_b[(i + 1) % n]
                self.quad(mat, (x_a, ya, za), (x_b, ya2, za2),
                          (x_b, yb2, zb2), (x_a, yb, zb), tint=tint)
        for x, prof, flip in ((rings[0][0], rings[0][1], True),
                              (rings[-1][0], rings[-1][1], False)):
            for i in range(1, n - 1):
                z0, y0 = prof[0]; za, ya = prof[i]; zb, yb = prof[i + 1]
                if flip:
                    self.tri(mat, (x, y0, z0), (x, yb, zb), (x, ya, za), tint=tint)
                else:
                    self.tri(mat, (x, y0, z0), (x, ya, za), (x, yb, zb), tint=tint)
        self._centre = None

    def shell(self, mat, profile, width, insets, round_x=0.14, xoff=0.0, steps=3,
              edge_mat=None, tint=1.0):
        """Coachwork panel: any simple (z,y) outline extruded across X, with
        each edge rolled in towards the sides. insets[i] is how far edge i
        (profile[i] -> profile[i+1]) moves in; round_x is the depth of the roll.
        edge_mat overrides the material of single edges (e.g. wheel wells)."""
        edge_mat = edge_mat or {}
        n = len(profile)
        if _area(profile) < 0:
            profile = profile[::-1]
            # edge i of the reversed outline is old edge n-2-i
            insets = [insets[(n - 2 - i) % n] for i in range(n)]
            edge_mat = {(n - 2 - k) % n: m for k, m in edge_mat.items()}
        hw = width / 2
        rings = []
        for k in range(steps + 1):
            phi = k / steps * math.pi / 2
            rings.append((hw - round_x + round_x * math.sin(phi), phi,
                          _inset(profile, [d * (1 - math.cos(phi)) for d in insets])))
        for i in range(n):
            j = (i + 1) % n
            dz, dy = profile[j][0] - profile[i][0], profile[j][1] - profile[i][1]
            ln = math.hypot(dz, dy) or 1.0
            en = (0.0, -dz / ln, dy / ln)  # outward, (x, y, z)
            m = edge_mat.get(i, mat)
            def pt(ring, vi, s):
                return (xoff + s * ring[0], ring[2][vi][1], ring[2][vi][0])
            r0 = rings[0]
            self.quad(m, pt(r0, i, -1), pt(r0, i, 1), pt(r0, j, 1), pt(r0, j, -1),
                      normals=(en,) * 4, tint=tint)
            def nrm(phi, s):
                a, b = math.cos(phi) / max(insets[i], 0.004), math.sin(phi) / round_x
                q = math.hypot(a, b)
                return (s * b / q, en[1] * a / q, en[2] * a / q)
            for ra, rb in zip(rings, rings[1:]):
                for s in (-1, 1):
                    na, nb = nrm(ra[1], s), nrm(rb[1], s)
                    self.quad(m if m == "dark" else mat, pt(ra, i, s), pt(rb, i, s), pt(rb, j, s), pt(ra, j, s),
                              normals=(na, nb, nb, na), tint=tint)
        for s in (-1, 1):
            self.plate_x(mat, xoff + s * hw, rings[-1][2], s, tint)

    def plate_x(self, mat, x, pts, side, tint=1.0):
        """Flat (z,y) polygon facing +/-X."""
        nn = ((side, 0, 0),) * 3
        for a, b, c in _triangulate(pts):
            self.tri(mat, (x, a[1], a[0]), (x, b[1], b[0]), (x, c[1], c[0]), nn, tint=tint)

    def frame_x(self, mat, x, pts, side, w, tint=1.0):
        """Flat border of width w just inside a (z,y) polygon."""
        pts = pts if _area(pts) > 0 else pts[::-1]
        inner = _inset(pts, [w] * len(pts))
        nn = ((side, 0, 0),) * 4
        for i in range(len(pts)):
            j = (i + 1) % len(pts)
            self.quad(mat, *((x, q[1], q[0]) for q in (pts[i], pts[j], inner[j], inner[i])),
                      normals=nn, tint=tint)

    def cyl(self, mat, cx, cy, cz, radius, length, axis="z", seg=12, r2=None,
            caps=True, tint=1.0):
        r2 = radius if r2 is None else r2
        slope = (radius - r2) / length if length else 0.0
        def frame(ang):
            c, s = math.cos(ang), math.sin(ang)
            if axis == "z":
                return (c, s), (c, s, slope)
            if axis == "x":
                return (c, s), (slope, c, s)
            return (c, s), (c, slope, s)
        def pt(r, ang, off):
            c, s = math.cos(ang) * r, math.sin(ang) * r
            if axis == "z":
                return (cx + c, cy + s, cz + off)
            if axis == "x":
                return (cx + off, cy + c, cz + s)
            return (cx + c, cy + off, cz + s)
        scale = UV_SCALE.get(mat, 0.5)
        for i in range(seg):
            a0, a1 = i / seg * 2 * math.pi, (i + 1) / seg * 2 * math.pi
            _, n0 = frame(a0); _, n1 = frame(a1)
            nl = math.sqrt(sum(v * v for v in n0)) or 1.0
            n0 = tuple(v / nl for v in n0); n1 = tuple(v / nl for v in n1)
            u0, u1 = i / seg * 2 * math.pi * radius * scale, (i + 1) / seg * 2 * math.pi * radius * scale
            self.quad(mat, pt(radius, a0, -length / 2), pt(radius, a1, -length / 2),
                      pt(r2, a1, length / 2), pt(r2, a0, length / 2),
                      normals=(n0, n1, n1, n0),
                      uvs=((u0, 0), (u1, 0), (u1, length * scale), (u0, length * scale)),
                      tint=tint)
            if caps:
                self._centre = (cx, cy, cz)
                self.tri(mat, pt(0, 0, -length / 2), pt(radius, a1, -length / 2),
                         pt(radius, a0, -length / 2), tint=tint)
                self.tri(mat, pt(0, 0, length / 2), pt(r2, a0, length / 2),
                         pt(r2, a1, length / 2), tint=tint)
                self._centre = None

    def lathe_x(self, mat, profile, seg=24, tint=1.0, uv_repeat=10.0):
        """Revolve (x, radius) profile around X axis with smooth normals."""
        scale = UV_SCALE.get(mat, 0.5)
        vcoord = [0.0]
        for j in range(1, len(profile)):
            vcoord.append(vcoord[-1] + math.hypot(profile[j][0] - profile[j - 1][0],
                                                  profile[j][1] - profile[j - 1][1]))
        for j in range(len(profile) - 1):
            x_a, r_a = profile[j]; x_b, r_b = profile[j + 1]
            dx, dr = x_b - x_a, r_b - r_a
            ln = math.hypot(dx, dr) or 1.0
            nx, nr = -dr / ln, dx / ln  # profile normal (outward if CCW)
            for i in range(seg):
                a0, a1 = i / seg * 2 * math.pi, (i + 1) / seg * 2 * math.pi
                def p(x, r, a):
                    return (x, math.cos(a) * r, math.sin(a) * r)
                def nrm(a):
                    return (nx, math.cos(a) * nr, math.sin(a) * nr)
                u0, u1 = i / seg * uv_repeat, (i + 1) / seg * uv_repeat
                self.quad(mat, p(x_a, r_a, a0), p(x_a, r_a, a1),
                          p(x_b, r_b, a1), p(x_b, r_b, a0),
                          normals=(nrm(a0), nrm(a1), nrm(a1), nrm(a0)),
                          uvs=((u0, vcoord[j] * scale), (u1, vcoord[j] * scale),
                               (u1, vcoord[j + 1] * scale), (u0, vcoord[j + 1] * scale)),
                          tint=tint)

    def lathe_z(self, mat, profile, cx, cy, cz, seg=20, tint=1.0):
        """Revolve (z, radius) profile around Z axis (tanks, drums)."""
        scale = UV_SCALE.get(mat, 0.5)
        for j in range(len(profile) - 1):
            z_a, r_a = profile[j]; z_b, r_b = profile[j + 1]
            dz, dr = z_b - z_a, r_b - r_a
            ln = math.hypot(dz, dr) or 1.0
            nz, nr = -dr / ln, dz / ln
            for i in range(seg):
                a0, a1 = i / seg * 2 * math.pi, (i + 1) / seg * 2 * math.pi
                def p(z, r, a):
                    return (cx + math.cos(a) * r, cy + math.sin(a) * r, cz + z)
                def nrm(a):
                    return (math.cos(a) * nr, math.sin(a) * nr, nz)
                u0 = i / seg * 2 * math.pi * max(r_a, 0.1) * scale
                u1 = (i + 1) / seg * 2 * math.pi * max(r_a, 0.1) * scale
                self.quad(mat, p(z_a, r_a, a0), p(z_a, r_a, a1),
                          p(z_b, r_b, a1), p(z_b, r_b, a0),
                          normals=(nrm(a0), nrm(a1), nrm(a1), nrm(a0)),
                          uvs=((u0, z_a * scale), (u1, z_a * scale),
                               (u1, z_b * scale), (u0, z_b * scale)), tint=tint)

    def torus(self, mat, cx, cy, cz, radius, tube, axis="x", seg=16, tseg=6,
              arc=(0.0, 2 * math.pi), tint=1.0):
        a_start, a_end = arc
        steps = max(3, int(seg * abs(a_end - a_start) / (2 * math.pi)))
        def frame(a, b):
            # centre of tube circle + outward normal, per axis
            ca, sa, cb, sb = math.cos(a), math.sin(a), math.cos(b), math.sin(b)
            if axis == "x":   # ring in YZ plane
                c = (cx, cy + ca * radius, cz + sa * radius)
                n = (sb, ca * cb, sa * cb)
                p = (cx + sb * tube, cy + ca * (radius + cb * tube),
                     cz + sa * (radius + cb * tube))
            elif axis == "z":  # ring in XY plane
                c = (cx + ca * radius, cy + sa * radius, cz)
                n = (ca * cb, sa * cb, sb)
                p = (cx + ca * (radius + cb * tube), cy + sa * (radius + cb * tube),
                     cz + sb * tube)
            else:              # axis y, ring in XZ plane
                c = (cx + ca * radius, cy, cz + sa * radius)
                n = (ca * cb, sb, sa * cb)
                p = (cx + ca * (radius + cb * tube), cy + sb * tube,
                     cz + sa * (radius + cb * tube))
            return p, n
        for i in range(steps):
            a0 = a_start + (a_end - a_start) * i / steps
            a1 = a_start + (a_end - a_start) * (i + 1) / steps
            for j in range(tseg):
                b0, b1 = j / tseg * 2 * math.pi, (j + 1) / tseg * 2 * math.pi
                p00, n00 = frame(a0, b0); p10, n10 = frame(a1, b0)
                p11, n11 = frame(a1, b1); p01, n01 = frame(a0, b1)
                self.quad(mat, p00, p10, p11, p01,
                          normals=(n00, n10, n11, n01), tint=tint)

    def sphere(self, mat, cx, cy, cz, rx, ry, rz, seg=12, rings=7, tint=1.0):
        for j in range(rings):
            t0, t1 = j / rings * math.pi, (j + 1) / rings * math.pi
            for i in range(seg):
                a0, a1 = i / seg * 2 * math.pi, (i + 1) / seg * 2 * math.pi
                def p(t, a):
                    return (cx + rx * math.sin(t) * math.cos(a),
                            cy + ry * math.cos(t),
                            cz + rz * math.sin(t) * math.sin(a))
                def n(t, a):
                    v = (math.sin(t) * math.cos(a) / max(rx, 0.01),
                         math.cos(t) / max(ry, 0.01),
                         math.sin(t) * math.sin(a) / max(rz, 0.01))
                    ln = math.sqrt(sum(x * x for x in v)) or 1.0
                    return tuple(x / ln for x in v)
                self.quad(mat, p(t0, a0), p(t0, a1), p(t1, a1), p(t1, a0),
                          normals=(n(t0, a0), n(t0, a1), n(t1, a1), n(t1, a0)),
                          tint=tint)

    def annulus_x(self, mat, cx, cy, cz, r_in, r_out, seg=24, tint=0.55):
        """Flat ring facing +/-X (wheel-well shadow ring)."""
        for i in range(seg):
            a0, a1 = i / seg * 2 * math.pi, (i + 1) / seg * 2 * math.pi
            def p(r, a):
                return (cx, cy + math.cos(a) * r, cz + math.sin(a) * r)
            self.quad(mat, p(r_in, a0), p(r_out, a0), p(r_out, a1), p(r_in, a1),
                      tint=tint)

    def disc_x(self, mat, cx, cy, cz, radius, seg=10, tint=1.0):
        for i in range(seg):
            a0, a1 = i / seg * 2 * math.pi, (i + 1) / seg * 2 * math.pi
            self.tri(mat, (cx, cy, cz),
                     (cx, cy + math.cos(a0) * radius, cz + math.sin(a0) * radius),
                     (cx, cy + math.cos(a1) * radius, cz + math.sin(a1) * radius),
                     tint=tint)

    def tube(self, mat, p1, p2, radius, seg=8, tint=1.0):
        """Cylinder between two points (arms, rails, hydraulics)."""
        d = tuple(p2[k] - p1[k] for k in range(3))
        ln = math.sqrt(sum(v * v for v in d)) or 1.0
        d = tuple(v / ln for v in d)
        up = (0, 1, 0) if abs(d[1]) < 0.9 else (1, 0, 0)
        u = (d[1] * up[2] - d[2] * up[1], d[2] * up[0] - d[0] * up[2],
             d[0] * up[1] - d[1] * up[0])
        ul = math.sqrt(sum(v * v for v in u)) or 1.0
        u = tuple(v / ul for v in u)
        v = (d[1] * u[2] - d[2] * u[1], d[2] * u[0] - d[0] * u[2],
             d[0] * u[1] - d[1] * u[0])
        for i in range(seg):
            a0, a1 = i / seg * 2 * math.pi, (i + 1) / seg * 2 * math.pi
            def pt(p, a):
                return tuple(p[k] + radius * (math.cos(a) * u[k] + math.sin(a) * v[k])
                             for k in range(3))
            def nrm(a):
                return tuple(math.cos(a) * u[k] + math.sin(a) * v[k] for k in range(3))
            self.quad(mat, pt(p1, a0), pt(p1, a1), pt(p2, a1), pt(p2, a0),
                      normals=(nrm(a0), nrm(a1), nrm(a1), nrm(a0)), tint=tint)
        # open ends (hidden inside joints in every use)

    def beam(self, mat, p1, p2, width, height, tint=1.0):
        """Box beam between two points in the YZ plane (loader/crane arms)."""
        dz, dy = p2[2] - p1[2], p2[1] - p1[1]
        ln = math.hypot(dz, dy) or 1.0
        ang = math.atan2(dy, dz)
        tmp = Geo(self.kind)
        tmp.rbox(mat, 0, 0, 0, width, height, ln, bev=min(0.04, height * 0.2), tint=tint)
        self.merge(tmp, _rx(-ang), ((p1[0] + p2[0]) / 2, (p1[1] + p2[1]) / 2,
                                    (p1[2] + p2[2]) / 2))

    def panel(self, mat, cx, cy, cz, sx, sy, sz, tint=1.0):
        # thin panels: plain box (chamfer invisible, 12 tris vs 44)
        self.box(mat, cx, cy, cz, sx, sy, sz, tint=tint)

# ------------------------------------------------------------------ wheels
def _single_tyre(g, radius, width, xoff, lugs=True):
    """Rounded casing with smooth sidewalls; the tread blocks reach exactly
    `radius`, so the tyre stands on the ground instead of in it."""
    hw = width / 2
    crown = radius * (0.968 if lugs else 0.99)
    wall = [(-1.0, 0.53), (-1.05, 0.62), (-1.07, 0.76), (-1.02, 0.88), (-0.90, 0.955)]
    for s in (-1, 1):  # uv_repeat 0: plain rubber, no tread print on the wall
        prof = [(xoff + s * -x * hw, r * radius) for x, r in wall]
        g.lathe_x("tyre", prof, seg=26, uv_repeat=0.0)
    g.lathe_x("tyre", [(xoff - hw * 0.90, radius * 0.955), (xoff - hw * 0.70, crown),
                       (xoff + hw * 0.70, crown), (xoff + hw * 0.90, radius * 0.955)],
              seg=26, uv_repeat=14.0)
    if lugs:  # staggered shoulder and centre blocks
        n, depth = 20, radius - crown
        for i in range(n):
            for row, (x, w, turn) in enumerate(((-0.68, 0.34, 0.18), (0.0, 0.40, -0.28), (0.68, 0.34, 0.18))):
                a = (i + (0.5 if row == 1 else 0.0)) / n * 2 * math.pi
                lug = Geo("wheel")
                lug.box("tyre", 0, 0, 0, width * w, depth * 1.9, radius * 0.21, taper=0.10, bottom=False)
                g.merge(lug, _mmul(_rx(a), _ry(turn)),
                        _mapply(_rx(a), (xoff + x * hw, radius - depth * 0.95 - 0.003, 0)))

def _rim_outer(g, radius, width, x_face, rim_mat):
    """Dished rim, outer face (+X): vent holes, hex lug nuts, hub."""
    r_rim = radius * 0.54
    dish = width * 0.34
    prof = [(x_face - dish * 1.05, r_rim * 0.40),
            (x_face - dish, r_rim * 0.78),
            (x_face - width * 0.10, r_rim * 0.97),
            (x_face, r_rim)]
    g.lathe_x(rim_mat, prof, seg=20, uv_repeat=6.0)
    for i in range(8):  # vent holes
        a = i / 8 * 2 * math.pi + 0.2
        g.disc_x("dark", x_face - dish * 0.94, math.cos(a) * r_rim * 0.62,
                 math.sin(a) * r_rim * 0.62, r_rim * 0.14, seg=8, tint=0.45)
    for i in range(8):  # lug nuts
        a = i / 8 * 2 * math.pi
        nut = Geo("wheel")
        nut.box("metal", 0, 0, 0, width * 0.16, radius * 0.085, radius * 0.085)
        g.merge(nut, _rx(a), (x_face - width * 0.02,
                              math.cos(a) * r_rim * 0.30,
                              math.sin(a) * r_rim * 0.30))
    # one painted mark off-centre: repeating vents and treads alias at 60 FPS
    # and look parked while turning
    g.box("white", x_face + width * 0.012, r_rim * 0.62, 0, width * 0.05,
          r_rim * 0.60, r_rim * 0.16)
    g.cyl(rim_mat, x_face + width * 0.02, 0, 0, r_rim * 0.34, width * 0.22,
          axis="x", seg=14)
    g.disc_x("dark", x_face + width * 0.135, 0, 0, r_rim * 0.17, seg=10,
             tint=0.6)

def _rim_inner(g, radius, width, x_face, rim_mat):
    """Simple inner rim face (mostly hidden in the wheel well)."""
    r_rim = radius * 0.54
    prof = [(x_face, r_rim), (x_face + width * 0.22, r_rim * 0.8),
            (x_face + width * 0.30, r_rim * 0.42)]
    g.lathe_x(rim_mat, prof, seg=16, uv_repeat=6.0, tint=0.75)
    g.cyl("dark", x_face + width * 0.18, 0, 0, r_rim * 0.36, width * 0.3,
          axis="x", seg=12, tint=0.7)

def wheel_geo(radius, width, dual, rim_mat="rim", tread=True, mirror=False):
    """Outer face is +X; mirror=True flips to -X for the left side."""
    g = Geo("wheel")
    if dual:
        w_each = width * 0.72
        gap = width * 0.09
        _single_tyre(g, radius, w_each, -(w_each / 2 + gap / 2), lugs=False)
        _single_tyre(g, radius, w_each, w_each / 2 + gap / 2, lugs=tread)
        total_hw = w_each + gap / 2
        _rim_outer(g, radius, width, total_hw * 0.98, rim_mat)
        _rim_inner(g, radius, width, -total_hw * 0.98, rim_mat)
        g.cyl("dark", 0, 0, 0, radius * 0.5, gap + width * 0.3, axis="x",
              seg=14, tint=0.6)
    else:
        _single_tyre(g, radius, width, 0, lugs=tread)
        _rim_outer(g, radius, width, width * 0.5, rim_mat)
        _rim_inner(g, radius, width, -width * 0.5, rim_mat)
    if mirror:
        m = Geo("wheel")
        m.merge(g, ((-1, 0, 0), (0, 1, 0), (0, 0, 1)))
        return m
    return g

# ------------------------------------------------------------------ shared parts
def tyre_inner_x(ax):
    """Distance from the centreline to the inner sidewall."""
    w = ax["wheelWidthM"]
    return ax["trackWidthM"] / 2 - (w * 0.765 if ax["dualTires"] else w * 0.54)

def chassis(g, L, W, frame_y, axles, tank=True, z_cab=None, flaps=True):
    fw = min(W * 0.26, min(tyre_inner_x(ax) for ax in axles) - 0.11)
    for sx in (-fw, fw):
        g.box("dark", sx, frame_y, 0, 0.14, 0.28, L * 0.92)
    for i in range(5):
        g.box("dark", 0, frame_y, -L * 0.4 + i * L * 0.2, fw * 2, 0.12, 0.14)
    for ax in axles:
        z, r = ax["zOffsetM"], ax["wheelRadiusM"]
        g.cyl("metal", 0, r, z, 0.09, ax["trackWidthM"], axis="x", seg=12)
        g.sphere("dark", 0, r, z, 0.20, 0.20, 0.24, seg=10, rings=6)  # diff
        g.tube("metal", (0, r + 0.05, z), (0, frame_y + 0.1, z + (0.9 if z < 0 else -0.9)),
               0.055, seg=8)  # propshaft
        for sx in (-fw, fw):
            for k in range(3):  # leaf spring pack
                g.box("metal", sx, r + 0.20 + k * 0.035, z, 0.07, 0.03, 1.15 - k * 0.18)
            g.cyl("dark", sx, r + 0.32, z + 0.35, 0.05, 0.42, axis="y", seg=8)  # damper
    if tank:
        # tanks, battery box and side guards fill the gap between cab and rear wheels
        rear = axles[1]
        z_hi = (axles[0]["zOffsetM"] - axles[0]["wheelRadiusM"] - 0.25 if z_cab is None else z_cab) - 0.12
        z_lo = rear["zOffsetM"] + rear["wheelRadiusM"] + 0.22
        gap = z_hi - z_lo
        tl = min(0.68, gap / 2 - 0.05)
        if tl > 0.3:
            zt = z_hi - tl - 0.04
            y = frame_y - 0.12
            g.lathe_z("chrome", [(-tl, 0.02), (-tl + 0.05, 0.25), (-tl + 0.12, 0.29),
                                 (tl - 0.12, 0.29), (tl - 0.05, 0.25), (tl, 0.02)],
                      -W * 0.36, y, zt, seg=20)
            for dz in (-tl * 0.55, tl * 0.55):
                g.cyl("dark", -W * 0.36, y, zt + dz, 0.298, 0.06, axis="z", seg=20, caps=False)
            g.cyl("dark", -W * 0.36, y + 0.30, zt + tl * 0.3, 0.06, 0.06, axis="y", seg=10)
            g.rbox("dark", W * 0.37, y + 0.02, zt, 0.40, 0.46, tl * 1.7, bev=0.04)
            for k in range(3):
                g.box("metal", W * 0.37 + 0.205, y - 0.10 + k * 0.12, zt, 0.015, 0.025, tl * 1.4)
        if gap > 1.9:
            z1 = z_hi - 2 * tl - 0.15
            for s in (-1, 1):
                for yy in (frame_y - 0.16, frame_y - 0.42):
                    g.rbox("metal", s * W * 0.475, yy, (z_lo + z1) / 2, 0.03, 0.10, z1 - z_lo, bev=0.01)
                for zz in (z_lo + 0.2, z1 - 0.2):
                    g.box("dark", s * W * 0.455, frame_y - 0.22, zz, 0.04, 0.50, 0.06)
    # rear underrun guard, hung from the frame on two brackets
    zr = -L / 2 + 0.02
    g.rbox("metal", 0, 0.50, zr, W * 0.90, 0.13, 0.07, bev=0.02)
    for s in (-1, 1):
        g.box("dark", s * W * 0.26, (0.50 + frame_y) / 2, zr + 0.05, 0.08, frame_y - 0.50 + 0.1, 0.07)
        g.box("light_tail", s * W * 0.40, 0.50, zr - 0.04, 0.14, 0.05, 0.015)
    for ax in axles if flaps else ():
        r = ax["wheelRadiusM"]
        if ax is not axles[-1] and ax is not axles[0]:
            continue  # tandem axles share the last flap
        for s in (-1, 1):
            flap = Geo()
            flap.box("dark", 0, 0, 0, 0.50 if ax["dualTires"] else 0.34, r * 0.95, 0.03, tint=0.8)
            g.merge(flap, _rx(0.08), (s * (W / 2 - (0.27 if ax["dualTires"] else 0.20)), r * 0.78,
                                      ax["zOffsetM"] - r - 0.17))

def rear_fenders(g, W, axles):
    """Moulded guards over the rear wheels, bracketed to the frame."""
    for ax in axles[1:]:
        r, z = ax["wheelRadiusM"], ax["zOffsetM"]
        w = 0.56 if ax["dualTires"] else 0.36
        for s in (-1, 1):
            x = s * (W / 2 - w / 2 - 0.005)
            fender_arc(g, "dark", x, r, z, r + 0.085, w, a_from=0.42, a_to=math.pi - 0.42)
            g.tube("metal", (s * (tyre_inner_x(ax) - 0.12), r * 2 + 0.05, z), (x, r * 2 + 0.07, z), 0.025, seg=6)

def fender_arc(g, mat, x, cy, cz, radius, width, a_from=0.30, a_to=math.pi - 0.05):
    """Curved fender band over a wheel (tractor/bonnet)."""
    seg = 14
    for i in range(seg):
        a0 = a_from + (a_to - a_from) * i / seg
        a1 = a_from + (a_to - a_from) * (i + 1) / seg
        def p(a, dx, r):
            return (x + dx, cy + math.sin(a) * r, cz + math.cos(a) * r)
        # angle measured from +z; top at pi/2
        ra, rb = (0, math.sin(a0), math.cos(a0)), (0, math.sin(a1), math.cos(a1))
        g.quad(mat, p(a0, -width / 2, radius), p(a0, width / 2, radius),
               p(a1, width / 2, radius), p(a1, -width / 2, radius), normals=(ra, ra, rb, rb))
        g.quad("dark", p(a0, -width / 2, radius - 0.02), p(a0, width / 2, radius - 0.02),
               p(a1, width / 2, radius - 0.02), p(a1, -width / 2, radius - 0.02), tint=0.8)
        for sx in (-1, 1):
            g.quad(mat, p(a0, sx * width / 2, radius), p(a0, sx * width / 2, radius - 0.045),
                   p(a1, sx * width / 2, radius - 0.045), p(a1, sx * width / 2, radius),
                   normals=((sx, 0, 0),) * 4)

def headlight_cluster(g, x, y, z, w=0.52, h=0.30):
    g.box("dark", x, y, z, w, h, 0.10, taper=0.08)
    for dx in (-w * 0.24, w * 0.24):
        g.cyl("chrome", x + dx, y + h * 0.08, z + 0.045, h * 0.34, 0.05, axis="z", seg=14)
        g.cyl("light_head", x + dx, y + h * 0.08, z + 0.065, h * 0.27, 0.045,
              axis="z", seg=14, r2=h * 0.20)
    g.box("light_amber", x, y - h * 0.36, z + 0.05, w * 0.88, h * 0.18, 0.04)
    g.box("light_white", x, y + h * 0.42, z + 0.05, w * 0.88, h * 0.10, 0.04)

def tail_cluster(g, x, y, z, vertical=True):
    g.box("dark", x, y, z, 0.20, 0.52 if vertical else 0.24, 0.08, taper=0.08)
    g.box("light_tail", x, y + (0.14 if vertical else 0.03), z - 0.045, 0.15, 0.22, 0.03)
    g.box("light_amber", x, y - (0.08 if vertical else -0.08), z - 0.045, 0.15, 0.12, 0.03)
    g.box("light_white", x, y - (0.20 if vertical else 0.0), z - 0.045, 0.15, 0.09, 0.03)

def lights(g, W, y, z_front, z_rear, spread=0.34):
    for s in (-1, 1):
        headlight_cluster(g, s * W * spread, y, z_front, w=W * 0.24)
        tail_cluster(g, s * W * 0.43, y - 0.05, z_rear)

def mirrors(g, W, y, z, big=True):
    for s in (-1, 1):
        g.tube("dark", (s * W / 2, y + 0.28, z + 0.1),
               (s * (W / 2 + 0.30), y + 0.30, z + 0.06), 0.028, seg=8)
        g.tube("dark", (s * (W / 2 + 0.30), y + 0.30, z + 0.06),
               (s * (W / 2 + 0.30), y + 0.05, z), 0.025, seg=8)
        g.rbox("dark", s * (W / 2 + 0.31), y - 0.08, z, 0.07, 0.46 if big else 0.34,
               0.26, bev=0.03)
        g.panel("chrome", s * (W / 2 + 0.31), y - 0.08, z - 0.135, 0.05,
                0.40 if big else 0.29, 0.02)
        # wide-angle lower mirror
        g.rbox("dark", s * (W / 2 + 0.29), y - 0.42, z + 0.02, 0.06, 0.18, 0.22, bev=0.03)
        g.panel("chrome", s * (W / 2 + 0.29), y - 0.42, z - 0.095, 0.04, 0.14, 0.02)

def seat_unit(g, x, y, z, w=0.56, mat="seat", recline=0.16, simple=False,
              back_scale=1.0):
    if not simple:
        g.box("dark", x, y - 0.28, z, w * 0.7, 0.34, 0.42)  # pedestal
    g.box(mat, x, y, z, w, 0.16, 0.52, taper=0.12)
    back = Geo()
    back.box(mat, 0, 0.34 * back_scale, 0, w, 0.72 * back_scale, 0.15,
             taper=0.10)
    back.box(mat, 0, 0.82 * back_scale, -0.02, w * 0.55, 0.20, 0.12,
             taper=0.15)  # headrest
    g.merge(back, _rx(-recline), (x, y + 0.02, z - 0.26))

def steering(g, x, y, z, radius=0.26):
    g.tube("dark", (x, y - 0.28, z + 0.34), (x, y, z), 0.035, seg=8)
    wheel = Geo()
    wheel.torus("dark", 0, 0, 0, radius, 0.028, axis="z", seg=18, tseg=6)
    for a in (math.pi / 2, math.pi / 2 + 2.2, math.pi / 2 - 2.2):
        wheel.tube("dark", (0, 0, 0),
                   (math.cos(a) * radius, math.sin(a) * radius, 0), 0.022, seg=6)
    wheel.cyl("accent", 0, 0, 0.01, 0.07, 0.06, axis="z", seg=12)
    g.merge(wheel, _rx(0.42), (x, y, z))

def window_panel(g, cx, cy, cz, w, h, axis="x", mat="glass"):
    """Pane in a rubber seal; the cabin shows through. axis x faces +/-X
    (side), axis z faces +/-Z (front/rear)."""
    s = 0.04
    if axis == "x":
        side = 1 if cx > 0 else -1
        pts = [(cz - w / 2 - s, cy - h / 2 - s), (cz + w / 2 + s, cy - h / 2 - s),
               (cz + w / 2 + s, cy + h / 2 + s), (cz - w / 2 - s, cy + h / 2 + s)]
        g.frame_x("dark", cx + side * 0.024, pts, side, s + 0.01, tint=0.7)
        g.plate_x(mat, cx + side * 0.018, pts, side)
    else:
        for dy in (-h / 2, h / 2):
            g.box("dark", cx, cy + dy, cz, w + 2 * s, s, 0.05, tint=0.7)
        for dx in (-w / 2, w / 2):
            g.box("dark", cx + dx, cy, cz, s, h, 0.05, tint=0.7)
        g.box(mat, cx, cy, cz, w, h, 0.02)

def driver_figure(g, x, belt, z, headroom):
    """Seated driver, visible from the chest up behind the glass."""
    hy = belt + min(0.50, headroom - 0.20)
    g.rbox("tarp", x, hy - 0.38, z, 0.44, 0.46, 0.24, bev=0.08, taper=0.12)
    g.sphere("skin", x, hy, z + 0.02, 0.095, 0.125, 0.11, seg=12, rings=8)
    g.sphere("dark", x, hy + 0.045, z - 0.01, 0.105, 0.10, 0.12, seg=12, rings=6)
    for s in (-1, 1):
        g.tube("tarp", (x + s * 0.22, hy - 0.24, z), (x + s * 0.24, belt + 0.02, z + 0.26), 0.055, seg=8)
        g.tube("skin", (x + s * 0.24, belt + 0.02, z + 0.26), (x + s * 0.14, belt + 0.08, z + 0.46), 0.04, seg=8)

def arch_pts(za, r, R, y_rear, y_front, seg=10):
    """Wheel-arch cut in a side outline, from its rear foot over to its front."""
    a0 = math.pi - math.asin(_clamp((y_rear - r) / R, -1, 1))
    a1 = math.asin(_clamp((y_front - r) / R, -1, 1))
    return [(za + math.cos(a0 + (a1 - a0) * i / seg) * R,
             r + math.sin(a0 + (a1 - a0) * i / seg) * R) for i in range(seg + 1)]

def arch_lip(g, za, r, R, side_x, y_rear, y_front, lip=0.075):
    """Rubber lip that follows a wheel-arch cut on both sides."""
    outer = arch_pts(za, r, R + lip, y_rear, y_front, 14)
    inner = arch_pts(za, r, R - 0.012, y_rear, y_front, 14)
    for s in (-1, 1):
        x = s * (side_x + 0.022)
        for i in range(14):
            g.quad("dark", *((x, q[1], q[0]) for q in (outer[i], outer[i + 1], inner[i + 1], inner[i])),
                   normals=((s, 0, 0),) * 4)
            g.quad("dark", *((xx, q[1], q[0]) for xx, q in (
                (x, outer[i]), (x, outer[i + 1]), (x - s * 0.05, outer[i + 1]), (x - s * 0.05, outer[i]))))

def front_face(g, W, zf, y_b, y_top, side_room=0.30, grille_w=0.60, grille_h=0.62):
    """Wrap-around bumper with recessed lamps, slatted grille and badge."""
    y0, h = y_b - 0.03, 0.42
    back = zf - max(0.12, min(0.30, side_room))
    g.shell("paint", [(back, y0), (zf + 0.02, y0), (zf + 0.14, y0 + 0.12),
                      (zf + 0.14, y0 + h - 0.06), (zf + 0.07, y0 + h), (back, y0 + h)],
            W * 1.01, [0.03, 0.16, 0.20, 0.16, 0.03, 0.0], round_x=0.20)
    g.rbox("dark", 0, y0 + 0.13, zf + 0.115, W * 0.60, 0.17, 0.08, bev=0.02)  # air intake
    g.panel("white", 0, y0 + 0.31, zf + 0.15, 0.52, 0.12, 0.02)  # number plate
    for s in (-1, 1):
        x = s * (W / 2 - 0.42)
        g.rbox("dark", x, y0 + 0.26, zf + 0.115, 0.46, 0.24, 0.08, bev=0.03)
        for dx, rad in ((-0.10, 0.082), (0.10, 0.072)):
            g.cyl("chrome", x + s * dx, y0 + 0.265, zf + 0.158, rad, 0.03, axis="z", seg=16)
            g.sphere("light_head", x + s * dx, y0 + 0.265, zf + 0.165, rad * 0.82, rad * 0.82,
                     0.035, seg=14, rings=6)
        g.box("light_white", x, y0 + 0.365, zf + 0.158, 0.40, 0.018, 0.02)  # daytime strip
        g.box("light_amber", x + s * 0.205, y0 + 0.265, zf + 0.158, 0.022, 0.14, 0.02)
        g.cyl("light_head", s * W * 0.20, y0 + 0.13, zf + 0.162, 0.045, 0.02, axis="z", seg=12)
        g.torus("metal", s * W * 0.33, y0 + 0.05, zf + 0.13, 0.045, 0.014, axis="x", seg=10, tseg=5)
    gy0 = y0 + h + 0.06
    gh = min(grille_h, y_top - gy0 - 0.08)
    if gh > 0.12:
        gw, gy, z = W * grille_w, gy0 + gh / 2, zf + 0.012
        g.rbox("dark", 0, gy, z, gw, gh, 0.04, bev=0.015)
        n = max(2, int(gh / 0.095))
        for i in range(n):
            g.box("metal", 0, gy0 + gh * (i + 0.5) / n, z + 0.03, gw * 0.95, 0.026, 0.03)
        for yy in (gy0, gy0 + gh):
            g.box("chrome", 0, yy, z + 0.03, gw + 0.03, 0.028, 0.035)
        for s in (-1, 1):
            g.box("chrome", s * gw / 2, gy, z + 0.03, 0.028, gh, 0.035)
        spare = y_top - (gy0 + gh)
        if spare > 0.26:
            uy = gy0 + gh + spare / 2 + 0.01
            g.rbox("dark", 0, uy, zf + 0.006, W * 0.78, min(0.20, spare - 0.12), 0.03, bev=0.012)
            g.box("chrome", 0, uy - min(0.20, spare - 0.12) / 2, zf + 0.022, W * 0.78, 0.018, 0.02)
            for s in (-1, 1):
                g.box("metal", s * W * 0.24, uy, zf + 0.026, W * 0.24, 0.022, 0.015)
            g.box("accent", 0, uy, zf + 0.026, W * 0.16, 0.075, 0.012)
        g.cyl("chrome", 0, gy, z + 0.055, 0.105, 0.03, axis="z", seg=20)
        g.cyl("accent", 0, gy, z + 0.075, 0.082, 0.02, axis="z", seg=20)

def cab(g, W, z_front, cab_len, floor_y, roof_y, ax, y_b=0.42, bonnet=False,
        snorkel=False, stack=False, bullbar=False, fairing_top=None):
    """Truck cab over (or behind) its front axle: one-piece lower shell with
    real wheel arches, raked windshield, see-through glazing, seated driver.
    Returns the z of the cab's rear wall."""
    r, za = ax["wheelRadiusM"], ax["zOffsetM"]
    R = r + 0.10
    belt = floor_y + max(0.42, min(roof_y - floor_y - 0.82, (roof_y - floor_y) * 0.58))
    belt = max(belt, 2 * r + 0.28)
    y_s = r + 0.12  # sill behind the wheel
    if bonnet:
        cz0 = za - 0.30
        z_rear = cz0 - max(1.55, cab_len * 0.62)
    else:
        cz0 = z_front - 0.04
        z_rear = min(z_front - cab_len, za - R - 0.22)
    cab_z_len = cz0 - z_rear
    arch = arch_pts(za, r, R, y_s, y_b)
    if bonnet:
        nose_top = max(2 * r + 0.24, belt - 0.24)
        front = [(z_front - 0.05, y_b), (z_front, y_b + 0.2), (z_front, nose_top - 0.17),
                 (z_front - 0.07, nose_top - 0.05), (z_front - 0.24, nose_top),
                 (cz0 + 0.05, belt - 0.05), (cz0, belt)]
        roll = [0.18, 0.20, 0.18, 0.16, 0.14, 0.04]
    else:
        front = [(z_front - 0.04, y_b), (z_front, y_b + 0.2), (z_front, belt - 0.12),
                 (cz0, belt)]
        roll = [0.18, 0.18, 0.14]
    prof = front + [(z_rear, belt), (z_rear, y_s)] + arch
    first_arch = len(front) + 2
    insets = roll + [0.03, 0.05, 0.03] + [0.02] * (len(arch) - 1) + [0.03]
    wells = {first_arch + k: "dark" for k in range(len(arch) - 1)}
    wells[len(front) - 1] = "interior"  # seen through the windows
    g.shell("paint", prof, W, insets, round_x=0.16, edge_mat=wells)
    arch_lip(g, za, r, R, W / 2, y_s, y_b)
    front_face(g, W, z_front, y_b, (nose_top - 0.16) if bonnet else belt - 0.10,
               side_room=z_front - za - R - 0.04)
    if bonnet:  # raised centre of the bonnet, with vents
        hl = z_front - 0.42 - cz0
        g.shell("paint", [(z_front - 0.34, nose_top - 0.05), (z_front - 0.46, nose_top + 0.07),
                          (cz0 + 0.10, belt + 0.03), (cz0 + 0.02, belt - 0.10)],
                W * 0.56, [0.10, 0.08, 0.03, 0.03], round_x=0.10)
        for s in (-1, 1):
            for k in range(4):
                g.box("dark", s * (W / 2 + 0.004), nose_top - 0.17, z_front - 0.42 - k * 0.09,
                      0.02, 0.13, 0.045)
    # rubber cowl under the windshield
    g.box("dark", 0, belt + 0.015, cz0 - 0.05, W * 0.90, 0.05, 0.12)
    rake = min(0.40 if bonnet else 0.26, (roof_y - belt) * 0.42)
    zb, zt = cz0 - 0.06, cz0 - 0.06 - rake
    door = min(1.10, cab_z_len * 0.66)
    z_dr = cz0 - 0.10 - door  # door's rear seam
    y_door = max(floor_y - 0.06, 2 * r + 0.24)
    for s in (-1, 1):
        x = s * (W / 2 + 0.004)
        # door shut lines, handle, hinges, livery stripe
        for zz in (cz0 - 0.20, z_dr):
            g.box("dark", x, (y_door + belt) / 2, zz, 0.012, belt - y_door, 0.014)
        g.box("dark", x, y_door, (cz0 - 0.20 + z_dr) / 2, 0.012, 0.014, cz0 - 0.20 - z_dr)
        g.box("dark", x, belt - 0.15, z_dr + 0.17, 0.02, 0.075, 0.20)
        g.box("chrome", x + s * 0.022, belt - 0.145, z_dr + 0.17, 0.022, 0.028, 0.16)
        g.box("accent", x, belt - 0.045, (cz0 - 0.16 + z_rear + 0.06) / 2, 0.014, 0.05,
              cz0 - 0.22 - z_rear)
        if not bonnet:  # two steps in a recess ahead of the wheel
            z0, z1 = za + R + 0.09, z_front - 0.34
            if z1 - z0 > 0.18:
                g.box("dark", x, (y_b + 1.02) / 2 + 0.02, (z0 + z1) / 2, 0.014, 0.98 - y_b, z1 - z0)
                for yy in (y_b + 0.10, y_b + 0.38):
                    g.rbox("metal", s * (W / 2 + 0.005), yy, (z0 + z1) / 2, 0.10, 0.04,
                           z1 - z0 - 0.04, bev=0.01)
        else:  # side step below the door
            z0, z1 = z_rear + 0.08, za - R - 0.12
            g.rbox("metal", s * (W / 2 - 0.08), y_s - 0.16, (z0 + z1) / 2, 0.24, 0.05, z1 - z0, bev=0.02)
            for zz in (z0 + 0.12, z1 - 0.12):
                g.box("dark", s * (W / 2 - 0.10), y_s - 0.06, zz, 0.06, 0.20, 0.06)
        g.tube("chrome", (s * (W / 2 + 0.035), belt + 0.06, z_dr - 0.05),
               (s * (W / 2 + 0.035), roof_y - 0.28, z_dr - 0.05), 0.016, seg=8)  # grab rail
        # pillars
        px = s * (W / 2 - 0.075)
        g.beam("paint", (px, belt - 0.03, zb), (px, roof_y, zt), 0.13, 0.12)
        g.box("dark", s * (W / 2 - 0.05), (belt + roof_y) / 2, z_dr, 0.08, roof_y - belt, 0.09)
        # side glass follows the raked pillar
        y0, y1 = belt + 0.02, roof_y - 0.05
        pane = [(z_dr + 0.045, y0), (zb - 0.09, y0), (zt - 0.07, y1), (z_dr + 0.045, y1)]
        gx = s * (W / 2 - 0.018)
        g.plate_x("glass", gx, pane, s)
        g.frame_x("dark", gx + s * 0.006, pane, s, 0.035)
        back = z_dr - 0.045 - z_rear
        if back > 0.42:
            pane = [(z_rear + 0.16, y0), (z_dr - 0.045, y0), (z_dr - 0.045, y1), (z_rear + 0.16, y1)]
            g.plate_x("glass_dark", gx, pane, s)
            g.frame_x("dark", gx + s * 0.006, pane, s, 0.035)
            g.box("paint", s * (W / 2 - 0.06), (belt + roof_y) / 2, z_rear + 0.08, 0.12, roof_y - belt, 0.16)
        else:
            g.box("paint", s * (W / 2 - 0.06), (belt + roof_y) / 2, z_rear + back / 2, 0.12, roof_y - belt, back)
    # rear wall + window
    g.box("paint", 0, (belt + roof_y) / 2, z_rear + 0.03, W * 0.97, roof_y - belt, 0.06)
    window_panel(g, 0, roof_y - 0.36, z_rear - 0.01, W * 0.56, 0.36, axis="z", mat="glass_dark")
    # roof with a rolled front edge, optional wind deflector up to the load
    g.shell("paint", [(zt + 0.09, roof_y - 0.05), (zt + 0.03, roof_y + 0.06), (zt - 0.20, roof_y + 0.11),
                      (z_rear + 0.12, roof_y + 0.11), (z_rear, roof_y + 0.03), (z_rear, roof_y - 0.05)],
            W, [0.12, 0.12, 0.08, 0.06, 0.05, 0.03], round_x=0.14)
    if fairing_top and fairing_top - roof_y > 0.25:
        g.shell("paint", [(zt - 0.12, roof_y + 0.08), (z_rear + 0.45, fairing_top - 0.10),
                          (z_rear + 0.20, fairing_top), (z_rear + 0.02, fairing_top),
                          (z_rear + 0.02, roof_y + 0.08)],
                W * 0.90, [0.16, 0.14, 0.08, 0.02, 0.0], round_x=0.18)
    # windshield, leaning back with the pillars
    hgt = math.hypot(rake, roof_y - belt)
    ws = Geo()
    gw, gh = W - 0.30, hgt - 0.10
    ws.box("glass", 0, 0, 0, gw, gh, 0.02)
    for yy in (-gh / 2, gh / 2):
        ws.box("dark", 0, yy, 0.005, gw, 0.05, 0.035)
    for xx in (-gw / 2, gw / 2):
        ws.box("dark", xx, 0, 0.005, 0.05, gh, 0.035)
    for s in (-1, 1):  # wipers parked along the lower edge
        wiper = Geo()
        wiper.box("dark", 0, 0, 0, gw * 0.40, 0.018, 0.02)
        ws.merge(wiper, _rz(0.10), (s * gw * 0.23, -gh / 2 + 0.09, 0.03))
    g.merge(ws, _rx(-math.atan2(rake, roof_y - belt)),
            (0, (belt + roof_y) / 2, (zb + zt) / 2 + 0.05))
    visor = Geo()
    visor.rbox("dark", 0, 0, 0, W * 0.86, 0.035, 0.26, bev=0.01)
    g.merge(visor, _rx(0.42), (0, roof_y - 0.02, zt + 0.21))
    # cabin seen through the glass
    g.rbox("interior", 0, belt + 0.02, cz0 - 0.36, W * 0.84, 0.16, 0.40, bev=0.05)
    zs = max(z_rear + 0.42, cz0 - 1.0)
    steering(g, W * 0.25, belt + 0.10, zs + 0.50, radius=0.23)
    for s in (-1, 1):
        seat_unit(g, s * W * 0.25, belt - 0.30, zs, w=0.52, simple=True,
                  back_scale=min(1.0, (roof_y - belt) / 0.85))
    driver_figure(g, W * 0.25, belt, zs + 0.02, roof_y - belt)
    floor_y = max(floor_y, y_b + 0.30)
    if bullbar:
        for sx in (-W * 0.34, -W * 0.12, W * 0.12, W * 0.34):
            g.tube("metal", (sx, floor_y - 0.05, z_front + 0.30),
                   (sx, floor_y + 0.85, z_front + 0.30), 0.042, seg=10)
        for yy in (floor_y + 0.82, floor_y + 0.42, floor_y + 0.05):
            g.tube("metal", (-W * 0.38, yy, z_front + 0.30),
                   (W * 0.38, yy, z_front + 0.30), 0.042, seg=10)
        for s in (-1, 1):  # spot lamps on bullbar
            g.cyl("dark", s * W * 0.22, floor_y + 0.98, z_front + 0.30, 0.11, 0.12,
                  axis="z", seg=14)
            g.cyl("light_head", s * W * 0.22, floor_y + 0.98, z_front + 0.37, 0.09,
                  0.03, axis="z", seg=14)
    mirrors(g, W, roof_y - 0.42, cz0 - 0.22, big=(roof_y - floor_y > 1.4))
    if snorkel:
        g.tube("dark", (W / 2 + 0.10, floor_y + 0.5, cz0 - 0.30),
               (W / 2 + 0.10, roof_y + 0.02, cz0 - 0.30), 0.075, seg=12)
        g.rbox("dark", W / 2 + 0.10, roof_y + 0.10, cz0 - 0.22, 0.20, 0.18, 0.34, bev=0.05)
        g.panel("grille", W / 2 + 0.10, roof_y + 0.10, cz0 - 0.04, 0.15, 0.12, 0.02)
    if stack:
        # vertical exhaust behind cab with heat shield + curved tip
        g.tube("chrome", (-W / 2 + 0.14, floor_y, z_rear - 0.16),
               (-W / 2 + 0.14, roof_y + 0.28, z_rear - 0.16), 0.07, seg=14)
        g.cyl("metal", -W / 2 + 0.14, (floor_y + roof_y) / 2, z_rear - 0.16, 0.105,
              roof_y - floor_y - 0.5, axis="y", seg=14, tint=0.9)
        tip = Geo()
        tip.cyl("chrome", 0, 0, 0, 0.07, 0.3, axis="y", seg=12)
        g.merge(tip, _rx(-0.5), (-W / 2 + 0.14, roof_y + 0.38, z_rear - 0.22))
    # air horns + roof markers
    for s in (-1, 1):
        g.cyl("chrome", s * W * 0.28, roof_y + 0.17, zt - 0.05, 0.028, 0.30,
              axis="z", seg=10, r2=0.058)
    for i in range(3):
        g.box("light_amber", (i - 1) * W * 0.24, roof_y + 0.09, zt - 0.02,
              0.10, 0.04, 0.06)
    return z_rear

# ------------------------------------------------------------------ archetypes
TRUCK_ARCH = ["cabover-cargo", "bonneted-tipper", "tanker", "flatbed", "crane",
              "cement-mixer", "army-6x6", "pickup", "refrigerated", "logging"]
BUS_ARCH = ["alpine-coach", "city-bus", "double-decker", "minibus", "school-bus",
            "sleeper-coach", "electric-city", "open-top-tour", "staff-shuttle",
            "articulated"]
TRACTOR_ARCH = ["utility", "orchard-narrow", "row-crop", "front-loader",
                "cabbed-heavy", "vintage", "compact", "equal-wheel-4wd",
                "vineyard", "construction"]

def truck_body(g, arch, L, W, H, axles, rng):
    pickup = arch == "pickup"
    frame_y = axles[-1]["wheelRadiusM"] + (0.10 if pickup else 0.42)
    zf = L / 2
    cab_len = L * (0.34 if pickup else rng.uniform(0.26, 0.32))
    roof = H * (0.98 if pickup else rng.uniform(0.82, 0.90))
    bonnet = arch in ("bonneted-tipper", "army-6x6", "pickup", "logging", "crane")
    cab_floor = 0.60 if pickup else frame_y + 0.18
    z_cab_rear = cab(g, W, zf, cab_len, cab_floor, roof, axles[0],
                     y_b=0.36 if pickup else 0.44, bonnet=bonnet,
                     snorkel=arch in ("army-6x6", "logging"),
                     stack=rng.random() < 0.55 and not pickup,
                     bullbar=arch in ("army-6x6", "logging"),
                     fairing_top=H if arch in ("cabover-cargo", "refrigerated") else None)
    chassis(g, L, W, frame_y, axles, tank=not pickup, z_cab=z_cab_rear, flaps=not pickup)
    bed_z0, bed_z1 = -L / 2 + 0.15, z_cab_rear - 0.20
    bed_len, bed_cz = bed_z1 - bed_z0, (bed_z0 + bed_z1) / 2
    deck_y = frame_y + 0.32
    if arch == "cabover-cargo":
        top = H - 0.04
        g.rbox("paint", 0, (deck_y + top) / 2, bed_cz, W * 0.98, top - deck_y,
               bed_len, bev=0.07, taper=0.02)
        for s in (-1, 1):
            x = s * (W * 0.49 + 0.01)
            g.panel("accent", x + s * 0.02, deck_y + 0.48, bed_cz, 0.025, 0.30, bed_len * 0.92)
            g.panel("white", x + s * 0.02, top - 0.62, bed_cz, 0.02, 0.72, bed_len * 0.46, tint=0.97)
            g.panel("accent", x + s * 0.032, top - 0.62, bed_cz, 0.015, 0.16, bed_len * 0.38)
            for i in range(6):  # side ribs
                g.box("paint", x, (deck_y + top) / 2, bed_z0 + bed_len * (i + 0.5) / 6,
                      0.035, top - deck_y - 0.25, 0.07, tint=0.9)
            for i in range(4):  # tie-down rings
                g.torus("metal", x + s * 0.03, deck_y + 0.18,
                        bed_z0 + bed_len * (i + 0.5) / 4, 0.055, 0.016,
                        axis="x", seg=10, tseg=5)
        # rear doors with hinges, handles, chevron panel
        for s in (-1, 1):
            g.panel("paint", s * W * 0.24, (deck_y + top) / 2, bed_z0 - 0.03,
                    W * 0.46, top - deck_y - 0.12, 0.05, tint=0.95)
            g.tube("metal", (s * W * 0.05, deck_y + 0.3, bed_z0 - 0.07),
                   (s * W * 0.05, top - 0.3, bed_z0 - 0.07), 0.025, seg=8)
        g.panel("accent", 0, deck_y + 0.32, bed_z0 - 0.06, W * 0.9, 0.4, 0.03)
        g.rbox("dark", 0, deck_y - 0.12, bed_z0 - 0.02, W * 0.7, 0.3, 0.5, bev=0.04)  # tail lift
    elif arch == "refrigerated":
        top = H - 0.02
        g.rbox("white", 0, (deck_y + top) / 2, bed_cz, W * 0.99, top - deck_y,
               bed_len, bev=0.06)
        g.panel("accent", 0, top - 0.32, bed_cz, W * 1.0, 0.34, bed_len * 0.97)
        # reefer unit on front face with fan grille
        g.rbox("metal", 0, top - 0.85, bed_z1 + 0.10, W * 0.72, 0.72, 0.24, bev=0.05)
        g.cyl("grille", 0, top - 0.85, bed_z1 + 0.23, 0.26, 0.04, axis="z", seg=20)
        g.cyl("dark", 0, top - 0.85, bed_z1 + 0.26, 0.08, 0.04, axis="z", seg=12)
        for s in (-1, 1):
            x = s * (W * 0.495 + 0.01)
            for i in range(7):
                g.box("white", x, (deck_y + top) / 2, bed_z0 + bed_len * (i + 0.5) / 7,
                      0.03, top - deck_y - 0.3, 0.05, tint=0.88)
            g.panel("accent", x, deck_y + 0.45, bed_cz, 0.02, 0.3, bed_len * 0.9)
        for s in (-1, 1):
            g.panel("white", s * W * 0.24, (deck_y + top) / 2, bed_z0 - 0.03,
                    W * 0.46, top - deck_y - 0.12, 0.05, tint=0.94)
    elif arch == "bonneted-tipper":
        top = H - 0.10
        prof = [(bed_z1, deck_y), (bed_z1, top), (bed_z0 + 0.1, top),
                (bed_z0 - 0.28, deck_y)]
        g.prism("accent", prof, W * 0.98, bev=0.05)
        # heaped gravel load
        g.rbox("gravel", 0, top - 0.10, bed_cz, W * 0.92, 0.42, bed_len * 0.95,
               bev=0.16, taper=0.42)
        for s in (-1, 1):
            x = s * (W * 0.49 + 0.01)
            for i in range(5):  # tipper ribs
                g.box("accent", x, (deck_y + top) / 2,
                      bed_z0 + bed_len * (i + 0.5) / 5, 0.05, top - deck_y - 0.12,
                      0.11, tint=0.82)
            g.panel("dark", x, top - 0.14, bed_cz, 0.03, 0.12, bed_len * 0.96, tint=0.8)
        g.panel("accent", 0, (deck_y + top) / 2, bed_z0 - 0.16, W * 0.9,
                top - deck_y - 0.2, 0.06, tint=0.9)  # tailgate
        # hydraulic ram + subframe
        g.cyl("dark", 0, deck_y + 0.35, bed_z1 - 0.35, 0.13, 0.8, axis="y", seg=14)
        g.cyl("chrome", 0, deck_y + 0.85, bed_z1 - 0.35, 0.09, 0.7, axis="y", seg=14)
        g.box("dark", 0, deck_y - 0.08, bed_cz, W * 0.6, 0.16, bed_len * 0.9)
    elif arch == "tanker":
        r = min(W * 0.46, (H - deck_y) * 0.50)
        cy = deck_y + r + 0.10
        hl = bed_len / 2
        g.lathe_z("chrome", [(-hl, 0.05), (-hl + 0.28, r * 0.72), (-hl + 0.55, r * 0.97),
                             (-hl + 0.8, r), (hl - 0.8, r), (hl - 0.55, r * 0.97),
                             (hl - 0.28, r * 0.72), (hl, 0.05)],
                  0, cy, bed_cz, seg=26)
        for i in range(4):  # compartment rings
            g.cyl("accent", 0, cy, bed_z0 + bed_len * (i + 0.5) / 4, r * 1.012,
                  0.13, axis="z", seg=24, caps=False)
        for s in (-1, 1):  # longitudinal livery stripe
            g.panel("accent", s * (r + 0.008), cy - r * 0.12, bed_cz, 0.02,
                    r * 0.34, bed_len * 0.68)
        # top walkway + manholes + ladder + side pipework
        g.rbox("metal", 0, cy + r + 0.05, bed_cz, 0.55, 0.07, bed_len * 0.72, bev=0.02)
        for i in range(3):
            zz = bed_z0 + bed_len * (0.25 + i * 0.25)
            g.cyl("metal", 0, cy + r + 0.02, zz, 0.24, 0.16, axis="y", seg=16)
            g.cyl("dark", 0, cy + r + 0.11, zz, 0.20, 0.05, axis="y", seg=16)
        for s in (-1, 1):
            g.tube("metal", (s * W * 0.44, deck_y + 0.28, bed_z0 + 0.3),
                   (s * W * 0.44, deck_y + 0.28, bed_z1 - 0.3), 0.06, seg=12)
            g.rbox("dark", s * W * 0.42, deck_y + 0.45, bed_cz, 0.16, 0.6,
                   bed_len * 0.5, bev=0.04)  # hose tray
            for zz in (bed_z0 + 0.5, bed_z1 - 0.5):  # saddles
                g.box("dark", s * W * 0.3, deck_y + 0.22, zz, 0.3, 0.5, 0.24)
        for i in range(5):  # rear ladder
            g.tube("metal", (-0.22, deck_y + 0.2 + i * 0.42, bed_z0 - 0.18),
                   (0.22, deck_y + 0.2 + i * 0.42, bed_z0 - 0.18), 0.025, seg=8)
        for s in (-1, 1):
            g.tube("metal", (s * 0.22, deck_y, bed_z0 - 0.18),
                   (s * 0.22, cy + r, bed_z0 - 0.18), 0.028, seg=8)
        g.panel("accent", 0, deck_y + 0.25, bed_z0 - 0.05, W * 0.85, 0.35, 0.04)
    elif arch == "flatbed":
        g.rbox("wood", 0, deck_y, bed_cz, W * 0.99, 0.15, bed_len, bev=0.03)
        g.box("dark", 0, deck_y - 0.11, bed_cz, W * 0.7, 0.08, bed_len * 0.95)
        for s in (-1, 1):
            for i in range(5):
                g.box("metal", s * (W * 0.48), deck_y + 0.38,
                      bed_z0 + bed_len * (i + 0.5) / 5, 0.055, 0.72, 0.055)
            g.tube("metal", (s * W * 0.48, deck_y + 0.72, bed_z0 + 0.1),
                   (s * W * 0.48, deck_y + 0.72, bed_z1 - 0.1), 0.03, seg=8)
            g.tube("metal", (s * W * 0.48, deck_y + 0.40, bed_z0 + 0.1),
                   (s * W * 0.48, deck_y + 0.40, bed_z1 - 0.1), 0.024, seg=8)
        # mixed cargo: crates, barrels, tarp load, strapped
        n = rng.randint(3, 4)
        for i in range(n):
            zz = bed_z0 + bed_len * (i + 0.5) / n
            kind = rng.choice(["crates", "barrels", "tarp", "crates"])
            if kind == "crates":
                for dx in (-W * 0.22, W * 0.22):
                    g.rbox("cargo", dx, deck_y + 0.55, zz, W * 0.42, 0.95,
                           bed_len / n * 0.82, bev=0.03)
                g.rbox("cargo", 0, deck_y + 1.35, zz, W * 0.5, 0.65,
                       bed_len / n * 0.6, bev=0.03)
            elif kind == "barrels":
                for dx in (-W * 0.3, 0, W * 0.3):
                    for dz in (-0.35, 0.35):
                        g.cyl("accent", dx, deck_y + 0.38, zz + dz, 0.30, 0.9,
                              axis="y", seg=16)
                        g.cyl("dark", dx, deck_y + 0.62, zz + dz, 0.305, 0.06,
                              axis="y", seg=16, caps=False)
            else:
                g.rbox("tarp", 0, deck_y + 0.62, zz, W * 0.86, 1.1,
                       bed_len / n * 0.85, bev=0.18, taper=0.22)
            for s in (-1, 1):  # straps
                g.box("dark", s * W * 0.44, deck_y + 0.6, zz, 0.03, 1.15, 0.07, tint=0.7)
    elif arch == "crane":
        g.rbox("metal", 0, deck_y, bed_cz, W * 0.95, 0.17, bed_len, bev=0.03)
        g.cyl("accent", 0, deck_y + 0.55, bed_z1 - 0.75, 0.44, 0.95, axis="y", seg=18)
        g.rbox("paint", 0, deck_y + 1.22, bed_z1 - 0.75, W * 0.58, 0.62, 1.25, bev=0.08)
        window_panel(g, W * 0.30, deck_y + 1.30, bed_z1 - 0.75, 0.8, 0.42, axis="x")
        # telescopic boom angled up-rear with sections + hydraulic ram
        base = (0, deck_y + 1.45, bed_z1 - 1.1)
        tip = (0, H - 0.25, bed_z0 + 0.55)
        for i in range(3):
            t0, t1 = i / 3, (i + 1) / 3
            p1 = tuple(base[k] + (tip[k] - base[k]) * t0 for k in range(3))
            p2 = tuple(base[k] + (tip[k] - base[k]) * t1 for k in range(3))
            g.beam("accent", p1, p2, W * (0.30 - 0.07 * i), 0.40 - 0.08 * i,
                   tint=1.0 - 0.08 * i)
        g.tube("dark", (0, deck_y + 0.9, bed_z1 - 0.45),
               (0, deck_y + 1.9, bed_z1 - 1.7), 0.09, seg=12)
        g.tube("chrome", (0, deck_y + 1.9, bed_z1 - 1.7),
               (0, deck_y + 2.35, bed_z1 - 2.3), 0.06, seg=12)
        g.tube("dark", tip, (tip[0], tip[1] - 1.25, tip[2]), 0.018, seg=6)  # cable
        g.rbox("metal", tip[0], tip[1] - 1.45, tip[2], 0.24, 0.36, 0.24, bev=0.04)
        g.torus("metal", tip[0], tip[1] - 1.78, tip[2], 0.11, 0.03, axis="x",
                seg=12, tseg=6, arc=(0.4, 5.2))  # hook
        for s in (-1, 1):  # outriggers
            g.rbox("metal", s * (W / 2 + 0.28), deck_y - 0.30, bed_z1 - 0.75,
                   0.68, 0.14, 0.32, bev=0.03)
            g.cyl("dark", s * (W / 2 + 0.54), deck_y - 0.68, bed_z1 - 0.75, 0.07,
                  0.72, axis="y", seg=10)
            g.cyl("metal", s * (W / 2 + 0.54), 0.06, bed_z1 - 0.75, 0.18, 0.07,
                  axis="y", seg=14)
        g.rbox("cargo", 0, deck_y + 0.52, bed_z0 + 0.85, W * 0.72, 0.9, 1.5, bev=0.04)
        g.rbox("tarp", -W * 0.2, deck_y + 0.45, bed_cz - 0.6, W * 0.5, 0.75, 1.2,
               bev=0.14, taper=0.2)
    elif arch == "cement-mixer":
        g.rbox("metal", 0, deck_y, bed_cz, W * 0.92, 0.18, bed_len, bev=0.03)
        drum_r = min(W * 0.44, (H - deck_y) * 0.48)
        cy = deck_y + drum_r + 0.42
        hl = bed_len * 0.40
        cz = bed_cz + 0.25
        # drum: front cone, barrel, rear cone (lathe along Z, tilted look via rings)
        g.lathe_z("white", [(-hl, drum_r * 0.38), (-hl * 0.72, drum_r * 0.86),
                            (-hl * 0.45, drum_r), (hl * 0.45, drum_r),
                            (hl * 0.78, drum_r * 0.72), (hl, drum_r * 0.34)],
                  0, cy, cz, seg=26)
        # spiral stripe: short accent segments winding around drum
        for i in range(26):
            t = i / 26
            a = t * math.pi * 5.0
            zz = cz - hl * 0.42 + t * hl * 0.84
            segm = Geo()
            segm.box("accent", 0, 0, 0, 0.36, 0.045, hl * 0.11)
            R = _mmul(_rz(a - math.pi / 2), _ry(0.38))
            g.merge(segm, R, (math.cos(a) * drum_r * 1.005,
                              cy + math.sin(a) * drum_r * 1.005, zz))
        for zz in (cz - hl * 0.45, cz + hl * 0.45):  # roller rings
            g.cyl("dark", 0, cy, zz, drum_r * 1.015, 0.14, axis="z", seg=24,
                  caps=False)
        for s in (-1, 1):  # support frames + water tank
            g.beam("metal", (s * W * 0.38, deck_y, cz + hl * 0.5),
                   (s * W * 0.30, cy - drum_r * 0.4, cz + hl * 0.45), 0.12, 0.16)
            g.beam("metal", (s * W * 0.38, deck_y, cz - hl * 0.55),
                   (s * W * 0.30, cy - drum_r * 0.4, cz - hl * 0.45), 0.12, 0.16)
        g.lathe_z("chrome", [(-0.55, 0.04), (-0.45, 0.20), (0.45, 0.20), (0.55, 0.04)],
                  W * 0.40, deck_y + 0.55, cz + 0.4, seg=16)
        # charging hopper + discharge chute at rear
        g.cyl("dark", 0, cy + 0.18, cz - hl - 0.22, 0.20, 0.55, axis="z", seg=16, r2=0.38)
        chute = Geo()
        chute.rbox("metal", 0, 0, 0, 0.42, 0.08, 1.5, bev=0.03)
        chute.box("metal", -0.22, 0.09, 0, 0.04, 0.16, 1.5)
        chute.box("metal", 0.22, 0.09, 0, 0.04, 0.16, 1.5)
        g.merge(chute, _rx(-0.42), (0, deck_y + 0.85, bed_z0 + 0.35))
        g.beam("metal", (-W * 0.3, deck_y, bed_z0 + 0.9),
               (-0.2, deck_y + 1.05, bed_z0 + 0.55), 0.09, 0.12)
        g.beam("metal", (W * 0.3, deck_y, bed_z0 + 0.9),
               (0.2, deck_y + 1.05, bed_z0 + 0.55), 0.09, 0.12)
    elif arch == "army-6x6":
        g.rbox("wood", 0, deck_y, bed_cz, W * 0.98, 0.15, bed_len, bev=0.03)
        for s in (-1, 1):
            g.panel("paint", s * (W * 0.48), deck_y + 0.42, bed_cz, 0.05, 0.72,
                    bed_len * 0.97, tint=0.92)  # drop sides
            for i in range(4):
                g.box("dark", s * (W * 0.49), deck_y + 0.42,
                      bed_z0 + bed_len * (i + 0.5) / 4, 0.04, 0.66, 0.08, tint=0.8)
            # troop benches visible at rear opening
            g.rbox("wood", s * W * 0.30, deck_y + 0.55, bed_cz, W * 0.3, 0.09,
                   bed_len * 0.85, bev=0.02)
        # canvas tilt with hoop ribs
        prof = [(bed_z1, deck_y + 0.78), (bed_z1 - 0.55, H - 0.10),
                (bed_z0 + 0.55, H - 0.10), (bed_z0, deck_y + 0.78)]
        g.prism("tarp", prof, W * 0.94, bev=0.10)
        for i in range(5):
            zz = bed_z0 + 0.4 + (bed_len - 0.8) * i / 4
            g.torus("dark", 0, deck_y + 0.78, zz, W * 0.475, 0.028, axis="z",
                    seg=14, tseg=5, arc=(0, math.pi), tint=0.8)
        g.panel("tarp", 0, (deck_y + H) / 2 + 0.1, bed_z0 - 0.02, W * 0.8,
                H - deck_y - 0.9, 0.04, tint=0.9)  # rear flap
        # spare wheel on side + jerry cans
        spare = wheel_geo(0.52, 0.34, False, mirror=True)
        g.merge(spare, None, (-W * 0.52, deck_y + 0.62, bed_z1 - 0.45))
        for i in range(3):
            g.rbox("accent", W * 0.47, deck_y + 0.32, bed_z1 - 0.35 - i * 0.42,
                   0.14, 0.52, 0.36, bev=0.04)
    elif arch == "pickup":
        rear = axles[-1]
        rr, rz = rear["wheelRadiusM"], rear["zOffsetM"]
        rail = 2 * rr + 0.26
        well = arch_pts(rz, rr, rr + 0.09, 0.44, 0.44)
        tub = [(bed_z1 + 0.16, 0.44), (bed_z1 + 0.16, rail), (bed_z0 - 0.08, rail), (bed_z0 - 0.08, 0.44)] + well
        g.shell("paint", tub, W * 0.99, [0.02, 0.03, 0.05, 0.03] + [0.02] * 10 + [0.03], round_x=0.12,
                edge_mat={1: "dark", **{4 + k: "dark" for k in range(10)}})
        arch_lip(g, rz, rr, rr + 0.09, W * 0.495, 0.44, 0.44)
        for s in (-1, 1):  # raised bed rails
            g.rbox("paint", s * W * 0.455, rail + 0.05, bed_cz + 0.04, 0.09, 0.14, bed_len + 0.16, bev=0.03)
        g.rbox("paint", 0, rail + 0.05, bed_z0 - 0.04, W * 0.90, 0.14, 0.08, bev=0.03)
        g.box("dark", 0, rail - 0.10, bed_z0 - 0.085, 0.34, 0.06, 0.02)  # tailgate handle
        g.rbox("dark", 0, 0.46, bed_z0 - 0.14, W * 0.98, 0.20, 0.14, bev=0.04)  # rear bumper
        deck_y = rail - 0.40
        if rng.random() < 0.75:
            g.rbox("cargo", -W * 0.15, deck_y + 0.62, bed_cz + 0.2, W * 0.55, 0.40,
                   bed_len * 0.5, bev=0.04)
            g.rbox("tarp", W * 0.22, deck_y + 0.60, bed_cz - bed_len * 0.22,
                   W * 0.4, 0.36, bed_len * 0.34, bev=0.12, taper=0.2)
        for s in (-1, 1):  # sports bar
            g.tube("chrome", (s * W * 0.42, deck_y + 0.52, bed_z1 - 0.55),
                   (s * W * 0.42, deck_y + 0.82, bed_z1 - 0.18), 0.04, seg=10)
        g.tube("chrome", (-W * 0.42, deck_y + 0.82, bed_z1 - 0.18),
               (W * 0.42, deck_y + 0.82, bed_z1 - 0.18), 0.04, seg=10)
        for i in range(3):  # roof light bar lamps
            g.cyl("light_head", (i - 1) * W * 0.2, deck_y + 0.88, bed_z1 - 0.14,
                  0.07, 0.08, axis="z", seg=12)
    elif arch == "logging":
        g.rbox("metal", 0, deck_y, bed_cz, W * 0.92, 0.17, bed_len, bev=0.03)
        for zz in (bed_z1 - 0.35, bed_cz, bed_z0 + 0.35):
            g.box("dark", 0, deck_y + 0.16, zz, W * 0.98, 0.14, 0.18)
            for s in (-1, 1):
                g.tube("metal", (s * W * 0.47, deck_y + 0.1, zz),
                       (s * W * 0.44, deck_y + 1.85, zz), 0.055, seg=10)
        rows = [(-W * 0.26, deck_y + 0.52), (0, deck_y + 0.52), (W * 0.26, deck_y + 0.52),
                (-W * 0.13, deck_y + 1.16), (W * 0.13, deck_y + 1.16),
                (0, deck_y + 1.76)]
        for lx, ly in rows[:rng.randint(5, 6)]:
            r = rng.uniform(0.27, 0.33)
            g.cyl("wood", lx, ly, bed_cz, r, bed_len * 0.97, axis="z", seg=14)
            for ze in (bed_z0 + 0.02, bed_z1 - 0.02):  # cut ends with rings
                g.cyl("cargo", lx, ly, ze, r * 0.96, 0.04, axis="z", seg=14)
                g.cyl("wood", lx, ly, ze + (0.03 if ze < bed_cz else -0.03),
                      r * 0.55, 0.03, axis="z", seg=12, caps=False, tint=0.8)
        for zz in (bed_z1 - 0.8, bed_z0 + 0.8):  # load chains
            g.cyl("dark", 0, deck_y + 0.98, zz, W * 0.44, 0.05, axis="z",
                  seg=20, caps=False, tint=0.7)
        # headache rack behind cab
        for s in (-1, 1):
            g.tube("metal", (s * W * 0.46, deck_y, bed_z1 + 0.05),
                   (s * W * 0.46, H - 0.15, bed_z1 + 0.05), 0.04, seg=8)
        g.tube("metal", (-W * 0.46, H - 0.15, bed_z1 + 0.05),
               (W * 0.46, H - 0.15, bed_z1 + 0.05), 0.04, seg=8)
        for i in range(5):
            g.tube("metal", ((i - 2) * W * 0.2, deck_y + 0.2, bed_z1 + 0.05),
                   ((i - 2) * W * 0.2, H - 0.2, bed_z1 + 0.05), 0.022, seg=6)
    if not pickup:
        rear_fenders(g, W, axles)
    for s in (-1, 1):
        tail_cluster(g, s * W * 0.43, 1.0 if pickup else frame_y + 0.12, -L / 2 + (0.04 if pickup else 0.10))
    for s in (-1, 1):  # side marker lamps
        for zz in () if pickup else (z_cab_rear - 0.35, -L * 0.05, -L * 0.46):
            g.box("light_amber", s * (W / 2 - 0.01), deck_y - 0.05, zz,
                  0.03, 0.05, 0.12)

def bus_body(g, arch, L, W, H, axles, rng):
    frame_y = axles[-1]["wheelRadiusM"] + 0.36
    chassis(g, L, W, frame_y, axles, tank=False, flaps=False)
    zf, zr = L / 2, -L / 2
    floor = frame_y + 0.30
    double = arch == "double-decker"
    open_top = arch == "open-top-tour"
    body_top = H if not open_top else floor + (H - floor) * 0.60
    # window line follows the roof height so low minibuses still get real glass
    belt = floor + 0.95 if double else max(
        2 * max(ax["wheelRadiusM"] for ax in axles) + 0.30, min(floor + 1.02, body_top * (0.60 if open_top else 0.54)))
    nose = 0.5 if arch not in ("city-bus", "electric-city", "school-bus") else 0.16
    # lower shell down to the skirts, with a real arch cut over every axle
    y_b = 0.36
    prof = [(zf - 0.05, y_b), (zf, y_b + 0.25), (zf, belt - 0.12), (zf - 0.05, belt),
            (zr + 0.05, belt), (zr, belt - 0.15), (zr, y_b + 0.10), (zr + 0.10, y_b)]
    insets = [0.22, 0.24, 0.20, 0.03, 0.10, 0.12, 0.10, 0.03]
    wells = {3: "interior"}
    for ax in reversed(axles):
        # neighbouring axles share the space between them, so arches never cross
        half = min(abs(ax["zOffsetM"] - o["zOffsetM"]) / 2 for o in axles if o is not ax)
        R = min(ax["wheelRadiusM"] + 0.09, half - 0.012)
        cut = arch_pts(ax["zOffsetM"], ax["wheelRadiusM"], R, y_b, y_b)
        wells.update({len(prof) + k: "dark" for k in range(len(cut) - 1)})
        prof += cut
        insets += [0.02] * (len(cut) - 1) + [0.03]
        arch_lip(g, ax["zOffsetM"], ax["wheelRadiusM"], R, W / 2, y_b, y_b,
                 lip=min(0.075, half - R - 0.002))
    g.shell("paint", prof, W, insets, round_x=0.20, edge_mat=wells)
    arch_y = 2 * max(ax["wheelRadiusM"] for ax in axles) + 0.24
    edges = [zf - 0.55]
    for ax in axles:
        edges += [ax["zOffsetM"] + ax["wheelRadiusM"] + 0.22, ax["zOffsetM"] - ax["wheelRadiusM"] - 0.22]
    edges.append(zr + 0.30)
    for s in (-1, 1):
        x = s * (W / 2 + 0.004)
        g.box("white", x, belt - 0.10, -0.1, 0.012, 0.045, L * 0.93)
        # livery sweep rising towards the tail
        if belt - 0.16 - arch_y > 0.12:
            g.plate_x("accent", x, [(zr + 0.30, arch_y), (L * 0.16, arch_y), (L * 0.06, belt - 0.16),
                                    (zr + 0.30, belt - 0.16)], s)
        # luggage / service flaps between the wheels
        for a, b in zip(edges[::2], edges[1::2]):
            n = max(1, round((a - b) / 1.15))
            if a - b < 0.5:
                continue
            for k in range(n + 1):
                g.box("dark", x, (y_b + arch_y) / 2 + 0.04, b + (a - b) * k / n, 0.012, arch_y - y_b - 0.16, 0.014)
            g.box("dark", x, arch_y - 0.04, (a + b) / 2, 0.012, 0.014, a - b)
            for k in range(n):
                g.box("chrome", x, arch_y - 0.12, b + (a - b) * (k + 0.5) / n, 0.02, 0.03, 0.14)
    # interior floor + ceiling (visible through glass)
    g.box("interior", 0, floor + 0.06, -0.2, W * 0.92, 0.09, L * 0.9, tint=0.75)
    if not open_top:
        g.box("interior", 0, body_top - 0.14, -0.2, W * 0.9, 0.06, L * 0.88, tint=1.2)
        g.box("light_white", 0, body_top - 0.19, -0.2, 0.34, 0.03, L * 0.8)
    # window bands with individual panes + pillars
    if double:
        bands = [(belt, floor + 2.02), (floor + 2.42, body_top - 0.34)]
        g.rbox("paint", 0, floor + 2.22, -0.15, W * 0.99, 0.42, L * 0.94, bev=0.06)
        g.box("interior", 0, floor + 2.06, -0.2, W * 0.92, 0.08, L * 0.9, tint=0.8)
    elif open_top:
        bands = [(belt, body_top - 0.18)]
    else:
        bands = [(belt, body_top - 0.42)]
    for band_i, (y0, y1) in enumerate(bands):
        n = max(4, int(L / 1.18))
        z_start, z_end = zr + 0.55, zf - nose - 0.10
        for s in (-1, 1):
            x = s * (W / 2 - 0.01)
            for i in range(n):
                zz = z_start + (z_end - z_start) * (i + 0.5) / n
                window_panel(g, x, (y0 + y1) / 2, zz,
                             (z_end - z_start) / n - 0.06, y1 - y0 - 0.08, axis="x")
            for i in range(n + 1):  # pillars
                zz = z_start + (z_end - z_start) * i / n
                g.box("dark", s * (W / 2 - 0.045), (y0 + y1) / 2, zz,
                      0.07, y1 - y0, 0.09)
        # header rail above band
        # solid tail corners
        g.shell("paint", [(zr, y0 - 0.04), (zr + 0.56, y0 - 0.04), (zr + 0.56, y1 + 0.04), (zr + 0.06, y1 + 0.04)],
                W, [0.0, 0.02, 0.0, 0.12], round_x=0.18)
        if band_i < len(bands) - 1 or open_top:
            g.box("paint", 0, y1 + 0.05, (zr + zf - nose) / 2, W * 0.98, 0.12, L - nose - 0.1)
    # roof: curved cap + AC pod + hatches
    if not open_top:
        y0 = bands[-1][1] - 0.02
        g.shell("paint", [(zf - nose + 0.02, y0), (zf - nose - 0.04, body_top - 0.14), (zf - nose - 0.22, body_top),
                          (zr + 0.25, body_top), (zr + 0.06, body_top - 0.12), (zr + 0.04, y0)],
                W, [0.16, 0.18, 0.10, 0.10, 0.10, 0.0], round_x=0.20, edge_mat={5: "interior"})
        g.rbox("white", 0, body_top + 0.10, -L * 0.06, W * 0.52, 0.19, L * 0.38,
               bev=0.08, taper=0.18)  # AC pod
        for s in (-1, 1):
            for i in range(6):  # AC side vents
                g.box("dark", s * W * 0.265, body_top + 0.10,
                      -L * 0.06 - L * 0.15 + i * L * 0.06, 0.02, 0.09, 0.16,
                      tint=0.8)
        for zz in (L * 0.30, -L * 0.36):  # roof hatches
            g.rbox("paint", 0, body_top + 0.05, zz, W * 0.44, 0.09, 0.8, bev=0.04, tint=1.05)
    # front face: windshield, destination board, grille, bumper
    ws_y0, ws_y1 = belt + 0.04, (bands[-1][1] if not double else floor + 2.02)
    ws_h = math.hypot(ws_y1 - ws_y0, nose)
    ws = Geo()
    ws.box("glass", 0, 0, 0, W - 0.26, ws_h - 0.02, 0.02)
    for yy in (-ws_h / 2, ws_h / 2):
        ws.box("dark", 0, yy, 0.005, W - 0.24, 0.06, 0.035)
    for xx in (-W / 2 + 0.13, W / 2 - 0.13):
        ws.box("dark", xx, 0, 0.005, 0.05, ws_h, 0.035)
    for s in (-1, 1):
        wiper = Geo()
        wiper.box("dark", 0, 0, 0, W * 0.38, 0.02, 0.02)
        ws.merge(wiper, _rz(0.12), (s * W * 0.22, -ws_h / 2 + 0.12, 0.03))
    ang = math.atan2(nose, max(0.4, ws_y1 - ws_y0))
    g.merge(ws, _rx(-ang), (0, (ws_y0 + ws_y1) / 2, zf - nose / 2 + 0.03))
    for s in (-1, 1):  # A-pillars
        g.beam("paint", (s * (W / 2 - 0.06), ws_y0 - 0.05, zf - 0.03),
               (s * (W / 2 - 0.06), ws_y1 + 0.10, zf - nose - 0.02), 0.12, 0.12)
    if double:
        g.box("paint", 0, ws_y1 + 0.16, zf - nose - 0.04, W * 0.98, 0.34, 0.10)
    if double:
        window_panel(g, 0, floor + 2.92, zf - nose * 0.75, W * 0.86, 0.78, axis="z")
    # destination board with amber dot-matrix look (bars)
    board_y = (ws_y1 + 0.17) if not double else floor + 2.24
    board_z = zf - nose - 0.02
    g.rbox("dark", 0, board_y, board_z, W * 0.64, 0.25, 0.09, bev=0.03)
    for i in range(3):
        g.box("light_amber", 0, board_y + 0.06 - i * 0.06, board_z + 0.05,
              W * (0.5 - i * 0.07), 0.025, 0.02)
    if arch == "electric-city":
        g.rbox("accent", 0, body_top + 0.20, L * 0.24, W * 0.72, 0.34, L * 0.28,
               bev=0.09, taper=0.2)  # battery hump
        g.panel("accent", W / 2 + 0.015, floor + 0.55, zf - 1.9, 0.02, 0.34, 0.34)
    elif arch == "school-bus":
        for s in (-1, 1):
            g.box("light_amber", s * W * 0.32, body_top - 0.20, zf - 0.22, 0.20, 0.15, 0.05)
            g.box("light_tail", s * W * 0.13, body_top - 0.20, zf - 0.22, 0.20, 0.15, 0.05)
        stop = Geo()
        stop.cyl("light_tail", 0, 0, 0, 0.30, 0.04, axis="x", seg=8)
        stop.panel("white", -0.03, 0, 0, 0.02, 0.12, 0.4)
        g.merge(stop, None, (-W / 2 - 0.16, floor + 1.25, L * 0.14))
        g.tube("dark", (-W / 2, floor + 1.25, L * 0.14),
               (-W / 2 - 0.14, floor + 1.25, L * 0.14), 0.025, seg=8)
    a0 = axles[0]
    room = zf - 0.12 - (a0["zOffsetM"] + a0["wheelRadiusM"] + 0.12)  # ahead of the front wheel
    front_face(g, W, zf, y_b + 0.02, belt - 0.12, side_room=room - 0.05,
               grille_w=0.46, grille_h=0.16 if arch == "electric-city" else 0.34)
    # entry doors (glazed, twin-leaf) right side + optional centre door
    def door(zz, w_door=1.05):
        x, y0, y1 = W / 2 + 0.012, y_b + 0.12, min(floor + 1.92, bands[0][1] - 0.02)
        for k in (-1, 1):
            c = zz + k * w_door * 0.25
            leaf = [(c - w_door * 0.245, y0), (c + w_door * 0.245, y0), (c + w_door * 0.245, y1), (c - w_door * 0.245, y1)]
            g.plate_x("glass_dark", x, leaf, 1)
            g.frame_x("dark", x + 0.006, leaf, 1, 0.05)
            g.box("chrome", x + 0.03, floor + 0.55, zz + k * 0.06, 0.02, 0.5, 0.02)
        g.rbox("metal", W / 2 + 0.03, y0 - 0.03, zz, 0.14, 0.04, w_door, bev=0.01)
    if room > 0.55:
        w_door = min(1.05, room - 0.06)
        door(zf - 0.14 - w_door / 2, w_door)
    else:  # short nose: door behind the front wheel
        door(a0["zOffsetM"] - a0["wheelRadiusM"] - 0.70, 0.95)
    if arch in ("city-bus", "electric-city", "articulated"):
        door(L * 0.09, 1.25)
    # interior: driver + passenger seats (visible through glass)
    seat_unit(g, W * 0.28, belt - 0.30, zf - nose - 1.14, w=0.52, simple=True)
    g.rbox("interior", W * 0.12, belt - 0.22, zf - 0.85, W * 0.72, 0.36, 0.55, bev=0.08)
    steering(g, W * 0.28, belt + 0.06, zf - nose - 0.62, radius=0.25)
    driver_figure(g, W * 0.28, belt, zf - nose - 1.12, 1.1)
    rows = max(4, int((L - 3.4) / 0.92))
    for r in range(rows):
        zz = zf - 2.6 - r * 0.92
        if zz < zr + 0.9:
            break
        for s in (-1, 1):
            for dx in (W / 2 - 0.80, W / 2 - 0.30):
                seat_unit(g, s * dx, belt - 0.34, zz, w=0.46, simple=True)
        if double:
            for s in (-1, 1):
                for dx in (W / 2 - 0.80, W / 2 - 0.30):
                    seat_unit(g, s * dx, floor + 2.30, zz, w=0.46, simple=True, back_scale=0.85)
    if arch == "sleeper-coach":
        for s in (-1, 1):
            for i in range(5):  # berth pods with curtains
                zz = L * 0.30 - i * L * 0.15
                # outer face stays 0.14 m inside the body side
                g.rbox("interior", s * (W * 0.5 - 0.14 - W * 0.17), floor + 1.55, zz, W * 0.34, 0.85,
                       L * 0.13, bev=0.06, tint=1.1)
                # a drawn-back curtain at one end of the berth, inside the glass
                g.panel("tarp", s * (W / 2 - 0.09), floor + 1.62, zz + L * 0.045, 0.02, 0.55,
                        L * 0.03, tint=0.9)
    if arch == "alpine-coach":
        g.rbox("dark", 0, body_top + 0.16, -L * 0.34, W * 0.82, 0.09, 1.7, bev=0.03)
        for s in (-1, 1):
            g.tube("metal", (s * W * 0.40, body_top + 0.32, -L * 0.34 - 0.8),
                   (s * W * 0.40, body_top + 0.32, -L * 0.34 + 0.8), 0.03, seg=8)
        g.rbox("cargo", -W * 0.19, body_top + 0.38, -L * 0.34, W * 0.42, 0.36, 1.25, bev=0.04)
        g.rbox("tarp", W * 0.20, body_top + 0.35, -L * 0.34, W * 0.38, 0.32, 1.05,
               bev=0.12, taper=0.15)
    if arch == "articulated":
        g.rbox("dark", 0, (floor + body_top) / 2, -L * 0.02, W * 0.95,
               body_top - floor - 0.1, 0.9, bev=0.08, tint=0.85)  # bellows
        for i in range(5):
            g.box("metal", 0, (floor + body_top) / 2, -L * 0.02 - 0.36 + i * 0.18,
                  W * 0.97, body_top - floor - 0.05, 0.045, tint=0.9)
    if open_top:
        for r in range(6):
            zz = L * 0.30 - r * L * 0.14
            for s in (-1, 1):
                for dx in (W / 2 - 0.80, W / 2 - 0.30):
                    seat_unit(g, s * dx, body_top + 0.30, zz, w=0.46, simple=True)
        window_panel(g, 0, body_top + 0.55, zf - 0.85, W * 0.88, 0.75, axis="z")
        for s in (-1, 1):
            g.tube("chrome", (s * (W / 2 - 0.04), body_top + 0.62, -L * 0.42),
                   (s * (W / 2 - 0.04), body_top + 0.62, L * 0.38), 0.03, seg=10)
            for i in range(6):
                zz = -L * 0.42 + i * L * 0.16
                g.tube("chrome", (s * (W / 2 - 0.04), body_top, zz),
                       (s * (W / 2 - 0.04), body_top + 0.62, zz), 0.022, seg=8)
        g.tube("chrome", (-W / 2 + 0.04, body_top + 0.62, -L * 0.42),
               (W / 2 - 0.04, body_top + 0.62, -L * 0.42), 0.03, seg=10)
    if arch == "minibus":
        g.rbox("accent", 0, body_top + 0.10, 0, W * 0.78, 0.16, L * 0.58, bev=0.06,
               taper=0.25)
    # rear face: engine grille, window, bumper
    gy0, gy1 = y_b + 0.42, belt - 0.14
    g.rbox("dark", 0, (gy0 + gy1) / 2, zr - 0.01, W * 0.60, gy1 - gy0, 0.05, bev=0.03)
    for i in range(int((gy1 - gy0) / 0.13)):
        g.box("metal", 0, gy0 + 0.08 + i * 0.13, zr - 0.04, W * 0.54, 0.035, 0.02)
    rw0, rw1 = max(belt, body_top - 1.15) + 0.06, body_top - 0.42
    window_panel(g, 0, (rw0 + rw1) / 2, zr + 0.01, W * 0.72, rw1 - rw0, axis="z",
                 mat="glass_dark")
    g.rbox("dark", 0, y_b + 0.18, zr - 0.05, W * 0.94, 0.30, 0.14, bev=0.05)
    g.panel("white", 0, y_b + 0.20, zr - 0.13, 0.52, 0.12, 0.02)
    mirrors(g, W, (bands[-1][1] if not double else floor + 1.9), zf - 0.30)
    for s in (-1, 1):
        tail_cluster(g, s * (W / 2 - 0.24), min(floor + 0.45, belt - 0.36), zr - 0.02)
    for s in (-1, 1):
        for zz in (L * 0.22, 0, -L * 0.45):
            g.box("light_amber", s * (W / 2 + 0.008), arch_y + 0.02, zz, 0.02, 0.045, 0.12)

def tractor_body(g, arch, L, W, H, axles, rng):
    zf, zr = L / 2, -L / 2
    rear_r, front_r = axles[1]["wheelRadiusM"], axles[0]["wheelRadiusM"]
    frame_y = rear_r + 0.16
    ri, fi = tyre_inner_x(axles[1]) - 0.04, tyre_inner_x(axles[0]) - 0.04  # clear of the tyres
    rear_top = 2 * rear_r + 0.20  # everything wider than ri sits above this
    g.rbox("dark", 0, frame_y, 0, min(W * 0.36, 2 * ri, 2 * fi), 0.34, L * 0.82, bev=0.06)
    for ax in axles:
        g.cyl("metal", 0, ax["wheelRadiusM"], ax["zOffsetM"], 0.10,
              ax["trackWidthM"], axis="x", seg=12)
        for s in (-1, 1):  # axle trumpets
            g.cyl("paint", s * ax["trackWidthM"] * 0.32, ax["wheelRadiusM"],
                  ax["zOffsetM"], 0.16, ax["trackWidthM"] * 0.3, axis="x", seg=12,
                  tint=0.9)
    g.rbox("paint", 0, rear_r + 0.05, axles[1]["zOffsetM"], min(W * 0.44, 2 * ri), 0.62, 0.66,
           bev=0.10, tint=0.92)  # rear housing
    vintage = arch == "vintage"
    narrow = arch in ("orchard-narrow", "vineyard")
    hood_top = frame_y + (H - frame_y) * 0.54
    hood_z1, hood_z0 = zf - 0.10, axles[1]["zOffsetM"] + 0.62
    hood_w = min(W * (0.40 if narrow else 0.38), 2 * fi, 2 * ri)
    nose = hood_top - 0.14
    prof = [(hood_z1 - 0.05, frame_y - 0.08), (hood_z1, nose - 0.16), (hood_z1 - 0.10, nose),
            (hood_z1 - 0.34, nose + 0.05), (hood_z0, hood_top), (hood_z0, frame_y - 0.08)]
    g.shell("paint", prof, hood_w, [0.08, 0.10, 0.10, 0.10, 0.02, 0.02], round_x=0.13)
    g.rbox("dark", 0, (frame_y + hood_top) / 2 - 0.1, (hood_z0 + hood_z1) / 2 - 0.1, hood_w + 0.05,
           (hood_top - frame_y) * 0.42, (hood_z1 - hood_z0) * 0.62, bev=0.02)  # engine side grilles

    g.panel("dark", 0, hood_top - 0.02, (hood_z0 + hood_z1) / 2, hood_w * 0.34,
            0.03, hood_z1 - hood_z0 - 0.7)
    gy, gh = (frame_y + nose) / 2 - 0.12, nose - frame_y - 0.22
    g.rbox("dark", 0, gy, hood_z1 - 0.01, hood_w * 0.74, gh, 0.06, bev=0.03)
    for i in range(max(3, int(gh / 0.08))):
        g.box("metal", 0, gy - gh / 2 + 0.05 + i * 0.08, hood_z1 + 0.025, hood_w * 0.64, 0.022, 0.02)
    g.box("chrome", 0, gy, hood_z1 + 0.03, 0.03, gh * 0.94, 0.025)
    g.cyl("accent", 0, nose - 0.07, hood_z1 + 0.0, 0.055, 0.05, axis="z", seg=16)
    for s in (-1, 1):
        x = s * (hood_w / 2 + 0.006)
        g.panel("accent", x, hood_top - 0.16, (hood_z0 + hood_z1) / 2 - 0.12, 0.012, 0.09,
                hood_z1 - hood_z0 - 0.45)
        for i in range(4):
            g.box("metal", s * (hood_w / 2 + 0.028), gy - 0.12 + i * 0.09,
                  (hood_z0 + hood_z1) / 2 - 0.1, 0.012, 0.02, (hood_z1 - hood_z0) * 0.54)
        g.rbox("dark", s * hood_w * 0.31, nose - 0.10, hood_z1 - 0.015, hood_w * 0.26, 0.13, 0.05, bev=0.02)
        g.sphere("light_head", s * hood_w * 0.31, nose - 0.10, hood_z1 + 0.012, hood_w * 0.10, 0.045, 0.02,
                 seg=12, rings=6)
        # fenders
        if front_r > rear_r * 0.60:
            fender_arc(g, "paint", s * axles[0]["trackWidthM"] / 2, front_r,
                       axles[0]["zOffsetM"], front_r + 0.13,
                       axles[0]["wheelWidthM"] * 1.55)
        if not vintage:
            fender_arc(g, "paint", s * axles[1]["trackWidthM"] / 2, rear_r,
                       axles[1]["zOffsetM"], rear_r + 0.15,
                       axles[1]["wheelWidthM"] * 1.6)
            # rear work light + indicator on fender
            for mat, a in (("light_amber", 2.05), ("light_tail", 2.25)):
                g.rbox(mat, s * axles[1]["trackWidthM"] / 2, rear_r + math.sin(a) * (rear_r + 0.19),
                       axles[1]["zOffsetM"] + math.cos(a) * (rear_r + 0.19), 0.16, 0.08, 0.08, bev=0.015)
    # exhaust stack with muffler + rain cap, air filter canister
    g.cyl("dark", hood_w / 2 + 0.07, hood_top + 0.28, hood_z0 + 0.72, 0.08, 0.62, axis="y", seg=14)
    g.tube("dark", (hood_w / 2 + 0.07, hood_top + 0.55, hood_z0 + 0.72),
           (hood_w / 2 + 0.07, hood_top + 0.95, hood_z0 + 0.72), 0.048, seg=12)
    cap = Geo()
    cap.cyl("metal", 0, 0, 0, 0.085, 0.03, axis="y", seg=12)
    g.merge(cap, _rz(0.5), (hood_w / 2 + 0.12, hood_top + 0.99, hood_z0 + 0.72))
    g.cyl("metal", -W * 0.20, hood_top + 0.20, hood_z0 + 0.85, 0.11, 0.52, axis="y", seg=14)
    g.cyl("dark", -W * 0.20, hood_top + 0.50, hood_z0 + 0.85, 0.13, 0.10, axis="y", seg=14)
    cab_z1, cab_z0 = hood_z0 - 0.08, zr + 0.38
    cab_w = W * (0.60 if narrow else 0.76)
    cab_cz = (cab_z0 + cab_z1) / 2
    cabbed = arch in ("cabbed-heavy", "construction", "front-loader", "utility",
                      "row-crop", "equal-wheel-4wd") and not vintage
    # access steps in the gap between the front and rear wheels
    z_gap0 = axles[1]["zOffsetM"] + rear_r + 0.10
    z_gap1 = axles[0]["zOffsetM"] - front_r - 0.16
    if z_gap1 - z_gap0 > 0.25:
        sl = min(0.42, z_gap1 - z_gap0)
        for s in (-1, 1):
            for yy in (frame_y - 0.36, frame_y - 0.02):
                g.rbox("metal", s * (hood_w / 2 + 0.16), yy, z_gap0 + sl / 2, 0.30, 0.045, sl, bev=0.015)
            g.box("dark", s * (hood_w / 2 + 0.06), frame_y - 0.18, z_gap0 + sl / 2, 0.04, 0.42, sl * 0.8)
    if cabbed:
        belt = max(frame_y + (H - frame_y) * 0.42, rear_top + 0.10)
        g.shell("paint", [(cab_z1, rear_top - 0.10), (cab_z1, belt), (cab_z0, belt), (cab_z0, rear_top - 0.10)],
                cab_w, [0.05, 0.03, 0.06, 0.03], round_x=0.06, edge_mat={1: "interior"})
        g.rbox("dark", 0, (frame_y + rear_top) / 2, cab_cz, min(2 * ri, cab_w), rear_top - frame_y,
               cab_z1 - cab_z0 - 0.06, bev=0.04)
        for s in (-1, 1):
            x = s * (cab_w / 2 + 0.008)
            g.box("chrome", x + s * 0.012, belt - 0.05, cab_z0 + 0.40, 0.02, 0.025, 0.16)
            # pillars
            g.beam("paint", (s * (cab_w / 2 - 0.06), belt - 0.04, cab_z1 - 0.03),
                   (s * (cab_w / 2 - 0.06), H - 0.04, cab_z1 - 0.30), 0.11, 0.11)
            g.box("paint", s * (cab_w / 2 - 0.06), (belt + H) / 2, cab_z0 + 0.06,
                  0.11, H - belt, 0.13)
            window_panel(g, s * (cab_w / 2 - 0.012), (belt + H) / 2,
                         cab_cz + 0.05, cab_z1 - cab_z0 - 0.42, H - belt - 0.18,
                         axis="x")
        g.rbox("accent", 0, H + 0.03, cab_cz - 0.12, cab_w * 1.04, 0.14,
               cab_z1 - cab_z0 + 0.18, bev=0.06, taper=0.04)  # roof
        ws = Geo()
        gw, gh = cab_w - 0.20, H - belt - 0.10
        ws.box("glass", 0, 0, 0, gw, gh, 0.02)
        for yy in (-gh / 2, gh / 2):
            ws.box("dark", 0, yy, 0.005, gw, 0.045, 0.035)
        for xx in (-gw / 2, gw / 2):
            ws.box("dark", xx, 0, 0.005, 0.045, gh, 0.035)
        wiper = Geo()
        wiper.box("dark", 0, 0, 0, gw * 0.55, 0.018, 0.02)
        ws.merge(wiper, _rz(0.14), (-gw * 0.14, -gh / 2 + 0.10, 0.03))
        g.merge(ws, _rx(-math.atan2(0.27, H - belt)),
                (0, (belt + H) / 2, cab_z1 - 0.15))
        window_panel(g, 0, (belt + H) / 2, cab_z0 + 0.01, cab_w * 0.84,
                     H - belt - 0.2, axis="z", mat="glass_dark")
        # interior
        g.rbox("interior", 0, belt - 0.10, cab_z1 - 0.30, cab_w * 0.82, 0.30, 0.42, bev=0.07)
        steering(g, 0, belt + 0.14, cab_z1 - 0.55, radius=0.20)
        seat_unit(g, 0, belt - 0.12, cab_z0 + 0.45, w=0.52, back_scale=0.75, simple=True)
        driver_figure(g, 0, belt + 0.06, cab_z0 + 0.50, H - belt - 0.06)
        for s in (-1, 1):  # roof work lights front/rear + beacon
            g.rbox("dark", s * cab_w * 0.32, H - 0.10, cab_z1 - 0.28, 0.20, 0.14, 0.10, bev=0.03)
            g.panel("light_head", s * cab_w * 0.32, H - 0.10, cab_z1 - 0.22, 0.16, 0.10, 0.03)
            g.rbox("dark", s * cab_w * 0.32, H - 0.10, cab_z0 + 0.06, 0.20, 0.14, 0.10, bev=0.03)
            g.panel("light_white", s * cab_w * 0.32, H - 0.10, cab_z0, 0.16, 0.10, 0.03)
        g.cyl("light_amber", cab_w * 0.36, H + 0.16, cab_z0 + 0.3, 0.055, 0.12,
              axis="y", seg=12)
        mirrors(g, cab_w, H - 0.42, cab_z1 - 0.18, big=False)
    else:
        # open station: platform, dash cowl, seat, steering, ROPS/canopy
        g.rbox("metal", 0, frame_y + 0.24, cab_cz, min(2 * ri, cab_w * 0.95), 0.09,
               cab_z1 - cab_z0 + 0.2, bev=0.03)
        g.rbox("paint", 0, (frame_y + hood_top) / 2, cab_z1 - 0.02, hood_w * 0.96, hood_top - frame_y, 0.42,
               bev=0.09)  # dash cowl
        g.panel("glass_dark", 0, hood_top - 0.14, cab_z1 - 0.24, hood_w * 0.7, 0.18, 0.03)
        steering(g, 0, max(frame_y + 1.06, rear_top + 0.42), cab_z1 - 0.62, radius=0.21)
        sy = max(frame_y + 0.62, rear_top + 0.06)
        g.box("dark", 0, (sy + frame_y) / 2 + 0.1, cab_z0 + 0.52, min(0.34, 2 * ri), sy - frame_y - 0.25, 0.34)
        seat_unit(g, 0, sy, cab_z0 + 0.52, w=0.50, back_scale=0.62, simple=True)
        driver_figure(g, 0, sy + 0.30, cab_z0 + 0.54, min(0.70, H - 0.10 - sy - 0.30))
        for s in (-1, 1):  # legs reach the platform
            g.tube("dark", (s * 0.11, sy + 0.12, cab_z0 + 0.60), (s * 0.13, sy + 0.10, cab_z0 + 0.98), 0.075, seg=8)
            g.tube("dark", (s * 0.13, sy + 0.10, cab_z0 + 0.98), (s * 0.12, frame_y + 0.34, cab_z0 + 1.06), 0.06, seg=8)
        for s in (-1, 1):  # hydraulic levers
            g.tube("dark", (s * 0.34, frame_y + 0.55, cab_z0 + 0.75),
                   (s * 0.38, frame_y + 0.95, cab_z0 + 0.68), 0.022, seg=8)
            g.sphere("dark", s * 0.38, frame_y + 0.97, cab_z0 + 0.68, 0.045, 0.045,
                     0.045, seg=10, rings=7)
        if not vintage:
            rx, zp = max(ri - 0.06, 0.06), cab_z0 + 0.14  # roll-over bar, splayed above the tyres
            for s in (-1, 1):
                g.tube("dark", (s * rx, frame_y + 0.2, zp), (s * rx, rear_top, zp), 0.05, seg=10)
                g.tube("dark", (s * rx, rear_top, zp), (s * cab_w * 0.42, H - 0.10, zp), 0.045, seg=10)
                if arch != "utility":
                    g.tube("dark", (s * cab_w * 0.42, H - 0.10, zp), (s * cab_w * 0.42, H - 0.06, cab_z1 - 0.2), 0.035, seg=8)
                    g.tube("dark", (s * cab_w * 0.42, H - 0.06, cab_z1 - 0.2),
                           (s * min(hood_w * 0.46, cab_w * 0.42), hood_top - 0.05, cab_z1 + 0.05), 0.035, seg=8)
            g.tube("dark", (-cab_w * 0.42, H - 0.10, zp), (cab_w * 0.42, H - 0.10, zp), 0.045, seg=10)
            if arch in ("orchard-narrow", "vineyard", "compact"):
                g.rbox("tarp", 0, H + 0.02, cab_cz, cab_w * 1.08, 0.07,
                       cab_z1 - cab_z0 + 0.25, bev=0.03, taper=0.06)  # canopy
    # front weight stack + hitch + drawbar + PTO
    for i in range(4):
        g.rbox("dark", (i - 1.5) * min(W * 0.09, fi / 2), frame_y - 0.16, zf - 0.06, min(W * 0.08, fi * 0.45), 0.30,
               0.22, bev=0.03)
    g.box("metal", 0, frame_y - 0.30, zr + 0.12, 0.15, 0.11, 0.6)
    g.cyl("metal", 0, rear_r + 0.18, zr + 0.28, 0.07, 0.22, axis="z", seg=10)
    for s in (-1, 1):  # lift arms
        g.beam("metal", (s * (ri - 0.05), rear_r + 0.25, axles[1]["zOffsetM"]),
               (s * (ri - 0.05), frame_y - 0.28, zr - 0.05), 0.07, 0.11)
    if arch == "front-loader":
        for s in (-1, 1):
            x = s * W * 0.42
            g.beam("accent", (x, frame_y + 1.02, cab_z1 - 0.15),
                   (x, 0.82, zf + 0.52), 0.10, 0.22)
            g.beam("accent", (x, frame_y + 0.95, cab_z1 - 0.15),
                   (x, frame_y + 0.10, hood_z0 + 0.35), 0.12, 0.28, tint=0.9)
            g.tube("dark", (x, frame_y + 0.25, hood_z0 + 0.55),
                   (x, frame_y + 0.72, hood_z1 - 0.55), 0.06, seg=12)
            g.tube("chrome", (x, frame_y + 0.72, hood_z1 - 0.55),
                   (x, frame_y + 0.88, hood_z1 - 0.05), 0.04, seg=12)
            g.tube("dark", (x, frame_y + 0.72, zf - 0.30),
                   (x, 0.88, zf + 0.48), 0.045, seg=10)
        prof = [(zf + 1.02, 0.10), (zf + 1.02, 0.68), (zf + 0.42, 0.68),
                (zf + 0.55, 0.10)]
        g.prism("accent", prof, W * 1.0, bev=0.04, tint=0.92)
        g.box("dark", 0, 0.62, zf + 0.72, W * 0.92, 0.06, 0.52, tint=0.8)  # bucket floor shadow
        g.box("metal", 0, 0.10, zf + 1.04, W * 1.0, 0.07, 0.16)  # cutting edge
        for i in range(7):  # bucket teeth
            g.box("metal", (i - 3) * W * 0.14, 0.09, zf + 1.16, 0.09, 0.06, 0.16)
        g.rbox("gravel", 0, 0.58, zf + 0.72, W * 0.86, 0.34, 0.5, bev=0.13, taper=0.35)
    if arch == "construction":
        # front blade + rear backhoe
        blade = Geo()
        blade.rbox("paint", 0, 0, 0, W * 0.98, 0.62, 0.10, bev=0.05)
        blade.box("metal", 0, -0.32, 0.04, W * 0.98, 0.08, 0.14)
        g.merge(blade, _rx(0.28), (0, 0.42, zf + 0.28))
        for s in (-1, 1):
            g.beam("metal", (s * W * 0.34, frame_y, zf - 0.5),
                   (s * W * 0.40, 0.45, zf + 0.22), 0.11, 0.15)
            g.beam("accent", (s * W * 0.20, frame_y + 0.55, zr + 0.1),
                   (s * W * 0.20, frame_y + 1.35, zr - 0.75), 0.12, 0.30)
            g.beam("accent", (s * W * 0.20, frame_y + 1.35, zr - 0.75),
                   (s * W * 0.16, 0.75, zr - 1.35), 0.11, 0.24, tint=0.92)
            g.tube("dark", (s * W * 0.20, frame_y + 0.75, zr - 0.05),
                   (s * W * 0.20, frame_y + 1.28, zr - 0.62), 0.055, seg=10)
            g.tube("chrome", (s * W * 0.20, frame_y + 1.28, zr - 0.62),
                   (s * W * 0.18, frame_y + 1.05, zr - 1.05), 0.038, seg=10)
        prof = [(zr - 1.62, 0.08), (zr - 1.62, 0.58), (zr - 1.08, 0.58),
                (zr - 1.18, 0.08)]
        g.prism("dark", prof, W * 0.52, bev=0.04, tint=0.9)
        for i in range(4):
            g.box("metal", (i - 1.5) * W * 0.13, 0.08, zr - 1.68, 0.08, 0.06, 0.14)
        for s in (-1, 1):  # stabilisers
            g.tube("metal", (s * W * 0.30, frame_y + 0.2, zr + 0.25),
                   (s * (W / 2 + 0.35), 0.08, zr + 0.1), 0.055, seg=10)
            g.cyl("dark", s * (W / 2 + 0.38), 0.05, zr + 0.08, 0.17, 0.06, axis="y", seg=12)
    if arch == "row-crop":  # tine bar on the rear linkage, behind the wheels
        zt = min(zr, axles[1]["zOffsetM"] - rear_r) - 0.18
        g.tube("metal", (-W * 0.50, frame_y - 0.10, zt), (W * 0.50, frame_y - 0.10, zt), 0.045, seg=10)
        for s in (-1, 1):
            g.beam("metal", (s * ri * 0.8, frame_y - 0.10, zr + 0.2), (s * ri * 0.8, frame_y - 0.10, zt), 0.06, 0.08)
        for i in range(5):
            xx = (i - 2) * W * 0.23
            g.tube("metal", (xx, frame_y - 0.10, zt), (xx, 0.32, zt - 0.14), 0.032, seg=8)
            g.box("dark", xx, 0.24, zt - 0.16, 0.05, 0.30, 0.18)
    if vintage:  # no fenders to carry lamps: one pair on a bar across the housing
        g.box("dark", 0, rear_top, axles[1]["zOffsetM"] - 0.36, 2 * ri + 0.5, 0.05, 0.05)
        for s in (-1, 1):
            tail_cluster(g, s * (ri + 0.12), rear_top + 0.05, axles[1]["zOffsetM"] - 0.42)

# ------------------------------------------------------------------ GLB writer
def write_glb(path, nodes, mats):
    """nodes: [(name, Geo, translation)] ; mats: dict name->Mat.

    Size discipline (target <=400 KB/model): KHR_mesh_quantization
    int16 positions (uniform node scale + centre translation, so wheel
    spin/steer is undistorted), int8 normals, int16-normalized UVs with
    KHR_texture_transform, selective ubyte vertex colours, identical
    wheel meshes shared between axles, one bufferView per primitive,
    embedded generated textures."""
    mat_names = []
    for _, g, _ in nodes:
        for m in g.by_mat:
            if m not in mat_names:
                mat_names.append(m)
    bin_chunks, buffer_views, accessors, meshes, gltf_nodes = [], [], [], [], []
    offset = 0
    def add_view(raw, target=None):
        nonlocal offset
        pad = (-len(raw)) % 4
        bin_chunks.append(raw + b"\0" * pad)
        view = {"buffer": 0, "byteOffset": offset, "byteLength": len(raw)}
        if target:
            view["target"] = target
        buffer_views.append(view)
        offset += len(raw) + pad
        return len(buffer_views) - 1
    def add_accessor(view, byte_off, comp_type, acc_type, count,
                     minmax=None, normalized=False):
        acc = {"bufferView": view, "byteOffset": byte_off,
               "componentType": comp_type, "count": count, "type": acc_type}
        if normalized:
            acc["normalized"] = True
        if minmax:
            acc["min"], acc["max"] = minmax
        accessors.append(acc)
        return len(accessors) - 1

    mesh_cache = {}
    for name, g, trans in nodes:
        # quantize positions to int16 around the node centre (uniform scale)
        all_pos = [g.by_mat[m][0] for m in g.by_mat]
        lo = [min(min(p[i::3]) for p in all_pos) for i in range(3)]
        hi = [max(max(p[i::3]) for p in all_pos) for i in range(3)]
        centre = [(lo[i] + hi[i]) / 2 for i in range(3)]
        qscale = max(hi[i] - lo[i] for i in range(3)) / 65534.0 or 1e-6
        cache_key = None
        prims = []
        prim_blobs = []
        for m in mat_names:
            if m not in g.by_mat:
                continue
            pos, nor, uv, col, idx = g.by_mat[m]
            seen, wpos, wnor, wuv, wcol, widx = {}, [], [], [], [], []
            for vi in idx:
                key = (round(pos[vi * 3], 4), round(pos[vi * 3 + 1], 4),
                       round(pos[vi * 3 + 2], 4),
                       round(nor[vi * 3], 3), round(nor[vi * 3 + 1], 3),
                       round(nor[vi * 3 + 2], 3),
                       round(uv[vi * 2], 3), round(uv[vi * 2 + 1], 3),
                       round(col[vi * 3], 2), round(col[vi * 3 + 1], 2),
                       round(col[vi * 3 + 2], 2))
                j = seen.get(key)
                if j is None:
                    j = len(wpos) // 3; seen[key] = j
                    wpos.extend(pos[vi * 3:vi * 3 + 3])
                    wnor.extend(nor[vi * 3:vi * 3 + 3])
                    wuv.extend(uv[vi * 2:vi * 2 + 2])
                    wcol.extend(col[vi * 3:vi * 3 + 3])
                widx.append(j)
            nv = len(wpos) // 3
            qpos = [max(-32767, min(32767, int(round(
                (wpos[i] - centre[i % 3]) / qscale)))) for i in range(len(wpos))]
            qmins = [min(qpos[i::3]) for i in range(3)]
            qmaxs = [max(qpos[i::3]) for i in range(3)]
            blobs = [("POSITION", struct.pack("<%dh" % len(qpos), *qpos),
                      5122, "VEC3", nv, (qmins, qmaxs), False)]
            nraw = struct.pack("<%db" % len(wnor),
                               *[max(-127, min(127, int(round(v * 127))))
                                 for v in wnor])
            blobs.append(("NORMAL", nraw, 5120, "VEC3", nv, None, True))
            if m in TEXTURED:
                krange = UV_RANGE[m]
                uraw = struct.pack("<%dh" % len(wuv),
                                   *[max(-32767, min(32767, int(round(
                                       v / krange * 32767)))) for v in wuv])
                blobs.append(("TEXCOORD_0", uraw, 5122, "VEC2", nv, None, True))
            if m in COLOR_MATS and name == "body":
                craw = bytes(max(0, min(255, int(round(v * 255))))
                             for v in wcol)
                blobs.append(("COLOR_0", craw, 5121, "VEC3", nv, None, True))
            if max(widx) < 65535:
                iraw = struct.pack("<%dH" % len(widx), *widx); itype = 5123
            else:
                iraw = struct.pack("<%dI" % len(widx), *widx); itype = 5125
            prim_blobs.append((m, blobs, iraw, itype, len(widx)))
        # dedupe identical meshes (same-side wheels across axles)
        digest = hashlib.sha256()
        for m, blobs, iraw, itype, nidx in prim_blobs:
            digest.update(m.encode())
            for _, raw, *_ in blobs:
                digest.update(raw)
            digest.update(iraw)
        cache_key = digest.hexdigest()
        if cache_key in mesh_cache:
            mesh_index, qscale_c, centre_c = mesh_cache[cache_key]
            # identical geometry => identical centre/scale by construction
            node = {"name": name, "mesh": mesh_index,
                    "translation": [trans[i] + centre_c[i] for i in range(3)],
                    "scale": [qscale_c] * 3}
            gltf_nodes.append(node)
            continue
        for m, blobs, iraw, itype, nidx in prim_blobs:
            raw_all = b""
            offsets = []
            for _, raw, *_ in blobs:
                offsets.append(len(raw_all))
                raw_all += raw + b"\0" * ((-len(raw)) % 4)
            idx_off = len(raw_all)
            raw_all += iraw
            view = add_view(raw_all)
            attrs = {}
            for (attr, raw, ctype, atype, count, minmax, norm), boff in \
                    zip(blobs, offsets):
                attrs[attr] = add_accessor(view, boff, ctype, atype, count,
                                           minmax, norm)
            ia = add_accessor(view, idx_off, itype, "SCALAR", nidx)
            prims.append({"attributes": attrs, "indices": ia,
                          "material": mat_names.index(m)})
        meshes.append({"name": name, "primitives": prims})
        mesh_cache[cache_key] = (len(meshes) - 1, qscale, centre)
        gltf_nodes.append({
            "name": name, "mesh": len(meshes) - 1,
            "translation": [trans[i] + centre[i] for i in range(3)],
            "scale": [qscale] * 3})
    # images / textures (only those used by present materials)
    used_tex = []
    for m in mat_names:
        mt = mats[m]
        for t in (mt.albedo, "mr" if mt.mr else None,
                  "normal" if mt.normal else None):
            if t and t not in used_tex:
                used_tex.append(t)
    images, textures = [], []
    tex_index = {}
    for t in used_tex:
        view = add_view(TEXTURES[t])
        images.append({"bufferView": view, "mimeType": "image/png", "name": t})
        textures.append({"source": len(images) - 1, "sampler": 0, "name": t})
        tex_index[t] = len(textures) - 1
    def tex_info(t, mat_name):
        return {"index": tex_index[t],
                "extensions": {"KHR_texture_transform":
                               {"scale": [UV_RANGE[mat_name]] * 2}}}
    gltf_mats = []
    for m in mat_names:
        mt = mats[m]
        pbr = {"baseColorFactor": [*mt.color, mt.alpha],
               "metallicFactor": mt.metallic, "roughnessFactor": mt.roughness}
        if mt.albedo:
            pbr["baseColorTexture"] = tex_info(mt.albedo, m)
        if mt.mr:
            pbr["metallicRoughnessTexture"] = tex_info("mr", m)
        gm = {"name": m, "pbrMetallicRoughness": pbr, "doubleSided": True}
        if mt.normal:
            info = tex_info("normal", m)
            info["scale"] = 0.32
            gm["normalTexture"] = info
        if mt.emissive:
            gm["emissiveFactor"] = list(mt.emissive)
        if mt.alpha < 1:
            gm["alphaMode"] = "BLEND"
        gltf_mats.append(gm)
    root = len(gltf_nodes)
    gltf_nodes.append({"name": "root", "children": list(range(root))})
    doc = {"asset": {"version": "2.0",
                     "generator": "DEADLY ROADS fleet generator v2 (original parametric models)"},
           "extensionsUsed": ["KHR_mesh_quantization", "KHR_texture_transform"],
           "scene": 0, "scenes": [{"nodes": [root]}],
           "nodes": gltf_nodes, "meshes": meshes, "materials": gltf_mats,
           "accessors": accessors, "bufferViews": buffer_views,
           "buffers": [{"byteLength": offset}]}
    if textures:
        doc["images"] = images
        doc["textures"] = textures
        doc["samplers"] = [{"magFilter": 9729, "minFilter": 9987,
                            "wrapS": 10497, "wrapT": 10497}]
    js = json.dumps(doc, separators=(",", ":")).encode()
    js += b" " * ((-len(js)) % 4)
    bin_data = b"".join(bin_chunks)
    total = 12 + 8 + len(js) + 8 + len(bin_data)
    with open(path, "wb") as f:
        f.write(struct.pack("<III", 0x46546C67, 2, total))
        f.write(struct.pack("<II", len(js), 0x4E4F534A)); f.write(js)
        f.write(struct.pack("<II", len(bin_data), 0x004E4942)); f.write(bin_data)
    return total

def vehicle_nodes(cat, arch, L, W, H, axles, rng):
    body = Geo("body")
    BUILDERS[cat](body, arch, L, W, H, axles, rng)
    nodes = [("body", body, (0, 0, 0))]
    for ai, ax in enumerate(axles):
        for side, s in (("L", -1), ("R", 1)):
            wg = wheel_geo(ax["wheelRadiusM"], ax["wheelWidthM"],
                           ax["dualTires"], mirror=(side == "L"))
            nodes.append((f"wheel_a{ai}_{side}", wg,
                          (s * ax["trackWidthM"] / 2, ax["wheelRadiusM"],
                           ax["zOffsetM"])))
    return nodes

# ------------------------------------------------------------------ catalog data
BRANDS = {
    "truck": ["Himalaya Heavy Motors", "Garuda Motors", "Trishul Trucks", "Kailash Commercial", "Deodar Motors"],
    "bus": ["Kailash Coachworks", "Himalaya Heavy Motors", "Nanda Coaches", "Pahari Bus Works", "Trishul Coaches"],
    "tractor": ["Deodar Tractors", "Trishul Agro", "Kailash Agro Motors", "Garuda Farmworks", "Nanda Tractors"],
}
NAME_WORDS = ["Sherpa", "Yeti", "Kailash", "Trishul", "Garuda", "Nanda", "Deodar", "Pahari", "Himgiri",
              "Kedar", "Badrinath", "Chopta", "Auli", "Munsiyari", "Kaza", "Spiti", "Lahaul", "Zanskar",
              "Kumaon", "Garhwal", "Dhaulagiri", "Annapurna", "Makalu", "Cho Oyu", "Manaslu", "Langtang",
              "Mustang", "Dolpo", "Humla", "Jumla", "Rara", "Tilicho", "Phoksundo", "Gosaikunda",
              "Helambu", "Rolwaling", "Khumbu", "Makalu", "Kanchen", "Sagarmatha", "Dhauladhar",
              "Pir Panjal", "Zaskar", "Karakoram", "Hindukush", "Pamirs", "Tian Shan", "Altai", "Sayan", "Ural"]
COLORS = ["#b45309", "#991b1b", "#1d4ed8", "#065f46", "#854d0e", "#7c2d12", "#155e75", "#3f6212",
          "#9d174d", "#374151", "#c2410c", "#0f766e", "#a16207", "#6d28d9", "#be123c", "#166534",
          "#1e40af", "#92400e", "#581c87", "#134e4a"]
ACCENTS = ["#111827", "#f3f4f6", "#f59e0b", "#7f1d1d", "#0f172a", "#e5e7eb", "#78350f", "#052e16"]

def axle(z, track, r, w, steer, driven, dual=False):
    return {"zOffsetM": round(z, 3), "trackWidthM": round(track, 3),
            "wheelRadiusM": round(r, 3), "wheelWidthM": round(w, 3),
            "steerable": steer, "driven": driven, "dualTires": dual}

def make_specs(cat, arch, variant, rng):
    if cat == "truck":
        base = {"pickup": (5.4, 2.0, 1.95, 150), "army-6x6": (7.6, 2.5, 3.2, 260),
                "crane": (9.2, 2.55, 3.6, 340), "cement-mixer": (8.8, 2.55, 3.7, 360),
                "tanker": (9.4, 2.55, 3.5, 380), "logging": (9.0, 2.55, 3.6, 420)}
        L, W, H, hp = base.get(arch, (rng.uniform(7.8, 9.6), 2.5,
                                      rng.uniform(3.1, 3.8), rng.randint(240, 430)))
        L *= rng.uniform(0.94, 1.07); W *= rng.uniform(0.97, 1.02); H *= rng.uniform(0.95, 1.05)
        hp = int(hp * rng.uniform(0.9, 1.15))
        six = arch in ("army-6x6", "crane", "cement-mixer", "logging") or \
            (arch not in ("pickup",) and rng.random() < 0.45)
        r = 0.52 if arch == "pickup" else rng.uniform(0.5, 0.58)
        if six:
            axles = [axle(L * 0.32, W - 0.55, r, 0.36, True, arch == "army-6x6"),
                     axle(-L * 0.16, W - 0.55, r, 0.36, False, True, True),
                     axle(-L * 0.34, W - 0.55, r, 0.36, False, True, True)]
        else:
            axles = [axle(L * 0.33, W - 0.55, r, 0.34, True, False),
                     axle(-L * 0.3, W - 0.55, r, 0.36, False, True, arch != "pickup")]
        payload = 900 if arch == "pickup" else rng.randint(6000, 18000)
        return L, W, H, hp, axles, payload, 0, rng.randint(68, 105), f"{payload/1000:.1f} t payload"
    if cat == "bus":
        base = {"double-decker": (11.0, 2.55, 4.35, 320, 78), "minibus": (6.4, 2.1, 2.75, 150, 18),
                "articulated": (13.5, 2.55, 3.2, 360, 95), "school-bus": (10.2, 2.5, 3.1, 240, 52),
                "open-top-tour": (10.6, 2.55, 3.9, 300, 64), "sleeper-coach": (12.0, 2.55, 3.7, 400, 36)}
        L, W, H, hp, pax = base.get(arch, (rng.uniform(9.8, 12.2), 2.55,
                                           rng.uniform(3.1, 3.7), rng.randint(260, 420),
                                           rng.randint(38, 56)))
        L *= rng.uniform(0.95, 1.06); H *= rng.uniform(0.96, 1.04); hp = int(hp * rng.uniform(0.9, 1.12))
        r = rng.uniform(0.46, 0.54)
        three = arch in ("articulated", "sleeper-coach") or rng.random() < 0.3
        if three:
            axles = [axle(L * 0.36, W - 0.55, r, 0.34, True, False),
                     axle(-L * 0.2, W - 0.55, r, 0.36, False, True, True),
                     axle(-L * 0.38, W - 0.55, r, 0.34, False, False)]
        else:
            axles = [axle(L * 0.36, W - 0.55, r, 0.34, True, False),
                     axle(-L * 0.3, W - 0.55, r, 0.36, False, True, True)]
        return L, W, H, hp, axles, 1200, pax, rng.randint(72, 100), f"{pax} passengers"
    base = {"compact": (3.1, 1.5, 2.2, 38), "cabbed-heavy": (5.2, 2.5, 3.1, 210),
            "vintage": (3.6, 1.8, 2.3, 52), "orchard-narrow": (3.8, 1.45, 2.4, 68),
            "vineyard": (3.6, 1.35, 2.25, 58), "equal-wheel-4wd": (4.6, 2.3, 2.9, 160),
            "construction": (5.4, 2.4, 3.0, 120)}
    L, W, H, hp = base.get(arch, (rng.uniform(3.9, 4.9), rng.uniform(1.9, 2.35),
                                  rng.uniform(2.5, 2.95), rng.randint(70, 150)))
    L *= rng.uniform(0.95, 1.06); W *= rng.uniform(0.96, 1.04); H *= rng.uniform(0.96, 1.04)
    hp = int(hp * rng.uniform(0.9, 1.15))
    rear_r = rng.uniform(0.62, 0.82) if hp > 100 else rng.uniform(0.52, 0.68)
    front_r = rear_r if arch == "equal-wheel-4wd" else rear_r * rng.uniform(0.55, 0.72)
    axles = [axle(L * 0.34, W - 0.5, front_r, 0.3, True,
                  arch in ("equal-wheel-4wd", "cabbed-heavy", "front-loader")),
             axle(-L * 0.3, W - 0.55, rear_r, 0.42, False, True)]
    payload = rng.randint(1200, 4500)
    return L, W, H, hp, axles, payload, 1, rng.randint(28, 48), f"{payload} kg lift / tow class"

PLURAL = {"truck": "trucks", "bus": "buses", "tractor": "tractors"}
BUILDERS = {"truck": truck_body, "bus": bus_body, "tractor": tractor_body}
ARCH = {"truck": TRUCK_ARCH, "bus": BUS_ARCH, "tractor": TRACTOR_ARCH}
ARCH_LABEL = {a: a.replace("-", " ").title() for v in ARCH.values() for a in v}

def catalog_entries():
    """Deterministic catalog + per-vehicle build parameters (shared with
    the Blender rebuild script)."""
    entries = []
    used_names = set()
    for cat in ("truck", "bus", "tractor"):
        idx = 0
        for arch_i, arch in enumerate(ARCH[cat]):
            for variant in range(5):
                idx += 1
                seed = hashlib.sha256(f"{cat}-{arch}-{variant}".encode()).hexdigest()
                rng = random.Random(seed)
                L, W, H, hp, axles, payload, pax, top, cap = make_specs(cat, arch, variant, rng)
                primary = COLORS[(idx * 7 + arch_i * 3) % len(COLORS)]
                accent = ACCENTS[(idx * 5 + variant) % len(ACCENTS)]
                if accent == primary:
                    accent = "#111827"
                brand = BRANDS[cat][(idx + variant) % len(BRANDS[cat])]
                word = NAME_WORDS[(idx * 3 + arch_i) % len(NAME_WORDS)]
                model_no = 200 + idx * 17 + variant * 3
                name = f"{word} {model_no} {ARCH_LABEL[arch]}"
                assert name not in used_names, name
                used_names.add(name)
                # builder rng is separate so catalog numbers stay v1-identical
                build_rng = random.Random(seed + "-build")
                torque = int(hp * rng.uniform(4.2, 5.6))
                weight = int((3200 if cat == "truck" else 9500 if cat == "bus" else 2600)
                             * (L / 8 if cat != "tractor" else L / 4.2)
                             * rng.uniform(0.9, 1.15))
                entry = {
                    "id": f"fleet-{cat}-{idx:02d}-{arch}", "category": cat,
                    "archetype": arch, "name": name, "brand": brand,
                    "modelPath": f"models/{PLURAL[cat]}/{cat}-{idx:02d}-{arch}.glb",
                    "lengthM": round(L, 2), "widthM": round(W, 2), "heightM": round(H, 2),
                    "wheelbaseM": round(axles[0]["zOffsetM"] - axles[-1]["zOffsetM"], 2),
                    "powerHp": hp, "torqueNm": torque, "topSpeedKmh": top,
                    "curbWeightKg": weight, "maxPayloadKg": payload,
                    "passengerCapacity": pax, "capacityLabel": cap,
                    "primaryColor": primary, "accentColor": accent,
                    "description": f"{brand} {name}: original {ARCH_LABEL[arch].lower()} built for Himalayan "
                                   f"single-lane passes. {hp} hp, {cap.lower()}, variant {variant+1} of the {arch} line.",
                    "priceCredits": int((hp * 900 + payload * 6 + pax * 4500) * rng.uniform(0.9, 1.2)),
                    "axles": axles,
                }
                entries.append((entry, (cat, arch, L, W, H, axles, build_rng)))
    return entries

def generate(only=None):
    catalog = []
    total_bytes = 0
    stats = {}
    for entry, (cat, arch, L, W, H, axles, build_rng) in catalog_entries():
        catalog.append(entry)
        if only and only not in entry["id"]:
            continue
        os.makedirs(os.path.join(OUT, PLURAL[cat]), exist_ok=True)
        mats = palette(entry["primaryColor"], entry["accentColor"])
        nodes = vehicle_nodes(cat, arch, L, W, H, axles, build_rng)
        tris = sum(len(g.by_mat[m][4]) // 3 for _, g, _ in nodes for m in g.by_mat)
        size = write_glb(os.path.join(ROOT, "public", entry["modelPath"]), nodes, mats)
        total_bytes += size
        s = stats.setdefault(cat, [0, 0, 0])
        s[0] += 1; s[1] += size; s[2] += tris
        if only:
            print(f"{entry['id']}: {size/1024:.0f} KB, {tris} tris")
    if only:
        return
    with open(os.path.join(OUT, "catalog.json"), "w") as f:
        json.dump({"schemaVersion": 1, "count": len(catalog), "vehicles": catalog}, f, indent=1)
    ts = ["// GENERATED by tools/fleet/generate_fleet.py — do not edit by hand.",
          "export type FleetCategory = 'truck' | 'bus' | 'tractor';",
          "export interface FleetAxle { zOffsetM: number; trackWidthM: number; wheelRadiusM: number;",
          "  wheelWidthM: number; steerable: boolean; driven: boolean; dualTires: boolean }",
          "export interface FleetVehicle { id: string; category: FleetCategory; archetype: string;",
          "  name: string; brand: string; modelPath: string; lengthM: number; widthM: number;",
          "  heightM: number; wheelbaseM: number; powerHp: number; torqueNm: number;",
          "  topSpeedKmh: number; curbWeightKg: number; maxPayloadKg: number;",
          "  passengerCapacity: number; capacityLabel: string; primaryColor: string;",
          "  accentColor: string; description: string; priceCredits: number; axles: FleetAxle[] }",
          "export const FLEET_CATALOG: FleetVehicle[] = " +
          json.dumps(catalog, indent=1) + ";"]
    os.makedirs(os.path.join(ROOT, "src", "fleet"), exist_ok=True)
    with open(os.path.join(ROOT, "src", "fleet", "catalog.ts"), "w") as f:
        f.write("\n".join(ts) + "\n")
    print(f"Generated {len(catalog)} GLBs, total {total_bytes/1e6:.2f} MB")
    for cat, (n, size, tris) in stats.items():
        print(f"  {cat}: {n} models, avg {size/n/1024:.0f} KB, avg {tris//n} tris")

if __name__ == "__main__":
    generate(only=sys.argv[1] if len(sys.argv) > 1 else None)
