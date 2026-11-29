#!/usr/bin/env python3
"""Check whether a math font works with math-blocks.

For each font file given, it reports:

1. the outline format: CFF, CFF2 or TrueType glyf;
2. for CFF and CFF2, whether the font is CID-keyed, how many global and local
   subroutines it has, and whether any glyph uses flex operators;
3. which cmap subtables it has, and whether one is platform 3, encoding 10;
4. what's in the MATH table, including any NULL Coverage offsets;
5. which code points in packages/opentype/src/glyph-groups.json it's missing,
   by group (U+1D455 is ignored: Unicode reserves it, and the math-italic h is
   U+210E);
6. which glyphs parse() from @math-blocks/opentype can't read: the glyph of
   every group code point, plus its size variants and assembly parts;
7. its copyright, licence and licence URL (name table entries 0, 13 and 14),
   including any Reserved Font Name.

Items 1-5 and 7 use fontTools. Item 6 runs scripts/check-font/parser-check.ts
with Node, so it tests the parser's current source. See
https://github.com/math-blocks/math-blocks/issues/809.

Usage:
    pip install -r scripts/requirements.txt
    pnpm install
    pnpm check-font path/to/font.otf [more fonts...]
    python3 scripts/check-font.py [--json] [--verbose] [--no-parser] font.otf [...]

It exits with status 1 if parse() fails for any font or any glyph, and 0
otherwise. The other findings are information: whether they rule a font out
depends on what the parser supports at the time.

The tests are in scripts/test_check_font.py: python3 -m unittest discover scripts
"""

import argparse
import collections
import importlib.util
import json
import os
import re
import subprocess
import sys

from fontTools.misc.psCharStrings import calcSubrBias
from fontTools.ttLib import TTFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PARSER_CHECK = os.path.join(ROOT, 'scripts', 'check-font', 'run-parser-check.mjs')

# Unicode reserves U+1D455, the slot the math-italic h would have; U+210E is
# used instead. glyph-groups.json includes it as part of a range.
IGNORED_CODE_POINTS = {0x1D455}

FLEX_OPERATORS = {'flex', 'flex1', 'hflex', 'hflex1'}

# How many glyph names to list as examples.
MAX_EXAMPLES = 10

# How many parser errors to list without --verbose.
MAX_ERRORS = 20


def load_groups():
    """Return [(group name, sorted code points)] from glyph-groups.json, read
    by subset-fonts.py's own loader so both scripts agree on the groups."""
    spec = importlib.util.spec_from_file_location(
        'subset_fonts', os.path.join(ROOT, 'scripts', 'subset-fonts.py'))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module.load_groups()


def u(cp):
    return f'U+{cp:04X}'


# 1 and 2: outlines and CFF details


def outline_format(font):
    if 'CFF ' in font:
        return 'CFF'
    if 'CFF2' in font:
        return 'CFF2'
    if 'glyf' in font:
        return 'TrueType glyf'
    return 'none'


class SubrScanner:
    """Works out which operators a charstring runs, following the local and
    global subroutines it calls."""

    def __init__(self):
        self._cache = {}

    def operators(self, charstring, private=None):
        """`private` is the Private dict whose local subroutines `callsubr`
        refers to. It's the glyph's, even inside a global subroutine, which
        has no Private dict of its own, so it's passed down from the glyph."""
        if private is None:
            private = charstring.private
        # A subroutine can run different local subroutines depending on the
        # glyph that calls it (in a CID-keyed font), so the cache is keyed on
        # both.
        key = (id(charstring), id(private))
        if key in self._cache:
            return self._cache[key]
        # Guards against a subroutine that (wrongly) calls itself.
        self._cache[key] = frozenset()
        charstring.decompile()
        program = charstring.program
        ops = set()
        for i, token in enumerate(program):
            if not isinstance(token, str):
                continue
            ops.add(token)
            if token in ('callsubr', 'callgsubr') and i > 0 \
                    and isinstance(program[i - 1], int):
                if token == 'callsubr':
                    subrs = getattr(private, 'Subrs', None)
                else:
                    subrs = charstring.globalSubrs
                if subrs is None:
                    continue
                index = program[i - 1] + calcSubrBias(subrs)
                if 0 <= index < len(subrs):
                    ops |= self.operators(subrs[index], private)
        result = frozenset(ops)
        self._cache[key] = result
        return result


