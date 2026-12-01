#!/usr/bin/env python3
"""Check that scripts/subset-fonts.py subsets variable fonts correctly.

For each variable font in assets/, it builds every glyph group's subset in
memory (as WOFF, as the script writes them) and checks, against the original
font with fontTools:

- the variation tables survive: fvar, avar, gvar and STAT; GDEF with its
  item variation store; and GSUB with only rvrn and its feature variations;
- the axes, named instances and STAT entries keep their names, although the
  subset is renamed;
- the subset's identifying names don't use the source font's name;
- every character draws the same at several locations, after rvrn's glyph
  swaps there, with the same advance width;
- the MATH constants, italic corrections and top accent attachments vary the
  same way;
- composite glyphs keep their components.

The static fonts' subsets are checked by `python3 scripts/subset-fonts.py
--check`, which fails if they change at all, and by
packages/opentype/src/__tests__/subsets.test.ts.

Usage:
    pip install -r scripts/requirements.txt
    python3 scripts/subset_fonts_test.py
"""

import importlib.util
import io
import os
import unittest

from fontTools.pens.recordingPen import DecomposingRecordingPen
from fontTools.ttLib import TTFont
from fontTools.varLib.varStore import VarStoreInstancer

HERE = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location(
    'subset_fonts', os.path.join(HERE, 'subset-fonts.py'))
subset_fonts = importlib.util.module_from_spec(spec)
spec.loader.exec_module(subset_fonts)

# (source file in assets/, a word in its name that subsets mustn't contain,
# how many named instances to check: every nth one, plus Regular)
VARIABLE_FONTS = [
    ('PennstanderMathVF.ttf', 'Pennstander', 1),
    ('SomervilleMathVF.ttf', 'Somerville', 25),
]


def save_and_reload(font):
    font.flavor = 'woff'
    buffer = io.BytesIO()
    font.save(buffer)
    buffer.seek(0)
    return TTFont(buffer)


def locations(font, every):
    """User-space locations to check: the default, every axis at its minimum
    and at its maximum, and a sample of the named instances, including
    Regular."""
    fvar = font['fvar']
    name = font['name']
    default = {axis.axisTag: axis.defaultValue for axis in fvar.axes}
    result = [default,
              {axis.axisTag: axis.minValue for axis in fvar.axes},
              {axis.axisTag: axis.maxValue for axis in fvar.axes}]
    for i, instance in enumerate(fvar.instances):
        if i % every == 0 or name.getDebugName(instance.subfamilyNameID) == 'Regular':
            result.append(dict(instance.coordinates))
    return result


def single_substitutions(lookup):
    """The mapping of a single substitution lookup (type 1, or 7 wrapping
    type 1), where the first subtable that covers a glyph wins."""
    mapping = {}
    for subtable in lookup.SubTable:
        if lookup.LookupType == 7:
            subtable = subtable.ExtSubTable
        if subtable.LookupType != 1:
            continue
        for glyph, substitute in subtable.mapping.items():
            mapping.setdefault(glyph, substitute)
    return mapping


def rvrn(font, normalized):
    """{glyph name: substitute} from rvrn at a normalized location, after the
    first feature variation record whose conditions hold."""
    if 'GSUB' not in font:
        return {}
    gsub = font['GSUB'].table
    if not gsub.FeatureList:
        return {}
    indices = [i for i, record in enumerate(gsub.FeatureList.FeatureRecord)
               if record.FeatureTag == 'rvrn']
    features = {i: gsub.FeatureList.FeatureRecord[i].Feature for i in indices}
    tags = [axis.axisTag for axis in font['fvar'].axes]
    variations = getattr(gsub, 'FeatureVariations', None)
    for record in (variations.FeatureVariationRecord if variations else []):
        conditions = record.ConditionSet.ConditionTable if record.ConditionSet else []
        if all(c.Format == 1 and
               c.FilterRangeMinValue <= normalized.get(tags[c.AxisIndex], 0) <= c.FilterRangeMaxValue
               for c in conditions):
            substitution = record.FeatureTableSubstitution
            for s in (substitution.SubstitutionRecord if substitution else []):
                if s.FeatureIndex in features:
                    features[s.FeatureIndex] = s.Feature
            break
    lookups = sorted({i for feature in features.values() for i in feature.LookupListIndex})
    mapping = {}
    for i in lookups:
        step = single_substitutions(gsub.LookupList.Lookup[i])
        mapping = {glyph: step.get(sub, sub) for glyph, sub in mapping.items()}
        for glyph, sub in step.items():
            mapping.setdefault(glyph, sub)
    return mapping


