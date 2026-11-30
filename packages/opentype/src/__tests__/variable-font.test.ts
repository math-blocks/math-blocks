import crypto from 'crypto';

import { combineFonts } from '../combined-font';
import { parse } from '../parser';
import type { Command, Glyph, Path } from '../tables/cff-types';
import type { MathTable } from '../tables/math';
import type { GlyphConstruction } from '../tables/math-types';
import {
  atDefaultLocation,
  loadFont,
  loadVariableGlyphs,
  readAsset,
  withoutTable,
  withTable,
  withTableLength,
} from '../test-util';
import type { Font, FontNamedInstance, FontVariationAxis } from '../types';
import { isSameLocation, LOCATION_CACHE_SIZE } from '../util';
import { pickDefaultLocation, substituteMathGlyphs } from '../variable-font';
import { Writer } from './binary-writer';
import { glyphRowsToSvg } from './glyph-svg';

// Two variable math fonts. See assets/README.md.
const PENNSTANDER = 'PennstanderMathVF.ttf';
const SOMERVILLE = 'SomervilleMathVF.ttf';

const parseAsset = (file: string): Promise<Font> => parse(readAsset(file));

// [the number of commands, the first 8 hex digits of the SHA-256 of the
// command letters, the sum of every number, and the sum of each number times
// its 1-based position], as gvar.test.ts describes.
const summarize = (glyphPath: Path): [number, string, number, number] => {
  let letters = '';
  const numbers: number[] = [];
  for (const command of glyphPath) {
    letters += command.type;
    if (command.type === 'M' || command.type === 'L') {
      numbers.push(command.x, command.y);
    } else if (command.type === 'Q') {
      numbers.push(command.x1, command.y1, command.x, command.y);
    }
  }
  return [
    glyphPath.length,
    crypto.createHash('sha256').update(letters).digest('hex').slice(0, 8),
    numbers.reduce((sum, value) => sum + value, 0),
    numbers.reduce((sum, value, i) => sum + (i + 1) * value, 0),
  ];
};

describe('variationAxes and namedInstances', () => {
  // fontTools: [(a.axisTag, name.getDebugName(a.axisNameID), a.minValue,
  // a.defaultValue, a.maxValue) for a in font['fvar'].axes]
  test("list Pennstander Math's axes and instances", async () => {
    const font = await parseAsset(PENNSTANDER);
    expect(font.variationAxes).toEqual([
      axis('wght', 'Weight', 100, 100, 900),
      axis('MWGT', 'Math Weight', 0, 0, 100),
      axis('MLNT', 'Math Slant', -15, 0, 0),
    ]);
    expect(font.namedInstances.map((instance) => instance.name)).toEqual([
      'Thin',
      'ExtraLight',
      'Light',
      'Regular',
      'Medium',
      'SemiBold',
      'Bold',
      'ExtraBold',
      'Black',
    ]);
    expect(font.namedInstances[6]).toEqual({
      name: 'Bold',
      location: { wght: 700, MWGT: 0, MLNT: -7.5 },
    });
  });

  test("list Somerville Math's axes and instances", async () => {
    const font = await parseAsset(SOMERVILLE);
    expect(font.variationAxes).toEqual([
      axis('wdth', 'Width', 95, 95, 113),
      axis('wght', 'Weight', 360, 360, 900),
      axis('MGHT', 'Math Weight', 360, 360, 900),
      axis('opsz', 'Optical size', 5, 5, 1200),
      axis('STYA', 'ssty1', 5, 5, 1200),
      axis('STYB', 'ssty2', 5, 5, 1200),
      axis('ARLN', 'Arrow Length', 0, 200, 200),
      axis('ARHD', 'Arrow Head', 100, 100, 200),
      axis('INSL', 'Integral Slant', 0, 0, 100),
    ]);
    expect(font.namedInstances).toHaveLength(252);
    expect(
      font.namedInstances.filter((instance) =>
        instance.name?.startsWith('Regular'),
      ),
    ).toHaveLength(21);
  });

  test('are the same at every location', async () => {
    const font = await parseAsset(PENNSTANDER);
    const bold = font.atLocation({ wght: 700 });
    expect(bold.variationAxes).toBe(font.variationAxes);
    expect(bold.namedInstances).toBe(font.namedInstances);
  });

  test('fall back to the tag, and to null, without a name table', async () => {
    const font = await parse(withoutTable(readAsset(PENNSTANDER), 'name'));
    expect(font.variationAxes.map((axis) => axis.name)).toEqual([
      'wght',
      'MWGT',
      'MLNT',
    ]);
    expect(font.namedInstances[3].name).toBeNull();
  });

  test('are empty for a static font', async () => {
    const font = await loadFont('STIX2Math.otf');
    expect(font.variationAxes).toEqual([]);
    expect(font.namedInstances).toEqual([]);
    expect(font.location).toEqual({});
  });
});

const axis = (
  tag: string,
  name: string,
  minValue: number,
  defaultValue: number,
  maxValue: number,
): FontVariationAxis => ({
  tag,
  name,
  minValue,
  defaultValue,
  maxValue,
  hidden: false,
});

