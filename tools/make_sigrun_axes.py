#!/usr/bin/env python3
"""Build Sigrun's axe sheets from the CC0 Hero Knight 2 frames.

The original sword sheet is kept as assets/sprites/sigrun_sword_base.png so
this tool can rebuild the axe edits without overwriting its own source. The
owner picked the double-bit axe: this tool writes that sheet to the live
assets/sprites/sigrun.png, refreshes its class portrait, and also keeps the
three candidate previews in assets/sprites/candidates/ for reference. Every
sheet uses the same 90x65 cell grid and 50-frame vertical strip layout.

Source art: LuizMelo, Hero Knight 2 (CC0 1.0), see CREDITS.md.
Run from the project root:  python3 tools/make_sigrun_axes.py
"""
from __future__ import annotations

import math
import os
from PIL import Image, ImageDraw

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, "assets", "sprites", "sigrun_sword_base.png")
OUT_DIR = os.path.join(ROOT, "assets", "sprites", "candidates")
LIVE = os.path.join(ROOT, "assets", "sprites", "sigrun.png")
PORTRAIT = os.path.join(ROOT, "assets", "classes", "sigrun.png")
PORTRAIT_CROP = (22, 23, 56, 64)  # idle frame 0, full body with the double-bit axe

CW, CH = 90, 65
FRAMES = 50
SS = 4  # supersample for crisp nearest-neighbour pixel shapes

# Colours kept clear of the slash-cleanup range (min > 140 and max-min < 80)
# so the game's cleanedAttackFrame never erases an axe pixel.
OUTLINE = (26, 32, 46, 255)
STEEL_D = (58, 84, 116, 255)
STEEL = (90, 130, 170, 255)
STEEL_H = (150, 206, 248, 255)
WOOD_D = (96, 52, 12, 255)
WOOD = (150, 92, 26, 255)
WOOD_H = (181, 118, 42, 255)
GLOVE = (145, 88, 22, 255)
GLOVE_D = (37, 42, 50, 255)

SWORD_PALETTE = {
    (252, 252, 252, 255), (195, 203, 219, 255),
    (37, 42, 50, 255), (20, 22, 31, 255),
}
SLASH_FRAMES = {23, 29, 35}
HIT_FLASH_FRAME = 38
ATTACK_FRAMES = set(range(19, 37))


def is_slash_pixel(r: int, g: int, b: int) -> bool:
    return min(r, g, b) > 140 and max(r, g, b) - min(r, g, b) < 80


def white_points(frame: Image.Image):
    px = frame.load()
    pts = []
    for y in range(CH):
        for x in range(CW):
            r, g, b, a = px[x, y]
            if a > 0 and r >= 245 and g >= 245 and b >= 245:
                pts.append((x, y))
    return pts


def blade_segment(pts):
    """Principal axis of the blade's white core -> (hand, tip, unit dir)."""
    mx = sum(p[0] for p in pts) / len(pts)
    my = sum(p[1] for p in pts) / len(pts)
    sxx = sum((p[0] - mx) ** 2 for p in pts)
    syy = sum((p[1] - my) ** 2 for p in pts)
    sxy = sum((p[0] - mx) * (p[1] - my) for p in pts)
    ang = 0.5 * math.atan2(2 * sxy, sxx - syy)
    dx, dy = math.cos(ang), math.sin(ang)
    proj = sorted(((p[0] - mx) * dx + (p[1] - my) * dy, p[0], p[1]) for p in pts)
    a = (proj[0][1], proj[0][2])
    b = (proj[-1][1], proj[-1][2])
    # The hand is the endpoint nearest the body centre.
    bc = (42.0, 38.0)
    da = math.hypot(a[0] - bc[0], a[1] - bc[1])
    db = math.hypot(b[0] - bc[0], b[1] - bc[1])
    hand, tip = (a, b) if da <= db else (b, a)
    ux, uy = tip[0] - hand[0], tip[1] - hand[1]
    d = math.hypot(ux, uy) or 1.0
    return hand, tip, (ux / d, uy / d)


def clear_sword(frame: Image.Image, seg) -> Image.Image:
    """Erase the sword blade and its steel/outline pixels near the blade line."""
    hand, tip, (ux, uy) = seg
    ax, ay = hand[0] - ux * 2.5, hand[1] - uy * 2.5
    bx, by = tip[0] + ux * 3.0, tip[1] + uy * 3.0
    vx, vy = bx - ax, by - ay
    vlen2 = vx * vx + vy * vy or 1.0
    out = frame.copy()
    px = out.load()
    for y in range(CH):
        for x in range(CW):
            r, g, b, a = px[x, y]
            if a == 0:
                continue
            # Distance from (x, y) to the blade segment.
            t = max(0.0, min(1.0, ((x - ax) * vx + (y - ay) * vy) / vlen2))
            dx, dy = x - (ax + vx * t), y - (ay + vy * t)
            if dx * dx + dy * dy > 3.6 ** 2:
                continue
            if (r, g, b, a) in SWORD_PALETTE or (r >= 240 and g >= 240 and b >= 240):
                px[x, y] = (0, 0, 0, 0)
    return out