def used_glyphs(font, groups):
    """Return the names of the glyphs math-blocks uses: those of the group
    code points, plus their size variants and assembly parts. These are the
    glyphs the parser check reads."""
    cmap = font.getBestCmap() or {}
    base = {cmap[cp] for _, code_points in groups for cp in code_points
            if cp in cmap}
    used = set(base)
    variants = font['MATH'].table.MathVariants if 'MATH' in font else None
    for prefix in ('Vert', 'Horiz'):
        cov = getattr(variants, f'{prefix}GlyphCoverage', None)
        if cov is None:
            continue
        constructions = getattr(variants, f'{prefix}GlyphConstruction') or []
        for glyph, c in zip(cov.glyphs, constructions):
            if glyph not in base:
                continue
            used.update(r.VariantGlyph for r in c.MathGlyphVariantRecord or [])
            if c.GlyphAssembly is not None:
                used.update(r.glyph for r in c.GlyphAssembly.PartRecords)
    return used


def cff_details(font, table_tag, used):
    cff = font[table_tag].cff
    top = cff.topDictIndex[0]
    char_strings = top.CharStrings

    cid_keyed = hasattr(top, 'ROS')
    if hasattr(top, 'FDArray'):
        privates = [fd.Private for fd in top.FDArray]
    else:
        privates = [top.Private]
    local_subrs = sum(len(getattr(p, 'Subrs', None) or []) for p in privates)

    scanner = SubrScanner()
    flex_glyphs = []
    gsubr_glyphs = 0
    for name in font.getGlyphOrder():
        charstring = char_strings[name]
        ops = scanner.operators(charstring)
        if ops & FLEX_OPERATORS:
            flex_glyphs.append(name)
        # Only the glyph's own program, not its subroutines', so this counts
        # glyphs that call a global subroutine directly.
        if 'callgsubr' in charstring.program:
            gsubr_glyphs += 1

    return {
        'cidKeyed': cid_keyed,
        'fdCount': len(top.FDArray) if hasattr(top, 'FDArray') else 0,
        'globalSubrs': len(cff.GlobalSubrs),
        'glyphsCallingGlobalSubrs': gsubr_glyphs,
        'localSubrs': local_subrs,
        'flexGlyphCount': len(flex_glyphs),
        'flexGlyphExamples': flex_glyphs[:MAX_EXAMPLES],
        # Flex glyphs among the ones math-blocks uses.
        'usedFlexGlyphs': [g for g in flex_glyphs if g in used],
    }


# 3: cmap


def cmap_details(font):
    if 'cmap' not in font:
        return {'subtables': [], 'hasPlatform3Encoding10': False}
    tables = font['cmap'].tables
    return {
        'subtables': [
            {'platform': t.platformID, 'encoding': t.platEncID, 'format': t.format}
            for t in tables
        ],
        'hasPlatform3Encoding10': any(
            t.platformID == 3 and t.platEncID == 10 for t in tables),
    }


# 4: MATH


