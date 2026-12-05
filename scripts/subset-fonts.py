#!/usr/bin/env python3
"""Build the usage-based font subsets in packages/fonts/subsets/.

Each math font listed in packages/fonts/src/fonts.json, whose source file is
in assets/, is split into one font file per group in
packages/opentype/src/glyph-groups.json. See
https://github.com/math-blocks/math-blocks/issues/696.

Each subset is written as WOFF (<group>.woff), which holds the same tables as
raw OpenType, zlib-compressed, so it's smaller to download. See
https://github.com/math-blocks/math-blocks/issues/871.

It also writes packages/fonts/src/fonts.generated.ts, which lists each font's
folder as a TypeScript `as const` array. TypeScript widens strings imported
from JSON to `string`, so this file is what gives @math-blocks/fonts its
FontFolder union type.

Usage:
    pip install -r scripts/requirements.txt
    python3 scripts/subset-fonts.py          # rebuild the subsets and fonts.generated.ts
    python3 scripts/subset-fonts.py --check  # fail if either is stale
    python3 scripts/subset-fonts.py --font assets/SomervilleMathVF.ttf --out /tmp/out
        # subset one font file into a folder, without touching fonts.json's subsets

Variable fonts (those with an fvar table) keep everything that varies their
glyphs and MATH values: fvar, avar, gvar, HVAR and STAT, GDEF (whose item
variation store holds the MATH value deltas), and GSUB with only the rvrn
feature, whose feature variations swap glyph designs over parts of the axes.
Every font drops GPOS and BASE, which math-blocks doesn't read, and static fonts
also drop GSUB and GDEF. scripts/subset_fonts_test.py checks the variable fonts'
subsets against the originals.

The subsets are modified versions of the original fonts, so they're renamed
(STIX's license requires a modified version to carry a different name, and the
GUST Font License used by Latin Modern and TeX Gyre asks for it). The
copyright, trademark and license entries in each font's name table are kept.
"""

import argparse
import filecmp
import json
import os
import re
import sys
import tempfile

from fontTools import subset
from fontTools.ttLib import TTFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ASSETS = os.path.join(ROOT, 'assets')
GROUPS_FILE = os.path.join(ROOT, 'packages', 'opentype', 'src', 'glyph-groups.json')
FONTS_PACKAGE = os.path.join(ROOT, 'packages', 'fonts')
FONTS_FILE = os.path.join(FONTS_PACKAGE, 'src', 'fonts.json')
OUT_DIR = os.path.join(FONTS_PACKAGE, 'subsets')
OUT_DIR_NAME = os.path.relpath(OUT_DIR, ROOT)
GENERATED_TS = os.path.join(FONTS_PACKAGE, 'src', 'fonts.generated.ts')
GENERATED_TS_NAME = os.path.relpath(GENERATED_TS, ROOT)



def load_fonts():
    """Return {source font file in assets/: (folder in the subsets folder,
    letter used in the subset's font name, source name)}, from fonts.json.

    The folders are named after the source fonts so they're easy to find; the
    fonts inside are renamed (see the module docstring), so their names don't
    use the source names."""
    with open(FONTS_FILE, encoding='utf-8') as f:
        data = json.load(f)
    return {font['source']: (font['folder'], font['letter'], font['name'])
            for font in data['fonts']}



# Name table entries that identify the font. They're all replaced; everything
# else (copyright, trademark, license, version, ...) is kept as is. 25 is a
# variable font's PostScript name prefix for its named instances.
NAME_IDS_TO_REPLACE = {1, 2, 3, 4, 6, 16, 17, 18, 21, 22, 25}

CODE_POINT = re.compile(r'^U\+([0-9A-F]{4,6})(?:-U\+([0-9A-F]{4,6}))?$')


def load_groups():
    """Return [(group name, sorted code points)], checking the file's format
    and that no code point belongs to more than one group."""
    errors = []

    def reject_duplicate_keys(pairs):
        # JSON parsers keep only the last of two identical keys, so a repeated
        # entry would silently replace the earlier one's description.
        keys = [key for key, _ in pairs]
        for key in sorted({k for k in keys if keys.count(k) > 1}):
            errors.append(f'duplicate key {key!r}')
        return dict(pairs)

    with open(GROUPS_FILE, encoding='utf-8') as f:
        data = json.load(f, object_pairs_hook=reject_duplicate_keys)

    groups = []
    owner = {}
    for group in data['groups']:
        name = group['name']
        code_points = set()
        for entry, description in group['codePoints'].items():
            if not isinstance(description, str) or not description.strip():
                errors.append(f'{name}: {entry!r} needs a description')
            m = CODE_POINT.match(entry)
            if not m:
                errors.append(f'{name}: invalid entry {entry!r}')
                continue
            start = int(m.group(1), 16)
            end = int(m.group(2), 16) if m.group(2) else start
            if end < start:
                errors.append(f'{name}: range {entry!r} ends before it starts')
            code_points.update(range(start, end + 1))
        for cp in sorted(code_points):
            if cp in owner:
                errors.append(f'U+{cp:04X} is in both {owner[cp]!r} and {name!r}')
            owner[cp] = name
        groups.append((name, sorted(code_points)))

    if errors:
        sys.exit('glyph-groups.json is invalid:\n  ' + '\n  '.join(errors))
    return groups


