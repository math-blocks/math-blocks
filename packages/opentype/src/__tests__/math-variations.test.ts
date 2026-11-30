import fs from 'fs';
import path from 'path';

import { fromArrayBuffer } from '../byte-source';
import type { ByteSource } from '../byte-source';
import { varyMathTable } from '../math-variations';
import { parse, parseDirectory } from '../parser';
import { parseGdef } from '../tables/gdef';
import type { ItemVariationStore } from '../tables/item-variation-store';
import { MATH_VALUE_CONSTANTS, parseMATH } from '../tables/math';
import type { MathTable } from '../tables/math';
import type { MathValueRecord } from '../tables/math-types';
import { ASSETS } from '../test-util';
import { Writer } from './binary-writer';

// Two variable math fonts. See assets/README.md.
const PENNSTANDER = 'PennstanderMathVF.ttf';
const SOMERVILLE = 'SomervilleMathVF.ttf';

const readFont = (file: string): ArrayBuffer => {
  const buffer = fs.readFileSync(path.join(ASSETS, file));
  return buffer.buffer.slice(
    buffer.byteOffset,
    buffer.byteOffset + buffer.length,
  );
};

const load = async (
  file: string,
): Promise<{
  math: MathTable;
  store: ItemVariationStore;
  unitsPerEm: number;
}> => {
  const buffer = readFont(file);
  const font = await parse(buffer);
  const blob = fromArrayBuffer(buffer);
  const record = (await parseDirectory(blob)).tableRecords.GDEF;
  const gdef = await parseGdef(
    blob.slice(record.offset, record.offset + record.length),
  );
  if (!gdef.itemVariationStore) {
    throw new Error(`${file} has no item variation store in GDEF`);
  }
  return {
    math: font.math,
    store: gdef.itemVariationStore,
    unitsPerEm: font.head.unitsPerEm,
  };
};

// A one-axis item variation store with one region, 0…1 peaking at 1, and
// three delta sets: 10, 20 and -30.
const STORE: ItemVariationStore = {
  regions: [[{ start: 0, peak: 1, end: 1 }]],
  itemVariationData: [{ regionIndexes: [0], deltaSets: [[10], [20], [-30]] }],
};

const record = (value: number, inner?: number): MathValueRecord => ({
  value,
  deviceOffset: inner === undefined ? 0 : 4,
  ...(inner !== undefined && { variationIndex: { outer: 0, inner } }),
});

describe('parseGdef', () => {
  const header = (minorVersion: number): Writer =>
    new Writer().u16(1).u16(minorVersion).u16(0).u16(0).u16(0).u16(0);

  test('reads the item variation store of version 1.3', async () => {
    // The store starts right after the 18-byte header: one axis, one region
    // (0…1 peaking at 1), and one delta set with a delta of 40.
    const w = header(3).u16(0).u32(18);
    w.u16(1).u32(12).u16(1).u32(22); // store header
    w.u16(1).u16(1).f2dot14(0).f2dot14(1).f2dot14(1); // region list
    w.u16(1).u16(1).u16(1).u16(0).i16(40); // ItemVariationData
    const gdef = await parseGdef(fromArrayBuffer(w.buffer()));
    expect(gdef).toMatchObject({ majorVersion: 1, minorVersion: 3 });
    expect(gdef.itemVariationStore?.itemVariationData[0]?.deltaSets).toEqual([
      [40],
    ]);
  });

  test('has no item variation store before version 1.3, or with a null offset', async () => {
    const v12 = await parseGdef(fromArrayBuffer(header(2).u16(0).buffer()));
    expect(v12.itemVariationStore).toBeNull();
    const nullOffset = await parseGdef(
      fromArrayBuffer(header(3).u16(0).u32(0).buffer()),
    );
    expect(nullOffset.itemVariationStore).toBeNull();
  });

  test('rejects an unknown version and a truncated table', async () => {
    await expect(
      parseGdef(fromArrayBuffer(new Writer().u16(2).u16(0).buffer())),
    ).rejects.toThrow('Unsupported GDEF version 2.0');
    await expect(
      parseGdef(fromArrayBuffer(new Writer().u16(1).buffer())),
    ).rejects.toThrow('Invalid GDEF: table is truncated');
    // Version 1.3 needs 18 bytes for its item variation store offset.
    await expect(
      parseGdef(fromArrayBuffer(header(3).buffer())),
    ).rejects.toThrow('Invalid GDEF: table is truncated');
  });
});