describe('the default location', () => {
  test("is Pennstander Math's Regular instance", async () => {
    const font = await parseAsset(PENNSTANDER);
    expect(font.location).toEqual({ wght: 400, MWGT: 0, MLNT: -7.5 });
  });

  test("is Somerville Math's Regular instance, not one of its other Regular … instances", async () => {
    const font = await parseAsset(SOMERVILLE);
    expect(font.location).toEqual({
      wdth: 100,
      wght: 400,
      MGHT: 700,
      opsz: 550,
      STYA: 5,
      STYB: 5,
      ARLN: 100,
      ARHD: 100,
      INSL: 0,
    });
  });

  // PennstanderMath-Regular.otf, which @math-blocks/fonts ships, is the
  // variable font's Regular instance, with CFF outlines.
  test("draws Pennstander Math as its static Regular's advances and bounds", async () => {
    const variable = await parseAsset(PENNSTANDER);
    const regular = await loadFont('PennstanderMath-Regular.otf');
    // The static font's coordinates are rounded to whole units, and the
    // variable font's aren't, so a coordinate can differ by up to a unit,
    // and a width or height, the difference of two, by up to two.
    const TOLERANCES = {
      advance: 1,
      bearingX: 1,
      bearingY: 1,
      width: 2,
      height: 2,
    } as const;
    for (const char of ['x', '(', '∫', '𝑎', '+', '7', '𝐀']) {
      const actual = variable.getGlyphMetrics(variable.getGlyphID(char));
      const expected = regular.getGlyphMetrics(regular.getGlyphID(char));
      const far = Object.entries(TOLERANCES).filter(
        ([key, tolerance]) =>
          Math.abs(
            actual[key as keyof typeof TOLERANCES] -
              expected[key as keyof typeof TOLERANCES],
          ) > tolerance,
      );
      expect([char, far]).toEqual([char, []]);
    }
  });

  test('falls back to the weight class, then to the default location, without names', async () => {
    // Without names, no instance is called Regular, so the instance whose
    // wght is OS/2's usWeightClass (400) is used.
    const noNames = await parse(withoutTable(readAsset(PENNSTANDER), 'name'));
    expect(noNames.location).toEqual({ wght: 400, MWGT: 0, MLNT: -7.5 });
    // Without OS/2 either, or with a truncated one, it's the default
    // location.
    const neither = await parse(
      withoutTable(withoutTable(readAsset(PENNSTANDER), 'name'), 'OS/2'),
    );
    expect(neither.location).toEqual({ wght: 100, MWGT: 0, MLNT: 0 });
    const truncated = await parse(
      withTableLength(withoutTable(readAsset(PENNSTANDER), 'name'), 'OS/2', 4),
    );
    expect(truncated.location).toEqual({ wght: 100, MWGT: 0, MLNT: 0 });
  });
});

describe('pickDefaultLocation', () => {
  const axes = [
    axis('wght', 'Weight', 100, 100, 900),
    axis('wdth', 'Width', 50, 100, 200),
  ];
  const instance = (
    name: string | null,
    wght: number,
    wdth: number,
  ): FontNamedInstance => ({ name, location: { wght, wdth } });

  test('picks the instance named Regular, ignoring case and spaces', () => {
    const instances = [
      instance('Regular Bold', 700, 100),
      instance(' regular ', 400, 150),
      instance('Book', 400, 100),
    ];
    expect(pickDefaultLocation(axes, instances, 400)).toEqual({
      wght: 400,
      wdth: 150,
    });
  });

  test("else the weight class's instance nearest the other axes' defaults", () => {
    const instances = [
      instance('Regular Bold', 700, 100),
      instance('Book Wide', 400, 200),
      instance(null, 400, 75),
      instance('Book Narrow', 400, 50),
    ];
    // wdth 75 is a quarter of the way from 100 to 50; 200 is all the way to
    // its end.
    expect(pickDefaultLocation(axes, instances, 400)).toEqual({
      wght: 400,
      wdth: 75,
    });
    // The first of two at the same distance.
    expect(
      pickDefaultLocation(
        axes,
        [instance('A', 400, 200), instance('B', 400, 50)],
        400,
      ),
    ).toEqual({ wght: 400, wdth: 200 });
  });

  test('else the default location', () => {
    const instances = [instance('Bold', 700, 100)];
    const defaults = { wght: 100, wdth: 100 };
    expect(pickDefaultLocation(axes, instances, 400)).toEqual(defaults);
    expect(pickDefaultLocation(axes, instances, undefined)).toEqual(defaults);
    // Without a wght axis, the weight class means nothing.
    expect(
      pickDefaultLocation(
        [axis('wdth', 'Width', 50, 100, 200)],
        [{ name: 'Book', location: { wdth: 50 } }],
        400,
      ),
    ).toEqual({ wdth: 100 });
  });
});

// Glyphs at a few locations, as fontTools draws them, with the MATH values
// that vary. Each glyph row is [character, glyph ID after rvrn, advance
// (rounded), command count, letters hash, sum, positional sum, italic
// correction, top accent attachment], and the constants are AxisHeight,
// AccentBaseHeight, SubscriptShiftDown, SuperscriptShiftUp,
// FractionRuleThickness and RadicalRuleThickness, in design units. Axes a
// location leaves out take the Regular instance's values. The first location
// of each font is its Regular instance, and Somerville's second is its
// default location, where rvrn swaps K, g, m and three math italics.
//
// To regenerate, with fontTools 4.68.0:
//
//   axes = {a.axisTag: (a.minValue, a.defaultValue, a.maxValue)
//           for a in font['fvar'].axes}
//   # Rounded to F2DOT14 before and after avar, as the spec, HarfBuzz and
//   # fontTools' instancer do.
//   f2 = lambda loc: {k: floatToFixedToFloat(v, 14) for k, v in loc.items()}
//   coords = f2(font['avar'].renormalizeLocation(
//       f2(normalizeLocation({**regular, **location}, axes)), font,
//       dropZeroes=False))
//   # The glyph: cmap, then the rvrn lookups of the first
//   # FeatureVariationRecord whose conditions hold at coords.
//   glyphs = font.getGlyphSet(location=coords, normalized=True)
//   pen = DecomposingRecordingPen(glyphs); glyphs[name].draw(pen)
//   # Summarize the commands as gvar.test.ts does; the advance is
//   # glyphs[name].width. MATH values are their Value plus, for a
//   # VariationIndex device table, VarStoreInstancer(font['GDEF'].table
//   # .VarStore, font['fvar'].axes, coords)[(StartSize << 16) + EndSize].
type GlyphRow = [
  string,
  number,
  number,
  number,
  string,
  number,
  number,
  number | null,
  number | null,
];
type LocationRow = {
  readonly location: Readonly<Record<string, number>>;
  readonly constants: readonly number[];
  readonly glyphs: readonly GlyphRow[];
};

const CONSTANTS = [
  'axisHeight',
  'accentBaseHeight',
  'subscriptShiftDown',
  'superscriptShiftUp',
  'fractionRuleThickness',
  'radicalRuleThickness',
] as const;