def subset_options(variable=False):
    options = subset.Options()
    # math-blocks reads neither GPOS nor BASE: the typesetter takes its
    # baselines and shifts from MATH. (fontTools also can't read Somerville
    # Math's BASE, whose horizontal axis's base script list is truncated.)
    # FFTM is FontForge's timestamp table, which fontTools can't subset.
    options.drop_tables += ['GPOS', 'BASE', 'FFTM']
    if variable:
        # Keep GSUB's rvrn feature, with its feature variations, and GDEF,
        # whose item variation store the MATH table's device tables point into.
        # fontTools keeps the glyphs rvrn substitutes, and remaps the MATH
        # table's variation indices when it prunes the store.
        options.layout_features = ['rvrn']
    else:
        options.layout_features = []  # math-blocks doesn't read GSUB
        options.drop_tables += ['GSUB', 'GDEF']
    options.notdef_outline = True  # keep the .notdef glyph's outline
    options.name_IDs = ['*']  # keep every name record; identifying ones are replaced below
    options.name_languages = ['*']
    options.ignore_missing_unicodes = True  # not every font has every character
    return options


def name_references(font):
    """Return (object, attribute) for each name ID that fvar and STAT refer to:
    axis names, named instances' subfamily and PostScript names, and STAT's
    axis and value names."""
    refs = []
    if 'fvar' in font:
        fvar = font['fvar']
        refs += [(axis, 'axisNameID') for axis in fvar.axes]
        for instance in fvar.instances:
            refs.append((instance, 'subfamilyNameID'))
            refs.append((instance, 'postscriptNameID'))
    if 'STAT' in font:
        stat = font['STAT'].table
        refs.append((stat, 'ElidedFallbackNameID'))
        if stat.DesignAxisRecord:
            refs += [(axis, 'AxisNameID') for axis in stat.DesignAxisRecord.Axis]
        if stat.AxisValueArray:
            refs += [(value, 'ValueNameID') for value in stat.AxisValueArray.AxisValue]
    return refs


def prepare_variable_names(font):
    """Keep fvar's and STAT's names readable after rename() replaces the
    identifying name IDs.

    A named instance or STAT entry can point at name ID 2 or 17, as both
    fonts' Regular instances do. rename() replaces those with the subset's
    group name, so copy them to new IDs first. The instances' PostScript names
    are dropped: they're optional, and they start with the source font's
    name."""
    name = font['name']
    refs = name_references(font)
    instance_ps_ids = set()
    for obj, attr in refs:
        if attr == 'postscriptNameID':
            if getattr(obj, attr) not in (None, 0xFFFF):
                instance_ps_ids.add(getattr(obj, attr))
            setattr(obj, attr, 0xFFFF)

    moved = {}
    next_id = max([255] + [r.nameID for r in name.names]) + 1
    for obj, attr in refs:
        old = getattr(obj, attr)
        if old not in NAME_IDS_TO_REPLACE | {10}:
            continue
        if old not in moved:
            moved[old] = next_id
            for record in [r for r in name.names if r.nameID == old]:
                name.setName(record.toUnicode(), next_id,
                             record.platformID, record.platEncID, record.langID)
            next_id += 1
        setattr(obj, attr, moved[old])

    still_used = {getattr(obj, attr) for obj, attr in refs}
    name.names = [r for r in name.names
                  if r.nameID not in instance_ps_ids - still_used]


def rename(font, letter, group, source_name):
    family = f'MathBlocks Math {letter}'
    style = group.replace('-', ' ').title()
    full = f'{family} {style}'
    ps_name = f'MathBlocksMath{letter}-{style.replace(" ", "")}'
    description = (
        f'Subset of {source_name} containing the "{group}" glyph group, '
        'made for math-blocks (https://github.com/math-blocks/math-blocks).'
    )

    name = font['name']
    name.names = [r for r in name.names if r.nameID not in NAME_IDS_TO_REPLACE | {10}]
    for name_id, value in (
        (1, family),
        (2, style),
        (3, f'{ps_name};math-blocks'),
        (4, full),
        (6, ps_name),
        (10, description),
    ):
        name.setName(value, name_id, 3, 1, 0x409)  # Windows, Unicode BMP, en-US
        name.setName(value, name_id, 1, 0, 0)  # Macintosh, Roman, English
    if 'fvar' in font:
        prefix = ps_name.split('-')[0]
        name.setName(prefix, 25, 3, 1, 0x409)
        name.setName(prefix, 25, 1, 0, 0)

    # A TrueType font is named only by its name table.
    if 'CFF ' not in font:
        return
    cff = font['CFF '].cff
    cff.fontNames = [ps_name]
    top_dict = cff.topDictIndex[0]
    top_dict.FullName = full
    top_dict.FamilyName = family