def draw(font, location, code_points):
    """{code point: (advance width, decomposed drawing commands)} at a
    user-space location, after rvrn."""
    glyph_set = font.getGlyphSet(location=location)
    swaps = rvrn(font, glyph_set.location)
    cmap = font.getBestCmap()
    result = {}
    for code_point in code_points:
        if code_point not in cmap:
            continue
        glyph = swaps.get(cmap[code_point], cmap[code_point])
        pen = DecomposingRecordingPen(glyph_set)
        glyph_set[glyph].draw(pen)
        result[code_point] = (glyph_set[glyph].width, pen.value)
    return result


def value(record, instancer):
    """A MathValueRecord's value at the instancer's location, rounded to 6
    decimal places. Subsetting reorders the item variation store's regions,
    so its deltas are summed in a different order, which changes the last
    digits of a float."""
    device = record.DeviceTable
    if device is not None and device.DeltaFormat == 0x8000:
        return round(record.Value + instancer[(device.StartSize << 16) + device.EndSize], 6)
    return record.Value


def math_values(font, location, code_points):
    """The MATH constants that are value records, and each character's italic
    correction and top accent attachment, at a user-space location."""
    normalized = font.getGlyphSet(location=location).location
    instancer = VarStoreInstancer(font['GDEF'].table.VarStore, font['fvar'].axes, normalized)
    math = font['MATH'].table
    result = {}
    for attr in dir(math.MathConstants):
        record = getattr(math.MathConstants, attr)
        if hasattr(record, 'DeviceTable'):
            result[attr] = value(record, instancer)
    cmap = font.getBestCmap()
    info = math.MathGlyphInfo
    for label, table, coverage, records in (
        ('italic', info.MathItalicsCorrectionInfo, 'Coverage', 'ItalicsCorrection'),
        ('accent', info.MathTopAccentAttachment, 'TopAccentCoverage', 'TopAccentAttachment'),
    ):
        if table is None:
            continue
        by_glyph = dict(zip(getattr(table, coverage).glyphs, getattr(table, records)))
        for code_point in code_points:
            if code_point in cmap and cmap[code_point] in by_glyph:
                result[(label, code_point)] = value(by_glyph[cmap[code_point]], instancer)
    return result


