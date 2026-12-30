#!/usr/bin/env python3
"""Build the knockback boon icon in the Shikashi Fantasy Icons art style.

The 32x32 icon reuses the outline, burst shape and palette of the pack's
"Fist hit" cell (assets/icons/boons/ruin.png) shifted to the right, with
hand-placed push streaks drawn from the same palette. CC BY 4.0, credit
Matt Firth (shikashipx) and game-icons.net. See CREDITS.md.
"""
import os
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, "assets", "icons", "boons", "ruin.png")
OUT = os.path.join(ROOT, "assets", "icons", "boons", "knockback.png")
OUTLINE = (23, 17, 26, 255)
GOLD = (255, 186, 92, 255)
LIGHT = (255, 228, 166, 255)
RUST = (168, 86, 42, 255)


def main():
    src = Image.open(SRC).convert("RGBA")
    out = Image.new("RGBA", (32, 32), (0, 0, 0, 0))
    # Impact burst shifted right, keeping the pack cell's pixels intact.
    out.alpha_composite(src, (4, 0))

    def px(x, y, col):
        if 0 <= x < 32 and 0 <= y < 32:
            out.putpixel((x, y), col)

    # Three speed streaks trailing left from the impact, with dark outline.
    lines = [(9, 3, 12), (16, 2, 14), (23, 4, 11)]
    for y, x0, x1 in lines:
        for x in range(x0, x1 + 1):
            px(x, y - 1, OUTLINE)
            px(x, y + 1, OUTLINE)
        for x in range(x0, x1 + 1):
            px(x, y, GOLD)
        for x in range(x0 + 2, x1):
            px(x, y, LIGHT if y != 16 else GOLD)
        # Arrowhead on the left end, pointing back to the attacker.
        px(x0 - 1, y, OUTLINE)
        px(x0, y - 1, OUTLINE)
        px(x0, y + 1, OUTLINE)
        px(x0, y, RUST)
    out.save(OUT, optimize=True)
    print("wrote", os.path.relpath(OUT, ROOT), out.size)


if __name__ == "__main__":
    main()
