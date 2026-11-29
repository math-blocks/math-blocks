"""Tests for scripts/check-font.py.

Run them with:
    pip install -r scripts/requirements.txt
    python3 -m unittest discover scripts

The end-to-end tests also run the parser check, so they need Node and
`pnpm install`. Set CHECK_FONT_SKIP_PARSER=1 to skip them.

The fonts the tests need are built here, either from scratch with fontTools'
FontBuilder or by editing a font from assets/ in memory, so no test fonts are
committed.
"""

import importlib.util
import io
import json
import os
import subprocess
import sys
import tempfile
import unittest

from fontTools.cffLib import SubrsIndex
from fontTools.fontBuilder import FontBuilder
from fontTools.misc.psCharStrings import T2CharString
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.ttLib import TTFont

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
SCRIPT = os.path.join(HERE, 'check-font.py')
LATIN_MODERN = os.path.join(ROOT, 'assets', 'latinmodern-math.otf')
STIX = os.path.join(ROOT, 'assets', 'STIX2Math.otf')

spec = importlib.util.spec_from_file_location('check_font', SCRIPT)
check_font = importlib.util.module_from_spec(spec)
spec.loader.exec_module(check_font)

GROUPS = check_font.load_groups()

# A flex curve: 12 deltas, the flex depth, then the operator.
FLEX = [10, 20, 10, 0, 10, -20, 10, -20, 10, 0, 10, 20, 50, 'flex']
# Subroutine numbers are stored minus a bias, which is 107 for fewer than 1240
# subroutines. See calcSubrBias in fontTools.
BIAS = 107


def build_cff_font(glyphs, global_subrs=(), local_subrs=()):
    """Return a TTFont with CFF outlines, read back from the bytes FontBuilder
    writes, so it's what check-font.py would see in a file. `glyphs` maps
    glyph names to charstring programs; each glyph is mapped to the code
    point U+E000 onwards. The subroutines are lists of programs."""
    names = ['.notdef', *glyphs]
    fb = FontBuilder(1000, isTTF=False)
    fb.setupGlyphOrder(names)
    fb.setupCharacterMap({0xE000 + i: name for i, name in enumerate(glyphs)})
    private = {}
    char_strings = {'.notdef': T2CharString(program=['endchar'])}
    for name, program in glyphs.items():
        char_strings[name] = T2CharString(program=program)
    fb.setupCFF('Test', {'FullName': 'Test'}, char_strings, private)
    fb.setupHorizontalMetrics({name: (500, 0) for name in names})
    fb.setupHorizontalHeader(ascent=800, descent=-200)
    fb.setupNameTable({'familyName': 'Test', 'styleName': 'Regular'})
    fb.setupOS2()
    fb.setupPost()

    cff = fb.font['CFF '].cff
    top = cff.topDictIndex[0]
    for program in global_subrs:
        cff.GlobalSubrs.append(T2CharString(program=program))
    if local_subrs:
        subrs = SubrsIndex()
        for program in local_subrs:
            subrs.append(T2CharString(program=program))
        top.Private.Subrs = subrs

    buffer = io.BytesIO()
    fb.save(buffer)
    buffer.seek(0)
    return TTFont(buffer)


class TempFonts:
    """Saves fonts to a temporary directory, for the functions that take a
    path."""

    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self._tmp.cleanup)

    def save(self, font, name='font.otf'):
        path = os.path.join(self._tmp.name, name)
        font.save(path)
        return path


class OutlineFormatTest(unittest.TestCase):
    def test_cff(self):
        self.assertEqual(check_font.outline_format(TTFont(LATIN_MODERN)), 'CFF')

    def test_glyf(self):
        fb = FontBuilder(1000, isTTF=True)
        fb.setupGlyphOrder(['.notdef'])
        fb.setupGlyf({'.notdef': TTGlyphPen(None).glyph()})
        self.assertEqual(check_font.outline_format(fb.font), 'TrueType glyf')


