import { fromArrayBuffer } from '../byte-source';
import { parseMATH } from '../tables/math';

// Helpers for building small MATH tables. Every field in them is 16 bits, so a
// table is built as a list of uint16 values (negative numbers are written as
// int16) and each offset counts uint16 values from the start of its table.

const toBytes = (words: readonly number[]): ArrayBuffer => {
  const view = new DataView(new ArrayBuffer(words.length * 2));
  words.forEach((word, i) => view.setUint16(i * 2, word & 0xffff));
  return view.buffer;
};

const bytes = (words: number): number => words * 2;

// Coverage format 1: a sorted list of glyph IDs.
const coverage = (glyphIDs: readonly number[]): number[] => [
  1,
  glyphIDs.length,
  ...glyphIDs,
];

// MathConstants is 4 int16/uint16 values, 51 MathValueRecords and 1 int16.
const MATH_CONSTANTS_WORDS = 4 + 51 * 2 + 1;
const AXIS_HEIGHT = 250;
const mathConstants = (): number[] => {
  const words = new Array<number>(MATH_CONSTANTS_WORDS).fill(0);
  words[0] = 70; // scriptPercentScaleDown
  words[1] = 50; // scriptScriptPercentScaleDown
  words[6] = AXIS_HEIGHT; // axisHeight.value
  return words;
};

// MathGlyphInfo with an optional MathItalicsCorrectionInfo table (one glyph)
// and an optional ExtendedShapeCoverage (one glyph). A missing table gets a
// NULL offset.
const mathGlyphInfo = ({
  italicCorrection,
  extendedShape,
}: {
  readonly italicCorrection: {
    readonly glyphID: number;
    readonly value: number;
  } | null;
  readonly extendedShape: number | null;
}): number[] => {
  const headerWords = 4;
  const italicsCorrectionInfo = italicCorrection
    ? [
        // Coverage offset, count and one MathValueRecord.
        4 * 2,
        1,
        italicCorrection.value,
        0,
        ...coverage([italicCorrection.glyphID]),
      ]
    : [];
  const extendedShapeCoverage =
    extendedShape === null ? [] : coverage([extendedShape]);

  const italicsCorrectionInfoOffset = italicCorrection ? headerWords : 0;
  const extendedShapeCoverageOffset =
    extendedShape === null ? 0 : headerWords + italicsCorrectionInfo.length;

  return [
    bytes(italicsCorrectionInfoOffset),
    0, // MathTopAccentAttachment
    bytes(extendedShapeCoverageOffset),
    0, // MathKernInfo
    ...italicsCorrectionInfo,
    ...extendedShapeCoverage,
  ];
};

// MathVariants with one construction (a single variant, no assembly) for each
// glyph in `vertical` and `horizontal`. An empty list gets a NULL Coverage
// offset and a count of 0, the way fontTools writes it.
const mathVariants = ({
  vertical,
  horizontal,
}: {
  readonly vertical: readonly { glyphID: number; variant: number }[];
  readonly horizontal: readonly { glyphID: number; variant: number }[];
}): number[] => {
  const headerWords = 5 + vertical.length + horizontal.length;
  const constructionWords = 4; // assembly offset, count, one variant record

  const constructionsStart = headerWords;
  const vertCoverageStart =
    constructionsStart + (vertical.length + horizontal.length) * 4;
  const vertCoverage = vertical.length
    ? coverage(vertical.map((c) => c.glyphID))
    : [];
  const horizCoverageStart = vertCoverageStart + vertCoverage.length;
  const horizCoverage = horizontal.length
    ? coverage(horizontal.map((c) => c.glyphID))
    : [];

  const all = [...vertical, ...horizontal];

  return [
    10, // minConnectorOverlap
    vertical.length ? bytes(vertCoverageStart) : 0,
    horizontal.length ? bytes(horizCoverageStart) : 0,
    vertical.length,
    horizontal.length,
    ...all.map((_, i) => bytes(constructionsStart + i * constructionWords)),
    ...all.flatMap((c) => [0, 1, c.variant, 1000]),
    ...vertCoverage,
    ...horizCoverage,
  ];
};

// A MATH table. A null subtable gets a NULL offset in the header.
const mathTable = ({
  glyphInfo,
  variants,
}: {
  readonly glyphInfo: readonly number[] | null;
  readonly variants: readonly number[] | null;
}): ArrayBuffer => {
  const headerWords = 5;
  const constants = mathConstants();
  const constantsOffset = headerWords;
  const glyphInfoOffset = glyphInfo ? constantsOffset + constants.length : 0;
  const variantsOffset = variants
    ? constantsOffset + constants.length + (glyphInfo?.length ?? 0)
    : 0;

  return toBytes([
    1, // majorVersion
    0, // minorVersion
    bytes(constantsOffset),
    bytes(glyphInfoOffset),
    bytes(variantsOffset),
    ...constants,
    ...(glyphInfo ?? []),
    ...(variants ?? []),
  ]);
};

