#!/usr/bin/env python3
"""
Cuts Paddy's standing picture (k_spin_00.png) into puppet pieces for the
code-animated rig: a bendy body, a bendy tail, the head, and three pieces per
leg (upper, lower, paw). Nothing is redrawn - every piece is Paddy's own
pixels. Hidden joins are filled by stretching his own nearby fur (inpaint) so
no gaps show when the pieces move.

Writes assets/paddy/rig.png (all pieces packed) and assets/paddy/rig.json.
Run:  python3 scripts/make-rig.py
"""
import json, math, os
import numpy as np
import cv2
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
SRC = os.path.join(ROOT, 'assets/paddy/k_spin_00.png')
OUT_PNG = os.path.join(ROOT, 'assets/paddy/rig.png')
OUT_JSON = os.path.join(ROOT, 'assets/paddy/rig.json')
DEBUG = os.environ.get('RIG_DEBUG')

img = np.array(Image.open(SRC).convert('RGBA')).astype(np.float32) / 255.0
H, W = img.shape[:2]
A = img[..., 3]
RGB = img[..., :3]
YY, XX = np.mgrid[0:H, 0:W].astype(np.float32)

def poly_mask(pts):
    m = np.zeros((H, W), np.uint8)
    cv2.fillPoly(m, [np.array(pts, np.int32)], 1)
    return m.astype(np.float32)

def ellipse_mask(cx, cy, rx, ry):
    return (((XX - cx) / rx) ** 2 + ((YY - cy) / ry) ** 2 <= 1).astype(np.float32)

def soften(m, k=3):
    return cv2.GaussianBlur(m, (k, k), 0) if k > 1 else m

# ---------------------------------------------------------------- tail ----
luma = RGB @ np.array([0.3, 0.59, 0.11], np.float32)
tail_core = ((luma < 0.42) & (A > 0.05) & (XX < 80) & (YY > 58)).astype(np.uint8)
n, lab, stats, _ = cv2.connectedComponentsWithStats(tail_core)
big = 1 + int(np.argmax(stats[1:, cv2.CC_STAT_AREA]))
tail_core = (lab == big).astype(np.uint8)
tail_mask = cv2.dilate(tail_core, np.ones((3, 3), np.uint8)).astype(np.float32)
tail_mask = np.minimum(tail_mask, (XX < 80).astype(np.float32))

# ---------------------------------------------------------------- legs ----
# Joints in source pixels: top (hip/shoulder), knee, ankle, toe tip.
LEGS = {
    'nh': dict(top=(85, 84), knee=(77, 121), ankle=(83, 134), toe=(95, 143),
               poly=[(62, 100), (100, 100), (99, 110), (90, 117), (88, 124), (93, 131), (99, 136), (100, 146), (70, 146), (66, 128), (62, 112)]),
    'fh': dict(top=(108, 88), knee=(106, 118), ankle=(113, 130), toe=(122, 136),
               poly=[(97, 100), (124, 100), (119, 116), (126, 127), (128, 141), (104, 141), (99, 124), (96, 112)]),
    'nf': dict(top=(148, 82), knee=(145, 112), ankle=(152, 134), toe=(166, 143),
               poly=[(133, 98), (158, 98), (156, 113), (159, 126), (171, 134), (174, 146), (142, 146), (139, 128), (133, 112)]),
    'ff': dict(top=(168, 86), knee=(167, 112), ankle=(176, 128), toe=(186, 137),
               poly=[(158, 98), (186, 98), (183, 113), (182, 122), (191, 130), (192, 142), (168, 142), (165, 128), (158, 118)]),
}
# Belly line: below it, pixels belong to the legs (or nothing).
belly_pts = [(0, 112), (60, 110), (72, 109), (84, 109), (98, 105), (120, 106), (136, 106), (148, 106), (160, 103), (185, 99), (212, 97)]
belly_y = np.interp(np.arange(W), [p[0] for p in belly_pts], [p[1] for p in belly_pts]).astype(np.float32)
below = (YY > belly_y[None, :]).astype(np.float32)

leg_region = {}
taken = np.zeros((H, W), np.float32)
for name in ['nf', 'nh', 'ff', 'fh']:          # near legs win overlaps
    m = poly_mask(LEGS[name]['poly']) * below * (1 - taken)
    leg_region[name] = m * (1 - tail_mask)
    taken = np.maximum(taken, m)

# ---------------------------------------------------------------- head ----
HEAD_PIVOT = (176, 50)
head_poly = [(150, 0), (212, 0), (212, 60), (192, 62), (174, 57), (160, 50), (148, 38)]
head_hard = poly_mask(head_poly)
head_soft = np.clip(soften(head_hard, 7) * 2.0 - 1.0, 0, 1) * head_hard   # fades over ~3px at the cut
head_alpha = A * head_soft
# band just inside the neck cut: the body is filled there so the head's soft
# edge always has fur behind it (never background)
head_band = (head_hard - cv2.erode(head_hard, np.ones((11, 11), np.uint8))) * (YY > 30) * (A > 0.5)

