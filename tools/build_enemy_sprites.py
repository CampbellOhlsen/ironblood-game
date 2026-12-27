#!/usr/bin/env python3
"""Build IRONBLOOD's small-enemy sprite sheets from licensed online art.

Reads unpacked source packs under IRONBLOOD_SOURCES (default /tmp/lm), takes
only the source pixels for each animation, aligns every frame on the ground
contact point, trims to one shared cell per creature, applies an optional
palette grade for its stage theme, and writes:

  assets/sprites/enemies/<id>.png      one vertical sheet per enemy
  assets/sprites/enemies/manifest.json cell, anchor, scale and animation data
  js/enemysprites.js                   the same manifest for the browser

No enemy pixels are drawn or generated here. Run from the project root:
  python3 tools/build_enemy_sprites.py
"""
import json
import os
from PIL import Image

SRC = os.environ.get("IRONBLOOD_SOURCES", "/tmp/lm")
SOVA = os.environ.get("IRONBLOOD_SOVA", "/tmp/sova")
ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
OUT = os.path.join(ROOT, "assets", "sprites", "enemies")
JS_OUT = os.path.join(ROOT, "js", "enemysprites.js")
PAD = 2

PACKS = os.path.join(SRC, "packs")
OGA = os.path.join(SRC, "oga")
MCF1 = os.path.join(PACKS, "monsters-creatures-fantasy", "x", "Monsters_Creatures_Fantasy")
MCF13 = os.path.join(PACKS, "monsters-creatures-fantasy", "x", "Monster_Creatures_Fantasy(Version 1.3)")
MCF2 = os.path.join(PACKS, "monsters-creatures-fantasy-2", "x", "Monsters Creatures Fantasy 2")
EG = os.path.join(OGA, "enemy_galore_i")
GHOST = os.path.join(OGA, "gothicvania_patreon", " gothicvania patreon collection", "Ghost-Files", "PNG")


def frames_strip(path, cw, ch):
    """Cut every full horizontal strip frame, dropping trailing empty cells."""
    im = Image.open(path).convert("RGBA")
    n = im.width // cw
    frames = [im.crop((i * cw, 0, (i + 1) * cw, ch)) for i in range(n)]
    while frames and frames[-1].getbbox() is None:
        frames.pop()
    return frames