class CffDetailsTest(unittest.TestCase):
    def details(self, font, used=()):
        return check_font.cff_details(font, 'CFF ', set(used))

    def test_no_subroutines_or_flex(self):
        font = build_cff_font({'a': [0, 0, 'rmoveto', 100, 'hlineto', 'endchar']})
        details = self.details(font)
        self.assertFalse(details['cidKeyed'])
        self.assertEqual(details['globalSubrs'], 0)
        self.assertEqual(details['glyphsCallingGlobalSubrs'], 0)
        self.assertEqual(details['localSubrs'], 0)
        self.assertEqual(details['flexGlyphCount'], 0)

    def test_flex_in_the_glyph(self):
        font = build_cff_font({
            'a': [0, 0, 'rmoveto', *FLEX, 'endchar'],
            'b': [0, 0, 'rmoveto', 100, 'hlineto', 'endchar'],
        })
        details = self.details(font, used={'a'})
        self.assertEqual(details['flexGlyphCount'], 1)
        self.assertEqual(details['flexGlyphExamples'], ['a'])
        self.assertEqual(details['usedFlexGlyphs'], ['a'])

    def test_flex_in_a_global_subroutine(self):
        font = build_cff_font(
            {
                'a': [0, 0, 'rmoveto', 0 - BIAS, 'callgsubr', 'endchar'],
                'b': [0, 0, 'rmoveto', 1 - BIAS, 'callgsubr', 'endchar'],
            },
            global_subrs=[
                [*FLEX, 'return'],
                [100, 'hlineto', 'return'],
            ],
        )
        details = self.details(font)
        self.assertEqual(details['globalSubrs'], 2)
        self.assertEqual(details['glyphsCallingGlobalSubrs'], 2)
        self.assertEqual(details['flexGlyphExamples'], ['a'])
        # Neither glyph is one math-blocks uses.
        self.assertEqual(details['usedFlexGlyphs'], [])

    def test_flex_in_a_local_subroutine_called_from_a_global_one(self):
        font = build_cff_font(
            {'a': [0, 0, 'rmoveto', 0 - BIAS, 'callgsubr', 'endchar']},
            global_subrs=[[0 - BIAS, 'callsubr', 'return']],
            local_subrs=[[*FLEX[:-1], 'flex', 'return']],
        )
        details = self.details(font)
        self.assertEqual(details['localSubrs'], 1)
        self.assertEqual(details['flexGlyphExamples'], ['a'])

    def test_hflex(self):
        font = build_cff_font(
            {'a': [0, 0, 'rmoveto', 0 - BIAS, 'callsubr', 'endchar']},
            local_subrs=[[10, 10, 10, 10, 10, 10, 10, 'hflex', 'return']],
        )
        self.assertEqual(self.details(font)['flexGlyphExamples'], ['a'])

    def test_assets(self):
        # STIX Two Math 2.02 has flex glyphs, but none math-blocks uses.
        font = TTFont(STIX)
        used = check_font.used_glyphs(font, GROUPS)
        details = check_font.cff_details(font, 'CFF ', used)
        self.assertEqual(details['flexGlyphCount'], 41)
        self.assertEqual(details['usedFlexGlyphs'], [])
        self.assertEqual(details['globalSubrs'], 0)


class UsedGlyphsTest(unittest.TestCase):
    def test_includes_size_variants_and_assembly_parts(self):
        font = TTFont(LATIN_MODERN)
        used = check_font.used_glyphs(font, GROUPS)
        cmap = font.getBestCmap()
        self.assertIn(cmap[ord('(')], used)
        variants = font['MATH'].table.MathVariants
        index = variants.VertGlyphCoverage.glyphs.index(cmap[ord('(')])
        construction = variants.VertGlyphConstruction[index]
        for record in construction.MathGlyphVariantRecord:
            self.assertIn(record.VariantGlyph, used)
        for part in construction.GlyphAssembly.PartRecords:
            self.assertIn(part.glyph, used)


class CmapDetailsTest(unittest.TestCase):
    def test_platform_3_encoding_10(self):
        font = TTFont(LATIN_MODERN)
        self.assertTrue(check_font.cmap_details(font)['hasPlatform3Encoding10'])

        font['cmap'].tables = [
            t for t in font['cmap'].tables
            if (t.platformID, t.platEncID) != (3, 10)
        ]
        details = check_font.cmap_details(font)
        self.assertFalse(details['hasPlatform3Encoding10'])
        self.assertNotIn({'platform': 3, 'encoding': 10, 'format': 12},
                         details['subtables'])