// The size of MathConstants: 4 int16/uint16 values, 51 MathValueRecords and
// 1 int16.
const CONSTANTS_SIZE = 8 + 51 * 4 + 2;

// Writes a MATH table whose MathConstants are all 0, apart from the
// MathValueRecords `records` sets, each as [index in MATH_VALUE_CONSTANTS,
// value, device table offset from MathConstants]. `extra` is written after
// MathConstants, for device tables, and `glyphInfo` after that, with the
// header pointing to it.
const writeMath = (
  records: [number, number, number][],
  extra: Writer = new Writer(),
  glyphInfo?: Writer,
): ByteSource => {
  const constants = new Writer();
  constants.u16(80).u16(60).u16(0).u16(0);
  for (let i = 0; i < MATH_VALUE_CONSTANTS.length; i++) {
    const set = records.find(([index]) => index === i);
    constants.i16(set ? set[1] : 0).u16(set ? set[2] : 0);
  }
  constants.i16(50);
  const glyphInfoOffset = 10 + CONSTANTS_SIZE + extra.length;
  const w = new Writer()
    .u16(1)
    .u16(0)
    .u16(10)
    .u16(glyphInfo ? glyphInfoOffset : 0)
    .u16(0);
  w.bytesFrom(constants).bytesFrom(extra);
  if (glyphInfo) {
    w.bytesFrom(glyphInfo);
  }
  return fromArrayBuffer(w.buffer());
};