const AT_LOCATIONS: [string, LocationRow[]][] = [
  [
    PENNSTANDER,
    [
      {
        location: { wght: 400, MWGT: 0, MLNT: -7.5 },
        constants: [600, 980, 337.5, 800, 175.75, 175.75],
        glyphs: [
          [
            'x',
            2076,
            1102,
            29,
            '7d3422f5',
            60407.6875,
            2985734.9375,
            null,
            null,
          ], // x
          ['(', 1163, 868, 21, '780e885d', 40185.375, 1547304.1875, null, null], // parenleft
          ['∫', 1547, 1327, 32, '913d5fa9', 74403, 4286931.25, 412.5, null], // singleintegral
          [
            '𝑎',
            2297,
            1267,
            38,
            '75a0f7c1',
            80450.0625,
            5081820.4375,
            null,
            731.25,
          ], // u1D44E
          ['$', 131, 1027, 49, '24ab518b', 98883.625, 8765346.0625, null, null], // dollar
          [
            '⨋',
            888,
            1419,
            71,
            '8a935c5e',
            197659.375,
            25937061.5625,
            439.25,
            null,
          ], // uni2A0B
          [
            '⊌',
            603,
            1169,
            79,
            'd829d970',
            161060.0625,
            24184001.9375,
            null,
            647.875,
          ], // multiset
          [
            'ℚ',
            2226,
            1258,
            50,
            '2f3dcb98',
            108718.6875,
            10175543.75,
            null,
            598.5,
          ], // QdoubleStruck
        ],
      },
      {
        location: { wght: 700 },
        constants: [600, 980, 375, 800, 284.5, 284.5],
        glyphs: [
          ['x', 2076, 1125, 29, '7d3422f5', 61177.375, 3024255.875, null, null], // x
          ['(', 1163, 880, 21, '780e885d', 41345.25, 1625080.875, null, null], // parenleft
          ['∫', 1547, 1415, 32, '913d5fa9', 79845, 4615025.5, 375, null], // singleintegral
          ['𝑎', 2297, 1273, 38, '75a0f7c1', 79097.625, 5045216.125, null, 729], // u1D44E
          ['$', 131, 1027, 49, '24ab518b', 99228.25, 8786514.625, null, null], // dollar
          [
            '⨋',
            7488,
            1506,
            72,
            '0c55966b',
            210979.875,
            28057173.5,
            522.5,
            null,
          ], // uni2A0B.heavy
          [
            '⊌',
            604,
            1228,
            77,
            '74c8e735',
            215288.875,
            34476578.125,
            null,
            707.25,
          ], // multiset.heavy
          ['ℚ', 2227, 1326, 40, '69233b05', 87433.375, 6348500.5, null, 666], // QdoubleStruck.heavy
        ],
      },
      {
        location: { wght: 900, MWGT: 100, MLNT: -15 },
        constants: [600, 980, 400, 800, 357, 357],
        glyphs: [
          ['x', 2076, 1140, 29, '7d3422f5', 61690.5, 3049936.5, null, null], // x
          ['(', 1163, 888, 21, '780e885d', 42118.5, 1676932, null, null], // parenleft
          ['∫', 1547, 1473, 32, '913d5fa9', 83473, 4833755, 350, null], // singleintegral
          ['𝑎', 2297, 1340, 38, '75a0f7c1', 79822, 5105759.5, null, 855], // u1D44E
          ['$', 131, 1027, 49, '24ab518b', 99458, 8800627, null, null], // dollar
          ['⨋', 7488, 1563, 72, '0c55966b', 221498.5, 28833602, 578, null], // uni2A0B.heavy
          ['⊌', 604, 1268, 77, '74c8e735', 228647.5, 36649393, null, 732], // multiset.heavy
          ['ℚ', 2227, 1371, 40, '69233b05', 89772, 6555276.5, null, 686], // QdoubleStruck.heavy
        ],
      },
      {
        location: { wght: 250, MWGT: 80, MLNT: -3 },
        constants: [600, 980, 318.75, 800, 121.375, 121.375],
        glyphs: [
          [
            'x',
            2076,
            1090,
            29,
            '7d3422f5',
            60022.8438,
            2966474.4688,
            null,
            null,
          ], // x
          [
            '(',
            1163,
            862,
            21,
            '780e885d',
            39605.4375,
            1508415.8438,
            null,
            null,
          ], // parenleft
          ['∫', 1547, 1283, 32, '913d5fa9', 71682, 4122884.125, 431.25, null], // singleintegral
          [
            '𝑎',
            2297,
            1206,
            38,
            '75a0f7c1',
            80237.4924,
            5065785.1098,
            null,
            651.0033,
          ], // u1D44E
          [
            '$',
            131,
            1027,
            49,
            '24ab518b',
            98711.3125,
            8754761.7812,
            null,
            null,
          ], // dollar
          [
            '⨋',
            888,
            1376,
            71,
            '8a935c5e',
            191095.1875,
            24686212.7812,
            397.625,
            null,
          ], // uni2A0B
          [
            '⊌',
            603,
            1139,
            79,
            'd829d970',
            154150.0312,
            23275236.2188,
            null,
            624.4375,
          ], // multiset
          [
            'ℚ',
            2226,
            1224,
            50,
            '2f3dcb98',
            106132.0938,
            9885783.625,
            null,
            572.25,
          ], // QdoubleStruck
        ],
      },
    ],
  ],
  [
    SOMERVILLE,
    [
      {
        location: {
          wdth: 100,
          wght: 400,
          MGHT: 700,
          opsz: 550,
          STYA: 5,
          STYB: 5,
          ARLN: 100,
          ARHD: 100,
          INSL: 0,
        },
        constants: [265, 550, 230, 440, 10.3957, 10.3957],
        glyphs: [
          [
            'x',
            55,
            614,
            54,
            '02d6ca9a',
            46792.049,
            4026428.4058,
            null,
            321.9866,
          ], // x
          ['π', 63, 710, 59, 'd48a6512', 59244.2176, 7084891.8192, null, null], // pi
          [
            'K',
            14,
            762,
            62,
            'c7ba409b',
            64662.8385,
            6427862.2522,
            null,
            379.9239,
          ], // K
          [
            'g',
            36,
            595,
            72,
            '99c111ce',
            65816.2783,
            10988333.4191,
            null,
            267.2339,
          ], // g
          [
            'm',
            44,
            973,
            103,
            '0dc34406',
            95176.7802,
            16839979.1984,
            null,
            486.2011,
          ], // m
          [
            'w',
            54,
            857,
            41,
            '626ea2b8',
            43273.6835,
            2593249.3061,
            null,
            453.9724,
          ], // w
          [
            '𝑔',
            190,
            583,
            78,
            'd6f02127',
            70619.3759,
            13324007.9469,
            null,
            340.7105,
          ], // u1D454
          [
            '𝑤',
            205,
            886,
            85,
            '168fbcbb',
            114648.3664,
            18439840.8622,
            null,
            562.4523,
          ], // u1D464
          [
            '𝑧',
            208,
            553,
            66,
            'c709d60a',
            65277.046,
            6981605.8813,
            null,
            352.7782,
          ], // u1D467
          [
            '∫',
            508,
            517,
            62,
            'aef75705',
            48601.0387,
            2727507.2804,
            126.926,
            null,
          ], // integral
          [
            '↔',
            805,
            1014,
            49,
            '315656a4',
            48287.5946,
            3440392.2607,
            null,
            null,
          ], // arrowboth
        ],
      },
      {
        location: {
          wdth: 95,
          wght: 360,
          MGHT: 360,
          opsz: 5,
          STYA: 5,
          STYB: 5,
          ARLN: 200,
          ARHD: 100,
          INSL: 0,
        },
        constants: [265, 550, 230, 440, 80, 80],
        glyphs: [
          ['x', 55, 707, 54, '02d6ca9a', 50878, 4396762.5, null, 364], // x
          ['π', 63, 665, 59, 'd48a6512', 57167, 6932752, null, null], // pi
          ['K', 909, 842, 59, 'a244a8e1', 67557, 6469994, null, 422], // K.varAlt01, with K's attachment
          ['g', 892, 605, 61, 'f03ee137', 42516, 5527717.5, null, 269], // g.varAlt01
          ['m', 894, 1064, 83, '76b6593a', 81136.5, 11474743, null, 531], // m.varAlt01
          ['w', 54, 915, 41, '626ea2b8', 42603.5, 2542182, null, 472], // w
          ['𝑔', 901, 650, 64, 'd9bec1b4', 44777, 3576209, null, 363], // u1D454.varAlt01
          ['𝑤', 903, 890, 62, 'a45ef3b7', 81929, 10154492.5, null, 579], // u1D464.varAlt01
          ['𝑧', 905, 521, 39, 'de9d815f', 34254, 1850508, null, 311], // u1D467.varAlt01
          ['∫', 508, 592, 62, 'aef75705', 50879, 3045936, 130, null], // integral
          ['↔', 805, 1200, 49, '315656a4', 54263, 4008395, null, null], // arrowboth
        ],
      },
      {
        location: { wght: 900, opsz: 1200, ARLN: 0 },
        constants: [265, 550, 230, 440, 20, 20],
        glyphs: [
          [
            'x',
            55,
            625,
            54,
            '02d6ca9a',
            47235.7409,
            4055179.3442,
            null,
            328.8884,
          ], // x
          ['π', 63, 682, 59, 'd48a6512', 57996.0707, 6942644.457, null, null], // pi
          [
            'K',
            14,
            825,
            62,
            'c7ba409b',
            69470.853,
            7010906.9392,
            null,
            445.333,
          ], // K
          [
            'g',
            36,
            621,
            72,
            '99c111ce',
            66774.0322,
            11297729.6026,
            null,
            270.7219,
          ], // g
          [
            'm',
            44,
            1001,
            103,
            '0dc34406',
            97817.0211,
            17279519.1172,
            null,
            499.9438,
          ], // m
          [
            'w',
            54,
            856,
            41,
            '626ea2b8',
            45313.8923,
            2666647.0698,
            null,
            465.9439,
          ], // w
          [
            '𝑔',
            190,
            595,
            78,
            'd6f02127',
            69808.9582,
            13401785.832,
            null,
            341.9996,
          ], // u1D454
          [
            '𝑤',
            205,
            903,
            85,
            '168fbcbb',
            119828.657,
            19117104.6832,
            null,
            570.2213,
          ], // u1D464
          [
            '𝑧',
            906,
            584,
            66,
            'c709d60a',
            67397.1714,
            7870295.1165,
            null,
            353.8326,
          ], // u1D467.varAlt02
          [
            '∫',
            508,
            682,
            62,
            'aef75705',
            55137.9006,
            3266697.1854,
            140.5558,
            null,
          ], // integral
          ['↔', 805, 880, 49, '315656a4', 43975.8386, 3048002.4554, null, null], // arrowboth
        ],
      },
      {
        location: { wdth: 113, MGHT: 900, INSL: 100, opsz: 300 },
        constants: [265, 550, 230, 440, 13.1125, 13.1125],
        glyphs: [
          [
            'x',
            55,
            726,
            54,
            '02d6ca9a',
            51533.0038,
            4461989.1187,
            null,
            379.565,
          ], // x
          ['π', 63, 766, 59, 'd48a6512', 62615.5304, 7455709.0288, null, null], // pi
          [
            'K',
            14,
            830,
            62,
            'c7ba409b',
            68912.1162,
            6907724.1024,
            null,
            423.4813,
          ], // K
          [
            'g',
            36,
            675,
            72,
            '99c111ce',
            70591.0863,
            11672246.1864,
            null,
            297.3004,
          ], // g
          [
            'm',
            44,
            1118,
            103,
            '0dc34406',
            105026.6838,
            18766068.6657,
            null,
            559.3528,
          ], // m
          [
            'w',
            54,
            947,
            41,
            '626ea2b8',
            45818.7721,
            2773261.1297,
            null,
            509.1893,
          ], // w
          [
            '𝑔',
            190,
            650,
            78,
            'd6f02127',
            76299.4049,
            14174272.7429,
            null,
            366.8327,
          ], // u1D454
          [
            '𝑤',
            205,
            1025,
            85,
            '168fbcbb',
            123755.932,
            19630661.6214,
            null,
            628.012,
          ], // u1D464
          [
            '𝑧',
            208,
            657,
            66,
            'c709d60a',
            71252.5415,
            7778242.3115,
            null,
            408.5741,
          ], // u1D467
          [
            '∫',
            508,
            843,
            62,
            'aef75705',
            63914.7082,
            3710947.3243,
            32.521,
            null,
          ], // integral
          [
            '↔',
            805,
            1200,
            49,
            '315656a4',
            54156.2153,
            3886245.5095,
            null,
            null,
          ], // arrowboth
        ],
      },
    ],
  ],
];