def math_details(font):
    if 'MATH' not in font:
        return None
    table = font['MATH'].table

    null_offsets = []

    def present(owner, owner_name, attr):
        value = getattr(owner, attr, None)
        if value is None:
            null_offsets.append(f'{owner_name}.{attr}')
        return value

    constants = present(table, 'MATH', 'MathConstants')
    nonzero = total = 0
    if constants is not None:
        for conv in constants.getConverters():
            value = getattr(constants, conv.name)
            value = getattr(value, 'Value', value)
            total += 1
            nonzero += value != 0

    counts = {
        'italicCorrections': 0,
        'topAccentAttachments': 0,
        'mathKernGlyphs': 0,
        'extendedShapes': 0,
        'vertConstructions': 0,
        'vertGlyphsWithVariants': 0,
        'vertVariants': 0,
        'vertAssemblies': 0,
        'horizConstructions': 0,
        'horizGlyphsWithVariants': 0,
        'horizVariants': 0,
        'horizAssemblies': 0,
    }

    info = present(table, 'MATH', 'MathGlyphInfo')
    if info is not None:
        italics = present(info, 'MathGlyphInfo', 'MathItalicsCorrectionInfo')
        if italics is not None:
            present(italics, 'MathItalicsCorrectionInfo', 'Coverage')
            counts['italicCorrections'] = italics.ItalicsCorrectionCount
        accents = present(info, 'MathGlyphInfo', 'MathTopAccentAttachment')
        if accents is not None:
            present(accents, 'MathTopAccentAttachment', 'TopAccentCoverage')
            counts['topAccentAttachments'] = accents.TopAccentAttachmentCount
        extended = present(info, 'MathGlyphInfo', 'ExtendedShapeCoverage')
        if extended is not None:
            counts['extendedShapes'] = len(extended.glyphs)
        kerns = present(info, 'MathGlyphInfo', 'MathKernInfo')
        if kerns is not None:
            present(kerns, 'MathKernInfo', 'MathKernCoverage')
            counts['mathKernGlyphs'] = kerns.MathKernCount

    variants = present(table, 'MATH', 'MathVariants')
    if variants is not None:
        for prefix in ('Vert', 'Horiz'):
            key = prefix.lower()
            present(variants, 'MathVariants', f'{prefix}GlyphCoverage')
            constructions = getattr(variants, f'{prefix}GlyphConstruction') or []
            counts[f'{key}Constructions'] = len(constructions)
            for c in constructions:
                # Every construction lists the glyph itself as its first
                # variant, so only count the bigger ones.
                bigger = max(c.VariantCount - 1, 0)
                counts[f'{key}Variants'] += bigger
                counts[f'{key}GlyphsWithVariants'] += bigger > 0
                counts[f'{key}Assemblies'] += c.GlyphAssembly is not None

    return {
        'version': f'{table.Version >> 16}.{table.Version & 0xFFFF}',
        'nonzeroConstants': nonzero,
        'constants': total,
        'minConnectorOverlap': variants.MinConnectorOverlap if variants else None,
        **counts,
        'nullOffsets': null_offsets,
        'nullCoverageOffsets': [o for o in null_offsets if 'Coverage' in o],
    }


# 5: coverage


def coverage(font, groups):
    cmap = font.getBestCmap() or {}
    missing = {}
    for name, code_points in groups:
        absent = [cp for cp in code_points
                  if cp not in cmap and cp not in IGNORED_CODE_POINTS]
        if absent:
            missing[name] = absent
    return missing


# 7: licence


RFN = re.compile(r'[^.]*\bReserved\s+Font\s+Names?\b[^.]*\.?', re.IGNORECASE)


def licence(font):
    names = font['name'] if 'name' in font else None

    def get(name_id):
        return names.getDebugName(name_id) if names else None

    copyright_, licence_, url = get(0), get(13), get(14)
    rfn = []
    for text in (copyright_, licence_):
        for m in RFN.finditer(text or ''):
            sentence = ' '.join(m.group(0).split())
            if sentence not in rfn:
                rfn.append(sentence)
    return {
        'family': get(16) or get(1),
        'fullName': get(4),
        'version': get(5),
        'copyright': copyright_,
        'licence': licence_,
        'licenceUrl': url,
        'reservedFontName': rfn,
    }


# 6: parser


def run_parser_check(paths):
    """Return {path: result} from parser-check.ts, or {path: None} for every
    path if it couldn't be run, after printing why."""
    try:
        proc = subprocess.run(
            ['node', PARSER_CHECK, *paths],
            cwd=ROOT, capture_output=True, text=True, check=False)
    except FileNotFoundError:
        print('warning: node not found; skipping the parser check',
              file=sys.stderr)
        return {p: None for p in paths}
    if proc.returncode != 0:
        print('warning: the parser check failed to run; did you run '
              f'`pnpm install`?\n{proc.stderr.strip()}', file=sys.stderr)
        return {p: None for p in paths}
    return json.loads(proc.stdout)


def check(path, groups, parser_result):
    font = TTFont(path, lazy=False)
    report = {
        'path': path,
        'name': licence(font),
        'outlines': outline_format(font),
        'cff': None,
        'cmap': cmap_details(font),
        'math': math_details(font),
        'missing': coverage(font, groups),
        'parser': None,
    }
    if report['outlines'] in ('CFF', 'CFF2'):
        tag = 'CFF ' if report['outlines'] == 'CFF' else 'CFF2'
        report['cff'] = cff_details(font, tag, used_glyphs(font, groups))

    if parser_result is not None:
        # Code points the parser can't find but fontTools can point to a bug
        # in the parser's cmap code; those fontTools can't find either are
        # already listed as missing.
        best = font.getBestCmap() or {}
        parser_result = dict(parser_result)
        parser_result['cmapMismatches'] = [
            cp for cp in parser_result['notInCmap'] if cp in best]
        report['parser'] = parser_result
    return report