describe('parseMATH with device tables', () => {
  test('keeps VariationIndex tables and ignores the others', async () => {
    // After MathConstants: a VariationIndex table (outer 0, inner 2), a
    // classic Device table (format 1), and a VariationIndex table with the
    // index that means "no variation".
    const extra = new Writer();
    extra.u16(0).u16(2).u16(0x8000);
    extra.u16(12).u16(16).u16(1).u16(0);
    extra.u16(0xffff).u16(0xffff).u16(0x8000);
    const math = await parseMATH(
      writeMath(
        [
          [0, 800, CONSTANTS_SIZE], // mathLeading
          [1, 600, CONSTANTS_SIZE + 6], // axisHeight
          [2, 450, CONSTANTS_SIZE + 14], // accentBaseHeight
          [3, 700, CONSTANTS_SIZE + 100], // flattenedAccentBaseHeight: past the end
        ],
        extra,
      ),
      1000,
    );
    expect(math.constantRecords.mathLeading).toEqual({
      value: 800,
      deviceOffset: CONSTANTS_SIZE,
      variationIndex: { outer: 0, inner: 2 },
    });
    expect(math.constantRecords.axisHeight).toEqual({
      value: 600,
      deviceOffset: CONSTANTS_SIZE + 6,
    });
    expect(
      math.constantRecords.accentBaseHeight.variationIndex,
    ).toBeUndefined();
    expect(
      math.constantRecords.flattenedAccentBaseHeight.variationIndex,
    ).toBeUndefined();
    expect(math.constants).toMatchObject({
      scriptPercentScaleDown: 80,
      scriptScriptPercentScaleDown: 60,
      mathLeading: 0.8,
      axisHeight: 0.6,
      radicalDegreeBottomRaisePercent: 50,
    });
  });

  test('rejects truncated MathConstants', async () => {
    const w = new Writer().u16(1).u16(0).u16(10).u16(0).u16(0).u16(80);
    await expect(parseMATH(fromArrayBuffer(w.buffer()), 1000)).rejects.toThrow(
      'Invalid MATH: MathConstants is truncated',
    );
  });

  test('reads top accent attachments and multi-height kerns', async () => {
    // MathGlyphInfo: no italics corrections or extended shapes, a
    // MathTopAccentAttachment at 8 and a MathKernInfo at 28, both for
    // glyph 7.
    const glyphInfo = new Writer().u16(0).u16(8).u16(0).u16(28);
    // MathTopAccentAttachment: Coverage at 14, one record of 300 with a
    // VariationIndex table at 8, then the Coverage table.
    glyphInfo.u16(14).u16(1).i16(300).u16(8);
    glyphInfo.u16(0).u16(1).u16(0x8000);
    glyphInfo.u16(1).u16(1).u16(7);
    // MathKernInfo: Coverage at 32, one record whose top-right MathKern is
    // at 12. The MathKern has one correction height, 100, with a
    // VariationIndex table at 14 from the MathKern, and kern values -20
    // and -40.
    glyphInfo.u16(32).u16(1).u16(12).u16(0).u16(0).u16(0);
    glyphInfo.u16(1).i16(100).u16(14).i16(-20).u16(0).i16(-40).u16(0);
    glyphInfo.u16(0).u16(0).u16(0x8000);
    glyphInfo.u16(1).u16(1).u16(7);
    const math = await parseMATH(writeMath([], new Writer(), glyphInfo), 1000);

    expect(math.glyphInfo.getTopAccentAttachment(7)).toEqual({
      value: 300,
      deviceOffset: 8,
      variationIndex: { outer: 0, inner: 1 },
    });
    expect(math.glyphInfo.getTopAccentAttachment(8)).toBeUndefined();
    expect(math.glyphInfo.getItalicCorrection(7)).toBeUndefined();
    const kern = math.glyphInfo.getKernInfo(7);
    expect(kern).toMatchObject({
      topLeft: null,
      bottomRight: null,
      bottomLeft: null,
    });
    expect(kern?.topRight).toEqual({
      correctionHeights: [
        {
          value: 100,
          deviceOffset: 14,
          variationIndex: { outer: 0, inner: 0 },
        },
      ],
      kernValues: [
        { value: -20, deviceOffset: 0 },
        { value: -40, deviceOffset: 0 },
      ],
    });
    // The parsed kern info is kept.
    expect(math.glyphInfo.getKernInfo(7)).toBe(kern);
    expect(math.glyphInfo.getKernInfo(8)).toBeUndefined();

    // Varied halfway to the region's peak.
    const varied = varyMathTable(math, STORE, [0.5], 1000);
    expect(varied.glyphInfo.getTopAccentAttachment(7)?.value).toEqual(310);
    expect(varied.glyphInfo.getTopAccentAttachment(8)).toBeUndefined();
    expect(varied.glyphInfo.getKernInfo(7)?.topRight).toEqual({
      correctionHeights: [
        {
          value: 105,
          deviceOffset: 14,
          variationIndex: { outer: 0, inner: 0 },
        },
      ],
      kernValues: [
        { value: -20, deviceOffset: 0 },
        { value: -40, deviceOffset: 0 },
      ],
    });
    expect(varied.glyphInfo.getKernInfo(7)?.topLeft).toBeNull();
    expect(varied.glyphInfo.getKernInfo(8)).toBeUndefined();
    // The varied kern info is kept too.
    expect(varied.glyphInfo.getKernInfo(7)).toBe(
      varied.glyphInfo.getKernInfo(7),
    );
  });

  test('rejects truncated MathKern tables when they are read', async () => {
    // MathGlyphInfo with only a MathKernInfo, at 8, for glyph 7, whose one
    // record has a MathKern at `kernOffset` in the given corner.
    const write = (corner: number, kernOffset: number, kern: Writer) => {
      const glyphInfo = new Writer().u16(0).u16(0).u16(0).u16(8);
      glyphInfo.u16(12).u16(1);
      for (let i = 0; i < 4; i++) {
        glyphInfo.u16(i === corner ? kernOffset : 0);
      }
      glyphInfo.u16(1).u16(1).u16(7).bytesFrom(kern);
      return parseMATH(writeMath([], new Writer(), glyphInfo), 1000);
    };
    // A top-right MathKern that claims 100 correction heights but has none.
    const short = await write(0, 18, new Writer().u16(100));
    expect(() => short.glyphInfo.getKernInfo(7)).toThrow(
      'Invalid MATH: MathKern for glyph 7 is truncated',
    );
    // A bottom-left MathKern that starts past the end of the table.
    const outside = await write(3, 22, new Writer());
    expect(() => outside.glyphInfo.getKernInfo(7)).toThrow(
      'Invalid MATH: MathKern for glyph 7 is truncated',
    );
  });
});