const UNITS_PER_EM = 1000;

const parse = (table: ArrayBuffer): ReturnType<typeof parseMATH> =>
  parseMATH(fromArrayBuffer(table), UNITS_PER_EM);

const glyphInfo = mathGlyphInfo({
  italicCorrection: { glyphID: 3, value: 40 },
  extendedShape: 5,
});

const construction = (variant: number): unknown => ({
  glyphAssembly: null,
  mathGlyphVariantRecords: [
    { variantGlyph: variant, advanceMeasurement: 1000 },
  ],
});

describe('parseMATH', () => {
  test('parses a table with all of its subtables', async () => {
    const math = await parse(
      mathTable({
        glyphInfo,
        variants: mathVariants({
          vertical: [{ glyphID: 7, variant: 8 }],
          horizontal: [{ glyphID: 9, variant: 10 }],
        }),
      }),
    );

    expect(math.constants.scriptPercentScaleDown).toEqual(70);
    expect(math.constants.axisHeight).toEqual(AXIS_HEIGHT / UNITS_PER_EM);
    expect(math.glyphInfo.getItalicCorrection(3)).toEqual({
      value: 40,
      deviceOffset: 0,
    });
    expect(math.glyphInfo.isExtendedShape(5)).toBe(true);
    expect(math.variants.getVertGlyphConstruction(7)).toEqual(construction(8));
    expect(math.variants.getHorizGlyphConstruction(9)).toEqual(
      construction(10),
    );
  });

  describe('NULL offsets', () => {
    test('a NULL vertical variants Coverage offset covers no glyphs', async () => {
      const math = await parse(
        mathTable({
          glyphInfo,
          variants: mathVariants({
            vertical: [],
            horizontal: [{ glyphID: 9, variant: 10 }],
          }),
        }),
      );

      expect(math.variants.vertGlyphCoverageOffset).toEqual(0);
      expect(math.variants.vertGlyphCount).toEqual(0);
      // Glyph ID 0 would be found if the Coverage table were read from the
      // start of MathVariants.
      for (const glyphID of [0, 1, 7, 9, 10]) {
        expect(math.variants.getVertGlyphConstruction(glyphID)).toBeNull();
      }
      expect(math.variants.getHorizGlyphConstruction(9)).toEqual(
        construction(10),
      );
    });

    test('a NULL horizontal variants Coverage offset covers no glyphs', async () => {
      const math = await parse(
        mathTable({
          glyphInfo,
          variants: mathVariants({
            vertical: [{ glyphID: 7, variant: 8 }],
            horizontal: [],
          }),
        }),
      );

      expect(math.variants.horizGlyphCoverageOffset).toEqual(0);
      for (const glyphID of [0, 1, 7, 9]) {
        expect(math.variants.getHorizGlyphConstruction(glyphID)).toBeNull();
      }
      expect(math.variants.getVertGlyphConstruction(7)).toEqual(
        construction(8),
      );
    });

    test('a NULL ExtendedShapeCoverage offset covers no glyphs', async () => {
      const math = await parse(
        mathTable({
          glyphInfo: mathGlyphInfo({
            italicCorrection: { glyphID: 3, value: 40 },
            extendedShape: null,
          }),
          variants: mathVariants({
            vertical: [{ glyphID: 7, variant: 8 }],
            horizontal: [],
          }),
        }),
      );

      for (const glyphID of [0, 1, 3, 5, 7]) {
        expect(math.glyphInfo.isExtendedShape(glyphID)).toBe(false);
      }
      expect(math.glyphInfo.getItalicCorrection(3)).toEqual({
        value: 40,
        deviceOffset: 0,
      });
    });

    test('a NULL MathItalicsCorrectionInfo offset gives no italic corrections', async () => {
      const math = await parse(
        mathTable({
          glyphInfo: mathGlyphInfo({
            italicCorrection: null,
            extendedShape: 5,
          }),
          variants: mathVariants({ vertical: [], horizontal: [] }),
        }),
      );

      for (const glyphID of [0, 1, 3, 5]) {
        expect(math.glyphInfo.getItalicCorrection(glyphID)).toBeUndefined();
      }
      expect(math.glyphInfo.isExtendedShape(5)).toBe(true);
    });

    test('NULL MathGlyphInfo and MathVariants offsets give empty tables', async () => {
      const math = await parse(mathTable({ glyphInfo: null, variants: null }));

      expect(math.constants.axisHeight).toEqual(AXIS_HEIGHT / UNITS_PER_EM);
      expect(math.glyphInfo.isExtendedShape(0)).toBe(false);
      expect(math.glyphInfo.getItalicCorrection(0)).toBeUndefined();
      expect(math.variants.getVertGlyphConstruction(0)).toBeNull();
      expect(math.variants.getHorizGlyphConstruction(0)).toBeNull();
    });
  });
});