def clean_slash(frame: Image.Image) -> Image.Image:
    out = frame.copy()
    px = out.load()
    for y in range(CH):
        for x in range(CW):
            r, g, b, a = px[x, y]
            if a > 100 and is_slash_pixel(r, g, b):
                px[x, y] = (0, 0, 0, 0)
    return out


def fit_length(hand, u, n, desired, shape):
    """Largest haft length <= desired whose haft and blade points stay in the cell."""
    for L in range(int(round(desired)), 7, -1):
        ok = True
        for t, s in [(0, 0), (L + 1.0, 0)] + [(L + dt, s) for dt, s in shape]:
            x = hand[0] + u[0] * t + n[0] * s
            y = hand[1] + u[1] * t + n[1] * s
            if not (1.0 <= x <= CW - 1.0 and 1.0 <= y <= CH - 1.0):
                ok = False
                break
        if ok:
            return float(L)
    return 8.0

def head_normal(u):
    """Perpendicular pointing toward the forward (right) side of the sprite."""
    nx, ny = -u[1], u[0]
    if nx < 0:
        nx, ny = -nx, -ny
    return nx, ny


AXE_SPECS = {
    "bearded": {
        "desired": 20.0,
        "shape": [(-4.0, 0.8), (2.4, 1.0), (3.6, 3.8), (3.6, 7.0), (1.8, 9.8),
                  (-1.6, 10.8), (-5.0, 10.2), (-8.0, 8.4), (-6.2, 5.8), (-4.6, 2.6)],
        "facet": [(-4.0, 1.5), (-4.2, 4.2), (-1.8, 6.2), (0.0, 3.8), (-0.8, 1.6)],
        "edges": [[(2.4, 8.6), (0.4, 10.2), (-2.2, 10.5), (-5.2, 9.8), (-8.0, 8.4)]],
    },
    "dane": {
        "desired": 27.0,
        "shape": [(-5.0, 0.6), (-3.4, -1.8), (-1.2, -0.8), (-0.2, 0.8), (3.0, 1.2),
                  (4.2, 2.6), (3.2, 4.6), (0.4, 5.8), (-3.2, 5.6), (-6.0, 4.2), (-6.6, 2.0),
                  (-5.2, 0.8)],
        "facet": [(-4.4, 1.2), (-4.8, 3.4), (-2.0, 4.2), (-0.8, 2.4)],
        "edges": [[(3.2, 3.8), (1.4, 5.2), (-1.6, 5.5), (-4.4, 4.8), (-6.4, 3.2)]],
    },
    "double": {
        "desired": 22.0,
        "half": [(-4.4, 0.6), (-2.0, 1.0), (0.6, 2.0), (2.8, 2.6), (3.4, 4.2),
                 (2.6, 6.0), (0.4, 7.0), (-2.2, 6.4), (-4.8, 4.6), (-4.6, 2.2)],
        "facet": [(-3.8, 1.4), (-3.2, 4.6), (-1.2, 5.4), (-1.0, 2.4)],
        "edges": [[(2.6, 4.4), (2.4, 5.8), (0.6, 6.8)], [(1.2, 5.6), (-1.8, 6.0), (-4.0, 4.6)]],
    },
}


