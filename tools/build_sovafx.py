#!/usr/bin/env python3
"""Build the Sova Digital effect sheets in assets/fx/sova/ and the runtime
manifest js/sovafxdata.js from the unpacked free Sova Digital effect packs.

Source: https://sovdigital.itch.io/free-top-down-asset-pack (free download;
every effect ZIP in the pack is unpacked into one folder). Set SOVA_FX to that
folder; default is /tmp/sova/fxsrc.

    SOVA_FX=/path/to/unpacked python3 tools/build_sovafx.py

Only cropping, optional downscaling and repacking is done here. The pack art
is kept; each sheet is quantized to a 128-colour palette to keep it small.
Directional sheets keep the pack row order S, SE, E, NE, N, NW, W, SW.
"""
import json
import os
import sys
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "..", "assets", "fx", "sova")
DATA_JS = os.path.join(HERE, "..", "js", "sovafxdata.js")
SRC = os.environ.get("SOVA_FX", "/tmp/sova/fxsrc")

ES = "EffectsSamplerFree_v1.1.3/effects/"
BL = "FreeBloodSplash_v1.1.0/effects/"
AM = "AmbientEffectsFree_v1.1.2/effects/"
PR = "ProjectileEffectsFree_v1.2.0/effects/"
SP = "SpellEffectsFree_v1.2.1/effects/"
MG = "MagicEffectsFree_v1.2.2/effects/"
PT = "FreeSpellPatterns_v1.1.2/effects/"
TN = "TornadoEffectsFree_v1.1.1/effects/"
HA = "HauntedEffectsFree_v1.2.3/effects/"
WE = "WeatherEffectsFree_v1.3.1/effects/"
GD = "GroundDecalsSamplerFree_v1.0.1/"


def cell(maxdim):
    """Return a scale factor so the largest cell side is at most maxdim."""
    if not maxdim:
        return 1.0
    return min(1.0, float(maxdim) / float(maxdim))


def sheet(id, path, fw, fh, frames, rows=1, fps=12, loop=False, pivot=None,
          maxcell=0, step=1, reach_row=None, anchors=False, maxw=3840):
    im = Image.open(os.path.join(SRC, path)).convert("RGBA")
    take = list(range(0, frames, step))
    sc = 1.0
    if maxcell:
        sc = min(1.0, float(maxcell) / float(max(fw, fh)))
    sc = min(sc, float(maxw) / float(fw * len(take)))
    nw, nh = max(1, int(round(fw * sc))), max(1, int(round(fh * sc)))
    out = Image.new("RGBA", (nw * len(take), nh * rows), (0, 0, 0, 0))
    for r in range(rows):
        for i, f in enumerate(take):
            fr = im.crop((f * fw, r * fh, (f + 1) * fw, (r + 1) * fh))
            if (nw, nh) != (fw, fh):
                fr = fr.resize((nw, nh), Image.LANCZOS)
            out.paste(fr, (i * nw, r * nh))
    os.makedirs(OUT, exist_ok=True)
    p = os.path.join(OUT, id + ".png")
    out.quantize(colors=128, method=Image.FASTOCTREE, dither=Image.NONE).save(p, optimize=True)
    px, py = pivot if pivot else (fw / 2.0, fh / 2.0)
    meta = {
        "file": "assets/fx/sova/%s.png" % id, "fw": nw, "fh": nh,
        "frames": len(take), "fps": fps, "loop": bool(loop), "rows": rows,
        "px": round(px * sc, 2), "py": round(py * sc, 2),
    }
    a = out.split()[3]
    if reach_row is not None:
        # longest distance from the foot pivot to an opaque pixel on one row
        best = 0.0
        for i in range(len(take)):
            bb = a.crop((i * nw, reach_row * nh, (i + 1) * nw, (reach_row + 1) * nh)).getbbox()
            if not bb:
                continue
            for cx in range(0, nw, 2):
                for cy in range(0, nh, 2):
                    if a.getpixel((i * nw + cx, reach_row * nh + cy)) > 40:
                        d = ((cx - px * sc) ** 2 + (cy - py * sc) ** 2) ** .5
                        if d > best:
                            best = d
        meta["reach"] = round(best, 1)
    if anchors:
        # centre of the drawn pixels of the whole clip, for each direction row
        cs = []
        for r in range(rows):
            xs, ys = [], []
            for i in range(len(take)):
                bb = a.crop((i * nw, r * nh, (i + 1) * nw, (r + 1) * nh)).getbbox()
                if not bb:
                    continue
                # centre of the drawn pixels of each non-empty frame, inside its cell
                xs.append((bb[0] + bb[2]) / 2.0)
                ys.append((bb[1] + bb[3]) / 2.0)
            if xs:
                cs.append([round(sum(xs) / len(xs), 1), round(sum(ys) / len(ys), 1)])
            else:
                cs.append([round(px * sc, 1), round(py * sc, 1)])
        meta["ac"] = cs
    print("%-16s %4dx%-4d cells %2d x%d  %5.0f KB" % (id, nw, nh, len(take), rows, os.path.getsize(p) / 1024.0))
    return meta