class MathDetailsTest(unittest.TestCase):
    def test_latin_modern(self):
        details = check_font.math_details(TTFont(LATIN_MODERN))
        self.assertEqual(details['version'], '1.0')
        self.assertEqual(details['nonzeroConstants'], 56)
        self.assertEqual(details['constants'], 56)
        self.assertEqual(details['italicCorrections'], 1002)
        self.assertEqual(details['vertConstructions'], 94)
        self.assertEqual(details['vertAssemblies'], 43)
        # Latin Modern has no MathKernInfo; that's not a Coverage offset.
        self.assertEqual(details['nullOffsets'], ['MathGlyphInfo.MathKernInfo'])
        self.assertEqual(details['nullCoverageOffsets'], [])

    def test_null_coverage_offsets(self):
        # What fontTools writes for a font with no vertical constructions or
        # extended shapes (#798). Read back from bytes, so the offsets are 0.
        font = TTFont(LATIN_MODERN)
        table = font['MATH'].table
        table.MathVariants.VertGlyphCoverage = None
        table.MathVariants.VertGlyphCount = 0
        table.MathVariants.VertGlyphConstruction = []
        table.MathGlyphInfo.ExtendedShapeCoverage = None
        buffer = io.BytesIO()
        font.save(buffer)
        buffer.seek(0)

        details = check_font.math_details(TTFont(buffer))
        self.assertEqual(details['nullCoverageOffsets'], [
            'MathGlyphInfo.ExtendedShapeCoverage',
            'MathVariants.VertGlyphCoverage',
        ])
        self.assertEqual(details['vertConstructions'], 0)
        self.assertEqual(details['extendedShapes'], 0)

    def test_no_math_table(self):
        font = TTFont(LATIN_MODERN)
        del font['MATH']
        self.assertIsNone(check_font.math_details(font))


class CoverageTest(unittest.TestCase):
    def test_complete(self):
        # Latin Modern lacks U+1D455, which is ignored.
        self.assertEqual(check_font.coverage(TTFont(LATIN_MODERN), GROUPS), {})

    def test_missing_code_points_are_listed_by_group(self):
        font = TTFont(LATIN_MODERN)
        for table in font['cmap'].tables:
            for cp in (ord('x'), 0x222B):  # x is in base; ∫ in calculus
                table.cmap.pop(cp, None)
        self.assertEqual(check_font.coverage(font, GROUPS), {
            'base': [ord('x')],
            'calculus': [0x222B],
        })


class LicenceTest(unittest.TestCase):
    def test_name_entries(self):
        font = TTFont(STIX)
        licence = check_font.licence(font)
        self.assertEqual(licence['family'], 'STIX Two Math')
        self.assertIn('STI Pub Companies', licence['copyright'])
        self.assertEqual(licence['licenceUrl'],
                         'http://www.stixfonts.org/user_license.html')
        self.assertEqual(licence['reservedFontName'], [])

    def test_reserved_font_name(self):
        font = TTFont(LATIN_MODERN)
        font['name'].setName(
            'Copyright 2024 The Test Project Authors, with Reserved Font Name '
            '"Test Math". All rights reserved.', 0, 3, 1, 0x409)
        font['name'].setName(
            'Licensed under the SIL Open Font License, Version 1.1.',
            13, 3, 1, 0x409)
        licence = check_font.licence(font)
        self.assertEqual(licence['reservedFontName'], [
            'Copyright 2024 The Test Project Authors, with Reserved Font Name '
            '"Test Math".',
        ])
        self.assertEqual(licence['licence'],
                         'Licensed under the SIL Open Font License, Version 1.1.')


class FormatCodePointsTest(unittest.TestCase):
    def test_ranges(self):
        self.assertEqual(
            check_font.format_code_points([0x41, 0x42, 0x43, 0x45, 0x1D400]),
            'U+0041-U+0043, U+0045, U+1D400')

    def test_empty(self):
        self.assertEqual(check_font.format_code_points([]), '')