describe('varyMathTable', () => {
  const assembly = (inner: number | undefined) => ({
    glyphAssembly: { italicsCorrection: record(10, inner), partRecords: [] },
    mathGlyphVariantRecords: [{ variantGlyph: 2, advanceMeasurement: 900 }],
  });
  const getConstruction = (glyphID: number) =>
    glyphID === 1
      ? assembly(0)
      : glyphID === 2
        ? { glyphAssembly: null, mathGlyphVariantRecords: [] }
        : null;
  const buildMath = async (): Promise<MathTable> => {
    const extra = new Writer().u16(0).u16(2).u16(0x8000);
    const parsed = await parseMATH(
      writeMath([[0, 800, CONSTANTS_SIZE]], extra),
      1000,
    );
    return {
      ...parsed,
      variants: {
        ...parsed.variants,
        minConnectorOverlap: 20,
        getVertGlyphConstruction: getConstruction,
        getHorizGlyphConstruction: getConstruction,
      },
      glyphInfo: {
        ...parsed.glyphInfo,
        isExtendedShape: (glyphID) => glyphID === 1,
        getItalicCorrection: (glyphID) =>
          glyphID === 1 ? record(50, 1) : glyphID === 2 ? record(5) : undefined,
      },
    };
  };

  test('returns the same table at the default location', async () => {
    const math = await buildMath();
    expect(varyMathTable(math, STORE, [0], 1000)).toBe(math);
    expect(varyMathTable(math, STORE, [], 1000)).toBe(math);
  });

  test('adds each varying value its delta', async () => {
    const math = await buildMath();
    // At 0.5, each delta set gives half its delta: 5, 10 and -15.
    const varied = varyMathTable(math, STORE, [0.5], 1000);
    expect(varied.constantRecords.mathLeading.value).toEqual(785);
    expect(varied.constants.mathLeading).toEqual(0.785);
    // Constants that don't vary, and the plain ones, keep their values.
    expect(varied.constants.axisHeight).toEqual(0);
    expect(varied.constants.scriptPercentScaleDown).toEqual(80);
    expect(varied.constants.radicalDegreeBottomRaisePercent).toEqual(50);

    expect(varied.glyphInfo.getItalicCorrection(1)?.value).toEqual(60);
    expect(varied.glyphInfo.getItalicCorrection(2)).toEqual(record(5));
    expect(varied.glyphInfo.getItalicCorrection(3)).toBeUndefined();
    expect(varied.glyphInfo.isExtendedShape(1)).toBe(true);

    const construction = varied.variants.getVertGlyphConstruction(1);
    expect(construction?.glyphAssembly?.italicsCorrection.value).toEqual(15);
    // Size variants' advances can't vary.
    expect(construction?.mathGlyphVariantRecords).toEqual([
      { variantGlyph: 2, advanceMeasurement: 900 },
    ]);
    expect(varied.variants.getHorizGlyphConstruction(1)).toEqual(construction);
    expect(varied.variants.getVertGlyphConstruction(2)).toEqual(
      getConstruction(2),
    );
    expect(varied.variants.getVertGlyphConstruction(3)).toBeNull();
    expect(varied.variants.minConnectorOverlap).toEqual(20);
  });

  test('keeps each varied construction', async () => {
    const varied = varyMathTable(await buildMath(), STORE, [1], 1000);
    expect(varied.variants.getVertGlyphConstruction(1)).toBe(
      varied.variants.getVertGlyphConstruction(1),
    );
  });

  test('leaves a value whose delta is 0 as it is', async () => {
    const math = await buildMath();
    // The region doesn't apply at negative coordinates.
    const varied = varyMathTable(math, STORE, [-0.5], 1000);
    expect(varied.constantRecords.mathLeading).toBe(
      math.constantRecords.mathLeading,
    );
  });
});