def draw_axe(frame: Image.Image, hand, u, kind: str) -> Image.Image:
    n = head_normal(u)
    spec = AXE_SPECS[kind]
    if kind == "double":
        half = spec["half"]
        shape = half + [(t, -s) for t, s in reversed(half)]
        facet = [(-3.8, 1.4), (-3.2, 4.6), (-1.2, 5.4), (-1.0, 2.4)]
        facets = [facet, [(t, -s) for t, s in facet]]
        edges = [[(2.6, 4.4), (2.4, 5.8), (0.6, 6.8)], [(2.6, -4.4), (2.4, -5.8), (0.6, -6.8)],
                 [(1.2, 5.6), (-1.8, 6.0), (-4.0, 4.6)], [(1.2, -5.6), (-1.8, -6.0), (-4.0, -4.6)]]
    else:
        shape = spec["shape"]
        facets = [spec["facet"]]
        edges = spec["edges"]
    L = fit_length(hand, u, n, spec["desired"], shape)

    def P(t, s):
        x = hand[0] + u[0] * t + n[0] * s
        y = hand[1] + u[1] * t + n[1] * s
        return (x, y)

    # Haft at native pixel resolution so it stays a crisp, continuous shaft.
    haft = Image.new("RGBA", (CW, CH), (0, 0, 0, 0))
    hd = ImageDraw.Draw(haft)
    hp = [P(-0.4, 0), P(L + 1.0, 0)]
    hd.line(hp, fill=OUTLINE, width=3)
    hd.line(hp, fill=WOOD, width=1)
    # Small metal langets at the eye of the axe.
    for dt in (-3.2, -1.2):
        a = P(L + dt, -1.4)
        b = P(L + dt, 1.4)
        hd.line([a, b], fill=OUTLINE, width=2)
        hd.line([a, b], fill=STEEL, width=1)

    # Axe head at 4x supersample, downsampled nearest for crisp pixel edges.
    ov = Image.new("RGBA", (CW * SS, CH * SS), (0, 0, 0, 0))
    d = ImageDraw.Draw(ov)

    def HP(t, s):
        x, y = P(t, s)
        return (x * SS, y * SS)

    poly = [HP(L + t, s) for t, s in shape]
    d.polygon(poly, fill=STEEL)
    for facet in facets:
        d.polygon([HP(L + t, s) for t, s in facet], fill=STEEL_D)
    for edge in edges:
        d.line([HP(L + t, s) for t, s in edge], fill=STEEL_H, width=max(1, int(1.15 * SS)))
    d.line(poly + [poly[0]], fill=OUTLINE, width=max(1, int(1.2 * SS)), joint="curve")
    head = ov.resize((CW, CH), Image.NEAREST)

    axe = Image.alpha_composite(haft, head)
    ad = ImageDraw.Draw(axe)
    # Glove over the haft at the grip so the hand reads as holding the axe.
    gx, gy = hand
    gr = 1.9
    ad.ellipse([gx - gr, gy - gr, gx + gr, gy + gr], fill=GLOVE, outline=GLOVE_D, width=1)
    out = frame.copy()
    out.alpha_composite(axe)
    return out


def white_silhouette(frame: Image.Image) -> Image.Image:
    """Turn a candidate frame into the full white hit-flash silhouette."""
    out = frame.copy()
    px = out.load()
    for y in range(CH):
        for x in range(CW):
            _, _, _, a = px[x, y]
            if a:
                px[x, y] = (255, 255, 255, a)
    return out


def build_sheet(kind: str, src: Image.Image) -> Image.Image:
    out = Image.new("RGBA", (CW, CH * FRAMES), (0, 0, 0, 0))
    for i in range(FRAMES):
        f = src.crop((0, i * CH, CW, (i + 1) * CH))
        if i == HIT_FLASH_FRAME:
            # The hit-flash frame is the white silhouette of the next frame's
            # pose (frame 39). Build that pose with the axe first, then wash it
            # white so no sword outline survives in the flash.
            nxt = src.crop((0, (i + 1) * CH, CW, (i + 2) * CH))
            pts = white_points(nxt)
            if len(pts) >= 12:
                seg = blade_segment(pts)
                hand = (max(1.0, min(CW - 1.0, seg[0][0])), max(1.0, min(CH - 1.0, seg[0][1])))
                nxt = draw_axe(clear_sword(nxt, seg), hand, seg[2], kind)
            out.paste(white_silhouette(nxt), (0, i * CH))
            continue
        if i in SLASH_FRAMES:
            f = clean_slash(f)
            hand, u = (20.0, 42.0), (-0.94, 0.34)
        else:
            pts = white_points(f)
            if len(pts) < 12:
                out.paste(f, (0, i * CH))
                continue
            seg = blade_segment(pts)
            hand, u = seg[0], seg[2]
            # Keep the grip just inside the cell on edge frames.
            hand = (max(1.0, min(CW - 1.0, hand[0])), max(1.0, min(CH - 1.0, hand[1])))
            f = clear_sword(f, seg)
        f = draw_axe(f, hand, u, kind)
        out.paste(f, (0, i * CH))
    return out


def main():
    src = Image.open(SRC).convert("RGBA")
    assert src.size == (CW, CH * FRAMES), src.size
    os.makedirs(OUT_DIR, exist_ok=True)
    for kind, name in (
        ("bearded", "sigrun_axe_bearded.png"),
        ("dane", "sigrun_axe_dane.png"),
        ("double", "sigrun_axe_double.png"),
    ):
        sheet = build_sheet(kind, src)
        path = os.path.join(OUT_DIR, name)
        sheet.save(path, optimize=True)
        print("wrote", os.path.relpath(path, ROOT), sheet.size)
    selected = Image.open(os.path.join(OUT_DIR, "sigrun_axe_double.png")).convert("RGBA")
    selected.save(LIVE, optimize=True)
    print("wrote", os.path.relpath(LIVE, ROOT), selected.size)
    os.makedirs(os.path.dirname(PORTRAIT), exist_ok=True)
    selected.crop(PORTRAIT_CROP).save(PORTRAIT, optimize=True)
    print("wrote", os.path.relpath(PORTRAIT, ROOT), selected.crop(PORTRAIT_CROP).size)


if __name__ == "__main__":
    main()
