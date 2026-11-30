"""List every character with MATH size variants / assembly parts, per font,
with how many extra glyphs and WOFF bytes they pull in."""
import sys, json
from fontTools.ttLib import TTFont
from fontmeasure import *

def constructions(font):
    math = font['MATH'].table.MathVariants
    res = {}
    for cov, cons in ((math.VertGlyphCoverage, math.VertGlyphConstruction),
                      (math.HorizGlyphCoverage, math.HorizGlyphConstruction)):
        if not cov: continue
        for g, c in zip(cov.glyphs, cons):
            s = res.setdefault(g, set())
            for v in c.MathGlyphVariantRecord: s.add(v.VariantGlyph)
            if c.GlyphAssembly:
                for p in c.GlyphAssembly.PartRecords: s.add(p.glyph)
    return res

out = {}
for fk in sys.argv[1:]:
    font = TTFont(os.path.join(ASSETS, FONTS[fk]))
    cmap = font.getBestCmap()
    cons = constructions(font)
    rows = []
    base0 = woff_size(fk, [0x20])[0]; base0n = woff_size(fk, [0x20], True)[0]
    for cp, g in sorted(cmap.items()):
        if g in cons:
            extra = cons[g] - {g}
            s, n = woff_size(fk, [0x20, cp]); s2, n2 = woff_size(fk, [0x20, cp], True)
            # bytes due to MATH closure, minus the MATH table's fixed overhead
            rows.append((cp, len(extra), (s - s2) - (base0 - base0n)))
    out[fk] = rows
    print(fk, len(rows), file=sys.stderr)
json.dump(out, open('variants.json', 'w'))
