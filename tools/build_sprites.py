#!/usr/bin/env python3
"""Normalize the downloaded IRONBLOOD character art into uniform sheets.

Reads source packs unpacked under SRC (default /tmp/lm), crops every
animation to one shared cell per character, anchors each character on its
ground contact point, and writes assets/sprites/<id>.png plus a JSON
manifest. Run from the project root:  python3 tools/build_sprites.py
"""
import json
import os
import re
import sys

from PIL import Image

SRC = os.environ.get("IRONBLOOD_SOURCES", "/tmp/lm")
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "assets", "sprites")
PAD = 2

LM = os.path.join(SRC, "packs")
OGA = os.path.join(SRC, "oga")
EXTRA = os.path.join(SRC, "extra")
NEW_PACKS = os.environ.get("IRONBLOOD_NEW_SOURCES", "/tmp/ibsrc/packs")
FROST = os.path.join(NEW_PACKS, "frost_guardian_free", "Frost_Guardian_FREE_v1.0", "PNG files")
CTHULHU = os.path.join(NEW_PACKS, "free_cthulu", "free_cthulu", "animations", "PNG")

GOTH = os.path.join(OGA, "gothicvania_patreon", " gothicvania patreon collection")
CHURCH = os.path.join(OGA, "church", "gothicvania church files", "SPRITES")
SIDE = os.path.join(OGA, "sideview_fantasy", "Sideview Fantasy Patreon Collection", "Sprites")


def strip(path, cw, ch, count=None):
    """Cut a horizontal strip into cw x ch frames."""
    im = Image.open(path).convert("RGBA")
    n = im.width // cw
    if count is not None:
        n = min(n, count)
    return [im.crop((i * cw, 0, (i + 1) * cw, ch)) for i in range(n)]


