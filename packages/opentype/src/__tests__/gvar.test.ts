import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

import { fromArrayBuffer } from '../byte-source';
import type { ByteSource } from '../byte-source';
import {
  createVariableGlyphs,
  interpolateUntouched,
} from '../glyph-variations';
import type { VariableGlyphs } from '../glyph-variations';
import { parseDirectory } from '../parser';
import type { Path } from '../tables/cff-types';
import type { GlyphData, GlyphPoint } from '../tables/glyf';
import {
  parseGvar,
  readPackedDeltas,
  readPackedOutlinePointIndices,
} from '../tables/gvar';
import { parseHhea } from '../tables/hhea';
import { parseHmtx } from '../tables/hmtx';
import { parseLoca } from '../tables/loca';
import { parseMaxp } from '../tables/maxp';
import { ASSETS } from '../test-util';
import { createTrueTypeGlyphs } from '../truetype-glyphs';
import type { TrueTypeGlyphs } from '../truetype-glyphs';
import { Writer } from './binary-writer';
import { glyphRowsToSvg } from './glyph-svg';

// Two variable math fonts. See assets/README.md.
const PENNSTANDER = 'PennstanderMathVF.ttf';
const SOMERVILLE = 'SomervilleMathVF.ttf';

const load = async (
  file: string,
): Promise<{ glyphs: TrueTypeGlyphs; variable: VariableGlyphs }> => {
  const buffer = fs.readFileSync(path.join(ASSETS, file));
  const blob = fromArrayBuffer(
    buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.length),
  );
  const dir = await parseDirectory(blob);
  const table = (tag: string): ByteSource => {
    const record = dir.tableRecords[tag];
    return blob.slice(record.offset, record.offset + record.length);
  };
  const { numGlyphs } = await parseMaxp(table('maxp'));
  const hhea = await parseHhea(table('hhea'));
  const indexToLocFormat = new DataView(
    await table('head').arrayBuffer(),
  ).getInt16(50);
  const hmtx = await parseHmtx(table('hmtx'), hhea.numberOfHMetrics, numGlyphs);
  const glyphs = createTrueTypeGlyphs(
    new DataView(await table('glyf').arrayBuffer()),
    await parseLoca(table('loca'), indexToLocFormat, numGlyphs),
    hmtx,
  );
  return {
    glyphs,
    variable: createVariableGlyphs(
      glyphs.getGlyphData,
      hmtx,
      await parseGvar(table('gvar')),
    ),
  };
};

const point = (x: number, y: number): GlyphPoint => ({ x, y, onCurve: true });

describe('readPackedOutlinePointIndices', () => {
  test('reads 0 as every point', () => {
    const w = new Writer().u8(0);
    expect(readPackedOutlinePointIndices(w.view(), { pos: 0 })).toBeUndefined();
  });

  test('reads byte and word runs, each number relative to the last', () => {
    // 5 points: a run of 3 bytes (2, +1, +4) then a run of 2 words
    // (+300, +1).
    const w = new Writer().u8(5).u8(0x02).u8(2).u8(1).u8(4);
    w.u8(0x80 | 0x01)
      .u16(300)
      .u16(1);
    const cursor = { pos: 0 };
    expect(readPackedOutlinePointIndices(w.view(), cursor)).toEqual([
      2, 3, 7, 307, 308,
    ]);
    expect(cursor.pos).toEqual(w.length);
  });

  test('reads a two-byte count', () => {
    // 0x8101 is a count of 257, all in runs of 128, 128 and 1 bytes of 1.
    const w = new Writer().u8(0x81).u8(0x01);
    for (const run of [128, 128, 1]) {
      w.u8(run - 1);
      for (let i = 0; i < run; i++) {
        w.u8(1);
      }
    }
    const indices = readPackedOutlinePointIndices(w.view(), { pos: 0 });
    expect(indices).toHaveLength(257);
    expect(indices?.[256]).toEqual(257);
  });
});

describe('readPackedDeltas', () => {
  test('reads zero, byte, word and long runs', () => {
    const w = new Writer();
    w.u8(0x80 | 0x02); // 3 zeros
    w.u8(0x01).u8(-5).u8(127); // 2 bytes
    w.u8(0x40 | 0x00).i16(-1000); // 1 word
    w.u8(0xc0 | 0x00).u32(-100000 >>> 0); // 1 long
    const cursor = { pos: 0 };
    expect(readPackedDeltas(w.view(), cursor, 7)).toEqual([
      0, 0, 0, -5, 127, -1000, -100000,
    ]);
    expect(cursor.pos).toEqual(w.length);
  });
});