# ---------------------------------------------------------------- body ----
# Legs are drawn BEHIND the body, so the body's lower edge (soft, furry) hangs
# over the tops of the legs - no cut edge ever shows when a leg swings.
soft_above = np.clip((belly_y[None, :] + 1.0 - YY) / 3.0, 0, 1)
body_keep = (1 - tail_mask) * soft_above * (1 - head_hard)
# Fill-ins hidden at rest: haunch + shoulder bulges, rump under the tail,
# neck under the head. Original pixels are used where they exist.
fill = np.zeros((H, W), np.float32)
fill = np.maximum(fill, ellipse_mask(72, 86, 10, 22) * (XX > 64))   # rump edge
fill = np.maximum(fill, head_hard * (A > 0.5) * ellipse_mask(170, 52, 22, 16))   # neck under the head (hidden at rest)
target = np.clip(np.maximum(body_keep * (A > 0.02), fill), 0, 1)
# Only Paddy's own body fur is used as the source for fill-ins.
known = ((body_keep * A > 0.9) & (fill < 0.5)) | ((fill > 0.5) & (A > 0.9) & (tail_mask < 0.5) & (head_hard < 0.5))
unknown = (target > 0.5) & ~known
rgb8 = (RGB * 255).astype(np.uint8)
paint = cv2.inpaint(rgb8, (~known).astype(np.uint8), 5, cv2.INPAINT_TELEA).astype(np.float32) / 255.0
body_rgb = np.where(unknown[..., None], paint, RGB)
body_a = np.where(fill > 0.5, np.maximum(A * body_keep, np.maximum(soften(fill, 3), fill * (A > 0.5))), A * body_keep)
body_a = np.where(below > 0.5, A * body_keep, body_a)
body_a = np.clip(body_a, 0, 1)

# ---------------------------------------------------------------- leg pieces
def seg_side(p, a, b):
    """signed distance of points past line through a perpendicular to a->b"""
    dx, dy = b[0] - a[0], b[1] - a[1]
    L = math.hypot(dx, dy)
    return ((XX - a[0]) * dx + (YY - a[1]) * dy) / L

pieces = {}   # name -> (rgb, alpha, pivot)

def main_blob(a, near):
    """Drop stray specks: keep the connected blob closest to the joint."""
    m = (a > 0.08).astype(np.uint8)
    n, lab, stats, cents = cv2.connectedComponentsWithStats(m)
    if n <= 2:
        return a
    best, bd = 1, 1e9
    for i in range(1, n):
        if stats[i, cv2.CC_STAT_AREA] < 12:
            continue
        d = math.hypot(cents[i][0] - near[0], cents[i][1] - near[1]) - math.sqrt(stats[i, cv2.CC_STAT_AREA])
        if d < bd:
            best, bd = i, d
    keep = cv2.dilate((lab == best).astype(np.uint8), np.ones((3, 3), np.uint8))
    return a * keep