def grid(path, cw, ch, cols, count):
    """Cut a row-major grid sheet."""
    im = Image.open(path).convert("RGBA")
    frames = []
    for i in range(count):
        cx, cy = (i % cols) * cw, (i // cols) * ch
        frames.append(im.crop((cx, cy, cx + cw, cy + ch)))
    return frames


def numbered(dirpath, prefix, cw, ch, count=None):
    """Load prefix_1.png, prefix_2.png ... in numeric order."""
    files = [f for f in os.listdir(dirpath) if f.lower().endswith(".png") and f.startswith(prefix)]
    def num(f):
        m = re.search(r"(\d+)\.png$", f)
        return int(m.group(1)) if m else 0
    files.sort(key=num)
    if count:
        files = files[:count]
    return [Image.open(os.path.join(dirpath, f)).convert("RGBA").crop((0, 0, cw, ch)) for f in files]


def load_anims(spec):
    """spec['anims']: name -> (kind, args...). Returns name -> (frames, fps, loop)."""
    out = {}
    for name, (kind, args, fps, loop) in spec["anims"].items():
        if kind == "strip":
            frames = strip(*args)
        elif kind == "grid":
            frames = grid(*args)
        elif kind == "numbered":
            frames = numbered(*args)
        elif kind == "pick":
            # strip cut down to chosen frame indexes (drops an oversized baked slash frame)
            full = strip(*args[:3])
            frames = [full[i] for i in args[3]]
        else:
            raise ValueError(kind)
        if not frames:
            raise RuntimeError("no frames for %s.%s" % (spec["id"], name))
        out[name] = (frames, fps, loop)
    return out


def bbox_of(im):
    return im.getbbox()


def grade(im, g):
    """Recolour a packed sheet to keep the cast in one palette family."""
    if not g:
        return im
    r, gr, b, a = im.split()
    def lut(mul, add):
        return [max(0, min(255, int(round(v * mul + add)))) for v in range(256)]
    return Image.merge("RGBA", (r.point(lut(g[0], g[1])), gr.point(lut(g[2], g[3])), b.point(lut(g[4], g[5])), a))


SHAFT_COLOURS = {(52, 25, 22, 255), (29, 13, 11, 255)}


def bare_fist_frames(frames, strip_shaft=False):
    """Turn Bjorn's weapon attacks into bare-fist attacks (CC0 edit).

    Removes bright steel / white slash arcs, and any spear shaft pixels.
    The body, fists and clothing stay untouched.
    """
    out = []
    for frame in frames:
        im = frame.copy()
        px = im.load()
        for y in range(im.height):
            for x in range(im.width):
                r, g, b, a = px[x, y]
                if a <= 0:
                    continue
                steel = max(r, g, b) > 88 and max(r, g, b) - min(r, g, b) < 32
                if steel or (strip_shaft and (r, g, b, a) in SHAFT_COLOURS):
                    px[x, y] = (0, 0, 0, 0)
        out.append(im)
    return out


def pack(spec):
    anims = load_anims(spec)
    for name in spec.get("bareFistAnims", []):
        frames, fps, loop = anims[name]
        anims[name] = (bare_fist_frames(frames, strip_shaft=(name == "attack3")), fps, loop)
    anchor_anims = spec.get("anchorAnims", ["idle"])
    # anchor: horizontal centre of the idle stance, lowest ground line of the idle frames
    xs, bottoms = [], []
    for an in anchor_anims:
        for f in anims[an][0]:
            bb = bbox_of(f)
            if bb:
                xs.append((bb[0] + bb[2]) / 2)
                bottoms.append(bb[3])
    xs.sort(); bottoms.sort()
    anchor_x = xs[len(xs) // 2]
    anchor_y = bottoms[max(0, int(len(bottoms) * 0.92) - 1)]
    # per-animation anchor nudges (source pixels) for sheets whose cells are framed differently
    nudges = spec.get("nudges", {})
    ext = {"l": 0, "r": 0, "u": 0, "d": 0}
    idle_h = 0
    for name, (frames, _, _) in anims.items():
        dx, dy = nudges.get(name, (0, 0))
        ax, ay = anchor_x + dx, anchor_y + dy
        for f in frames:
            bb = bbox_of(f)
            if not bb:
                continue
            ext["l"] = max(ext["l"], ax - bb[0])
            ext["r"] = max(ext["r"], bb[2] - ax)
            ext["u"] = max(ext["u"], ay - bb[1])
            ext["d"] = max(ext["d"], bb[3] - ay)
    cw = int(ext["l"] + ext["r"] + 0.999) + 2 * PAD
    ch = int(ext["u"] + ext["d"] + 0.999) + 2 * PAD
    ax_out = PAD + ext["l"]
    ay_out = PAD + ext["u"]
    rows = []
    meta = {"anims": {}}
    start = 0
    for name, (frames, fps, loop) in anims.items():
        dx, dy = nudges.get(name, (0, 0))
        sx = anchor_x + dx - ax_out
        sy = anchor_y + dy - ay_out
        row = Image.new("RGBA", (cw, ch * len(frames)), (0, 0, 0, 0))
        for i, f in enumerate(frames):
            # crop the source window at the shared anchor offset so every frame stays registered
            src = f.crop((int(round(sx)), int(round(sy)), int(round(sx)) + cw, int(round(sy)) + ch))
            layer = Image.new("RGBA", (cw, ch), (0, 0, 0, 0))
            layer.paste(src, (0, 0))
            row.alpha_composite(layer, (0, i * ch))
        rows.append((start, row))
        meta["anims"][name] = {"start": start, "n": len(frames), "fps": fps, "loop": loop}
        start += len(frames)
        if name == "idle":
            for f in frames:
                bb = bbox_of(f)
                if bb:
                    idle_h = max(idle_h, (anchor_y + dy) - bb[1])
    sheet = Image.new("RGBA", (cw, ch * start), (0, 0, 0, 0))
    for st, r in rows:
        sheet.alpha_composite(r, (0, st * ch))
    sheet = grade(sheet, spec.get("grade"))
    os.makedirs(OUT, exist_ok=True)
    out_path = os.path.join(OUT, spec["id"] + ".png")
    sheet.save(out_path, optimize=True)
    scale = round(spec["targetH"] / idle_h, 3) if idle_h else 1
    meta.update({"sheet": "assets/sprites/%s.png" % spec["id"], "cw": cw, "ch": ch,
                 "ax": round(ax_out, 2), "ay": round(ay_out, 2), "s": scale,
                 "frames": start, "idleH": round(idle_h, 1), "targetH": spec["targetH"]})
    return meta


def P(base, *parts):
    return os.path.join(base, *parts)


def dt(base, name, cw, ch, fps, loop, count=None):
    return ("strip", (P(base, name), cw, ch, count), fps, loop)


def main():
    specs = [
        # ---------------- players (LuizMelo, CC0) ----------------
        {
            "id": "bjorn", "targetH": 132,
            # weapon attack frames are edited into bare-fist attacks (see bare_fist_frames)
            "bareFistAnims": ["attack1", "attack2", "attack3"],
            "anims": {
                "idle": dt(P(LM, "medieval-warrior-pack-2/x/Medieval Warrior Pack 2/Sprites"), "Idle.png", 150, 150, 8, True),
                "run": dt(P(LM, "medieval-warrior-pack-2/x/Medieval Warrior Pack 2/Sprites"), "Run.png", 150, 150, 12, True),
                "attack1": dt(P(LM, "medieval-warrior-pack-2/x/Medieval Warrior Pack 2/Sprites"), "Attack1.png", 150, 150, 12, False),
                "attack2": dt(P(LM, "medieval-warrior-pack-2/x/Medieval Warrior Pack 2/Sprites"), "Attack2.png", 150, 150, 12, False),
                "attack3": dt(P(LM, "medieval-warrior-pack-2/x/Medieval Warrior Pack 2/Sprites"), "Attack3.png", 150, 150, 12, False),
                "hit": dt(P(LM, "medieval-warrior-pack-2/x/Medieval Warrior Pack 2/Sprites"), "Take Hit.png", 150, 150, 14, False),
                "death": dt(P(LM, "medieval-warrior-pack-2/x/Medieval Warrior Pack 2/Sprites"), "Death.png", 150, 150, 12, False),
            },
        },
        {
            "id": "astrid", "targetH": 132,
            "anims": {
                "idle": dt(P(LM, "huntress/x/Huntress/Sprites"), "Idle.png", 150, 150, 8, True),
                "run": dt(P(LM, "huntress/x/Huntress/Sprites"), "Run.png", 150, 150, 12, True),
                "attack1": dt(P(LM, "huntress/x/Huntress/Sprites"), "Attack1.png", 150, 150, 12, False),
                "attack2": dt(P(LM, "huntress/x/Huntress/Sprites"), "Attack2.png", 150, 150, 12, False),
                "attack3": dt(P(LM, "huntress/x/Huntress/Sprites"), "Attack3.png", 150, 150, 12, False),
                "hit": dt(P(LM, "huntress/x/Huntress/Sprites"), "Take hit.png", 150, 150, 14, False),
                "death": dt(P(LM, "huntress/x/Huntress/Sprites"), "Death.png", 150, 150, 12, False),
            },
        },
        {
            "id": "halvar", "targetH": 132,
            "anims": {
                "idle": dt(P(LM, "medieval-warrior-pack-3/x/Medieval Warrior Pack 3/Sprites"), "Idle.png", 135, 135, 8, True),
                "run": dt(P(LM, "medieval-warrior-pack-3/x/Medieval Warrior Pack 3/Sprites"), "Run.png", 135, 135, 12, True),
                "attack1": dt(P(LM, "medieval-warrior-pack-3/x/Medieval Warrior Pack 3/Sprites"), "Attack1.png", 135, 135, 12, False),
                "attack2": dt(P(LM, "medieval-warrior-pack-3/x/Medieval Warrior Pack 3/Sprites"), "Attack2.png", 135, 135, 12, False),
                "attack3": dt(P(LM, "medieval-warrior-pack-3/x/Medieval Warrior Pack 3/Sprites"), "Attack3.png", 135, 135, 12, False),
                "hit": dt(P(LM, "medieval-warrior-pack-3/x/Medieval Warrior Pack 3/Sprites"), "Get Hit.png", 135, 135, 14, False),
                "death": dt(P(LM, "medieval-warrior-pack-3/x/Medieval Warrior Pack 3/Sprites"), "Death.png", 135, 135, 12, False),
            },
        },
        {
            "id": "sigrun", "targetH": 132,
            "anims": {
                "idle": dt(P(LM, "hero-knight-2/x/Hero Knight 2/Sprites"), "Idle.png", 140, 140, 8, True),
                "run": dt(P(LM, "hero-knight-2/x/Hero Knight 2/Sprites"), "Run.png", 140, 140, 12, True),
                "attack1": dt(P(LM, "hero-knight-2/x/Hero Knight 2/Sprites"), "Attack.png", 140, 140, 12, False),
                "attack2": dt(P(LM, "hero-knight-2/x/Hero Knight 2/Sprites"), "Attack.png", 140, 140, 12, False),
                "attack3": dt(P(LM, "hero-knight-2/x/Hero Knight 2/Sprites"), "Attack.png", 140, 140, 12, False),
                "hit": dt(P(LM, "hero-knight-2/x/Hero Knight 2/Sprites"), "Take Hit.png", 140, 140, 14, False),
                "death": dt(P(LM, "hero-knight-2/x/Hero Knight 2/Sprites"), "Death.png", 140, 140, 12, False),
            },
        },
        # ---------------- bosses ----------------
        {
            "id": "skarn", "targetH": 212, "grade": (1.04, 6, 0.82, 2, 0.55, 0),
            # The burn strip's frames sit low in their 74x160 cells; nudge the
            # death frames back onto the idle feet anchor so Skarn dies in place.
            "nudges": {"death": (4, 93)},
            "anims": {
                "idle": dt(P(GOTH, "Hell-Beast-Files/PNG/without-stroke"), "hell-beast-idle.png", 55, 67, 8, True),
                "run": dt(P(GOTH, "Hell-Beast-Files/PNG/without-stroke"), "hell-beast-idle.png", 55, 67, 11, True),
                "attack": dt(P(GOTH, "Hell-Beast-Files/PNG/without-stroke"), "hell-beast-breath.png", 64, 64, 8, False),
                "death": dt(P(GOTH, "Hell-Beast-Files/PNG/without-stroke"), "hell-beast-burn.png", 74, 160, 6, False, 4),
            },
        },
        {
            "id": "syldr", "targetH": 162,
            "anims": {
                "idle": dt(P(LM, "evil-wizard-3/x/Evil Wizard 3/Sprites"), "Idle.png", 140, 140, 8, True),
                "run": dt(P(LM, "evil-wizard-3/x/Evil Wizard 3/Sprites"), "Run.png", 140, 140, 11, True),
                "attack": dt(P(LM, "evil-wizard-3/x/Evil Wizard 3/Sprites"), "Attack.png", 140, 140, 11, False),
                "hit": dt(P(LM, "evil-wizard-3/x/Evil Wizard 3/Sprites"), "Get hit.png", 140, 140, 14, False),
                "death": dt(P(LM, "evil-wizard-3/x/Evil Wizard 3/Sprites"), "Death.png", 140, 140, 10, False),
            },
        },
        {
            "id": "vargr", "targetH": 140,
            "anims": {
                "idle": ("grid", (P(OGA, "enemy_galore_i/Canines/Canine_White_Idle.png"), 48, 32, 4, 4), 8, True),
                "run": ("grid", (P(OGA, "enemy_galore_i/Canines/Canine_White_Run.png"), 48, 32, 4, 6), 13, True),
                "attack": ("grid", (P(OGA, "enemy_galore_i/Canines/Canine_White_Attack.png"), 48, 32, 4, 7), 12, False),
                "hit": ("grid", (P(OGA, "enemy_galore_i/Canines/Canine_White_Hit.png"), 48, 32, 4, 4), 14, False),
                "death": ("grid", (P(OGA, "enemy_galore_i/Canines/Canine_White_Death.png"), 48, 32, 4, 8), 10, False),
            },
        },
        {
            "id": "fafnir", "targetH": 188,
            "anims": {
                "idle": dt(P(SIDE, "Grotto-escape-2-boss-dragon/PNG/spritesheets"), "idle.png", 144, 64, 7, True),
                "run": dt(P(SIDE, "Grotto-escape-2-boss-dragon/PNG/spritesheets"), "tail.png", 144, 64, 10, True),
                "attack": dt(P(SIDE, "Grotto-escape-2-boss-dragon/PNG/spritesheets"), "breath.png", 144, 64, 9, False),
                "death": dt(P(SIDE, "Grotto-escape-2-boss-dragon/PNG/spritesheets"), "idle.png", 144, 64, 5, True),
            },
        },
        {
            "id": "mordred", "targetH": 188, "grade": (0.72, 0, 0.95, 8, 1.05, 10),
            "anims": {
                "idle": dt(P(LM, "medieval-king-pack-2/x/Medieval King Pack 2/Sprites"), "Idle.png", 160, 111, 8, True),
                "run": dt(P(LM, "medieval-king-pack-2/x/Medieval King Pack 2/Sprites"), "Run.png", 160, 111, 11, True),
                "attack1": ("pick", (P(LM, "medieval-king-pack-2/x/Medieval King Pack 2/Sprites", "Attack1.png"), 160, 111, [0, 1, 3, 3]), 10, False),
                "attack2": ("pick", (P(LM, "medieval-king-pack-2/x/Medieval King Pack 2/Sprites", "Attack2.png"), 160, 111, [0, 1, 3, 3]), 10, False),
                "attack3": ("pick", (P(LM, "medieval-king-pack-2/x/Medieval King Pack 2/Sprites", "Attack3.png"), 160, 111, [0, 1, 3, 3]), 10, False),
                "hit": dt(P(LM, "medieval-king-pack-2/x/Medieval King Pack 2/Sprites"), "Take Hit.png", 160, 111, 14, False),
                "death": dt(P(LM, "medieval-king-pack-2/x/Medieval King Pack 2/Sprites"), "Death.png", 160, 111, 10, False),
            },
        },
        {
            "id": "ran", "targetH": 172,
            "anims": {
                "idle": ("numbered", (P(EXTRA, "chierit/x/Elementals_water_priestess_FREE_v1.1/png/01_idle"), "idle_", 288, 128), 8, True),
                "run": ("numbered", (P(EXTRA, "chierit/x/Elementals_water_priestess_FREE_v1.1/png/02_walk"), "walk_", 288, 128), 12, True),
                "attack": ("numbered", (P(EXTRA, "chierit/x/Elementals_water_priestess_FREE_v1.1/png/07_1_atk"), "1_atk_", 288, 128), 9, False),
                "hit": ("numbered", (P(EXTRA, "chierit/x/Elementals_water_priestess_FREE_v1.1/png/13_take_hit"), "take_hit_", 288, 128), 14, False),
                "death": ("numbered", (P(EXTRA, "chierit/x/Elementals_water_priestess_FREE_v1.1/png/14_death"), "death_", 288, 128, 14), 14, False),
            },
        },
        {
            "id": "eirvig", "targetH": 212, "grade": (1.0, 8, 0.55, 0, 0.60, 0),
            "anims": {
                "idle": ("numbered", (P(CHURCH, "angel/sprites/idle"), "angel", 122, 117), 7, True),
                "run": ("numbered", (P(CHURCH, "angel/sprites/idle"), "angel", 122, 117), 11, True),
                "attack": ("numbered", (P(CHURCH, "angel/sprites/angel-attack"), "angel-attack-", 122, 117), 8, False),
                "death": ("numbered", (P(CHURCH, "angel/sprites/idle"), "angel", 122, 117), 5, True),
            },
        },
        {
            "id": "ironblood", "targetH": 272, "grade": (1.12, 14, 1.12, 14, 1.16, 16),
            "anims": {
                "idle": dt(P(GOTH, "demon-Files/PNG"), "demon-idle.png", 160, 144, 7, True),
                "run": dt(P(GOTH, "demon-Files/PNG"), "demon-idle.png", 160, 144, 10, True),
                "attack": dt(P(GOTH, "demon-Files/PNG"), "demon-attack-no-breath.png", 192, 176, 9, False),
                "death": dt(P(GOTH, "demon-Files/PNG"), "demon-idle.png", 160, 144, 4, True),
            },
        },
        # ---------------- New bosses for the fifth arena (chierit, CC BY 4.0) ----------------
        {
            "id": "hrimgrim", "targetH": 236, "grade": (1.12, 10, 1.04, 4, 0.82, 2),
            "anims": {
                "idle": ("numbered", (P(FROST, "idle"), "idle_", 192, 128), 8, True),
                "run": ("numbered", (P(FROST, "walk"), "walk_", 192, 128), 11, True),
                "attack": ("numbered", (P(FROST, "1_atk"), "1_atk_", 192, 128), 11, False),
                "hit": ("numbered", (P(FROST, "take_hit"), "take_hit_", 192, 128), 14, False),
                "death": ("numbered", (P(FROST, "death"), "death_", 192, 128), 10, False),
            },
        },
        {
            "id": "nidhogg", "targetH": 286, "grade": (1.14, 12, 1.16, 14, 1.06, 8),
            "anims": {
                "idle": ("numbered", (P(CTHULHU, "idle"), "idle_", 192, 112), 7, True),
                "run": ("numbered", (P(CTHULHU, "walk"), "walk_", 192, 112), 10, True),
                "attack": ("numbered", (P(CTHULHU, "1atk"), "1atk_", 192, 112), 10, False),
                "hit": ("numbered", (P(CTHULHU, "hurt"), "hurt_", 192, 112), 14, False),
                "death": ("numbered", (P(CTHULHU, "death"), "death_", 192, 112), 9, False),
            },
        },
    ]
    manifest = {}
    for spec in specs:
        try:
            m = pack(spec)
        except FileNotFoundError as e:
            print("%-10s skipped (source pack not present: %s)" % (spec["id"], os.path.basename(str(e))))
            continue
        manifest[spec["id"]] = m
        print("%-10s cell %4dx%-4d idleH %5.1f scale %.2f rows %d" % (
            spec["id"], m["cw"], m["ch"], m["idleH"], m["s"], len(m["anims"])))
    os.makedirs(OUT, exist_ok=True)
    with open(os.path.join(OUT, "sprites_manifest.json"), "w") as f:
        json.dump(manifest, f, indent=1)
    print("wrote", len(manifest), "sheets to", os.path.abspath(OUT))


if __name__ == "__main__":
    main()
