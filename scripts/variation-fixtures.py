#!/usr/bin/env python3
"""Build the variable-font test fixtures in
packages/opentype/src/__tests__/fixtures/variations/.

The tests for fvar, avar and the ItemVariationStore
(https://github.com/math-blocks/math-blocks/issues/813) compare
@math-blocks/opentype with fontTools. The variable fonts they use are a few MB
each and math-blocks doesn't ship them yet, so instead of the whole fonts this
copies just their `fvar`, `avar` and `GDEF` tables, as raw bytes, and writes
the values fontTools computes from them to expected.json:

- the axes and named instances in `fvar`;
- normalized coordinates, after `avar` version 1 and 2, at many locations,
  including each named instance and values outside the axes' ranges;
- deltas from `GDEF`'s ItemVariationStore, for a sample of its delta sets, at
  several of those locations.

Usage:
    pip install -r scripts/requirements.txt
    python3 scripts/variation-fixtures.py PennstanderMathVF.ttf SomervilleMathVF.ttf

The fonts come from https://github.com/juliusross1/Pennstander and
https://github.com/juliusross1/Somerville (`fonts/opentype/` and
`fonts/SomervilleMath/`). Both are under the SIL Open Font License 1.1, so each
fixture folder gets a copy of its font's OFL.txt, which must sit next to the
font file.
"""

import argparse
import json
import os
import random
import shutil

from fontTools.ttLib import TTFont
from fontTools.varLib.models import normalizeLocation
from fontTools.varLib.varStore import VarStoreInstancer

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT_DIR = os.path.join(ROOT, 'packages', 'opentype', 'src', '__tests__',
                       'fixtures', 'variations')

TABLES = ['fvar', 'avar', 'GDEF']

# Every this-many delta sets in each ItemVariationData, plus its last one.
DELTA_SAMPLE_STEP = 7


def user_locations(font):
    """Return [(label, {tag: user value})] to normalize."""
    axes = font['fvar'].axes
    locations = [('default', {})]
    for axis in axes:
        locations.append((f'{axis.axisTag} min', {axis.axisTag: axis.minValue}))
        locations.append((f'{axis.axisTag} max', {axis.axisTag: axis.maxValue}))
        mid = (axis.minValue + axis.maxValue) / 2
        locations.append((f'{axis.axisTag} mid', {axis.axisTag: mid}))
        # Outside the range, to check clamping.
        span = axis.maxValue - axis.minValue
        locations.append((f'{axis.axisTag} below min',
                          {axis.axisTag: axis.minValue - span}))
        locations.append((f'{axis.axisTag} above max',
                          {axis.axisTag: axis.maxValue + span}))
    locations.append(('all min', {a.axisTag: a.minValue for a in axes}))
    locations.append(('all max', {a.axisTag: a.maxValue for a in axes}))
    for i, instance in enumerate(font['fvar'].instances):
        locations.append((f'instance {i}', dict(instance.coordinates)))
    rng = random.Random(813)  # fixed, so rebuilds are identical
    for i in range(20):
        locations.append((f'random {i}', {
            a.axisTag: round(rng.uniform(a.minValue, a.maxValue), 2) for a in axes
        }))
    return locations


def normalize(font, location):
    """Return the normalized coordinates fontTools gives, in axis order."""
    axes = font['fvar'].axes
    triples = {a.axisTag: (a.minValue, a.defaultValue, a.maxValue) for a in axes}
    normalized = normalizeLocation(location, triples)
    if 'avar' in font:
        normalized = font['avar'].renormalizeLocation(normalized, font, dropZeroes=False)
    return [normalized.get(a.axisTag, 0.0) for a in axes]


def gdef_deltas(font, normalized_locations):
    """Return deltas from GDEF's ItemVariationStore for a sample of delta
    sets, at each of the given normalized locations."""
    axes = font['fvar'].axes
    store = font['GDEF'].table.VarStore
    indexes = []
    for outer, data in enumerate(store.VarData):
        inners = list(range(0, data.ItemCount, DELTA_SAMPLE_STEP))
        if data.ItemCount and inners[-1] != data.ItemCount - 1:
            inners.append(data.ItemCount - 1)
        indexes += [(outer, inner) for inner in inners]
    result = []
    for label, coords in normalized_locations:
        instancer = VarStoreInstancer(
            store, axes, {a.axisTag: c for a, c in zip(axes, coords)})
        result.append({
            'label': label,
            'coords': coords,
            'deltas': [[outer, inner, round(instancer[(outer << 16) | inner], 6)]
                       for outer, inner in indexes],
        })
    return result


def build(font_path, name):
    font = TTFont(font_path)
    out = os.path.join(OUT_DIR, name)
    os.makedirs(out, exist_ok=True)

    for tag in TABLES:
        with open(os.path.join(out, f'{tag}.bin'), 'wb') as f:
            f.write(font.reader[tag])

    license_path = os.path.join(os.path.dirname(font_path), 'OFL.txt')
    for candidate in (license_path,
                      os.path.join(os.path.dirname(font_path), '..', '..', 'OFL.txt')):
        if os.path.exists(candidate):
            shutil.copyfile(candidate, os.path.join(out, 'OFL.txt'))
            break
    else:
        raise SystemExit(f"Can't find OFL.txt for {font_path}")

    fvar = font['fvar']
    normalized = [(label, normalize(font, location), location)
                  for label, location in user_locations(font)]
    # A few locations for the GDEF deltas: each axis's max on its own, every
    # axis at its max, and some of the random ones.
    delta_labels = ([f'{a.axisTag} max' for a in fvar.axes]
                    + ['all max', 'random 0', 'random 1', 'random 2'])
    delta_locations = [(label, coords) for label, coords, _ in normalized
                       if label in delta_labels]

    expected = {
        'axes': [{
            'tag': a.axisTag,
            'minValue': a.minValue,
            'defaultValue': a.defaultValue,
            'maxValue': a.maxValue,
            'flags': a.flags,
            'axisNameID': a.axisNameID,
        } for a in fvar.axes],
        'instances': [{
            'subfamilyNameID': i.subfamilyNameID,
            'flags': i.flags,
            'coordinates': [i.coordinates[a.axisTag] for a in fvar.axes],
            'postScriptNameID': (None if i.postscriptNameID == 0xFFFF
                                 else i.postscriptNameID),
        } for i in fvar.instances],
        'avarVersion': font['avar'].majorVersion if 'avar' in font else None,
        'normalized': [{'label': label, 'location': location, 'coords': coords}
                       for label, coords, location in normalized],
        'gdefDeltas': gdef_deltas(font, delta_locations),
    }
    with open(os.path.join(out, 'expected.json'), 'w', encoding='utf-8',
              newline='\n') as f:
        json.dump(expected, f, separators=(',', ':'))
        f.write('\n')
    print(os.path.relpath(out, ROOT))


def main():
    parser = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    parser.add_argument('pennstander', help='path to PennstanderMathVF.ttf')
    parser.add_argument('somerville', help='path to SomervilleMathVF.ttf')
    args = parser.parse_args()
    build(args.pennstander, 'pennstander-math-vf')
    build(args.somerville, 'somerville-math-vf')


if __name__ == '__main__':
    main()