OV = 3.0
for name, L in LEGS.items():
    top, knee, ankle, toe = L['top'], L['knee'], L['ankle'], L['toe']
    region = leg_region[name]
    far = name[0] == 'f'
    # cap above the belly so the top never shows a flat cut
    # Cap: the thigh/shoulder above the belly, rotating with the leg. Its top
    # edge fades out so it melts into the body fur when the leg swings.
    by = float(belly_y[int(top[0])])
    ccx, ccy = top[0], (top[1] + by) / 2 + 3
    rx, ry = 15.0, (by - top[1]) / 2 + 8
    dn = np.sqrt(((XX - ccx) / rx) ** 2 + ((YY - ccy) / ry) ** 2)
    cap = (dn <= 1).astype(np.float32) * (YY < belly_y[None, :] + 3) * (1 - head_hard) * (A > 0.3)
    leg_rgb = RGB.copy()
    if True:
        # far legs sit behind the body: fill their cap from their own fur
        cap_unknown = ((cap > 0.5) & (region < 0.5)).astype(np.uint8)
        # only this leg's own pixels are used to fill its hidden top
        p2 = cv2.inpaint(rgb8, ((region < 0.5) | (A < 0.85)).astype(np.uint8), 5, cv2.INPAINT_TELEA).astype(np.float32) / 255.0
        leg_rgb = np.where(cap_unknown[..., None] > 0, p2, RGB)
    full = np.clip(np.maximum(region * A, cap), 0, 1)
    # split by lines across the knee and ankle (perpendicular to the leg)
    dk = (seg_side(None, knee, ankle) + seg_side(None, top, knee)) * 0.5 - 0  # along-leg coordinate around knee
    k_axis = np.array([ankle[0] - top[0], ankle[1] - top[1]], np.float32); k_axis /= np.linalg.norm(k_axis)
    s_knee = (XX - knee[0]) * k_axis[0] + (YY - knee[1]) * k_axis[1]
    a_axis = np.array([toe[0] - knee[0], toe[1] - knee[1]], np.float32); a_axis /= np.linalg.norm(a_axis)
    s_ank = (XX - ankle[0]) * a_axis[0] + (YY - ankle[1]) * a_axis[1]
    r_knee = np.hypot(XX - knee[0], YY - knee[1])
    r_ank = np.hypot(XX - ankle[0], YY - ankle[1])
    upper_w = np.clip((s_knee < OV) * 1.0 + (r_knee < 8) * 1.0, 0, 1)
    lower_w = np.clip((OV - (-s_knee)) / (2 * OV), 0, 1) * ((s_ank < OV) * 1.0 + 0)
    lower_w = np.maximum(lower_w * 1.0, (r_ank < 6) * (s_knee > 0) * 1.0)
    paw_w = np.clip((s_ank + OV) / (2 * OV), 0, 1)
    pieces[name + '_up'] = (leg_rgb, main_blob(full * upper_w, top), top)
    if not far or name == 'ff':
        # "In front" version, used while the paw swipes across his chest: the
        # top is his own shoulder fur fading out, so it matches the body at rest.
        soft = np.clip((1 - dn) * min(rx, ry) / 6.0, 0, 1) * (YY < belly_y[None, :] + 3) * (1 - head_hard) * (1 - tail_mask)
        fullF = np.clip(np.maximum(region * A, soft * A), 0, 1)
        pieces[name + '_upF'] = (RGB, main_blob(fullF * upper_w, top), top)
    pieces[name + '_lo'] = (leg_rgb, main_blob(full * lower_w * (s_knee > -OV), knee), knee)
    pieces[name + '_paw'] = (leg_rgb, main_blob(full * paw_w * (s_knee > 0), ankle), ankle)

pieces['head'] = (RGB, head_alpha, HEAD_PIVOT)
# Collar: a soft patch of the fur just behind the back of the neck that moves
# with the head (drawn under it). At rest it matches the body exactly; when the
# head lifts or tilts it covers the little gap that would open at the nape.
_cd = np.sqrt(((XX - 150) / 14.0) ** 2 + ((YY - 45) / 12.0) ** 2)
# only solid fur (no see-through outline pixels, which carry odd colours)
_solid = cv2.GaussianBlur((A > 0.92).astype(np.float32), (3, 3), 0.8) * (A > 0.92)
collar_alpha = _solid * np.clip((1 - _cd) * 3.0, 0, 1)   # also backs the head's soft cut
pieces['collar'] = (RGB, collar_alpha, HEAD_PIVOT)