def make_tests(source, family_word, every):
    path = os.path.join(subset_fonts.ASSETS, source)

    class VariableFontSubsets(unittest.TestCase):
        @classmethod
        def setUpClass(cls):
            cls.original = TTFont(path)
            cls.groups = subset_fonts.load_groups()
            cls.subsets = {
                group: save_and_reload(
                    subset_fonts.subset_font(path, code_points, 'Z', group, family_word))
                for group, code_points in cls.groups
            }
            cls.locations = locations(cls.original, every)

        def test_keeps_the_variation_tables(self):
            for group, font in self.subsets.items():
                with self.subTest(group=group):
                    for tag in ('fvar', 'avar', 'gvar', 'STAT', 'GDEF', 'GSUB', 'MATH'):
                        self.assertIn(tag, font)
                    for tag in ('GPOS', 'BASE'):
                        self.assertNotIn(tag, font)
                    self.assertIsNotNone(font['GDEF'].table.VarStore)
                    features = font['GSUB'].table.FeatureList.FeatureRecord
                    self.assertLessEqual({r.FeatureTag for r in features}, {'rvrn'})

        def test_keeps_rvrn_where_the_group_needs_it(self):
            # Each glyph rvrn can swap in for one of the group's characters, at
            # some location, is still swapped in by the subset.
            cmap = self.original.getBestCmap()
            gsub = self.original['GSUB'].table
            swappable = set()
            for record in gsub.FeatureVariations.FeatureVariationRecord:
                for s in record.FeatureTableSubstitution.SubstitutionRecord:
                    for i in s.Feature.LookupListIndex:
                        swappable |= set(single_substitutions(gsub.LookupList.Lookup[i]))
            needed = [g for g, cps in self.groups
                      if any(cmap.get(cp) in swappable for cp in cps)]
            self.assertTrue(needed, 'no group uses rvrn, so this test checks nothing')
            for group in needed:
                with self.subTest(group=group):
                    font = self.subsets[group]
                    self.assertIn('rvrn', [r.FeatureTag for r in
                                           font['GSUB'].table.FeatureList.FeatureRecord])
                    self.assertEqual(
                        len(font['GSUB'].table.FeatureVariations.FeatureVariationRecord),
                        len(gsub.FeatureVariations.FeatureVariationRecord))

        def test_keeps_the_axes_instances_and_their_names(self):
            original = self.original

            def describe(font):
                name = font['name']
                fvar = font['fvar']
                stat = font['STAT'].table
                return {
                    'axes': [(a.axisTag, a.minValue, a.defaultValue, a.maxValue,
                              name.getDebugName(a.axisNameID)) for a in fvar.axes],
                    'instances': [(name.getDebugName(i.subfamilyNameID), i.coordinates)
                                  for i in fvar.instances],
                    'avar': font['avar'].segments,
                    'stat elided': name.getDebugName(stat.ElidedFallbackNameID),
                    'stat axes': [(a.AxisTag, name.getDebugName(a.AxisNameID))
                                  for a in stat.DesignAxisRecord.Axis],
                    'stat values': [name.getDebugName(v.ValueNameID)
                                    for v in stat.AxisValueArray.AxisValue],
                }

            expected = describe(original)
            self.assertIn('Regular', [n for n, _ in expected['instances']])
            for group, font in self.subsets.items():
                with self.subTest(group=group):
                    self.assertEqual(describe(font), expected)
                    self.assertEqual({i.postscriptNameID for i in font['fvar'].instances},
                                     {0xFFFF})

        def test_is_renamed(self):
            for group, font in self.subsets.items():
                with self.subTest(group=group):
                    name = font['name']
                    style = group.replace('-', ' ').title()
                    self.assertEqual(name.getDebugName(1), 'MathBlocks Math Z')
                    self.assertEqual(name.getDebugName(2), style)
                    self.assertEqual(name.getDebugName(25), 'MathBlocksMathZ')
                    for name_id in subset_fonts.NAME_IDS_TO_REPLACE:
                        text = name.getDebugName(name_id) or ''
                        self.assertNotIn(family_word, text, f'name ID {name_id}')

        def test_draws_each_character_like_the_original(self):
            for group, code_points in self.groups:
                font = self.subsets[group]
                for location in self.locations:
                    with self.subTest(group=group, location=location):
                        expected = draw(self.original, location, code_points)
                        actual = draw(font, location, code_points)
                        self.assertEqual(sorted(actual), sorted(expected))
                        for code_point in expected:
                            self.assertEqual(actual[code_point], expected[code_point],
                                             f'U+{code_point:04X}')

        def test_varies_math_values_like_the_original(self):
            for group, code_points in self.groups:
                font = self.subsets[group]
                for location in self.locations:
                    with self.subTest(group=group, location=location):
                        self.assertEqual(math_values(font, location, code_points),
                                         math_values(self.original, location, code_points))

        def test_keeps_composite_glyphs_components(self):
            for group, font in self.subsets.items():
                with self.subTest(group=group):
                    glyf = font['glyf']
                    order = set(font.getGlyphOrder())
                    for glyph_name in font.getGlyphOrder():
                        glyph = glyf[glyph_name]
                        if glyph.isComposite():
                            self.assertLessEqual(set(glyph.getComponentNames(glyf)), order)

    VariableFontSubsets.__name__ = f'{family_word}Subsets'
    VariableFontSubsets.__qualname__ = VariableFontSubsets.__name__
    return VariableFontSubsets


class StaticFontSubsets(unittest.TestCase):
    """Static fonts drop the layout and baseline tables math-blocks doesn't
    read, including Pennstander Math's BASE, which its source font has."""

    def test_drops_unread_tables(self):
        path = os.path.join(subset_fonts.ASSETS, 'PennstanderMath-Regular.otf')
        self.assertIn('BASE', TTFont(path, lazy=True))
        for group, code_points in subset_fonts.load_groups():
            with self.subTest(group=group):
                font = save_and_reload(subset_fonts.subset_font(
                    path, code_points, 'Z', group, 'Pennstander'))
                for tag in ('GSUB', 'GPOS', 'GDEF', 'BASE'):
                    self.assertNotIn(tag, font)
                self.assertIn('MATH', font)


for _source, _word, _every in VARIABLE_FONTS:
    globals()[f'{_word}Subsets'] = make_tests(_source, _word, _every)


if __name__ == '__main__':
    unittest.main()