describe.each(AT_LOCATIONS)('%s', (file, locations) => {
  test.each(locations)(
    'atLocation($location) draws and measures as fontTools does',
    async ({ location, constants, glyphs }) => {
      const font = (await parseAsset(file)).atLocation(location);
      expect(
        CONSTANTS.map((name) => font.math.constantRecords[name].value),
      ).toEqual(constants.map((value) => expect.closeTo(value, 3) as number));
      for (const [
        char,
        glyphID,
        advance,
        count,
        letters,
        sum,
        weightedSum,
        italicCorrection,
        accentAttachment,
      ] of glyphs) {
        const id = font.getGlyphID(char);
        const glyph = font.getGlyph(id);
        const [actualCount, actualLetters, actualSum, actualWeightedSum] =
          summarize(glyph.path);
        expect([
          char,
          id,
          Math.round(glyph.metrics.advance),
          actualCount,
          actualLetters,
        ]).toEqual([char, glyphID, advance, count, letters]);
        expect([char, actualSum, actualWeightedSum]).toEqual([
          char,
          expect.closeTo(sum, 2),
          expect.closeTo(weightedSum, 2),
        ]);
        const { glyphInfo } = font.math;
        expect([
          char,
          glyphInfo.getItalicCorrection(id)?.value ?? null,
          glyphInfo.getTopAccentAttachment(id)?.value ?? null,
        ]).toEqual([
          char,
          italicCorrection === null
            ? null
            : (expect.closeTo(italicCorrection, 3) as number),
          accentAttachment === null
            ? null
            : (expect.closeTo(accentAttachment, 3) as number),
        ]);
        expect(font.getGlyphMetrics(id).advance).toEqual(glyph.metrics.advance);
      }
    },
  );
});

