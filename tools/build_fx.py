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
    <src>/pixelart_spells_1/Pixelart Spells/PNG Files/Magic Orb.png ... (DevWizard, stage-foe shots)
    <src>/magic_pack_9/Magic Pack 9 files/sprites/Lightning/... (ansimuz, Gothicvania Magic Pack 9)
    <src>/magic_pack_9/Magic Pack 9 files/sprites/DarkBolt/...  (ansimuz, Gothicvania Magic Pack 9)
    <src>/skeleton_0/skeleton/bone/bone0000..0003.png  (r0ar, Skeleton Sprite)
    <src>/skeleton_0/skeleton/throw/right/throw_right0000..0008.png  (r0ar, Skeleton Sprite)

Usage:
    python3 tools/build_fx.py /path/to/unpacked/packs

Missing source packs are skipped, so an existing strip is never replaced
with an empty or partial file. Every animation is packed into one horizontal
strip with one cell per frame at the pack's native pixel size. The game
(js/fxart.js) reads the strip. No pixels are drawn or generated here: frames
are only cropped, put in order and packed side by side.
"""
import os
import re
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


def frames_numbered(dirpath, prefix, count):
    """Load equi-sized numbered PNGs (prefix1.png ... prefixN.png) in order."""
    out = []
    for i in range(1, count + 1):
        path = os.path.join(dirpath, "%s%d.png" % (prefix, i))
        out.append(Image.open(path).convert("RGBA"))
    return out


def frames_zero_padded(dirpath, prefix, count):
    """Load equi-sized numbered PNGs (prefix0000.png ...) in order."""
    out = []
    for i in range(count):
        path = os.path.join(dirpath, "%s%04d.png" % (prefix, i))
        out.append(Image.open(path).convert("RGBA"))
    return out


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
    if os.path.isdir(ff):
        fireball = sorted(os.path.join(ff, f) for f in os.listdir(ff) if f.endswith(".png"))
        builds.append(("fireball", lambda: [Image.open(p).convert("RGBA") for p in fireball[::2]]))

    # Cethiel - Water Magic Effect: 02 = water orb projectile, 01 = water comet.
    if os.path.isdir(os.path.join(src, "Water_Effect")):
        builds.append(("water", lambda: [Image.open(p).convert("RGBA") for p in water(2)]))
        builds.append(("spear", lambda: [Image.open(p).convert("RGBA") for p in water(1)]))
    # Cethiel - Earth Impact: 05 = rock chunks, 01 = shard burst.
    if os.path.isdir(os.path.join(src, "Earth_Impact_-_Magic_Effect")):
        builds.append(("rocks", lambda: [Image.open(p).convert("RGBA") for p in earth(5)]))
        builds.append(("earth_spike", lambda: [Image.open(p).convert("RGBA") for p in earth(1)]))
    # Cethiel - Water Magic Effect: 03 = rising water swirl (geyser).
    if os.path.isdir(os.path.join(src, "Water_Effect")):
        builds.append(("geyser", lambda: [Image.open(p).convert("RGBA") for p in water(3)]))

    # CodeManu - Free Pixel Effects Pack: 100x100 cells on an 8x8 grid (64 frames).
    fpe = os.path.join(src, "Free_Pixel_Effects_Pack")
    if os.path.isdir(fpe):
        builds.append(("explosion", lambda: frames_from_grid(os.path.join(fpe, "16_sunburn_spritesheet.png"), 8, 8, step=2)))
        builds.append(("tornado", lambda: frames_from_grid(os.path.join(fpe, "13_vortex_spritesheet.png"), 8, 8)))
        builds.append(("portal", lambda: frames_from_grid(os.path.join(fpe, "8_protectioncircle_spritesheet.png"), 8, 8)))

    # DevWizard - Pixel Art Spells (CC0, 16x16 cells): wind blades plus the
    # stage-foe projectiles and the downward rockfall preview.
    spells = os.path.join(src, "pixelart_spells_1", "Pixelart Spells", "PNG Files")
    spell_strips = [
        ("wind", "Wind Bolt.png", 6),
        ("spell_orb", "Magic Orb.png", 6),
        ("spell_fireball", "Fireball.png", 6),
        ("spell_icelance", "Ice Lance.png", 4),
        ("spell_firebomb", "Firebomb.png", 6),
        ("spell_darkorb", "Darkness Orb.png", 6),
        ("spell_waterorb", "Water Orb.png", 6),
        ("spell_arcanebolt", "Arcane Bolt.png", 6),
        ("spell_rocksling", "Rock Sling.png", 1),
        ("spell_lightbolt", "Light Bolt.png", 6),
        ("spell_plantmissile", "Plant Missle.png", 6),  # pack file spells it "Missle"
    ]
    for out_name, file_name, count in spell_strips:
        sp = os.path.join(spells, file_name)
        if os.path.exists(sp):
            builds.append((out_name, lambda p=sp, n=count: frames_from_strip(p, n)))

    # r0ar - Skeleton Sprite (CC0): four single-bone frames and the nine-frame
    # right-hand bone throw used in Skarn's grave spawn.
    skel = os.path.join(src, "skeleton_0", "skeleton")
    bone_dir = os.path.join(skel, "bone")
    if os.path.isdir(bone_dir):
        builds.append(("skarn_bone", lambda: frames_zero_padded(bone_dir, "bone", 4)))
    throw_dir = os.path.join(skel, "throw", "right")
    if os.path.isdir(throw_dir):
        builds.append(("skarn_skeleton", lambda: frames_zero_padded(throw_dir, "throw_right", 9)))

    # ansimuz - Gothicvania Magic Pack 9 (CC0): Lightning (11 frames, 64x128)
    # and Dark Bolt (12 frames, 64x88), packed from the numbered source frames.
    magic = os.path.join(src, "magic_pack_9", "Magic Pack 9 files", "sprites")
    if os.path.isdir(os.path.join(magic, "Lightning")):
        builds.append(("lightning", lambda: frames_numbered(os.path.join(magic, "Lightning"), "Lightning", 11)))
    if os.path.isdir(os.path.join(magic, "DarkBolt")):
        builds.append(("darkbolt", lambda: frames_numbered(os.path.join(magic, "DarkBolt"), "Dark-Bolt", 12)))

    for name, make_frames in builds:
        try:
            frames = make_frames()
        except FileNotFoundError as e:
            print("%-12s skipped (source frame not present: %s)" % (name, os.path.basename(str(e))))
            continue
        out = os.path.abspath(os.path.join(OUT_DIR, name + ".png"))
        n, fw, fh = pack(frames, out)
        print("%-12s %2d frames  %dx%d  %7d bytes" % (name, n, fw, fh, os.path.getsize(out)))


if __name__ == "__main__":
    main()
