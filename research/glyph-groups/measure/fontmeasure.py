"""Helpers for measuring candidate glyph-group subsets.

Uses subset_font() from scripts/subset-fonts.py on the
feature/1040-subset-variable-fonts branch (PR #1062), copied next to this file
as subset_fonts_pr.py (see README.md), so the subsets are built exactly as the real build
would build them (same options, same renaming, variable fonts supported).
"""

import importlib.util
import io
import os
import re

from fontTools import subset

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.environ.get('MB_REPO', os.path.dirname(os.path.dirname(os.path.dirname(HERE))))
# Prefer the repo's own script once it has subset_font() (PR #1062);
# otherwise a copy of that PR's script saved next to this file.
_script = os.path.join(REPO, 'scripts', 'subset-fonts.py')
if 'def subset_font(' not in open(_script, encoding='utf-8').read():
    _script = os.path.join(HERE, 'subset_fonts_pr.py')
spec = importlib.util.spec_from_file_location('subset_fonts_pr', _script)
sf = importlib.util.module_from_spec(spec)
spec.loader.exec_module(sf)

ASSETS = os.path.join(REPO, 'assets')

FONTS = {
    'STIX': 'STIX2Math.otf',
    'LM': 'latinmodern-math.otf',
    'Penn': 'PennstanderMath-Regular.otf',
    'PennVF': 'PennstanderMathVF.ttf',
    'Somer': 'SomervilleMathVF.ttf',
}

CP = re.compile(r'^U\+([0-9A-F]{4,6})(?:-U\+([0-9A-F]{4,6}))?$')


def parse_cps(entries):
    """entries: iterable of 'U+XXXX' / 'U+XXXX-U+YYYY' strings, or ints."""
    out = set()
    for e in entries:
        if isinstance(e, int):
            out.add(e)
            continue
        m = CP.match(e)
        if not m:
            raise ValueError(e)
        a = int(m.group(1), 16)
        b = int(m.group(2), 16) if m.group(2) else a
        out.update(range(a, b + 1))
    return sorted(out)


_cache = {}


def woff_size(font_key, code_points, drop_math=False):
    """WOFF size in bytes of the subset of font_key holding code_points.
    drop_math=True also drops the MATH table, so its size variants and
    assembly parts aren't pulled in (for measuring how much they cost)."""
    key = (font_key, tuple(code_points), drop_math)
    if key in _cache:
        return _cache[key]
    path = os.path.join(ASSETS, FONTS[font_key])
    if drop_math:
        orig = sf.subset_options

        def opts(variable=False):
            o = orig(variable)
            o.drop_tables += ['MATH']
            return o
        sf.subset_options = opts
        try:
            font = sf.subset_font(path, list(code_points), 'Z', 'measure', font_key)
        finally:
            sf.subset_options = orig
    else:
        font = sf.subset_font(path, list(code_points), 'Z', 'measure', font_key)
    n_glyphs = len(font.getGlyphOrder())
    font.flavor = 'woff'
    buf = io.BytesIO()
    font.save(buf)
    res = (len(buf.getvalue()), n_glyphs)
    _cache[key] = res
    return res
