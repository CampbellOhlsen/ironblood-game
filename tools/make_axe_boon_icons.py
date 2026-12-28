#!/usr/bin/env python3
"""Build Sigrun's axe variants of the weapon-shaped boon icons.

The fifteen default boon icons are unchanged crops from Shikashi's Fantasy
Icons Pack v2 (CC BY 4.0, Matt Firth / shikashipx and game-icons.net). Sigrun
wields the double-bit axe, so her weapon boons (AXE WHETSTONE, BERSERKER FURY
and BLOODTHIRST) use matching 32x32 axe icons under assets/icons/boons/axe/.
The edits reuse the source icons' palettes and, for Fury, the original yellow
lightning pixels; no AI generator is used. See CREDITS.md.

Run from the project root:  python3 tools/make_axe_boon_icons.py
"""
from __future__ import annotations

import math
import os
from PIL import Image, ImageDraw

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC_DIR = os.path.join(ROOT, "assets", "icons", "boons")
OUT_DIR = os.path.join(SRC_DIR, "axe")
SS = 8  # supersample factor for crisp 1px icon edges

# Shared outline / construction geometry (same diagonal as the source weapon icons).
D45 = (math.sqrt(.5), -math.sqrt(.5))
P45 = (math.sqrt(.5), math.sqrt(.5))
EYE = (22.0, 9.6)

HEAD_HALF = [
    (-1.8, 0.8), (2.2, 0.8), (3.1, 2.6), (4.3, 5.3), (4.4, 7.9),
    (3.0, 9.5), (1.1, 8.7), (-0.9, 9.5), (-3.1, 8.1), (-4.0, 5.8), (-3.1, 3.2),
]


def px(t, s):
    return ((EYE[0] + D45[0] * t + P45[0] * s) * SS,
            (EYE[1] + D45[1] * t + P45[1] * s) * SS)


class IconCanvas:
    def __init__(self):
        self.cv = Image.new("RGBA", (32 * SS, 32 * SS), (0, 0, 0, 0))
        self.dr = ImageDraw.Draw(self.cv)

    def poly(self, pts, fill=None, outline=None, width=1.0):
        q = [px(t, s) for t, s in pts]
        if fill:
            self.dr.polygon(q, fill=fill)
        if outline:
            self.dr.line(q + [q[0]], fill=outline, width=max(1, int(round(width * SS))), joint="curve")

    def line(self, a, b, fill, width):
        self.dr.line([px(*a), px(*b)], fill=fill, width=max(1, int(round(width * SS))))

    def finish(self):
        return self.cv.resize((32, 32), Image.NEAREST)


def draw_axe(pal, drips=None):
    """pal: outline, hi, light, mid, shadow, inner, haft_dark, haft_hi, haft_mid, wrap."""
    A, hi, light, mid, shadow, inner, hdark, hhi, hmid, wrap = pal
    c = IconCanvas()
    # Haft, pommel and grip wraps.
    c.line((-24.0, 0), (3.4, 0), A, 3.8)
    c.line((-24.0, 0), (3.4, 0), hdark, 2.1)
    c.line((-23.0, 0.55), (2.0, 0.55), hhi, 0.65)
    hb = px(-24.0, 0)
    c.dr.ellipse([hb[0] - 1.45 * SS, hb[1] - 1.45 * SS, hb[0] + 1.45 * SS, hb[1] + 1.45 * SS],
                 fill=hmid, outline=A, width=SS)
    for tt in (-11, -7.5, -4):
        c.line((tt, -1.25), (tt, 1.25), A, 1.05)
        c.line((tt, -1.25), (tt, 1.25), wrap, 0.45)
    # Double-bit head, both blades mirrored across the haft.
    for sgn in (1, -1):
        pts = [(t, s * sgn) for t, s in HEAD_HALF]
        c.poly(pts, fill=light)
        c.poly([(t, s * sgn) for t, s in [(-1.8, .8), (2.2, .8), (3.0, 2.5), (3.7, 4.6), (-2.7, 4.6), (-3.1, 3.2)]], fill=mid)
        c.poly([(t, s * sgn) for t, s in [(-2.5, 5.0), (0.2, 4.5), (3.7, 4.8), (4.0, 6.0), (2.8, 7.8), (0.1, 8.0), (-2.7, 7.3)]], fill=light)
        c.poly([(t, s * sgn) for t, s in [(-3.1, 3.2), (-4.0, 5.8), (-3.1, 8.1), (-2.6, 7.4), (-2.7, 4.6)]], fill=mid)
        c.poly([(t, s * sgn) for t, s in [(-1.8, .8), (-2.7, 4.6), (-2.6, 7.4), (-2.0, 6.8), (-1.6, 3.4)]], fill=shadow)
        q = [px(t, s * sgn) for t, s in [(3.0, 9.5), (1.1, 8.7), (-0.9, 9.5), (-3.1, 8.1)]]
        c.dr.line(q, fill=hi, width=int(1.05 * SS), joint="curve")
        q = [px(t, s * sgn) for t, s in [(2.7, 8.2), (1.1, 7.8), (-0.9, 8.3), (-2.6, 7.4)]]
        c.dr.line(q, fill=inner, width=int(.65 * SS), joint="curve")
        c.poly(pts, outline=A, width=1.0)
    # Central eye block and socket.
    c.poly([(-2.3, -1.8), (2.3, -1.8), (2.3, 1.8), (-2.3, 1.8)], fill=mid, outline=A, width=1.1)
    c.line((-0.7, -0.9), (-0.7, 0.9), A, 0.8)
    c.line((0.5, -0.7), (0.5, 0.7), shadow, 0.5)
    # Blood drips run off the lower blade edge (absolute icon pixel coordinates).
    if drips:
        def sxy(pt):
            return (pt[0] * SS, pt[1] * SS)
        for (a, b, w, drop, dout) in drips:
            c.dr.line([sxy(a), sxy(b)], fill=dout, width=int(round((w + 1.6) * SS)))
        for (a, b, w, drop, dout) in drips:
            c.dr.line([sxy(a), sxy(b)], fill=drop, width=int(round(w * SS)))
            end = sxy(b)
            r = w * 0.8 * SS
            c.dr.ellipse([end[0] - r, end[1] - r * .4, end[0] + r, end[1] + r * 1.6], fill=drop, outline=dout, width=max(1, int(.6 * SS)))
    return c.finish()