// MATH values from each font at a few normalized locations (in fvar axis
// order), as fontTools evaluates them: each record's value plus the delta
// that GDEF's item variation store gives at the location, rounded to 4
// decimal places. `constants` are the 51 MathValueRecord constants in table
// order, in design units. `italics` and `accents` are [glyph ID, value] for
// the first four covered glyphs whose values vary. `kern` is [glyph ID,
// correction heights, kern values] for the top-right corner of the first
// glyph with a varying kern. `assemblies` are [glyph ID, italics correction]
// for the first three vertical assemblies whose italics corrections vary.
//
// To regenerate, with fontTools:
//
//   from fontTools.varLib.varStore import VarStoreInstancer
//   font = TTFont(path); store = font['GDEF'].table.VarStore
//   inst = VarStoreInstancer(store, font['fvar'].axes,
//                            dict(zip(tags, coords)))
//   def value(rec):
//       d = rec.DeviceTable
//       if d is None or d.DeltaFormat != 0x8000: return rec.Value
//       return rec.Value + inst[(d.StartSize << 16) | d.EndSize]
//
// fontTools' instancer.instantiateVariableFont gives the same constants,
// rounded to integers, at Pennstander's [1, 1, -1].
type ExpectedRow = {
  file: string;
  coords: number[];
  constants: number[];
  italics: [number, number][];
  accents: [number, number][];
  kern: [number, number[], number[]];
  assemblies: [number, number][];
};

const EXPECTED: ExpectedRow[] = [
  {
    file: PENNSTANDER,
    coords: [0.4, 0.3, 0],
    constants: [
      800, 600, 980, 1291, 340, 522, 360, 800, 200, 460, 420, 310, 550, 150,
      200, 360, 236, 1060, 1386, 1400, 872, 1330, 403, 535, 260, 470, 161, 161,
      1000, 1000, 600, 1100, 100, 210, 183, 100, 150, 0, 0, 250, 183, 183, 300,
      183, 183, 206, 366, 183, 130, 150, -260,
    ],
    italics: [
      [355, 21.6],
      [356, -97.4],
      [357, 16.2],
      [888, 444.8],
    ],
    accents: [
      [11, 320],
      [74, 704.6],
      [97, 510.4],
      [102, 975.6],
    ],
    kern: [53, [], [-32]],
    assemblies: [
      [1552, 470.4],
      [1567, 412.2],
      [1573, 416],
    ],
  },
  {
    file: PENNSTANDER,
    coords: [1, 1, -1],
    constants: [
      1700, 600, 980, 1291, 400, 480, 300, 800, 200, 400, 300, 400, 100, 150,
      50, 300, 200, 550, 1440, 1400, 920, 1525, 577, 697, 200, 200, 200, 200,
      1000, 1000, 600, 1100, 100, 150, 357, 100, 150, 0, 0, 250, 357, 357, 300,
      357, 357, 233, 333, 357, 100, 150, -200,
    ],
    italics: [
      [355, 51],
      [356, -50],
      [357, 54],
      [888, 578],
    ],
    accents: [
      [11, 308],
      [74, 887],
      [97, 535],
      [102, 1089],
    ],
    kern: [53, [], [1]],
    assemblies: [
      [1552, 360],
      [1567, 450],
      [1573, 440],
    ],
  },
  {
    file: SOMERVILLE,
    coords: [0.5, 0.25, 0, 0.8, 0.2, 0.1, -0.875, 0, 1],
    constants: [
      0, 265, 550, 708, 230, 350, 225, 440, 350, 120, 320, 67.2, 411.5, 45, 160,
      60, 60, 700, 320, 320, 229.5, 225, 190, 190, 100, 100, 50, 50, 340, 340,
      265, 265, 99, 99, 23.2, 92, 92, 0, 0, 150, 15.6, 100, 200, 15.6, 100, 100,
      99.4, 23.2, 100, 50, -350,
    ],
    italics: [
      [453, 130.1],
      [455, 130.1],
      [508, 132.175],
      [514, 130.1],
    ],
    accents: [
      [4, 372.275],
      [5, 367.95],
      [6, 405.5],
      [7, 422.975],
    ],
    kern: [15, [], [-156.45]],
    assemblies: [],
  },
  {
    file: SOMERVILLE,
    coords: [1, 1, 0.5, 1, 0, 0, -0.5, 0.7, 0.4],
    constants: [
      0, 265, 550, 708, 230, 350, 225, 440, 350, 120, 320, 4, 416, 45, 160, 60,
      60, 700, 320, 320, 225, 225, 190, 190, 100, 100, 50, 50, 320, 320, 225,
      225, 100, 100, 20, 90, 90, 0, 0, 150, 2, 100, 200, 2, 100, 100, 97, 20,
      100, 50, -350,
    ],
    italics: [
      [453, 116],
      [455, 116],
      [508, 72],
      [514, 116],
    ],
    accents: [
      [4, 400],
      [5, 407],
      [6, 454],
      [7, 475],
    ],
    kern: [15, [], [-38]],
    assemblies: [],
  },
];