def notes(report):
    """Return short notes on the features the parser has had trouble with."""
    out = []
    if report['outlines'] != 'CFF':
        out.append(f"Outlines are {report['outlines']}, not CFF (#783).")
    cff = report['cff']
    if cff:
        if cff['cidKeyed']:
            out.append('CFF is CID-keyed (#782).')
        if cff['globalSubrs']:
            out.append(f"CFF has {cff['globalSubrs']} global subroutines (#780).")
        if cff['flexGlyphCount']:
            out.append(
                f"{cff['flexGlyphCount']} glyphs use flex operators, "
                f"{len(cff['usedFlexGlyphs'])} of them used by math-blocks "
                '(#781).')
    if not report['cmap']['hasPlatform3Encoding10']:
        out.append('No platform 3, encoding 10 cmap subtable.')
    if report['math'] is None:
        out.append('No MATH table.')
    elif report['math']['nullCoverageOffsets']:
        out.append('MATH table has NULL Coverage offsets (#798): '
                   + ', '.join(report['math']['nullCoverageOffsets']) + '.')
    if report['missing']:
        total = sum(len(v) for v in report['missing'].values())
        out.append(f'{total} group code points are missing.')
    parser = report['parser']
    if parser is None:
        out.append('Parser check not run.')
    elif parser['fontError']:
        out.append('parse() failed for the whole font.')
    elif parser['errors']:
        out.append(f"parse() failed on {len(parser['errors'])} glyphs or lookups.")
    return out


def format_code_points(code_points):
    """U+0041-U+0043, U+0045, ... with consecutive code points as ranges."""
    parts = []
    start = prev = None
    for cp in code_points + [None]:
        if start is not None and cp == prev + 1:
            prev = cp
            continue
        if start is not None:
            parts.append(u(start) if start == prev else f'{u(start)}-{u(prev)}')
        start = prev = cp
    return ', '.join(parts)