def decal(id, path, size, pivot):
    im = Image.open(os.path.join(SRC, path)).convert("RGBA")
    im = im.resize(size, Image.LANCZOS)
    os.makedirs(OUT, exist_ok=True)
    p = os.path.join(OUT, id + ".png")
    im.quantize(colors=128, method=Image.FASTOCTREE, dither=Image.NONE).save(p, optimize=True)
    print("%-16s %4dx%-4d decal      %5.0f KB" % (id, size[0], size[1], os.path.getsize(p) / 1024.0))
    return {"file": "assets/fx/sova/%s.png" % id, "fw": size[0], "fh": size[1], "frames": 1, "fps": 1,
            "loop": False, "rows": 1, "px": pivot[0], "py": pivot[1], "static": True}


def main():
    d = {}
    # --- weapon trails and hit sparks (Effects Sampler: 8 directions, knight feet pivot 116,206) ---
    d["trail_steel"] = sheet("trail_steel", ES + "knight_attack_trail_steel/effect.png", 232, 246, 6, 8, 12, False, (116, 206), reach_row=2)
    d["trail_fire"] = sheet("trail_fire", ES + "knight_attack2_trail_fire/effect.png", 232, 246, 6, 8, 12, False, (116, 206), reach_row=2)
    d["spark_steel"] = sheet("spark_steel", ES + "knight_attack_spark_steel/effect.png", 232, 246, 6, 8, 12, False, (116, 206), anchors=True)
    d["spark_fire"] = sheet("spark_fire", ES + "knight_attack2_spark_fire/effect.png", 232, 246, 6, 8, 12, False, (116, 206), anchors=True)
    # --- blood splash ---
    d["blood_splash"] = sheet("blood_splash", BL + "blood_splash_medium/effect.png", 188, 179, 6, 1, 18, False, (75, 76))
    d["blood_pierce"] = sheet("blood_pierce", BL + "blood-pierce-spurt/effect.png", 320, 134, 6, 1, 18, False, (37, 62.9))
    d["blood_drops"] = sheet("blood_drops", BL + "blood_droplets/effect.png", 203, 170, 18, 1, 18, False, (84, 119), step=2, maxcell=128)
    # --- hits, bursts, pickups, charge ---
    d["sparks_burst"] = sheet("sparks_burst", AM + "sparks_burst/effect.png", 256, 256, 6, 1, 14, False, (63, 131))
    d["ember_burst"] = sheet("ember_burst", AM + "ember_burst/effect.png", 256, 256, 6, 1, 12, False, (128, 217))
    d["dust_swirl"] = sheet("dust_swirl", AM + "dust_swirl/effect.png", 256, 280, 8, 1, 12, True, (128, 253), maxcell=144)
    d["steam_vent"] = sheet("steam_vent", AM + "steam_vent/effect.png", 256, 320, 8, 1, 10, True, (128, 299), maxcell=128)
    d["pickup_burst"] = sheet("pickup_burst", ES + "pickup-burst/effect.png", 256, 256, 6, 1, 16, False, (128, 128))
    d["ripple"] = sheet("ripple", ES + "ripple-medium/effect.png", 160, 160, 8, 1, 10, True, (80, 80))
    d["energy_burst"] = sheet("energy_burst", SP + "energy_burst/effect.png", 600, 600, 6, 1, 12, False, (300, 300), maxcell=260)
    # --- spawns ---
    d["teleport_in"] = sheet("teleport_in", ES + "teleport_in_cyan/effect.png", 272, 335, 8, 1, 12, False, (135, 269), maxcell=240)
    d["spectral_spawn"] = sheet("spectral_spawn", HA + "spectral_spawn/effect.png", 331, 523, 6, 1, 12, False, (182.5, 493), maxcell=230)
    # --- spell, magic and ground effects ---
    d["fire_explosion"] = sheet("fire_explosion", ES + "fire_explosion_medium/effect.png", 325, 320, 12, 1, 16, False, (169, 198.4), maxcell=230)
    d["frost_explosion"] = sheet("frost_explosion", MG + "frost_explosion_medium/effect.png", 299, 254, 11, 1, 16, False, (149, 177.4), maxcell=230)
    d["portal_open"] = sheet("portal_open", MG + "portal_arcane_open/effect.png", 322, 184, 8, 1, 12, False, (161, 92), maxcell=200)
    d["portal_loop"] = sheet("portal_loop", MG + "portal_arcane_loop/effect.png", 322, 184, 24, 1, 12, True, (161, 92), maxcell=200, step=2)
    d["portal_close"] = sheet("portal_close", MG + "portal_arcane_close/effect.png", 322, 184, 8, 1, 12, False, (161, 92), maxcell=200)
    d["fire_nova"] = sheet("fire_nova", PT + "fire_nova_8/effect.png", 612, 506, 15, 1, 12, False, (306, 253), maxcell=240)
    d["fire_tornado"] = sheet("fire_tornado", TN + "fire_tornado/effect.png", 320, 448, 12, 1, 12, True, (160, 425), maxcell=210)
    d["lightning"] = sheet("lightning", WE + "lightning_strike/effect.png", 320, 672, 6, 1, 14, False, (161, 617), maxcell=380)
    d["ghost_mist"] = sheet("ghost_mist", HA + "ghost_mist/effect.png", 376, 349, 12, 1, 12, False, (185, 178), maxcell=220)
    d["necrotic"] = sheet("necrotic", HA + "necrotic/impact.png", 304, 304, 8, 1, 16, False, (152, 152), maxcell=200)
    d["wind_gust"] = sheet("wind_gust", WE + "wind_gust/gust_dirs.png", 382, 382, 8, 8, 12, True, (191, 191), maxcell=132)
    # --- projectiles ---
    d["fire_fly"] = sheet("fire_fly", PR + "fire/flight.png", 140, 113, 6, 8, 12, True, (70, 56.5))
    d["fire_impact"] = sheet("fire_impact", PR + "fire/impact.png", 304, 304, 7, 1, 18, False, (152, 152), maxcell=190)
    d["shadow_orb"] = sheet("shadow_orb", SP + "shadow_orb/effect.png", 256, 256, 6, 1, 12, True, (128, 128), maxcell=160)
    d["frost_cast"] = sheet("frost_cast", SP + "frost/cast.png", 304, 304, 6, 1, 12, False, (152, 152), maxcell=190)
    # --- ground decals (Ground Decals Sampler) ---
    d["decal_scorch"] = decal("decal_scorch", GD + "decals/scorch-and-craters/scorch-mark-embers/scorch-mark-embers_384.png", (176, 132), (88, 66))
    d["decal_cracks"] = decal("decal_cracks", GD + "decals/cracks/ground-cracks-fine/ground-cracks-fine_448.png", (176, 88), (88, 44))
    d["decal_blood"] = decal("decal_blood", GD + "decals/blood/blood-pool/blood-pool_320.png", (176, 106), (88, 53))
    d["decal_rune"] = decal("decal_rune", GD + "decals/magic-circles/rune-circle-violet-burned/rune-circle-violet-burned_320.png", (176, 141), (88, 70))
    d["decal_frost"] = decal("decal_frost", GD + "decals/frost/frost-patch/frost-patch_320.png", (184, 123), (92, 61))
    with open(DATA_JS, "w") as f:
        f.write("/* Sova Digital effect sheets, built by tools/build_sovafx.py. Do not edit by hand. */\n")
        f.write("window.SOVAFX_DATA = " + json.dumps(d, separators=(",", ":")) + ";\n")
    tot = sum(os.path.getsize(os.path.join(OUT, x["file"].split("/")[-1])) for x in d.values())
    print("wrote %d sheets, %.2f MB total" % (len(d), tot / 1e6))


if __name__ == "__main__":
    main()
