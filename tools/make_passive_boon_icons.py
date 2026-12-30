#!/usr/bin/env python3
"""Build the eight passive boon icons (32x32) from the real CC0 fx strips.

Each icon takes one frame of the boon's own in-game fx sprite, crops it and
pixel-scales it to 32x32 with nearest-neighbour sampling. The gold, crimson
and ember variants use a palette grade of the same frame, never a per-frame
filter at run time. No new drawn art is added.

Sources: DevWizard - Pixel Art Spells (CC0), Cethiel - Water Magic Effect and
Earth Impact Magic Effect (CC0), CodeManu - Free Pixel Effects Pack (CC0).
See CREDITS.md and assets/fx/licenses/SOURCES.md.

Run from the project root:  python3 tools/make_passive_boon_icons.py
"""
from __future__ import annotations

import os
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FX_DIR = os.path.join(ROOT, "assets", "fx")
OUT_DIR = os.path.join(ROOT, "assets", "icons", "boons")

# name: (fx strip, frame index, frame width, frame height, grade)
JOBS = {
    "skaldsEdge": ("spell_icelance", 1, 16, 16, None),
    "whirlingSteel": ("geyser", 2, 150, 150, "steel"),
    "gungnirsShade": ("spell_lightbolt", 2, 16, 16, None),
    "spearGrove": ("earth_spike", 3, 150, 150, "gold"),
    "dancingAxe": ("spell_fireball", 4, 16, 16, None),
    "emberAxeRing": ("tornado", 0, 100, 100, None),
    "fenrirsFang": ("spell_arcanebolt", 3, 16, 16, "crimson"),
    "stompShockwave": ("rocks", 3, 150, 150, "crimson"),
}

# Luminance ramps (dark, mid, light) for the derived grades.
GRADES = {
    "gold": ((44, 28, 10), (166, 118, 42), (250, 214, 132)),
    "crimson": ((34, 12, 12), (158, 46, 42), (236, 104, 86)),
    "steel": ((18, 32, 54), (78, 128, 194), (176, 208, 240)),
}


def grade_pixel(rgb, ramp, boost=1.0):
    r, g, b = rgb
    lum = min(1.0, (0.299 * r + 0.587 * g + 0.114 * b) / 255.0 * boost + 0.04)
    dark, mid, light = ramp
    if lum <= 0.5:
        k = lum / 0.5
        a, bcol = dark, mid
    else:
        k = (lum - 0.5) / 0.5
        a, bcol = mid, light
    return tuple(int(round(a[i] + (bcol[i] - a[i]) * k)) for i in range(3)) + (255,)


def apply_grade(img, name):
    if not name:
        return img
    ramp = GRADES[name]
    boost = {"gold": 3.4, "crimson": 3.0, "steel": 1.7}[name]
    out = Image.new("RGBA", img.size, (0, 0, 0, 0))
    src = img.load()
    dst = out.load()
    w, h = img.size
    for y in range(h):
        for x in range(w):
            r, g, b, a = src[x, y]
            if a < 24:
                dst[x, y] = (0, 0, 0, 0)
            else:
                gr, gg, gb, _ = grade_pixel((r, g, b), ramp, boost)
                dst[x, y] = (gr, gg, gb, min(255, int(a * 2.4)))
    return out


def square_crop(cell):
    """Crop a frame to its visible art, padded to a square with a small margin."""
    bbox = cell.getbbox()
    if not bbox:
        return cell
    x0, y0, x1, y1 = bbox
    w, h = x1 - x0, y1 - y0
    side = max(w, h) + max(2, int(max(w, h) * 0.12))
    side = min(side, max(cell.size))
    cx, cy = (x0 + x1) / 2.0, (y0 + y1) / 2.0
    left = int(round(cx - side / 2.0))
    top = int(round(cy - side / 2.0))
    left = max(0, min(cell.size[0] - side, left))
    top = max(0, min(cell.size[1] - side, top))
    return cell.crop((left, top, left + side, top + side))


def build_icon(name, spec):
    fx_name, frame, fw, fh, grade = spec
    sheet = Image.open(os.path.join(FX_DIR, fx_name + ".png")).convert("RGBA")
    cell = sheet.crop((frame * fw, 0, (frame + 1) * fw, fh))
    if fw > 16:
        cell = square_crop(cell)
    cell = apply_grade(cell, grade)
    icon = cell.resize((32, 32), Image.NEAREST)
    out = os.path.join(OUT_DIR, name + ".png")
    icon.save(out, optimize=True)
    return out, icon.size


def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    for name, spec in JOBS.items():
        out, size = build_icon(name, spec)
        print("wrote", os.path.relpath(out, ROOT), size)


if __name__ == "__main__":
    main()