def frames_grid(path, cw, ch, cols):
    """Cut a row-major grid sheet (Admurin packs use 4 columns)."""
    im = Image.open(path).convert("RGBA")
    ncols = im.width // cw
    nrows = im.height // ch
    cols = cols or ncols
    frames = []
    for i in range(ncols * nrows):
        cx, cy = (i % cols) * cw, (i // cols) * ch
        frames.append(im.crop((cx, cy, cx + cw, cy + ch)))
    while frames and frames[-1].getbbox() is None:
        frames.pop()
    return frames


def grade(im, g):
    """Recolour a repacked sheet to fit its stage theme."""
    if not g:
        return im
    r, gr, b, a = im.split()

    def lut(mul, add):
        return [max(0, min(255, int(round(v * mul + add)))) for v in range(256)]

    return Image.merge("RGBA", (
        r.point(lut(g[0], g[1])),
        gr.point(lut(g[2], g[3])),
        b.point(lut(g[4], g[5])),
        a,
    ))


def pack(spec):
    anims = {}
    for name, a in spec["anims"].items():
        if a["kind"] == "grid":
            frames = frames_grid(a["path"], a["cw"], a["ch"], a.get("cols"))
        else:
            frames = frames_strip(a["path"], a["cw"], a["ch"])
        if not frames:
            raise RuntimeError("no frames for %s.%s" % (spec["id"], name))
        anims[name] = {"frames": frames, "cw": a["cw"], "ch": a["ch"], "fps": a["fps"], "loop": a["loop"]}

    ref = anims[spec.get("anchorAnim", "idle")]
    xs, bottoms, tops = [], [], []
    for f in ref["frames"]:
        bb = f.getbbox()
        if not bb:
            continue
        xs.append((bb[0] + bb[2]) / 2)
        bottoms.append(bb[3])
        tops.append(bb[1])
    xs.sort(); bottoms.sort()
    anchor_x = xs[len(xs) // 2]
    anchor_y = bottoms[max(0, int(len(bottoms) * 0.92) - 1)]
    idle_h = max(anchor_y - t for t in tops)

    ext = {"l": 0, "r": 0, "u": 0, "d": 0}
    placements = {}
    for name, a in anims.items():
        # Most packs bottom-align cells of different heights (for example Ghost).
        ax = anchor_x + a.get("dx", 0)
        ay = anchor_y + (a["ch"] - ref["ch"]) + a.get("dy", 0)
        placements[name] = []
        for f in a["frames"]:
            bb = f.getbbox()
            if not bb:
                placements[name].append((f, 0, 0))
                continue
            ext["l"] = max(ext["l"], ax - bb[0])
            ext["r"] = max(ext["r"], bb[2] - ax)
            ext["u"] = max(ext["u"], ay - bb[1])
            ext["d"] = max(ext["d"], bb[3] - ay)
            placements[name].append((f, ax, ay))

    cw = int(ext["l"] + ext["r"] + 0.999) + 2 * PAD
    ch = int(ext["u"] + ext["d"] + 0.999) + 2 * PAD
    ax_out = PAD + ext["l"]
    ay_out = PAD + ext["u"]

    total = sum(len(a["frames"]) for a in anims.values())
    sheet = Image.new("RGBA", (cw, ch * total), (0, 0, 0, 0))
    meta = {"anims": {}, "hover": spec.get("hover", 0), "targetH": spec["targetH"], "shadowR": spec.get("shadowR", 26)}
    row = 0
    for name, a in anims.items():
        place = placements[name]
        nudges = spec.get("nudges", {}).get(name, (0, 0))
        start = row
        for (f, ax, ay) in place:
            # Where the source anchor lands inside the output cell.
            cell = Image.new("RGBA", (cw, ch), (0, 0, 0, 0))
            # Source pixel (sx, sy) maps to output (sx - ax + ax_out - nudge_x, sy - ay + ay_out - nudge_y).
            ox = int(round(ax_out - ax + nudges[0]))
            oy = int(round(ay_out - ay + nudges[1]))
            cell.alpha_composite(f, (ox, oy)) if ox >= 0 and oy >= 0 else cell.paste(f, (ox, oy), f)
            sheet.alpha_composite(cell, (0, row * ch))
            row += 1
        meta["anims"][name] = {"start": start, "n": len(place), "fps": a["fps"], "loop": a["loop"]}
    sheet = grade(sheet, spec.get("grade"))
    os.makedirs(OUT, exist_ok=True)
    sheet.save(os.path.join(OUT, spec["id"] + ".png"), optimize=True)
    meta.update({
        "id": spec["id"],
        "sheet": "assets/sprites/enemies/%s.png" % spec["id"],
        "cw": cw, "ch": ch,
        "ax": round(ax_out, 2), "ay": round(ay_out, 2),
        "s": round(spec["targetH"] / max(1.0, idle_h), 3),
        "frames": total, "idleH": round(idle_h, 1),
    })
    return meta


# ---- 8-direction sheets from Sova Digital's free top-down pack ----
# One PNG sheet per animation: rows S, SE, E, NE, N, NW, W, SW; columns are
# frames. Repacked into columns by game direction (E, SE, S, SW, W, NW, N, NE)
# with a 'dirs' map per animation row so the renderer picks the nearest of 8.
DIR_KEYS = ["E", "SE", "S", "SW", "W", "NW", "N", "NE"]
SOVA_ROW = {"S": 0, "SE": 1, "E": 2, "NE": 3, "N": 4, "NW": 5, "W": 6, "SW": 7}


def sova_frames(sheets_dir, name, meta_anim, out_h=None):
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
    meta_out = {"anims": anims, "hover": spec.get("hover", 0), "targetH": spec["targetH"],
                "shadowR": spec.get("shadowR", 26), "dirs": DIR_KEYS}
    meta_out.update({
        "id": spec["id"],
        "sheet": "assets/sprites/enemies/%s.png" % spec["id"],
        "cw": cw, "ch": ch,
        "ax": round(ax, 2), "ay": round(ay, 2),
        "s": round(spec["targetH"] / max(1.0, idle_h), 3),
        "frames": total, "idleH": round(idle_h, 1),
    })
    return meta_out


def A(path, cw, ch, fps, loop, cols=None, kind=None):
    return {"path": path, "cw": cw, "ch": ch, "fps": fps, "loop": loop, "cols": cols,
            "kind": kind or ("grid" if cols else "strip")}


def specs():
    out = []

    # ---------------- LuizMelo: Monsters Creatures Fantasy (CC0) ----------------
    # ---------------- Sova Digital: 8-direction characters (free pack) ----------------
    out.append({
        "id": "skel", "targetH": 98, "hover": 0, "shadowR": 28,
        "sova": {"dir": "skeleton"},
        "grade": (0.90, 2, 0.88, 2, 0.84, 2),
        "anims": {"idle": ("idle", 7, True), "move": ("run", 9, True), "attack": ("attack", 14, False), "death": ("death", 9, False)},
    })
    out.append({
        "id": "goblin", "targetH": 88, "hover": 0, "shadowR": 25,
        "sova": {"dir": "goblinscout"},
        "grade": (0.92, 2, 0.86, 0, 0.80, 0),
        "anims": {"idle": ("idle", 7, True), "move": ("run", 10, True), "attack": ("attack", 14, False), "death": ("death", 9, False)},
    })
    out.append({
        "id": "mushroom", "targetH": 88, "hover": 0, "shadowR": 24,
        "grade": (1.22, 12, 0.72, 0, 0.45, 0),
        "anims": {
            "idle": A(MCF1 + "/Mushroom/Idle.png", 150, 150, 7, True),
            "move": A(MCF1 + "/Mushroom/Run.png", 150, 150, 9, True),
            "attack": A(MCF1 + "/Mushroom/Attack.png", 150, 150, 14, False),
            "death": A(MCF1 + "/Mushroom/Death.png", 150, 150, 9, False),
        },
    })
    out.append({
        "id": "eye", "targetH": 82, "hover": 24, "shadowR": 24,
        "grade": (0.62, 0, 0.96, 12, 1.08, 18),
        "anims": {
            "idle": A(MCF1 + "/Flying eye/Flight.png", 150, 150, 10, True),
            "move": A(MCF1 + "/Flying eye/Flight.png", 150, 150, 13, True),
            "attack": A(MCF1 + "/Flying eye/Attack.png", 150, 150, 14, False),
            "death": A(MCF1 + "/Flying eye/Death.png", 150, 150, 9, False),
        },
    })

    # ---------------- LuizMelo: Monsters Creatures Fantasy 2 (CC0) ----------------
    out.append({
        "id": "bat", "targetH": 76, "hover": 24, "shadowR": 25,
        "grade": (1.15, 8, 0.62, 0, 0.60, 0),
        "anims": {
            "idle": A(MCF2 + "/Bat/fly.png", 87, 87, 10, True),
            "move": A(MCF2 + "/Bat/fly.png", 87, 87, 14, True),
            "attack": A(MCF2 + "/Bat/attack.png", 87, 87, 14, False),
            "death": A(MCF2 + "/Bat/death.png", 87, 87, 9, False),
        },
    })
    out.append({
        "id": "mimic", "targetH": 84, "hover": 0, "shadowR": 30,
        "grade": (1.22, 16, 0.68, 0, 0.42, 0),
        "anims": {
            "idle": A(MCF2 + "/Mimic/idle_transformed.png", 146, 146, 8, True),
            "move": A(MCF2 + "/Mimic/walk.png", 146, 146, 9, True),
            "attack": A(MCF2 + "/Mimic/attack_1.png", 146, 146, 16, False),
            "death": A(MCF2 + "/Mimic/death.png", 146, 146, 9, False),
        },
    })
    out.append({
        "id": "slime", "targetH": 58, "hover": 0, "shadowR": 27,
        "grade": (0.55, 0, 0.94, 12, 1.08, 18),
        "anims": {
            "idle": A(MCF2 + "/Slime/idle.png", 156, 156, 10, True),
            "move": A(MCF2 + "/Slime/walk.png", 156, 156, 10, True),
            "attack": A(MCF2 + "/Slime/attack.png", 156, 156, 14, False),
            "death": A(MCF2 + "/Slime/death.png", 156, 156, 9, False),
        },
    })

    # ---------------- LuizMelo: Fire Worm, Evil Wizard, Evil Wizard 2 (CC0) ----------------
    out.append({
        "id": "fireworm", "targetH": 78, "hover": 0, "shadowR": 27,
        "grade": (1.05, 4, 0.96, 0, 0.88, 0),
        "anims": {
            "idle": A(PACKS + "/fire-worm/x/Fire Worm/Sprites/Worm/Idle.png", 90, 90, 8, True),
            "move": A(PACKS + "/fire-worm/x/Fire Worm/Sprites/Worm/Walk.png", 90, 90, 10, True),
            "attack": A(PACKS + "/fire-worm/x/Fire Worm/Sprites/Worm/Attack.png", 90, 90, 15, False),
            "death": A(PACKS + "/fire-worm/x/Fire Worm/Sprites/Worm/Death.png", 90, 90, 10, False),
        },
    })
    out.append({
        "id": "wraith", "targetH": 96, "hover": 4, "shadowR": 24,
        "grade": (0.66, 0, 0.94, 10, 1.12, 18),
        "anims": {
            "idle": A(PACKS + "/evil-wizard-2/x/EVil Wizard 2/Sprites/Idle.png", 250, 250, 8, True),
            "move": A(PACKS + "/evil-wizard-2/x/EVil Wizard 2/Sprites/Run.png", 250, 250, 11, True),
            "attack": A(PACKS + "/evil-wizard-2/x/EVil Wizard 2/Sprites/Attack1.png", 250, 250, 13, False),
            "death": A(PACKS + "/evil-wizard-2/x/EVil Wizard 2/Sprites/Death.png", 250, 250, 9, False),
        },
    })
    out.append({
        "id": "acolyte", "targetH": 96, "hover": 3, "shadowR": 24,
        "grade": (1.12, 4, 0.58, 0, 0.55, 0),
        "anims": {
            "idle": A(PACKS + "/evil-wizard/x/Evil Wizard/Sprites/Idle.png", 150, 150, 8, True),
            "move": A(PACKS + "/evil-wizard/x/Evil Wizard/Sprites/Move.png", 150, 150, 11, True),
            "attack": A(PACKS + "/evil-wizard/x/Evil Wizard/Sprites/Attack.png", 150, 150, 13, False),
            "death": A(PACKS + "/evil-wizard/x/Evil Wizard/Sprites/Death.png", 150, 150, 9, False),
        },
    })

    # ---------------- Admurin: Enemy Galore I (CC-BY 4.0) ----------------
    out.append({
        "id": "wolfwhite", "targetH": 68, "hover": 0, "shadowR": 30,
        "sova": {"dir": "wolf-arctic", "meta": "wolf/char.json", "sheets": "."},
        "grade": (0.92, 4, 0.96, 8, 1.02, 14),
        "anims": {"idle": ("idle", 8, True), "move": ("run", 12, True), "attack": ("attack", 14, False), "death": ("death", 10, False)},
    })
    out.append({
        "id": "wolfgray", "targetH": 68, "hover": 0, "shadowR": 30,
        "sova": {"dir": "wolf-black", "meta": "wolf/char.json", "sheets": "."},
        "grade": (0.80, 0, 0.90, 8, 1.02, 16),
        "anims": {"idle": ("idle", 8, True), "move": ("run", 12, True), "attack": ("attack", 14, False), "death": ("death", 10, False)},
    })
    out.append({
        "id": "crab", "targetH": 58, "hover": 0, "shadowR": 29,
        "grade": (0.92, 0, 0.84, 2, 0.82, 4),
        "anims": {
            "idle": A(EG + "/Crab/Crab_Idle.png", 64, 64, 7, True, cols=4),
            "move": A(EG + "/Crab/Crab_Run.png", 64, 64, 11, True, cols=4),
            "attack": A(EG + "/Crab/Crab_AttackA.png", 64, 64, 14, False, cols=4),
            "death": A(EG + "/Crab/Crab_Death.png", 64, 64, 9, False, cols=4),
        },
    })
    out.append({
        "id": "golem", "targetH": 112, "hover": 0, "shadowR": 32,
        "grade": (1.08, 8, 0.94, 2, 0.82, 0),
        "anims": {
            "idle": A(EG + "/Golem/No Armor/Golem_IdleA.png", 64, 64, 7, True, cols=4),
            "move": A(EG + "/Golem/No Armor/Golem_Run.png", 64, 64, 8, True, cols=4),
            "attack": A(EG + "/Golem/No Armor/Golem_AttackA.png", 64, 64, 13, False, cols=4),
            "death": A(EG + "/Golem/No Armor/Golem_DeathA.png", 64, 64, 9, False, cols=4),
        },
    })
    out.append({
        "id": "slag", "targetH": 76, "hover": 0, "shadowR": 27,
        "grade": (1.18, 18, 0.62, 0, 0.32, 0),
        "anims": {
            "idle": A(EG + "/Slime/Slime_Spiked_Idle.png", 64, 64, 8, True, cols=4),
            "move": A(EG + "/Slime/Slime_Spiked_Run.png", 64, 64, 10, True, cols=4),
            "attack": A(EG + "/Slime/Slime_Spiked_Ability.png", 64, 64, 14, False, cols=4),
            "death": A(EG + "/Slime/Slime_Spiked_Death.png", 64, 64, 9, False, cols=4),
        },
    })

    # ---------------- ansimuz: Gothicvania Patreon's Collection (CC0) ----------------
    out.append({
        "id": "ghost", "targetH": 86, "hover": 24, "shadowR": 24,
        "grade": (1.06, 10, 0.96, 4, 0.82, 0),
        "anchorAnim": "idle",
        "anims": {
            "idle": A(GHOST + "/ghost-idle.png", 64, 80, 8, True),
            "move": A(GHOST + "/ghost-appears.png", 64, 48, 10, True),
            "attack": A(GHOST + "/ghost-shriek.png", 64, 80, 12, False),
            "death": A(GHOST + "/ghost-vanish.png", 64, 64, 10, False),
        },
    })
    return out


def main():
    manifest = {}
    for spec in specs():
        m = pack_sova(spec) if spec.get("sova") else pack(spec)
        manifest[spec["id"]] = m
        print("%-10s cell %3dx%-3d idleH %5.1f scale %.2f frames %3d (%s)" % (
            spec["id"], m["cw"], m["ch"], m["idleH"], m["s"], m["frames"],
            ", ".join("%s %d" % (k, v["n"]) for k, v in m["anims"].items())))
    with open(os.path.join(OUT, "manifest.json"), "w") as f:
        json.dump(manifest, f, indent=1)
    js = ("/* Generated by tools/build_enemy_sprites.py from CC0 / CC-BY packs.\n"
          "   Source packs, authors and licences are listed in CREDITS.md. */\n"
          "(function () {\n  'use strict';\n  var IB = window.IB = window.IB || {};\n"
          "  IB.EnemySpritesData = " + json.dumps(manifest, separators=(",", ":")) + ";\n"
          "})();\n")
    with open(JS_OUT, "w") as f:
        f.write(js)
    print("wrote", len(manifest), "sheets to", OUT)


if __name__ == "__main__":
    main()
