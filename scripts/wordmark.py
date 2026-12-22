"""Draws the custom Devanira wordmark and prepares the app fonts.

Letterforms start from Manrope Bold (SIL Open Font License). The dot of the "i"
is replaced by the Continuum bar and the spacing is set by hand, so the result
is a drawing, not live text. Needs: pip install fonttools brotli
Run from the repository root: python3 scripts/wordmark.py
"""
import json
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.pens.boundsPen import BoundsPen

source = "node_modules/@fontsource-variable/%s/files/%s-latin-wght-normal.woff2"
font = instantiateVariableFont(TTFont(source % ("manrope", "manrope")), {"wght": 700})
glyphs, cmap = font.getGlyphSet(), font.getBestCmap()
# Extra units between a letter and the one after it: round pairs sit closer.
kern = {"de": -10, "ev": -16, "va": -18, "an": 0, "ni": 2, "ir": 2, "ra": -14}
word, x, parts, bar = "devanira", 0, [], None
for i, c in enumerate(word):
    name = cmap[ord("ı")] if c == "i" and ord("ı") in cmap else cmap[ord(c)]
    pen = SVGPathPen(glyphs, ntos=lambda v: ("%.1f" % v).rstrip("0").rstrip("."))
    glyphs[name].draw(TransformPen(pen, (1, 0, 0, -1, x, 0)))
    parts.append(pen.getCommands())
    if c == "i":
        box = BoundsPen(glyphs); glyphs[name].draw(box)
        x0, _, x1, top = box.bounds
        bar = {"x": x + x0, "width": x1 - x0, "xheight": top}
    x += glyphs[name].width + kern.get(word[i : i + 2], 0)
box = BoundsPen(glyphs); glyphs[cmap[ord("d")]].draw(box)
json.dump({"path": "".join(parts), "width": x, "ascender": box.bounds[3], "left": box.bounds[0], "bar": bar},
          open("design/wordmark.json", "w"))

# Static-named variable fonts for Flutter, which cannot read woff2.
for family, slug, out in [("manrope", "manrope", "Manrope"), ("inter", "inter", "Inter")]:
    f = TTFont(source % (family, slug)); f.flavor = None
    f.save("mobile/assets/%s.ttf" % out)