describe('parseGvar', () => {
  // Two axes, one shared tuple (1, 0), and one glyph whose data uses shared
  // point numbers, a variation with the shared peak, and a variation with an
  // embedded peak, an intermediate region and its own point numbers.
  const writeGvar = (): ArrayBuffer => {
    const data = new Writer();
    // Serialized data: shared points [1, 2], then each variation's data.
    const shared = new Writer().u8(2).u8(0x01).u8(1).u8(1);
    const variation1 = new Writer()
      .u8(0x01)
      .u8(10)
      .u8(20)
      .u8(0x01)
      .u8(-1)
      .u8(-2);
    const variation2 = new Writer().u8(1).u8(0x00).u8(3);
    variation2.u8(0x00).u8(7).u8(0x00).u8(8);
    // Headers.
    const headerSize = 4 + 4 + (4 + 2 * 2 + 4 * 2);
    data.u16(0x8000 | 2).u16(headerSize);
    data.u16(variation1.length).u16(0x0000); // shared tuple 0
    data.u16(variation2.length).u16(0x8000 | 0x4000 | 0x2000);
    data.f2dot14(0.5).f2dot14(-1); // peak
    data.f2dot14(0.25).f2dot14(-1); // start
    data.f2dot14(1).f2dot14(0); // end
    data.bytesFrom(shared).bytesFrom(variation1).bytesFrom(variation2);

    const w = new Writer();
    // Header: version 1.0, 2 axes, 1 shared tuple at 24, 1 glyph, short
    // offsets, data at 28.
    w.u16(1).u16(0).u16(2).u16(1).u32(24).u16(1).u16(0).u32(28);
    w.u16(0).u16(Math.ceil(data.length / 2)); // offsets, halved
    w.f2dot14(1).f2dot14(0); // shared tuple
    w.bytesFrom(data);
    return w.buffer();
  };

  test('reads variations with shared and embedded peaks', async () => {
    const gvar = await parseGvar(fromArrayBuffer(writeGvar()));
    expect(gvar.axisCount).toEqual(2);
    expect(gvar.getVariations(0, 10)).toEqual([
      {
        region: [
          { start: 0, peak: 1, end: 1 },
          { start: 0, peak: 0, end: 0 },
        ],
        outlinePointIndices: [1, 2],
        deltasX: [10, 20],
        deltasY: [-1, -2],
      },
      {
        region: [
          { start: 0.25, peak: 0.5, end: 1 },
          { start: -1, peak: -1, end: 0 },
        ],
        outlinePointIndices: [3],
        deltasX: [7],
        deltasY: [8],
      },
    ]);
  });

  // A gvar with two axes, one shared tuple and one glyph, whose data is
  // `glyphData`.
  const oneGlyphGvar = (glyphData: Writer): ArrayBuffer => {
    const w = new Writer();
    w.u16(1).u16(0).u16(2).u16(1).u32(24).u16(1).u16(0).u32(28);
    w.u16(0).u16(Math.ceil(glyphData.length / 2));
    w.f2dot14(1).f2dot14(0);
    w.bytesFrom(glyphData);
    return w.buffer();
  };

  test('applies a variation without point numbers to every point', async () => {
    // One variation with shared tuple 0, and no shared or private points.
    const deltas = new Writer().u8(0x01).u8(5).u8(6).u8(0x01).u8(7).u8(8);
    const data = new Writer().u16(1).u16(8);
    data.u16(deltas.length).u16(0x0000);
    data.bytesFrom(deltas);
    const gvar = await parseGvar(fromArrayBuffer(oneGlyphGvar(data)));
    expect(gvar.getVariations(0, 2)).toEqual([
      {
        region: [
          { start: 0, peak: 1, end: 1 },
          { start: 0, peak: 0, end: 0 },
        ],
        deltasX: [5, 6],
        deltasY: [7, 8],
      },
    ]);
  });

  test("rejects a shared tuple index that doesn't exist", async () => {
    const data = new Writer().u16(1).u16(8);
    data.u16(0).u16(0x0001); // shared tuple 1, but there's only tuple 0
    const gvar = await parseGvar(fromArrayBuffer(oneGlyphGvar(data)));
    expect(() => gvar.getVariations(0, 2)).toThrow(
      "Glyph 0 uses shared tuple 1, which doesn't exist",
    );
  });

  test('has no variations for glyphs without variation data', async () => {
    const gvar = await parseGvar(fromArrayBuffer(writeGvar()));
    expect(gvar.getVariations(1, 10)).toEqual([]);
  });

  test('rejects an unknown version', async () => {
    const w = new Writer().u16(2).u16(0);
    await expect(parseGvar(fromArrayBuffer(w.buffer()))).rejects.toThrow(
      'Unsupported gvar version 2.0',
    );
  });
});