describe('atLocation', () => {
  test('returns the same font for the same location', async () => {
    const font = await parseAsset(PENNSTANDER);
    const bold = font.atLocation({ wght: 700 });
    expect(font.atLocation({ wght: 700 })).toBe(bold);
    // Axes left out are the Regular instance's, so these are the same.
    expect(font.atLocation({ wght: 700, MWGT: 0, MLNT: -7.5 })).toBe(bold);
    expect(bold.location).toEqual({ wght: 700, MWGT: 0, MLNT: -7.5 });
    // Any font reaches the same locations.
    expect(bold.atLocation({ wght: 700 })).toBe(bold);
    expect(bold.atLocation({})).toBe(font);
    expect(font.atLocation({})).toBe(font);
    expect(font.atLocation(font.location)).toBe(font);
  });

  test('clamps values to the axis ranges, and ignores unknown axes and non-numbers', async () => {
    const font = await parseAsset(PENNSTANDER);
    const black = font.atLocation({ wght: 900 });
    expect(font.atLocation({ wght: 5000 })).toBe(black);
    expect(font.atLocation({ wght: 900, XXXX: 3 })).toBe(black);
    expect(font.atLocation({ wght: NaN })).toBe(font);
    expect(font.atLocation({ wght: Infinity })).toBe(font);
    expect(font.atLocation({ MLNT: 10 }).location).toEqual({
      wght: 400,
      MWGT: 0,
      MLNT: 0,
    });
  });

  test(`keeps the ${LOCATION_CACHE_SIZE} most recent locations, besides the Regular one`, async () => {
    const font = await parseAsset(PENNSTANDER);
    const first = font.atLocation({ wght: 100 });
    const second = font.atLocation({ wght: 101 });
    for (let i = 2; i < LOCATION_CACHE_SIZE; i++) {
      font.atLocation({ wght: 100 + i });
    }
    // Using the first again makes the second the least recent.
    expect(font.atLocation({ wght: 100 })).toBe(first);
    font.atLocation({ wght: 200 });
    expect(font.atLocation({ wght: 100 })).toBe(first);
    expect(font.atLocation({ wght: 101 })).not.toBe(second);
    expect(font.atLocation({})).toBe(font);
  });

  test('varies glyphs at the default location where avar moves it, and MATH values only away from it', async () => {
    const font = await parseAsset(PENNSTANDER);
    const defaults = atDefaultLocation(font);
    expect(defaults.location).toEqual({ wght: 100, MWGT: 0, MLNT: 0 });
    // Pennstander's avar 2 maps the default location's MWGT to 0.25, so its
    // normalized coordinates aren't all 0 there. With fontTools:
    //   font['avar'].renormalizeLocation({'wght': 0, 'MWGT': 0, 'MLNT': 0},
    //       font, dropZeroes=False)  # {'wght': 0, 'MWGT': 0.25, 'MLNT': 0}
    // That changes the math bold sans digits, such as 𝟬 (glyph 2369), but
    // not x (glyph 2076).
    expect(defaults.getGlyph(2076)).not.toBe(font.getGlyph(2076));
    const { glyphs } = await loadVariableGlyphs(PENNSTANDER);
    expect(summarize(defaults.getGlyph(2369).path)).not.toEqual(
      summarize(glyphs.getGlyph(2369).path),
    );
    expect(summarize(defaults.getGlyph(2076).path)).toEqual(
      summarize(glyphs.getGlyph(2076).path),
    );

    const somerville = atDefaultLocation(await parseAsset(SOMERVILLE));
    // At its default location, glyphs are the default ones, and so is MATH
    // apart from rvrn.
    const x = somerville.getGlyphID('x');
    expect(somerville.getGlyph(x).metrics.advance).toEqual(707);
    expect(somerville.math.constants.fractionRuleThickness).toEqual(80 / 1240);
  });

  test('applies rvrn to getGlyphID', async () => {
    const font = await parseAsset(PENNSTANDER);
    // fontTools: the "heavy" glyphs switch in at wght 0.5 normalized, which
    // avar maps from about wght 500 in user units.
    expect(font.getGlyphID('ℚ')).toEqual(2226);
    expect(font.atLocation({ wght: 700 }).getGlyphID('ℚ')).toEqual(2227);
  });

  test('works without avar, gvar, GDEF or GSUB', async () => {
    let bytes = readAsset(PENNSTANDER);
    for (const tag of ['avar', 'gvar', 'GDEF', 'GSUB']) {
      bytes = withoutTable(bytes, tag);
    }
    const font = await parse(bytes);
    const bold = font.atLocation({ wght: 700 });
    // Nothing varies, and nothing is swapped.
    expect(bold.getGlyph(2076)).toBe(font.getGlyph(2076));
    expect(bold.math).toBe(font.math);
    expect(bold.getGlyphID('ℚ')).toEqual(2226);
  });

  test('applies rvrn to the glyphs of size variants', async () => {
    // Neither font's rvrn swaps a size variant or assembly part, so this
    // gives Pennstander a GSUB whose rvrn always swaps uni2A0B.disp (889),
    // the display-size ⨋, for glyph 890.
    const gsub = new Writer().u16(1).u16(0).u16(10).u16(30).u16(44);
    // ScriptList: DFLT, whose default language system has feature 0.
    gsub.u16(1).tag('DFLT').u16(8).u16(4).u16(0);
    gsub.u16(0).u16(0xffff).u16(1).u16(0);
    // FeatureList: rvrn, with lookup 0.
    gsub.u16(1).tag('rvrn').u16(8).u16(0).u16(1).u16(0);
    // LookupList: a single substitution, format 2, of 889 to 890.
    gsub.u16(1).u16(4).u16(1).u16(0).u16(1).u16(8);
    gsub.u16(2).u16(8).u16(1).u16(890).u16(1).u16(1).u16(889);
    const font = await parse(
      withTable(readAsset(PENNSTANDER), 'GSUB', gsub.buffer()),
    );
    const construction = font.math.variants.getVertGlyphConstruction(888);
    expect(
      construction?.mathGlyphVariantRecords.map(
        (record) => record.variantGlyph,
      ),
    ).toEqual([890]);
    expect(font.getGlyphID('⨋')).toEqual(888);
  });

  test('returns the font itself for a static font', async () => {
    const font = await loadFont('STIX2Math.otf');
    expect(font.atLocation({ wght: 700 })).toBe(font);
  });

  test("gives glyphs that rvrn swaps in their originals' top accent attachments, if they have none", async () => {
    const font = atDefaultLocation(await parseAsset(SOMERVILLE));
    // fontTools, at the default location, where every coordinate is 0:
    //   info = font['MATH'].table.MathGlyphInfo.MathTopAccentAttachment
    //   dict(zip(info.TopAccentCoverage.glyphs, info.TopAccentAttachment))
    // has K 422, k 370 and u1D43D 661, but not K.varAlt01, k.varAlt01 or
    // u1D43D.varAlt01, which rvrn swaps them for. g.varAlt01 has its own,
    // 269, which wins over g's 279.
    const cases: [string, number, number][] = [
      ['K', 909, 422],
      ['k', 907, 370],
      ['𝐽', 908, 661],
      ['g', 892, 269],
    ];
    for (const [char, glyphID, attachment] of cases) {
      const id = font.getGlyphID(char);
      expect([
        char,
        id,
        font.math.glyphInfo.getTopAccentAttachment(id)?.value,
      ]).toEqual([char, glyphID, attachment]);
    }
  });
});

