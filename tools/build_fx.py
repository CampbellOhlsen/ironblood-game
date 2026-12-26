#!/usr/bin/env python3
"""Rebuild the boss attack effect strips in assets/fx/ from the original
free pixel-art packs (all CC0, see CREDITS.md for authors and source pages).

The source packs are not shipped in this repo. Download and unzip them into
one folder (the "src" argument), so it looks like this:

    <src>/Fireball_-_Effect/Effects_Fire_0_01.png ...   (Cethiel, Fireball Effect)
    <src>/Water_Effect/01/Water__01.png ...             (Cethiel, Water Magic Effect)
    <src>/Earth_Impact_-_Magic_Effect/1/Earth-Impact_01.png ...  (Cethiel, Earth Impact)
    <src>/Free_Pixel_Effects_Pack/16_sunburn_spritesheet.png ...  (CodeManu, Free Pixel Effects Pack)
    <src>/pixelart_spells_1/Pixelart Spells/PNG Files/Wind Bolt.png  (DevWizard, Pixel Art Spells)

Usage:
    python3 tools/build_fx.py /path/to/unpacked/packs

Every animation is packed into one horizontal strip with one cell per frame
at the pack's native pixel size. The game (js/fxart.js) reads the strip.
No pixels are drawn or generated here: frames are only cropped, put in order
and packed side by side.
"""
import os
import sys
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
OUT_DIR = os.path.join(HERE, "..", "assets", "fx")


def frames_from_grid(path, cols, rows, step=1):
    """Cut an equal-cell grid sheet (row by row) into frames."""
    sheet = Image.open(path).convert("RGBA")
    fw = sheet.width // cols
    fh = sheet.height // rows
    out = []
    for i in range(0, cols * rows, step):
        x = (i % cols) * fw
        y = (i // cols) * fh
        out.append(sheet.crop((x, y, x + fw, y + fh)))
    return out


def frames_from_strip(path, count):
    """Cut a horizontal strip into `count` equal cells."""
    sheet = Image.open(path).convert("RGBA")
    fw = sheet.width // count
    fh = sheet.height
    return [sheet.crop((i * fw, 0, (i + 1) * fw, fh)) for i in range(count)]


def pack(frames, out_path):
    fw = max(f.width for f in frames)
    fh = max(f.height for f in frames)
    sheet = Image.new("RGBA", (fw * len(frames), fh), (0, 0, 0, 0))
    for i, fr in enumerate(frames):
        sheet.paste(fr, (i * fw, (fh - fr.height) // 2))
    sheet.save(out_path, optimize=True)
    return len(frames), fw, fh


def main():
    if len(sys.argv) < 2:
        raise SystemExit(__doc__)
    src = sys.argv[1]
    os.makedirs(OUT_DIR, exist_ok=True)

    def earth(n):
        d = os.path.join(src, "Earth_Impact_-_Magic_Effect", str(n))
        return sorted(os.path.join(d, f) for f in os.listdir(d) if f.endswith(".png"))

    def water(n):
        d = os.path.join(src, "Water_Effect", "%02d" % n)
        return sorted(os.path.join(d, f) for f in os.listdir(d) if f.endswith(".png"))

    builds = []

    # Cethiel - Fireball Effect: 28 frames of a flying fire comet (188x108).
    ff = os.path.join(src, "Fireball_-_Effect")
    fireball = sorted(os.path.join(ff, f) for f in os.listdir(ff) if f.endswith(".png"))
    builds.append(("fireball", [Image.open(p).convert("RGBA") for p in fireball[::2]]))

    # Cethiel - Water Magic Effect: 02 = water orb projectile, 01 = water comet.
    builds.append(("water", [Image.open(p).convert("RGBA") for p in water(2)]))
    builds.append(("spear", [Image.open(p).convert("RGBA") for p in water(1)]))
    # Cethiel - Earth Impact: 05 = rock chunks, 01 = shard burst.
    builds.append(("rocks", [Image.open(p).convert("RGBA") for p in earth(5)]))
    builds.append(("earth_spike", [Image.open(p).convert("RGBA") for p in earth(1)]))
    # Cethiel - Water Magic Effect: 03 = rising water swirl (geyser).
    builds.append(("geyser", [Image.open(p).convert("RGBA") for p in water(3)]))

    # CodeManu - Free Pixel Effects Pack: 100x100 cells on an 8x8 grid (64 frames).
    fpe = os.path.join(src, "Free_Pixel_Effects_Pack")
    builds.append(("explosion", frames_from_grid(os.path.join(fpe, "16_sunburn_spritesheet.png"), 8, 8, step=2)))
    builds.append(("tornado", frames_from_grid(os.path.join(fpe, "13_vortex_spritesheet.png"), 8, 8)))
    builds.append(("portal", frames_from_grid(os.path.join(fpe, "8_protectioncircle_spritesheet.png"), 8, 8)))

    # DevWizard - Pixel Art Spells: Wind Bolt strip, 6 frames of 16x16.
    wb = os.path.join(src, "pixelart_spells_1", "Pixelart Spells", "PNG Files", "Wind Bolt.png")
    builds.append(("wind", frames_from_strip(wb, 6)))

    for name, frames in builds:
        out = os.path.abspath(os.path.join(OUT_DIR, name + ".png"))
        n, fw, fh = pack(frames, out)
        print("%-12s %2d frames  %dx%d  %7d bytes" % (name, n, fw, fh, os.path.getsize(out)))


if __name__ == "__main__":
    main()