describe('interpolateUntouched', () => {
  // A contour along the x-axis: points at x = 0, 10, 20, 30 and 40.
  const contour = [0, 10, 20, 30, 40].map((x) => point(x, 0));

  test('interpolates between the touched points on either side', () => {
    const deltas = interpolateUntouched(contour, [
      { x: 0, y: 0 },
      null,
      { x: 100, y: 10 },
      null,
      null,
    ]);
    // x = 10 is halfway between x = 0 (delta 0) and x = 20 (delta 100).
    // y: both references have y = 0, and their deltas differ, so 0.
    expect(deltas[1]).toEqual({ x: 50, y: 0 });
    // x = 30 and 40 wrap round to the touched point at x = 0. They're
    // outside the range 0…20, on the x = 20 side, so they take its delta.
    expect(deltas[3]).toEqual({ x: 100, y: 0 });
    expect(deltas[4]).toEqual({ x: 100, y: 0 });
  });

  test('moves every point by the delta of a single touched point', () => {
    const deltas = interpolateUntouched(contour, [
      null,
      null,
      { x: 5, y: -3 },
      null,
      null,
    ]);
    expect(deltas).toEqual(contour.map(() => ({ x: 5, y: -3 })));
  });

  test('leaves a contour with no touched points alone', () => {
    expect(
      interpolateUntouched(
        contour,
        contour.map(() => null),
      ),
    ).toEqual(contour.map(() => ({ x: 0, y: 0 })));
  });

  test('handles references with the same coordinate', () => {
    // Points 0 and 2 are touched and both have x = 0, so x can't be
    // interpolated between them: point 1 gets their shared x delta if they
    // agree, and 0 if they don't. y interpolates as usual.
    const contour3 = [point(0, 0), point(5, 5), point(0, 10)];
    expect(
      interpolateUntouched(contour3, [
        { x: 4, y: 0 },
        null,
        { x: 4, y: 10 },
      ])[1],
    ).toEqual({ x: 4, y: 5 });
    expect(
      interpolateUntouched(contour3, [
        { x: 4, y: 0 },
        null,
        { x: -4, y: 10 },
      ])[1],
    ).toEqual({ x: 0, y: 5 });
  });
});