describe('substituteMathGlyphs', () => {
  const construction = (
    variants: readonly number[],
    parts: readonly number[] | null,
  ): GlyphConstruction => ({
    mathGlyphVariantRecords: variants.map((variantGlyph) => ({
      variantGlyph,
      advanceMeasurement: 100,
    })),
    glyphAssembly: parts && {
      italicsCorrection: { value: 0, deviceOffset: 0 },
      partRecords: parts.map((glyphID) => ({
        glyphID,
        startConnectorLength: 0,
        endConnectorLength: 0,
        fullAdvance: 100,
        partsFlags: 0,
      })),
    },
  });
  const math = {
    variants: {
      minConnectorOverlap: 10,
      getVertGlyphConstruction: (glyphID: number) =>
        glyphID === 1 ? construction([1, 2, 3], [4, 5]) : null,
      getHorizGlyphConstruction: (glyphID: number) =>
        glyphID === 1 ? construction([1, 2], null) : null,
    },
  } as unknown as MathTable;

  test('swaps the glyphs of size variants and assembly parts', () => {
    const swapped = substituteMathGlyphs(
      math,
      new Map([
        [2, 20],
        [5, 50],
      ]),
    );
    const vertical = swapped.variants.getVertGlyphConstruction(1);
    expect(
      vertical?.mathGlyphVariantRecords.map((record) => record.variantGlyph),
    ).toEqual([1, 20, 3]);
    expect(
      vertical?.glyphAssembly?.partRecords.map((part) => part.glyphID),
    ).toEqual([4, 50]);
    expect(
      swapped.variants
        .getHorizGlyphConstruction(1)
        ?.mathGlyphVariantRecords.map((record) => record.variantGlyph),
    ).toEqual([1, 20]);
    expect(swapped.variants.getHorizGlyphConstruction(1)?.glyphAssembly).toBe(
      null,
    );
    expect(swapped.variants.getVertGlyphConstruction(2)).toBeNull();
    expect(swapped.variants.minConnectorOverlap).toEqual(10);
    // Each construction is made once.
    expect(swapped.variants.getVertGlyphConstruction(1)).toBe(vertical);
  });

  test('returns the table itself when nothing is swapped', () => {
    expect(substituteMathGlyphs(math, new Map())).toBe(math);
  });

  test("gives a substitute without a top accent attachment its original's", () => {
    const attachments = new Map([
      [1, 100],
      [2, 200],
      [3, 300],
      [5, 500],
      [20, 2000],
    ]);
    const withAttachments = {
      ...math,
      glyphInfo: {
        getTopAccentAttachment: (glyphID: number) => {
          const value = attachments.get(glyphID);
          return value === undefined ? undefined : { value, deviceOffset: 0 };
        },
      },
    } as unknown as MathTable;
    const { glyphInfo } = substituteMathGlyphs(
      withAttachments,
      new Map([
        [2, 20],
        [5, 50],
        [3, 50],
        [4, 40],
      ]),
    );
    const attachment = (glyphID: number): number | undefined =>
      glyphInfo.getTopAccentAttachment(glyphID)?.value;
    // A substitute's own attachment wins.
    expect(attachment(20)).toEqual(2000);
    // Else the lowest of its originals'.
    expect(attachment(50)).toEqual(300);
    // Neither has one.
    expect(attachment(40)).toBeUndefined();
    // Glyphs that aren't substitutes keep their own, or none.
    expect(attachment(1)).toEqual(100);
    expect(attachment(6)).toBeUndefined();
  });
});