def overlay_lightning(icon, src, outline):
    """Copy the original yellow lightning pixels (and add a dark outline around them)."""
    sp = src.load()
    out = icon.convert("RGBA")
    op = out.load()
    yellow = []
    for y in range(32):
        for x in range(32):
            r, g, b, a = sp[x, y]
            if a > 128 and r > 200 and g > 140 and b < 90:
                yellow.append((x, y, (r, g, b, 255)))
    ys = set((x, y) for x, y, _ in yellow)
    # Dark outline around the lightning where the destination is transparent.
    for x, y in ys:
        for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            nx, ny = x + dx, y + dy
            if 0 <= nx < 32 and 0 <= ny < 32 and (nx, ny) not in ys and op[nx, ny][3] == 0:
                op[nx, ny] = outline
    for x, y, col in yellow:
        op[x, y] = col
    return out


def make_whetstone():
    pal = [
        (23, 17, 26, 255), (255, 255, 255, 255), (219, 213, 215, 255), (181, 171, 174, 255),
        (121, 108, 112, 255), (158, 146, 150, 255),
        (108, 32, 30, 255), (190, 95, 76, 255), (153, 73, 65, 255), (211, 108, 85, 255),
    ]
    return draw_axe(pal)


def make_fury():
    pal = [
        (23, 17, 26, 255), (255, 255, 255, 255), (213, 219, 222, 255), (161, 171, 187, 255),
        (116, 112, 125, 255), (178, 188, 194, 255),
        (36, 59, 97, 255), (43, 91, 151, 255), (56, 152, 255, 255), (42, 51, 83, 255),
    ]
    base = draw_axe(pal)
    src = Image.open(os.path.join(SRC_DIR, "fury.png")).convert("RGBA")
    return overlay_lightning(base, src, (23, 17, 26, 255))


def make_thirst():
    outl = (23, 17, 26, 255)
    blood_d = (122, 33, 58, 255)
    blood_m = (159, 45, 61, 255)
    blood_b = (225, 65, 65, 255)
    pal = [
        outl, (236, 242, 246, 255), (178, 188, 194, 255), (80, 67, 84, 255),
        (55, 37, 56, 255), (122, 110, 128, 255),
        (55, 37, 56, 255), (80, 67, 84, 255), (122, 33, 58, 255), blood_m,
    ]
    # Drips fall from the lower blade edge; each tuple is (start, end, width, drop colour, outline).
    drips = [
        ((19.0, 14.0), (19.0, 21.0), 1.1, blood_b, outl),
        ((24.0, 15.0), (24.0, 26.0), 1.4, blood_m, outl),
        ((28.0, 15.0), (28.0, 21.0), 1.0, blood_b, outl),
    ]
    return draw_axe(pal, drips=drips)


def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    sheets = {
        "whetstone": make_whetstone(),
        "fury": make_fury(),
        "thirst": make_thirst(),
    }
    for name, img in sheets.items():
        path = os.path.join(OUT_DIR, name + ".png")
        img.save(path, optimize=True)
        print("wrote", os.path.relpath(path, ROOT), img.size)


if __name__ == "__main__":
    main()