describe('createVariableGlyphs', () => {
  test('draws the default glyph at the default location', async () => {
    const { glyphs, variable } = await load(SOMERVILLE);
    // .notdef, x, π, 6, 9, ., :, ↔, the right arrowhead and π's parts.
    for (const glyphID of [
      0, 55, 63, 277, 280, 294, 296, 805, 855, 885, 886, 887,
    ]) {
      expect(variable.getGlyph(glyphID, [0, 0, 0, 0, 0, 0, 0, 0, 0])).toEqual(
        glyphs.getGlyph(glyphID),
      );
    }
  });

  test('moves the advance and origin with the phantom points', () => {
    // A 100-unit square with an advance of 300 and a variation, at wght's max,
    // that moves the left phantom point by -50 and the right one by +100.
    // Neither test font moves its left phantom point, so this is built by
    // hand.
    const square: GlyphData = {
      kind: 'simple',
      xMin: 0,
      yMin: 0,
      xMax: 100,
      yMax: 100,
      endPtsOfContours: [3],
      points: [point(0, 0), point(100, 0), point(100, 100), point(0, 100)],
    };
    const variable = createVariableGlyphs(
      () => square,
      {
        getMetrics: () => ({ advanceWidth: 300, leftSideBearing: 0 }),
      },
      {
        axisCount: 1,
        getVariations: () => [
          {
            region: [{ start: 0, peak: 1, end: 1 }],
            outlinePointIndices: [4, 5],
            deltasX: [-50, 100],
            deltasY: [0, 0],
          },
        ],
      },
    );
    // Halfway to the peak, the left point is at -25 and the right at 350.
    // The outline moves right by 25 so the left point is at 0 again, and
    // the outline's own points, which the variation leaves out, don't move.
    const glyph = variable.getGlyph(0, [0.5]);
    expect(glyph.metrics.advance).toEqual(375);
    expect(glyph.path[0]).toEqual({ type: 'M', x: 25, y: 0 });
  });

  describe('with hand-built glyphs', () => {
    // Glyph 1: a square. Glyph 0: two copies of glyph 1. Glyph 2: uses
    // itself. Glyph 3: empty. Glyph 4: two copies of glyph 1, the second
    // placed by matching its point 0 to the first's point 1.
    const square: GlyphData = {
      kind: 'simple',
      xMin: 0,
      yMin: 0,
      xMax: 10,
      yMax: 10,
      endPtsOfContours: [3],
      points: [point(0, 0), point(10, 0), point(10, 10), point(0, 10)],
    };
    const uses = (glyphIndex: number, count: number): GlyphData => ({
      kind: 'composite',
      xMin: 0,
      yMin: 0,
      xMax: 10,
      yMax: 10,
      components: Array.from({ length: count }, () => ({
        glyphIndex,
        flags: 0,
        transform: [1, 0, 0, 1] as const,
        offset: { kind: 'xy' as const, dx: 0, dy: 0 },
        scaledOffset: false,
      })),
    });
    const matched: GlyphData = {
      kind: 'composite',
      xMin: 0,
      yMin: 0,
      xMax: 20,
      yMax: 10,
      components: [
        {
          glyphIndex: 1,
          flags: 0,
          transform: [1, 0, 0, 1],
          offset: { kind: 'xy', dx: 0, dy: 0 },
          scaledOffset: false,
        },
        {
          glyphIndex: 1,
          flags: 0,
          transform: [1, 0, 0, 1],
          offset: { kind: 'points', parentPoint: 1, childPoint: 0 },
          scaledOffset: false,
        },
      ],
    };
    const data: GlyphData[] = [
      uses(1, 2),
      square,
      uses(2, 1),
      { kind: 'empty' },
      matched,
    ];
    const metrics = {
      getMetrics: () => ({ advanceWidth: 10, leftSideBearing: 0 }),
    };

    test("parses each glyph's variations once, and varies a shared component once", () => {
      const parsed: number[] = [];
      const read: number[] = [];
      const variable = createVariableGlyphs(
        (glyphID) => {
          read.push(glyphID);
          return data[glyphID];
        },
        metrics,
        {
          axisCount: 1,
          getVariations: (glyphID) => {
            parsed.push(glyphID);
            return [];
          },
        },
      );
      variable.getGlyph(0, [0.5]);
      variable.getGlyph(0, [1]);
      // Glyph 1 is used twice by glyph 0, but varied once per call.
      expect(read).toEqual([0, 1, 0, 1]);
      // And its variations are parsed once in all.
      expect(parsed).toEqual([0, 1]);
    });

    test('varies empty glyphs and point-matched components', () => {
      // A variation that moves every point of the square right by 4, and each
      // composite's component offsets and phantom points not at all.
      const variable = createVariableGlyphs(
        (glyphID) => data[glyphID],
        metrics,
        {
          axisCount: 1,
          getVariations: (glyphID) =>
            glyphID === 1
              ? [
                  {
                    region: [{ start: 0, peak: 1, end: 1 }],
                    outlinePointIndices: [0, 1, 2, 3],
                    deltasX: [4, 4, 4, 4],
                    deltasY: [0, 0, 0, 0],
                  },
                ]
              : [],
        },
      );
      const empty = variable.getGlyph(3, [1]);
      expect(empty.path).toEqual([]);
      expect(empty.metrics.advance).toEqual(10);
      // Both squares move right by 4, and the second still starts at the
      // first's point 1, now at (14, 0).
      const moves = variable
        .getGlyph(4, [1])
        .path.filter((command) => command.type === 'M');
      expect(moves).toEqual([
        { type: 'M', x: 4, y: 0 },
        { type: 'M', x: 14, y: 0 },
      ]);
    });

    test('rejects a glyph that uses itself', () => {
      const variable = createVariableGlyphs(
        (glyphID) => data[glyphID],
        metrics,
        {
          axisCount: 1,
          getVariations: () => [],
        },
      );
      expect(() => variable.getGlyph(2, [0.5])).toThrow(
        'Glyph 2 uses itself as a component',
      );
    });
  });

  test('moves glyphs away from the default elsewhere', async () => {
    const { glyphs, variable } = await load(PENNSTANDER);
    const bold = variable.getGlyph(2076, [1, 0, 0]); // x
    expect(bold.path).not.toEqual(glyphs.getGlyph(2076).path);
    expect(bold.metrics.advance).toBeGreaterThan(
      glyphs.getGlyph(2076).metrics.advance,
    );
  });
});