const close = (actual: number | undefined, expected: number): void => {
  expect(actual).toBeCloseTo(expected, 3);
};

describe.each(EXPECTED)('$file at $coords', (row) => {
  test('varies MATH values as fontTools does', async () => {
    const { math, store, unitsPerEm } = await load(row.file);
    const varied = varyMathTable(math, store, row.coords, unitsPerEm);
    MATH_VALUE_CONSTANTS.forEach((name, i) => {
      expect([name, varied.constantRecords[name].value]).toEqual([
        name,
        expect.closeTo(row.constants[i], 3),
      ]);
      close(varied.constants[name] * unitsPerEm, row.constants[i]);
    });
    for (const [glyphID, value] of row.italics) {
      close(varied.glyphInfo.getItalicCorrection(glyphID)?.value, value);
    }
    for (const [glyphID, value] of row.accents) {
      close(varied.glyphInfo.getTopAccentAttachment(glyphID)?.value, value);
    }
    const [kernGlyph, heights, values] = row.kern;
    const kern = varied.glyphInfo.getKernInfo(kernGlyph)?.topRight;
    expect(kern?.correctionHeights.map((r) => r.value)).toEqual(heights);
    kern?.kernValues.forEach((r, i) => close(r.value, values[i]));
    expect(kern?.kernValues).toHaveLength(values.length);
    for (const [glyphID, value] of row.assemblies) {
      close(
        varied.variants.getVertGlyphConstruction(glyphID)?.glyphAssembly
          ?.italicsCorrection.value,
        value,
      );
    }
  });
});

describe('the default location', () => {
  test.each([PENNSTANDER, SOMERVILLE])(
    '%s keeps the values parse() reads',
    async (file) => {
      const { math, store, unitsPerEm } = await load(file);
      const coords = Array.from(
        { length: file === PENNSTANDER ? 3 : 9 },
        () => 0,
      );
      expect(varyMathTable(math, store, coords, unitsPerEm)).toBe(math);
      // Most of the font's constants vary, so the defaults come from the
      // records themselves.
      expect(
        MATH_VALUE_CONSTANTS.filter(
          (name) => math.constantRecords[name].variationIndex,
        ).length,
      ).toEqual(file === PENNSTANDER ? 32 : 16);
    },
  );
});
