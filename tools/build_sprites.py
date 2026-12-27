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
SOVA = os.environ.get("IRONBLOOD_SOVA", "/tmp/sova")
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "assets", "sprites")
PAD = 2

LM = os.path.join(SRC, "packs")
OGA = os.path.join(SRC, "oga")
EXTRA = os.path.join(SRC, "extra")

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


# ---- 8-direction sheets from Sova Digital's free top-down pack ----
# Each Sova character ships one PNG sheet per animation: 8 rows in the order
# S, SE, E, NE, N, NW, W, SW and N columns of frames, plus a JSON with the
# cell size, feet pivot and FPS. We repack it into columns by game direction
# (E, SE, S, SW, W, NW, N, NE) so the renderer picks the nearest of 8.
DIR_KEYS = ["E", "SE", "S", "SW", "W", "NW", "N", "NE"]
SOVA_ROW = {"S": 0, "SE": 1, "E": 2, "NE": 3, "N": 4, "NW": 5, "W": 6, "SW": 7}


def sova_frames(sheets_dir, name, meta_anim, out_h=None):
    """Return the 8 direction rows (in DIR_KEYS order) of frames for one animation.
    out_h: scale full-res colour-variation sheets down to this frame height."""
    cols = meta_anim["frames_per_direction"]
    im = Image.open(os.path.join(sheets_dir, name + ".png")).convert("RGBA")
    fw, fh = im.width // cols, im.height // 8
    if out_h and fh != out_h:
        s = out_h / fh
        nw, nh = int(round(fw * s)), out_h
        rows = {}
        for key in DIR_KEYS:
            row = SOVA_ROW[key]
            frames = []
            for i in range(cols):
                cell = im.crop((i * fw, row * fh, (i + 1) * fw, (row + 1) * fh))
                frames.append(cell.resize((nw, nh), Image.LANCZOS))
            rows[key] = frames
        return rows, nw, nh
    rows = {}
    for key in DIR_KEYS:
        row = SOVA_ROW[key]
        rows[key] = [im.crop((i * fw, row * fh, (i + 1) * fw, (row + 1) * fh)) for i in range(cols)]
    return rows, fw, fh