// The glyphs truetype.test.ts checks, at a few normalized locations, as fontTools
// draws it: [glyph ID, advance width (rounded, as fontTools gives it),
// number of commands, the first 8 hex digits of the SHA-256 of the command
// letters (e.g. 'MQQLZ'), the sum of every number in the commands, and the
// sum of each number times its 1-based position]. The sums are rounded to 4
// decimal places; the positional one catches numbers in the wrong place.
//
// To regenerate, with fontTools:
//
//   font = TTFont(path)
//   glyphs = font.getGlyphSet(location=dict(zip(tags, coords)), normalized=True)
//   pen = DecomposingRecordingPen(glyphs); glyphs[name].draw(pen)
//   # expand pen.value into M, L, Q and Z commands as truetype.test.ts
//   # describes, then compute the values above; the advance is
//   # glyphs[name].width.
type VariedRow = [number, number, number, string, number, number];

const VARIED_GLYPHS: [string, number[], VariedRow[]][] = [
  [
    PENNSTANDER,
    [0.4, 0.3, 0],
    [
      [0, 662, 49, '0f5566c6', 44122, 2257224], // .notdef
      [1163, 869, 21, '780e885d', 40262.7, 1552489.3], // parenleft
      [1164, 1783, 16, '67e52a6f', 65003.7, 1397571], // parenleft.bot
      [1165, 1783, 5, 'bb04188f', 1758.8, 5799.6], // parenleft.ext
      [1166, 958, 22, '258c9df6', 45301.7, 1779615.6], // parenleft.s01
      [1167, 1048, 26, '9f4be58c', 59816.5, 2549460.6], // parenleft.s02
      [1168, 1137, 25, '18877ca2', 63579.7, 2671781.2], // parenleft.s03
      [1169, 1227, 24, 'e43a82c3', 59927.5, 2348064.4], // parenleft.s04
      [1170, 1316, 26, '9f4be58c', 70650.1, 3170402.9], // parenleft.s05
      [1171, 1406, 26, '9f4be58c', 73965.6, 3280979], // parenleft.s06
      [1172, 1496, 26, '9f4be58c', 77264.7, 3391209.2], // parenleft.s07
      [1173, 1585, 28, '515c81c1', 82975.4, 3711952.4], // parenleft.s08
      [1174, 1674, 26, '9f4be58c', 77896.9, 3425941.8], // parenleft.s09
      [1175, 1764, 26, '9f4be58c', 80735.1, 3521821], // parenleft.s10
      [1176, 1853, 27, '99984990', 96459.4, 4405835.1], // parenleft.s11
      [1177, 1943, 27, '99984990', 82042.3, 4045025.6], // parenleft.s12
      [1178, 1783, 18, '0a57c597', 91780, 1824211.6], // parenleft.top
      [1180, 869, 21, '780e885d', 38078.8, 1217134.2], // parenright
      [1181, 1783, 16, '67e52a6f', 68138.5, 1445271.2], // parenright.bot
      [1182, 1783, 5, 'bb04188f', 7593.2, 29137.2], // parenright.ext
      [1183, 958, 24, 'e43a82c3', 49325.6, 1790576], // parenright.s01
      [1184, 1048, 25, '18877ca2', 52357.8, 1815553.2], // parenright.s02
      [1185, 1137, 25, '18877ca2', 53882, 1745726], // parenright.s03
      [1186, 1227, 24, 'e43a82c3', 50028.7, 1382595.3], // parenright.s04
      [1187, 1316, 26, '9f4be58c', 57782.4, 1869864.6], // parenright.s05
      [1188, 1406, 26, '9f4be58c', 59168.8, 1810769.2], // parenright.s06
      [1189, 1496, 26, '9f4be58c', 60506.7, 1748812.2], // parenright.s07
      [1190, 1585, 26, '9f4be58c', 61820.5, 1686270.7], // parenright.s08
      [1191, 1674, 26, '9f4be58c', 63199.2, 1626088.3], // parenright.s09
      [1192, 1764, 25, '18877ca2', 55137.1, 1101373.7], // parenright.s10
      [1193, 1853, 27, '99984990', 72876.7, 1946260.2], // parenright.s11
      [1194, 1943, 27, '99984990', 57048.3, 642282.5], // parenright.s12
      [1195, 1810, 18, 'b26cf7d5', 95250, 2303244.7], // parenright.top
      [1547, 1333, 32, '913d5fa9', 74765.8, 4308804.2], // singleintegral
      [1548, 1716, 41, 'f30b794d', 140302.5, 9375688.3], // singleintegral.disp.001
      [1549, 862, 16, '7ee36ede', 18136.3, 545969.8], // singleintegral.bot
      [1550, 863, 5, 'bb04188f', 3189.6, 12739.2], // singleintegral.ext
      [1551, 1312, 20, '548cff4c', 55479.8, 1722038.2], // singleintegral.top
      [2076, 1103, 29, '7d3422f5', 60459, 2988303], // x
    ],
  ],
  [
    PENNSTANDER,
    [1, 1, -1],
    [
      [0, 662, 49, '0f5566c6', 44122, 2257224], // .notdef
      [1163, 888, 21, '780e885d', 42118.5, 1676932], // parenleft
      [1165, 2006, 5, 'bb04188f', 2054, 7074], // parenleft.ext
      [1177, 2031, 27, '99984990', 86881, 4395821], // parenleft.s12
      [1547, 1473, 32, '913d5fa9', 83473, 4833755], // singleintegral
      [2076, 1140, 29, '7d3422f5', 61690.5, 3049936.5], // x
    ],
  ],
  [
    SOMERVILLE,
    [0, 0.6, 0, 0.3, 0, 0, 0, 0, 0],
    [
      [0, 562, 10, '2c084e51', 5336, 41488], // .notdef
      [55, 651, 54, '02d6ca9a', 48475.48, 4167841.83], // x
      [63, 674, 59, 'd48a6512', 56714.9121, 6817686.6649], // pi
      [277, 637, 39, '6aff6ee9', 57318.92, 3752695.12], // six
      [280, 637, 39, '6aff6ee9', 42225.88, 3666012.08], // nine
      [294, 296, 10, '2c6c3484', 3615.35, 55398.25], // period
      [296, 312, 20, 'bb8b5082', 13910.34, 575980.08], // colon
      [805, 1200, 49, '315656a4', 54266, 4010095.7], // arrowboth
      [855, 340, 23, 'b6f36752', 10855.81, 312178.69], // arrowright.rgt
      [885, 674, 21, '63b9e51d', 13708.9984, 625740.4238], // GL_piitalic_leftstem
      [886, 674, 20, 'ab85e214', 20988.1438, 840092.6535], // GL_piitalic_rightstem
      [887, 674, 18, 'a91da865', 21096.37, 586691.5], // GL_piitalic_top
    ],
  ],
  [
    SOMERVILLE,
    [1, 1, 0.5, 1, 0, 0, -0.5, 0.7, 0.4],
    [
      [0, 650, 10, '2c084e51', 5688, 43672], // .notdef
      [55, 724, 54, '02d6ca9a', 51162.5, 4409014.5], // x
      [63, 682, 59, 'd48a6512', 57996.2547, 6942632.6448], // pi
      [277, 774, 39, '6aff6ee9', 64097, 4243830], // six
      [280, 774, 39, '6aff6ee9', 45571, 3923994], // nine
      [294, 346, 10, '2c6c3484', 4017, 62191], // period
      [296, 366, 20, 'bb8b5082', 14817, 607556], // colon
      [805, 1233, 49, '315656a4', 55124.235, 3914197.4971], // arrowboth
      [855, 467, 23, 'b6f36752', 12012.1, 341695.5], // arrowright.rgt
      [885, 682, 21, '63b9e51d', 14620.959, 662508.3002], // GL_piitalic_leftstem
      [886, 682, 20, 'ab85e214', 21676.7957, 871546.869], // GL_piitalic_rightstem
      [887, 682, 18, 'a91da865', 21184.5, 582327], // GL_piitalic_top
    ],
  ],
  [
    SOMERVILLE,
    [0.5, 0.25, 0, 0.8, 0.2, 0.1, -0.875, 0, 1],
    [
      [0, 621, 10, '2c084e51', 5570.2, 42970], // .notdef
      [55, 668, 54, '02d6ca9a', 49058.0125, 4230711.375], // x
      [63, 717, 59, 'd48a6512', 59637.2177, 7135964.3991], // pi
      [277, 662, 39, '6aff6ee9', 58870.275, 3847123.425], // six
      [280, 662, 39, '6aff6ee9', 42528.225, 3708757.575], // nine
      [294, 296, 10, '2c6c3484', 3391.65, 52599.7], // period
      [296, 317, 20, 'bb8b5082', 13995.55, 588988.8], // colon
      [805, 932, 49, '315656a4', 45622.3678, 3163992.7025], // arrowboth
      [855, 396, 23, 'b6f36752', 11611.3625, 337699.0781], // arrowright.rgt
      [885, 717, 21, '63b9e51d', 14450.3548, 655860.9467], // GL_piitalic_leftstem
      [886, 717, 20, 'ab85e214', 22507.4129, 899556.9229], // GL_piitalic_rightstem
      [887, 717, 18, 'a91da865', 21716.45, 591116.15], // GL_piitalic_top
    ],
  ],
];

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