describe('combined fonts', () => {
  test('put every subset at the same location', async () => {
    const pennstander = await parseAsset(PENNSTANDER);
    const font = combineFonts({ base: pennstander });
    expect(font.location).toEqual(pennstander.location);
    expect(font.variationAxes).toBe(pennstander.variationAxes);
    expect(font.namedInstances).toBe(pennstander.namedInstances);

    const bold = font.atLocation({ wght: 700 });
    expect(bold.location).toEqual({ wght: 700, MWGT: 0, MLNT: -7.5 });
    expect(bold.getGlyph(bold.getGlyphID('x'))).toBe(
      pennstander.atLocation({ wght: 700 }).getGlyph(2076),
    );
    expect(bold.math.constants.fractionRuleThickness).toEqual(284.5 / 2000);
    expect(font.atLocation({ wght: 700 })).toBe(bold);
    expect(font.atLocation({})).toBe(font);
  });

  test('add subsets at their own location', async () => {
    const pennstander = await parseAsset(PENNSTANDER);
    const bold = combineFonts({ base: pennstander }).atLocation({
      wght: 700,
    }) as ReturnType<typeof combineFonts>;
    const withCalculus = bold.withGroup('calculus', pennstander);
    expect(withCalculus.location).toEqual(bold.location);
    expect(withCalculus.getGlyph(withCalculus.getGlyphID('∫'))).toBe(
      pennstander.atLocation({ wght: 700 }).getGlyph(1547),
    );
  });

  test(`keep the ${LOCATION_CACHE_SIZE} most recent locations`, async () => {
    const font = combineFonts({ base: await parseAsset(PENNSTANDER) });
    const first = font.atLocation({ wght: 100 });
    for (let i = 1; i <= LOCATION_CACHE_SIZE; i++) {
      font.atLocation({ wght: 100 + i });
    }
    expect(font.atLocation({ wght: 100 })).not.toBe(first);
    const again = font.atLocation({ wght: 100 });
    expect(font.atLocation({ wght: 100 })).toBe(again);
  });

  test("stay at their base subset's location after it leaves the location cache", async () => {
    const pennstander = await parseAsset(PENNSTANDER);
    const bold = pennstander.atLocation({ wght: 700 });
    const font = combineFonts({ base: bold });
    for (let i = 0; i <= LOCATION_CACHE_SIZE; i++) {
      pennstander.atLocation({ wght: 200 + i });
    }
    expect(pennstander.atLocation({ wght: 700 })).not.toBe(bold);
    expect(font.atLocation({ wght: 700 })).toBe(font);
    // Axes left out take the font's default values, not this font's, as for
    // any font, so this is another location.
    expect(font.atLocation({}).location).toEqual(pennstander.location);
  });

  test('return the font they were moved from when moved back', async () => {
    const font = combineFonts({ base: await parseAsset(PENNSTANDER) });
    const bold = font.atLocation({ wght: 700 });
    expect(bold.atLocation({})).toBe(font);
    expect(bold.atLocation({ wght: 300 })).toBe(font.atLocation({ wght: 300 }));
    expect(bold.atLocation({ wght: 700 })).toBe(bold);
  });

  test('keep the most recently used locations', async () => {
    const font = combineFonts({ base: await parseAsset(PENNSTANDER) });
    const first = font.atLocation({ wght: 200 });
    const second = font.atLocation({ wght: 201 });
    for (let i = 2; i < LOCATION_CACHE_SIZE; i++) {
      font.atLocation({ wght: 200 + i });
    }
    // Using the first again makes the second the least recent.
    expect(font.atLocation({ wght: 200 })).toBe(first);
    font.atLocation({ wght: 300 });
    expect(font.atLocation({ wght: 200 })).toBe(first);
    expect(font.atLocation({ wght: 201 })).not.toBe(second);
  });

  test('of static fonts return themselves', async () => {
    const font = combineFonts({ base: await loadFont('STIX2Math.otf') });
    expect(font.atLocation({ wght: 700 })).toBe(font);
    expect(font.location).toEqual({});
  });
});

describe('isSameLocation', () => {
  test('compares every axis, in any order', () => {
    expect(isSameLocation({}, {})).toBe(true);
    expect(isSameLocation({ wght: 400, MLNT: 0 }, { MLNT: 0, wght: 400 })).toBe(
      true,
    );
    expect(isSameLocation({ wght: 400 }, { wght: 700 })).toBe(false);
    expect(isSameLocation({ wght: 400 }, { wght: 400, MLNT: 0 })).toBe(false);
    expect(isSameLocation({ wght: 400 }, { MLNT: 400 })).toBe(false);
  });
});