class CheckTest(TempFonts, unittest.TestCase):
    def parser_result(self, **overrides):
        return {'fontError': None, 'checkedGlyphs': 500, 'notInCmap': [],
                'errors': [], **overrides}

    def test_clean_font(self):
        report = check_font.check(LATIN_MODERN, GROUPS, self.parser_result(
            notInCmap=[0x1D455]))
        self.assertFalse(check_font.failed(report))
        self.assertEqual(check_font.notes(report), [])
        # U+1D455 isn't in fontTools' cmap either, so it's no mismatch.
        self.assertEqual(report['parser']['cmapMismatches'], [])

    def test_parser_errors_fail(self):
        error = {'codePoint': 0x28, 'group': 'base', 'glyphID': 1,
                 'role': 'base', 'error': 'Error: Unrecognized operator: 29'}
        report = check_font.check(LATIN_MODERN, GROUPS,
                                  self.parser_result(errors=[error]))
        self.assertTrue(check_font.failed(report))
        self.assertIn('parse() failed on 1 glyphs or lookups.',
                      check_font.notes(report))

    def test_font_error_fails(self):
        report = check_font.check(LATIN_MODERN, GROUPS, self.parser_result(
            fontError='Error: Invalid coverageFormat = 8'))
        self.assertTrue(check_font.failed(report))
        self.assertIn('parse() failed for the whole font.',
                      check_font.notes(report))

    def test_cmap_mismatch_fails(self):
        # The parser couldn't find a code point that fontTools can.
        report = check_font.check(LATIN_MODERN, GROUPS,
                                  self.parser_result(notInCmap=[ord('x')]))
        self.assertEqual(report['parser']['cmapMismatches'], [ord('x')])
        self.assertTrue(check_font.failed(report))

    def test_no_parser_check_does_not_fail(self):
        report = check_font.check(LATIN_MODERN, GROUPS, None)
        self.assertFalse(check_font.failed(report))
        self.assertEqual(check_font.notes(report), ['Parser check not run.'])

    def test_notes_for_each_feature(self):
        font = build_cff_font(
            {'a': [0, 0, 'rmoveto', 0 - BIAS, 'callgsubr', 'endchar']},
            global_subrs=[[*FLEX, 'return']],
        )
        report = check_font.check(self.save(font), GROUPS, None)
        notes = check_font.notes(report)
        self.assertIn('CFF has 1 global subroutines (#780).', notes)
        self.assertIn(
            '1 glyphs use flex operators, 0 of them used by math-blocks (#781).',
            notes)
        self.assertIn('No MATH table.', notes)
        self.assertTrue(any(n.endswith('group code points are missing.')
                            for n in notes))


def run_script(*args, env=None):
    return subprocess.run(
        [sys.executable, SCRIPT, *args], cwd=ROOT, capture_output=True,
        text=True, check=False, env={**os.environ, **(env or {})})


class ScriptTest(TempFonts, unittest.TestCase):
    """Runs check-font.py as a command."""

    def test_json_without_parser(self):
        proc = run_script('--json', '--no-parser', LATIN_MODERN)
        self.assertEqual(proc.returncode, 0, proc.stderr)
        [report] = json.loads(proc.stdout)
        self.assertEqual(report['outlines'], 'CFF')
        self.assertEqual(report['missing'], {})
        self.assertIsNone(report['parser'])

    def test_relative_paths_are_relative_to_init_cwd(self):
        # `pnpm check-font` runs the script from the repo root, and sets
        # INIT_CWD to the directory pnpm was run from.
        proc = run_script('--json', '--no-parser', '../assets/STIX2Math.otf',
                          env={'INIT_CWD': os.path.join(ROOT, 'packages')})
        self.assertEqual(proc.returncode, 0, proc.stderr)
        self.assertEqual(json.loads(proc.stdout)[0]['path'], STIX)

    def test_missing_file(self):
        proc = run_script('--no-parser', 'no-such-font.otf')
        self.assertNotEqual(proc.returncode, 0)
        self.assertIn('No such file', proc.stderr)

    @unittest.skipIf(os.environ.get('CHECK_FONT_SKIP_PARSER'),
                     'CHECK_FONT_SKIP_PARSER is set')
    def test_parser_check_passes_on_assets(self):
        proc = run_script('--json', LATIN_MODERN, STIX)
        self.assertEqual(proc.returncode, 0, proc.stderr)
        for report in json.loads(proc.stdout):
            # None would mean the parser check didn't run.
            self.assertIsNotNone(report['parser'], proc.stderr)
            self.assertIsNone(report['parser']['fontError'])
            self.assertEqual(report['parser']['errors'], [])
            self.assertGreater(report['parser']['checkedGlyphs'], 400)

    @unittest.skipIf(os.environ.get('CHECK_FONT_SKIP_PARSER'),
                     'CHECK_FONT_SKIP_PARSER is set')
    def test_parser_failure_exits_1(self):
        # A font parse() rejects: it has no MATH table.
        font = TTFont(LATIN_MODERN)
        del font['MATH']
        proc = run_script(self.save(font))
        self.assertEqual(proc.returncode, 1, proc.stderr)
        self.assertIn("parse() failed: Error: No TableRecord for 'MATH' table",
                      proc.stdout)


if __name__ == '__main__':
    unittest.main()