describe.each(VARIED_GLYPHS)('%s at %j', (file, coords, rows) => {
  test('draws each glyph as fontTools does', async () => {
    const { variable } = await load(file);
    for (const [glyphID, advance, count, letters, sum, weightedSum] of rows) {
      const glyph = variable.getGlyph(glyphID, coords);
      const [actualCount, actualLetters, actualSum, actualWeightedSum] =
        summarize(glyph.path);
      expect([
        glyphID,
        Math.round(glyph.metrics.advance),
        actualCount,
        actualLetters,
      ]).toEqual([glyphID, advance, count, letters]);
      expect([glyphID, Math.abs(actualSum - sum)]).toEqual([
        glyphID,
        expect.closeTo(0, 3),
      ]);
      expect([glyphID, Math.abs(actualWeightedSum - weightedSum)]).toEqual([
        glyphID,
        expect.closeTo(0, 3),
      ]);
    }
  });
});

// A few glyphs from each font at the default location and at each
// location tested above, as an SVG file that GitHub shows as an image. The
// comparisons with fontTools above are what check the varied outlines;
// these show what the variations look like, and show any change to them in
// a diff. Each row is labelled with its non-zero normalized coordinates.
describe('SVG snapshots', () => {
  test.each([
    {
      file: PENNSTANDER,
      name: 'pennstander-math',
      unitsPerEm: 2000,
      axes: ['wght', 'MWGT', 'MLNT'],
      // x ( ) ∫, and the display-size ∫
      glyphIDs: [2076, 1163, 1180, 1547, 1548],
      locations: [
        [0, 0, 0],
        [0.4, 0.3, 0],
        [0.75, 0, -0.5],
        [1, 1, -1],
      ],
    },
    {
      file: SOMERVILLE,
      name: 'somerville-math',
      unitsPerEm: 1240,
      axes: [
        'wdth',
        'wght',
        'MGHT',
        'opsz',
        'STYA',
        'STYB',
        'ARLN',
        'ARHD',
        'INSL',
      ],
      // x π 9 : ↔
      glyphIDs: [55, 63, 280, 296, 805],
      locations: [
        [0, 0, 0, 0, 0, 0, 0, 0, 0],
        [0, 0.6, 0, 0.3, 0, 0, 0, 0, 0],
        [1, 1, 0.5, 1, 0, 0, -0.5, 0.7, 0.4],
        [0.5, 0.25, 0, 0.8, 0.2, 0.1, -0.875, 0, 1],
      ],
    },
  ])('$file', async ({ file, name, unitsPerEm, axes, glyphIDs, locations }) => {
    const { variable } = await load(file);
    const fontSize = unitsPerEm * 0.06;
    const rows = locations.map((coords) => {
      const label =
        coords
          .flatMap((coord, i) => (coord === 0 ? [] : [`${axes[i]} ${coord}`]))
          .join(', ') || 'default';
      return {
        label,
        glyphs: glyphIDs.map((glyphID) => variable.getGlyph(glyphID, coords)),
      };
    });
    // Wide enough for the longest label.
    const labelWidth =
      Math.max(...rows.map((row) => row.label.length)) * fontSize * 0.55;
    await expect(
      glyphRowsToSvg(rows, { labelWidth, fontSize }),
    ).toMatchFileSnapshot(`__snapshots__/gvar-${name}.svg`);
  });
});