def print_report(report, groups, verbose):
    name = report['name']
    title = name['fullName'] or name['family'] or os.path.basename(report['path'])
    print(f"== {title} ({report['path']})")
    if name['version']:
        print(f"   {name['version']}")
    print()

    print(f"Outlines: {report['outlines']}")
    cff = report['cff']
    if cff:
        print(f"  CID-keyed: {'yes' if cff['cidKeyed'] else 'no'}"
              + (f" ({cff['fdCount']} FDs)" if cff['fdCount'] else ''))
        print(f"  Global subroutines: {cff['globalSubrs']}"
              f" (called directly by {cff['glyphsCallingGlobalSubrs']} glyphs)")
        print(f"  Local subroutines: {cff['localSubrs']}")
        flex = cff['flexGlyphCount']
        print(f"  Glyphs using flex: {flex}"
              + (f" (e.g. {', '.join(cff['flexGlyphExamples'])})" if flex else ''))
        if flex:
            used = cff['usedFlexGlyphs']
            print(f"    used by math-blocks: {len(used)}"
                  + (f" ({', '.join(used[:MAX_EXAMPLES])})" if used else ''))

    cmap = report['cmap']
    print('cmap: ' + ', '.join(
        f"{t['platform']}/{t['encoding']} format {t['format']}"
        for t in cmap['subtables']))
    print('  Platform 3, encoding 10: '
          + ('yes' if cmap['hasPlatform3Encoding10'] else 'NO'))

    m = report['math']
    if m is None:
        print('MATH: none')
    else:
        print(f"MATH: version {m['version']}")
        print(f"  Non-zero constants: {m['nonzeroConstants']} of {m['constants']}")
        print(f"  Italic corrections: {m['italicCorrections']}")
        print(f"  Top-accent attachments: {m['topAccentAttachments']}")
        print(f"  Math kerning: {m['mathKernGlyphs']} glyphs")
        print(f"  Extended shapes: {m['extendedShapes']}")
        for key, label in (('vert', 'Vertical'), ('horiz', 'Horizontal')):
            print(f"  {label} constructions: {m[key + 'Constructions']}"
                  f" ({m[key + 'GlyphsWithVariants']} with size variants,"
                  f" {m[key + 'Variants']} variants in all;"
                  f" {m[key + 'Assemblies']} assemblies)")
        print('  NULL offsets: ' + (', '.join(m['nullOffsets']) or 'none'))
        if m['nullCoverageOffsets']:
            print('  NULL Coverage offsets (#798): '
                  + ', '.join(m['nullCoverageOffsets']))

    print('Coverage of glyph-groups.json:')
    for group, code_points in groups:
        absent = report['missing'].get(group, [])
        wanted = len([cp for cp in code_points if cp not in IGNORED_CODE_POINTS])
        status = 'complete' if not absent else \
            f'missing {len(absent)}: {format_code_points(absent)}'
        print(f"  {group} ({wanted}): {status}")

    parser = report['parser']
    print('Parser check:')
    if parser is None:
        print('  not run')
    elif parser['fontError']:
        print(f"  parse() failed: {parser['fontError']}")
    else:
        print(f"  Glyphs read: {parser['checkedGlyphs']}")
        if parser['cmapMismatches']:
            print("  In fontTools' cmap but not found by the parser: "
                  + format_code_points(parser['cmapMismatches']))
        if not parser['errors']:
            print('  Errors: none')
        else:
            errors = parser['errors']
            print(f"  Errors: {len(errors)}")
            tally = collections.Counter(e['error'] for e in errors)
            for message, count in tally.most_common():
                print(f'    {count} x {message}')
            shown = errors if verbose else errors[:MAX_ERRORS]
            for e in shown:
                glyph = '' if e['glyphID'] is None else f" glyph {e['glyphID']}"
                print(f"    {u(e['codePoint'])} ({e['group']}) {e['role']}"
                      f"{glyph}: {e['error']}")
            if len(shown) < len(errors):
                print(f'    ... and {len(errors) - len(shown)} more; '
                      'pass --verbose to list them all')

    print('Licence:')
    print(f"  Copyright (0): {name['copyright'] or '-'}")
    print(f"  Licence (13): {name['licence'] or '-'}")
    print(f"  Licence URL (14): {name['licenceUrl'] or '-'}")
    print('  Reserved Font Name: '
          + (' '.join(name['reservedFontName']) or 'none found'))

    print('Summary:')
    for note in notes(report) or ['Nothing to flag.']:
        print(f'  - {note}')
    print()


def failed(report):
    parser = report['parser']
    return parser is not None and bool(
        parser['fontError'] or parser['errors'] or parser['cmapMismatches'])


def main():
    parser = argparse.ArgumentParser(
        description='Check whether math fonts work with math-blocks.')
    parser.add_argument('fonts', nargs='+', metavar='FONT',
                        help='font file (.otf, .ttf or .woff)')
    parser.add_argument('--json', action='store_true',
                        help='print the reports as JSON')
    parser.add_argument('--verbose', action='store_true',
                        help='list every parser error, not just the first '
                             f'{MAX_ERRORS}')
    parser.add_argument('--no-parser', action='store_true',
                        help="skip the parser check, which needs Node and "
                             "the repo's dependencies")
    args = parser.parse_args()

    # `pnpm check-font` runs this from the repo root; INIT_CWD is where pnpm
    # was run, which relative paths are relative to.
    base = os.environ.get('INIT_CWD', os.getcwd())
    paths = [os.path.normpath(os.path.join(base, p)) for p in args.fonts]
    for p in paths:
        if not os.path.isfile(p):
            sys.exit(f'No such file: {p}')

    groups = load_groups()
    if args.no_parser:
        parser_results = {p: None for p in paths}
    else:
        parser_results = run_parser_check(paths)

    reports = [check(p, groups, parser_results.get(p)) for p in paths]

    if args.json:
        json.dump(reports, sys.stdout, indent=2)
        print()
    else:
        for report in reports:
            print_report(report, groups, args.verbose)

    return 1 if any(failed(r) for r in reports) else 0


if __name__ == '__main__':
    sys.exit(main())