def subset_font(source_path, code_points, letter, group, source_name):
    """Return the subset of the font at source_path holding code_points (and
    every glyph they need), renamed for group. It isn't saved."""
    # recalcTimestamp=False keeps head.modified, so rebuilds are identical.
    font = TTFont(source_path, recalcTimestamp=False)
    variable = 'fvar' in font
    subsetter = subset.Subsetter(subset_options(variable))
    subsetter.populate(unicodes=code_points)
    subsetter.subset(font)
    if variable:
        prepare_variable_names(font)
    rename(font, letter, group, source_name)
    return font


def build_font(source_path, font_dir, letter, source_name, groups):
    """Write one WOFF subset per group of the font at source_path into
    font_dir, and return their paths."""
    os.makedirs(font_dir, exist_ok=True)
    written = []
    for group, code_points in groups:
        font = subset_font(source_path, code_points, letter, group, source_name)
        font.flavor = 'woff'
        path = os.path.join(font_dir, f'{group}.woff')
        font.save(path)
        written.append(path)
    return written


def build(out_dir):
    groups = load_groups()
    written = []
    for source, (folder, letter, source_name) in load_fonts().items():
        font_dir = os.path.join(out_dir, folder)
        for path in build_font(os.path.join(ASSETS, source), font_dir, letter,
                               source_name, groups):
            written.append(os.path.relpath(path, out_dir))
    return written


def generated_ts():
    """Return the contents of fonts.generated.ts, formatted as oxfmt formats
    it so that `pnpm format:check` passes."""
    with open(FONTS_FILE, encoding='utf-8') as f:
        folders = [font['folder'] for font in json.load(f)['fonts']]
    lines = [
        '// Generated by scripts/subset-fonts.py from fonts.json. Don\'t edit it by',
        '// hand: change fonts.json and run `python3 scripts/subset-fonts.py`.',
        '',
        '/** The folder in `subsets/` of each font in fonts.json, in order. */',
        'export const FONT_FOLDERS = [',
        *[f"  '{folder}'," for folder in folders],
        '] as const;',
        '',
    ]
    return '\n'.join(lines)


def main():
    parser = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    parser.add_argument('--check', action='store_true',
                        help='rebuild into a temporary folder and fail if the subsets differ')
    parser.add_argument('--font', metavar='PATH',
                        help='subset only this font file, into --out, for trying out a font '
                             'before adding it to fonts.json')
    parser.add_argument('--out', metavar='DIR', help='the folder for --font\'s subsets')
    parser.add_argument('--letter',
                        help='the letter in --font\'s subsets\' names (default: Z)')
    args = parser.parse_args()

    if not args.font and (args.out or args.letter):
        parser.error('--out and --letter only work with --font')
    if args.font:
        if not args.out or args.check:
            parser.error('--font needs --out, and can\'t be used with --check')
        source_name = TTFont(args.font, lazy=True)['name'].getBestFamilyName()
        total = 0
        for path in build_font(args.font, args.out, args.letter or 'Z', source_name, load_groups()):
            size = os.path.getsize(path)
            total += size
            print(f'{path} ({size:,} bytes)')
        print(f'total: {total:,} bytes')
        return

    if not args.check:
        for path in build(OUT_DIR):
            print(os.path.join(OUT_DIR_NAME, path))
        with open(GENERATED_TS, 'w', encoding='utf-8', newline='\n') as f:
            f.write(generated_ts())
        print(GENERATED_TS_NAME)
        return

    ts_stale = True
    if os.path.exists(GENERATED_TS):
        with open(GENERATED_TS, encoding='utf-8') as f:
            ts_stale = f.read() != generated_ts()

    with tempfile.TemporaryDirectory() as tmp:
        written = build(tmp)
        stale = [p for p in written
                 if not os.path.exists(os.path.join(OUT_DIR, p))
                 or not filecmp.cmp(os.path.join(tmp, p), os.path.join(OUT_DIR, p), shallow=False)]
    expected = set(written)
    # Any other file, such as an .otf subset from an earlier version of this
    # script, wasn't built by it.
    extra = [os.path.relpath(os.path.join(d, f), OUT_DIR)
             for d, _, files in os.walk(OUT_DIR) for f in files]
    extra = [p for p in extra if p not in expected]
    if stale or extra or ts_stale:
        for p in stale:
            print(f'out of date: {OUT_DIR_NAME}/{p}')
        for p in extra:
            print(f'not built by this script: {OUT_DIR_NAME}/{p}')
        if ts_stale:
            print(f'out of date: {GENERATED_TS_NAME}')
        sys.exit('Run `python3 scripts/subset-fonts.py` and commit the result.')
    print(f'{OUT_DIR_NAME}/ and {GENERATED_TS_NAME} are up to date '
          f'({len(written)} subset files).')


if __name__ == '__main__':
    main()