// The named instances drawn through atLocation, as SVG files that GitHub
// shows as images. Unlike gvar-*.svg, which uses normalized coordinates,
// these go through user coordinates and avar, as an app's would. The
// fontTools comparisons above are what check the outlines.
describe('SVG snapshots of named instances', () => {
  test.each([
    {
      file: PENNSTANDER,
      name: 'pennstander-math',
      chars: ['x', '𝑎', '(', '∫', '2'],
      // All nine.
      pick: () => true,
    },
    {
      file: SOMERVILLE,
      name: 'somerville-math',
      chars: ['x', 'g', 'K', '6', '↔'],
      // One per optical size, plus Regular's Bold and Black.
      pick: (instanceName: string) =>
        !instanceName.includes(' ') ||
        instanceName === 'Regular Bold' ||
        instanceName === 'Regular Black',
    },
  ])('$file', async ({ file, name, chars, pick }) => {
    const font = await parseAsset(file);
    const fontSize = font.head.unitsPerEm * 0.06;
    const rows = font.namedInstances
      .filter((instance) => instance.name !== null && pick(instance.name))
      .map((instance) => {
        const located = font.atLocation(instance.location);
        return {
          label: instance.name ?? '',
          glyphs: chars.map((char) =>
            located.getGlyph(located.getGlyphID(char)),
          ),
        };
      });
    const labelWidth =
      Math.max(...rows.map((row) => row.label.length)) * fontSize * 0.55;
    await expect(
      glyphRowsToSvg(rows, { labelWidth, fontSize }),
    ).toMatchFileSnapshot(`__snapshots__/named-instances-${name}.svg`);
  });
});

// Moves every point of a path by (dx, dy).
const translatePath = (glyphPath: Path, dx: number, dy: number): Path =>
  glyphPath.map((command): Command => {
    switch (command.type) {
      case 'M':
      case 'L':
        return { ...command, x: command.x + dx, y: command.y + dy };
      case 'Q':
        return {
          ...command,
          x1: command.x1 + dx,
          y1: command.y1 + dy,
          x: command.x + dx,
          y: command.y + dy,
        };
      case 'C':
        return {
          ...command,
          x1: command.x1 + dx,
          y1: command.y1 + dy,
          x2: command.x2 + dx,
          y2: command.y2 + dy,
          x: command.x + dx,
          y: command.y + dy,
        };
      case 'Z':
        return command;
    }
  });

// Hats over the letters whose rvrn substitutes have no top accent
// attachment of their own, as an SVG file that GitHub shows as an image.
// The first row centres the hat on the advance, which is where it went
// without the fallback; the second puts it on the top accent attachment,
// the original letter's for K, k and 𝐽, and g's substitute's own. The hat
// is raised as far as the letter rises above AccentBaseHeight. The test
// above checks the values.
test("SVG snapshot of hats on Somerville Math's swapped letters", async () => {
  const font = atDefaultLocation(await parseAsset(SOMERVILLE));
  const { unitsPerEm } = font.head;
  const hatID = font.getGlyphID('̂');
  const hat = font.getGlyph(hatID);
  const hatCentre =
    font.math.glyphInfo.getTopAccentAttachment(hatID)?.value ??
    hat.metrics.advance / 2;
  const accentBaseHeight = font.math.constants.accentBaseHeight * unitsPerEm;
  const withHat = (char: string, centred: boolean): Glyph => {
    const id = font.getGlyphID(char);
    const base = font.getGlyph(id);
    const x = centred
      ? base.metrics.advance / 2
      : (font.math.glyphInfo.getTopAccentAttachment(id)?.value ??
        base.metrics.advance / 2);
    const rise = Math.max(
      0,
      font.getGlyphMetrics(id).bearingY - accentBaseHeight,
    );
    return {
      ...base,
      path: [...base.path, ...translatePath(hat.path, x - hatCentre, rise)],
    };
  };
  const chars = ['K', 'k', '𝐽', 'g'];
  const rows = [
    {
      label: 'centred',
      glyphs: chars.map((char) => withHat(char, true)),
    },
    {
      label: 'attachment',
      glyphs: chars.map((char) => withHat(char, false)),
    },
  ];
  const fontSize = unitsPerEm * 0.06;
  await expect(
    glyphRowsToSvg(rows, { labelWidth: fontSize * 6, fontSize }),
  ).toMatchFileSnapshot('__snapshots__/accent-fallback-somerville-math.svg');
});

// What parse() draws a variable font as by default, its Regular instance,
// next to the font's default location, as SVG files that GitHub shows as
// images. For Pennstander Math, the static Regular that @math-blocks/fonts
// ships is drawn too, and parse()'s row should match it. The tests above
// check the values.
describe('SVG snapshots of the default instance', () => {
  test.each([
    {
      file: PENNSTANDER,
      name: 'pennstander-math',
      chars: ['x', '𝑎', '(', '∫', '2'],
      staticFile: 'PennstanderMath-Regular.otf',
    },
    {
      file: SOMERVILLE,
      name: 'somerville-math',
      chars: ['x', '𝐱', '𝐀', '6', '↔'],
      staticFile: null,
    },
  ])('$file', async ({ file, name, chars, staticFile }) => {
    const font = await parseAsset(file);
    const drawn = (label: string, at: Font) => ({
      label,
      glyphs: chars.map((char) => at.getGlyph(at.getGlyphID(char))),
    });
    const rows = [
      drawn('parse()', font),
      drawn('default location', atDefaultLocation(font)),
      ...(staticFile
        ? [drawn('static Regular', await loadFont(staticFile))]
        : []),
    ];
    const fontSize = font.head.unitsPerEm * 0.06;
    const labelWidth =
      Math.max(...rows.map((row) => row.label.length)) * fontSize * 0.55;
    await expect(
      glyphRowsToSvg(rows, { labelWidth, fontSize }),
    ).toMatchFileSnapshot(`__snapshots__/default-instance-${name}.svg`);
  });
});