def pack_sova(spec):
    s = spec["sova"]
    src_dir = os.path.join(SOVA, s["dir"])
    meta_path = os.path.join(SOVA, s["meta"]) if s.get("meta") else os.path.join(src_dir, "char.json")
    meta = json.load(open(meta_path))
    sheets_dir = os.path.join(src_dir, s.get("sheets", "sheets"))
    base_fw, base_fh = meta["frame_size"]
    # build all animation rows first to get the shared cell size
    anim_rows, cw, ch = {}, None, None
    for name, (src_anim, fps, loop) in spec["anims"].items():
        rows, fw, fh = sova_frames(sheets_dir, src_anim, meta["animations"][src_anim], base_fh)
        anim_rows[name] = rows
        cw, ch = fw, fh
    if (cw, ch) != (base_fw, base_fh):
        raise RuntimeError("%s.%s: cell %dx%d does not match meta %dx%d" % (spec["id"], name, cw, ch, base_fw, base_fh))
    ax, ay = meta["pivot"]
    idle_h = 1
    for key in DIR_KEYS:
        for f in anim_rows["idle"][key]:
            bb = f.getbbox()
            if bb:
                idle_h = max(idle_h, ay - bb[1])
    total = sum(len(anim_rows[n]["E"]) for n in anim_rows)
    sheet = Image.new("RGBA", (cw * len(DIR_KEYS), ch * total), (0, 0, 0, 0))
    anims = {}
    start = 0
    for name, (src_anim, fps, loop) in spec["anims"].items():
        dirs = {}
        for ci, key in enumerate(DIR_KEYS):
            for i, f in enumerate(anim_rows[name][key]):
                sheet.alpha_composite(f, (ci * cw, (start + i) * ch))
            dirs[key] = {"x": ci * cw}
        n = len(anim_rows[name]["E"])
        anims[name] = {"start": start, "n": n, "fps": fps, "loop": loop, "dirs": dirs}
        start += n
    sheet = grade(sheet, spec.get("grade"))
    os.makedirs(OUT, exist_ok=True)
    # 8-direction sheets are large; a 128-colour palette is visually identical
    # for this art and cuts the PNG to about a fifth of the size.
    sheet.convert("RGBA").quantize(colors=128, method=Image.FASTOCTREE, dither=Image.NONE).save(
        os.path.join(OUT, spec["id"] + ".png"), optimize=True)
    scale = round(spec["targetH"] / idle_h, 3) if idle_h else 1
    return {"sheet": "assets/sprites/%s.png" % spec["id"], "cw": cw, "ch": ch,
            "ax": round(ax, 2), "ay": round(ay, 2), "s": scale, "frames": start,
            "idleH": round(idle_h, 1), "targetH": spec["targetH"],
            "dirs": DIR_KEYS, "anims": anims}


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
            # 8-direction sheet: Sova Digital Free Knight (CC0-style free licence, see CREDITS.md)
            "id": "halvar", "targetH": 132, "sova": {"dir": "knight", "sheets": "."},
            "grade": (0.88, 0, 0.88, 0, 0.86, 0),
            "anims": {
                "idle": ("idle", 8, True), "run": ("run", 12, True),
                "attack1": ("attack", 12, False), "attack2": ("attack2", 12, False), "attack3": ("attack", 12, False),
                "hit": ("hurt", 14, False), "death": ("death", 12, False),
            },
        },
        {
            # 8-direction sheet: Sova Digital Free Knight, red/gold colour variation
            "id": "sigrun", "targetH": 132,
            "sova": {"dir": "knight-red", "meta": "knight/char.json", "sheets": "."},
            "grade": (0.86, 0, 0.84, 0, 0.82, 0),
            "anims": {
                "idle": ("idle", 8, True), "run": ("run", 12, True),
                "attack1": ("attack", 12, False), "attack2": ("attack2", 12, False), "attack3": ("attack", 12, False),
                "hit": ("hurt", 14, False), "death": ("death", 12, False),
            },
        },
        # ---------------- bosses ----------------
        {
            # 8-direction sheet: Sova Digital Free Hellhound
            "id": "skarn", "targetH": 212, "sova": {"dir": "hellhound"},
            "grade": (0.94, 2, 0.90, 0, 0.86, 0),
            "anims": {
                "idle": ("idle", 8, True), "run": ("run", 11, True),
                "attack": ("attack", 9, False), "death": ("death", 7, False),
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
            # 8-direction sheet: Sova Digital Free Spectral Wolf
            "id": "vargr", "targetH": 140, "sova": {"dir": "spectralwolf"},
            "grade": (0.88, 2, 0.92, 4, 0.94, 6),
            "anims": {
                "idle": ("idle", 8, True), "run": ("run", 13, True),
                "attack": ("attack", 12, False), "death": ("death", 9, False),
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
            # 8-direction sheet: Sova Digital Free Blade Assassin (base form)
            "id": "eirvig", "targetH": 212,
            "sova": {"dir": "blade-base", "meta": "blade-base/blade-assassin.json"},
            "grade": (0.96, 4, 0.90, 0, 0.88, 0),
            "anims": {
                "idle": ("idle", 8, True), "run": ("run", 11, True),
                "attack1": ("attack", 10, False), "attack2": ("attack2", 10, False), "attack3": ("attack3", 10, False),
                "death": ("death", 10, False),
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
    ]
    manifest = {}
    for spec in specs:
        m = pack_sova(spec) if spec.get("sova") else pack(spec)
        manifest[spec["id"]] = m
        print("%-10s cell %4dx%-4d idleH %5.1f scale %.2f rows %d" % (
            spec["id"], m["cw"], m["ch"], m["idleH"], m["s"], len(m["anims"])))
    with open(os.path.join(SRC, "sprites_manifest.json"), "w") as f:
        json.dump(manifest, f, indent=1)
    print("wrote", len(manifest), "sheets to", os.path.abspath(OUT))


if __name__ == "__main__":
    main()