# ---------------------------------------------------------------- tail strip
TAIL_LINE = [(73, 63), (70, 72), (66, 86), (62, 100), (56, 111), (45, 119), (30, 123), (15, 126), (2, 127)]
def resample(pts, step):
    out = [pts[0]]; acc = 0.0
    seglens = [math.dist(pts[i], pts[i + 1]) for i in range(len(pts) - 1)]
    total = sum(seglens)
    n = int(total // step)
    d = np.linspace(0, total, n + 1)
    cum = np.concatenate([[0], np.cumsum(seglens)])
    xs = np.interp(d, cum, [p[0] for p in pts]); ys = np.interp(d, cum, [p[1] for p in pts])
    return np.stack([xs, ys], 1), total
# smooth the polyline first (Chaikin) so normals turn gently
pts = TAIL_LINE
for _ in range(3):
    q = [pts[0]]
    for i in range(len(pts) - 1):
        a, b = np.array(pts[i]), np.array(pts[i + 1])
        q += [tuple(a * 0.75 + b * 0.25), tuple(a * 0.25 + b * 0.75)]
    q.append(pts[-1]); pts = q
line, tail_len = resample(pts, 1.0)
TH = 40   # strip height (thickness window)
tang = np.gradient(line, axis=0); tang /= np.linalg.norm(tang, axis=1, keepdims=True)
norm = np.stack([-tang[:, 1], tang[:, 0]], 1)
vs = np.arange(TH) - (TH - 1) / 2.0
mapx = (line[None, :, 0] + norm[None, :, 0] * vs[:, None]).astype(np.float32)
mapy = (line[None, :, 1] + norm[None, :, 1] * vs[:, None]).astype(np.float32)
prem = np.dstack([RGB * (A * tail_mask)[..., None], A * tail_mask]).astype(np.float32)
strip = cv2.remap(prem, mapx, mapy, cv2.INTER_LINEAR, borderMode=cv2.BORDER_CONSTANT, borderValue=0)
sa = strip[..., 3:4]
strip_rgb = np.where(sa > 1e-4, strip[..., :3] / np.maximum(sa, 1e-4), 0)
# The first part of the strip sits under his rump (hidden). Fill it with the
# tail's own fur so the tail stays joined on whichever way it swings.
cov = sa[..., 0].sum(axis=0)
first = int(np.argmax(cov > 0.6 * cov.max()))
# Mirror the fur just past that point (not one repeated column), so the
# hidden root keeps natural fuzzy edges instead of a hard-edged bar.
for c in range(first):
    src = min(first + (first - c), strip_rgb.shape[1] - 1)
    strip_rgb[:, c] = strip_rgb[:, src]
    sa[:, c] = sa[:, src]
# Drop light body-fur crumbs that crept in at the rump edge (the tail is dark).
lum = strip_rgb[..., 0] * 0.299 + strip_rgb[..., 1] * 0.587 + strip_rgb[..., 2] * 0.114
lum = lum / (255.0 if strip_rgb.max() > 1.5 else 1.0)
sa[..., 0] *= np.clip((0.52 - lum) / 0.1, 0, 1)
tail_strip = np.dstack([strip_rgb, sa[..., 0]])

# ---------------------------------------------------------------- pack -----
def crop_piece(rgb, a, pivot, pad=2):
    ys, xs = np.where(a > 0.004)
    x0, x1 = max(xs.min() - pad, 0), min(xs.max() + pad + 1, W)
    y0, y1 = max(ys.min() - pad, 0), min(ys.max() + pad + 1, H)
    out = np.dstack([rgb[y0:y1, x0:x1], a[y0:y1, x0:x1]])
    return out, (int(x0), int(y0))

items = {}
for k, (rgb, a, pv) in pieces.items():
    arr, off = crop_piece(rgb, a, pv)
    items[k] = dict(arr=arr, src=off, pivot=pv)
# body as one rope texture over a fixed window
BODY_BOX = (36, 24, 212, 124)
bx0, by0, bx1, by1 = BODY_BOX
items['body'] = dict(arr=np.dstack([body_rgb, body_a])[by0:by1, bx0:bx1], src=(bx0, by0), pivot=None)
items['tail'] = dict(arr=tail_strip, src=None, pivot=None)

PAD = 2
order = sorted(items, key=lambda k: -items[k]['arr'].shape[0])
AW = 512; x = PAD; y = PAD; rowh = 0
for k in order:
    h, w = items[k]['arr'].shape[:2]
    if x + w + PAD > AW: x = PAD; y += rowh + PAD; rowh = 0
    items[k]['at'] = (x, y); x += w + PAD; rowh = max(rowh, h)
AH = y + rowh + PAD
atlas = np.zeros((AH, AW, 4), np.float32)
for k, it in items.items():
    x, y = it['at']; h, w = it['arr'].shape[:2]
    atlas[y:y + h, x:x + w] = it['arr']
atlas8 = (np.clip(atlas, 0, 1) * 255 + 0.5).astype(np.uint8)
# un-premultiplied colour bleeds into transparent pixels so edges never go dark
rgb_bleed = cv2.inpaint(atlas8[..., :3], (atlas8[..., 3] < 8).astype(np.uint8), 2, cv2.INPAINT_TELEA)
atlas8[..., :3] = np.where(atlas8[..., 3:4] < 8, rgb_bleed, atlas8[..., :3])
Image.fromarray(atlas8, 'RGBA').save(OUT_PNG, optimize=True)

meta = {'source': 'k_spin_00.png', 'size': [W, H], 'frames': {}, 'legs': {}, 'tail': {}, 'body': {}}
for k, it in items.items():
    x, y = it['at']; h, w = it['arr'].shape[:2]
    f = {'x': x, 'y': y, 'w': w, 'h': h}
    if it['src'] is not None: f['src'] = list(it['src'])
    if it['pivot'] is not None: f['pivot'] = list(it['pivot'])
    meta['frames'][k] = f
for k, L in LEGS.items():
    meta['legs'][k] = {j: list(L[j]) for j in ('top', 'knee', 'ankle', 'toe')}
meta['head'] = {'pivot': list(HEAD_PIVOT)}
meta['body'] = {'box': list(BODY_BOX), 'belly': belly_pts}
meta['tail'] = {'line': [[round(float(a), 2), round(float(b), 2)] for a, b in line[::max(1, len(line) // 12)]],
                'length': round(float(tail_len), 2), 'thickness': TH, 'count': len(line)}
with open(OUT_JSON, 'w') as fh:
    json.dump(meta, fh, indent=1)
print('atlas', AW, AH, 'pieces', len(items), 'tail len', round(tail_len, 1))
