import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

import { fromArrayBuffer } from '../byte-source';
import type { ByteSource } from '../byte-source';
import { combineFonts } from '../combined-font';
import { parse, parseDirectory } from '../parser';
import type { Path } from '../tables/cff-types';
import { outlineToPath, parseGlyphData, resolveOutline } from '../tables/glyf';
import type { GlyphData, GlyphPoint, Outline } from '../tables/glyf';
import { parseHhea } from '../tables/hhea';
import { parseHmtx } from '../tables/hmtx';
import { parseLoca } from '../tables/loca';
import { parseMaxp } from '../tables/maxp';
import { parseName } from '../tables/name';
import { ASSETS } from '../test-util';
import { createTrueTypeGlyphs } from '../truetype-glyphs';
import type { TrueTypeGlyphs } from '../truetype-glyphs';
import { Writer } from './binary-writer';
import { glyphRowsToSvg } from './glyph-svg';

// Two variable math fonts with TrueType outlines. See assets/README.md.
const PENNSTANDER = 'PennstanderMathVF.ttf';
const SOMERVILLE = 'SomervilleMathVF.ttf';

const readFont = (file: string): ArrayBuffer => {
  const buffer = fs.readFileSync(path.join(ASSETS, file));
  return buffer.buffer.slice(
    buffer.byteOffset,
    buffer.byteOffset + buffer.length,
  );
};

// Renames a table in a font's table directory to 'xxxx', so the parser
// doesn't find it.
const withoutTable = (
  buffer: ArrayBuffer,
  tag: string,
): Uint8Array<ArrayBuffer> => {
  const bytes = new Uint8Array(buffer);
  const numTables = (bytes[4] << 8) | bytes[5];
  for (let i = 0; i < numTables; i++) {
    const at = 12 + i * 16;
    if (String.fromCharCode(...bytes.slice(at, at + 4)) === tag) {
      bytes.set([0x78, 0x78, 0x78, 0x78], at);
    }
  }
  return bytes;
};

const point = (x: number, y: number, onCurve = true): GlyphPoint => ({
  x,
  y,
  onCurve,
});

describe('parseLoca', () => {
  test('reads the short format, which stores offsets halved', async () => {
    const w = new Writer().u16(0).u16(10).u16(10).u16(25);
    expect(await parseLoca(fromArrayBuffer(w.buffer()), 0, 3)).toEqual([
      0, 20, 20, 50,
    ]);
  });

  test('reads the long format', async () => {
    const w = new Writer().u32(0).u32(70000).u32(70000).u32(70013);
    expect(await parseLoca(fromArrayBuffer(w.buffer()), 1, 3)).toEqual([
      0, 70000, 70000, 70013,
    ]);
  });

  test('rejects an unknown format and offsets that go backwards', async () => {
    const w = new Writer().u16(0).u16(10).u16(5);
    await expect(parseLoca(fromArrayBuffer(w.buffer()), 2, 2)).rejects.toThrow(
      'Invalid indexToLocFormat = 2',
    );
    await expect(parseLoca(fromArrayBuffer(w.buffer()), 0, 2)).rejects.toThrow(
      'Invalid loca: glyph 1 ends before it starts',
    );
  });
});

describe('parseGlyphData', () => {
  test('reads a simple glyph', () => {
    // A triangle with an off-curve point: (0, 0) on, (100, 0) off,
    // (100, -300) on, written with short, repeated and long coordinates.
    const w = new Writer();
    w.i16(1).i16(0).i16(-300).i16(100).i16(0); // contours, bounds
    w.u16(2); // endPtsOfContours
    w.u16(1).u8(0xb0); // one byte of instructions, which are skipped
    // Flags: (0, 0) is on-curve with both coordinates the same as before
    // (0x31). (100, 0) is off-curve with a positive short x and the same y
    // (0x32). (100, -300) is on-curve with the same x and a long y (0x11).
    w.u8(0x31).u8(0x32).u8(0x11);
    w.u8(100); // x of point 1
    w.i16(-300); // y of point 2
    const data = parseGlyphData(w.view(), 0, w.length);

    expect(data).toEqual({
      kind: 'simple',
      xMin: 0,
      yMin: -300,
      xMax: 100,
      yMax: 0,
      endPtsOfContours: [2],
      points: [point(0, 0), point(100, 0, false), point(100, -300)],
    });
  });

  test('reads repeated flags and negative short coordinates', () => {
    // Four on-curve points with short x and y, the flag repeated 3 times.
    // Positive bits clear, so each byte is subtracted.
    const w = new Writer();
    w.i16(1).i16(-40).i16(-40).i16(0).i16(0);
    w.u16(3).u16(0);
    w.u8(0x07 | 0x08).u8(3); // ON_CURVE | X_SHORT | Y_SHORT, REPEAT 3 times
    w.u8(10).u8(10).u8(10).u8(10); // x deltas: -10 each
    w.u8(0).u8(20).u8(0).u8(20); // y deltas: 0, -20, 0, -20
    const data = parseGlyphData(w.view(), 0, w.length);
    expect(data.kind === 'simple' && data.points).toEqual([
      point(-10, 0),
      point(-20, -20),
      point(-30, -20),
      point(-40, -40),
    ]);
  });

  test('reads a simple glyph with no contours', () => {
    const w = new Writer();
    w.i16(0).i16(0).i16(0).i16(0).i16(0);
    w.u16(0); // no instructions
    expect(parseGlyphData(w.view(), 0, w.length)).toMatchObject({
      kind: 'simple',
      endPtsOfContours: [],
      points: [],
    });
  });

  test('reads word point numbers in a composite glyph', () => {
    // ARG_1_AND_2_ARE_WORDS without ARGS_ARE_XY_VALUES: unsigned point
    // numbers, here above 32767.
    const w = new Writer();
    w.i16(-1).i16(0).i16(0).i16(0).i16(0);
    w.u16(0x0001).u16(4).u16(40000).u16(2);
    const data = parseGlyphData(w.view(), 0, w.length);
    expect(data.kind === 'composite' && data.components[0].offset).toEqual({
      kind: 'points',
      parentPoint: 40000,
      childPoint: 2,
    });
  });

  test('rejects flags that repeat past the last point', () => {
    // Two points, but the first flag is repeated twice more.
    const w = new Writer();
    w.i16(1).i16(0).i16(0).i16(0).i16(0);
    w.u16(1).u16(0);
    w.u8(0x01 | 0x08).u8(2);
    expect(() => parseGlyphData(w.view(), 0, w.length)).toThrow(
      'Invalid glyph: its flags repeat past its last point',
    );
  });

  test('reads a glyph with no outline', () => {
    expect(parseGlyphData(new Writer().view(), 0, 0)).toEqual({
      kind: 'empty',
    });
  });

  test('reads composite glyphs', () => {
    const w = new Writer();
    w.i16(-1).i16(0).i16(0).i16(500).i16(500);
    // Byte offsets, no scale, more to come.
    w.u16(0x0002 | 0x0020)
      .u16(4)
      .u8(-5)
      .u8(7);
    // Word offsets, uniform scale of -1, more to come.
    w.u16(0x0001 | 0x0002 | 0x0008 | 0x0020)
      .u16(5)
      .i16(606)
      .i16(708);
    w.f2dot14(-1);
    // Byte point numbers, an x and y scale, scaled offset, more to come.
    w.u16(0x0040 | 0x0800 | 0x0020)
      .u16(6)
      .u8(3)
      .u8(1);
    w.f2dot14(0.5).f2dot14(1.5);
    // Word offsets with a 2×2 transform, last component.
    w.u16(0x0001 | 0x0002 | 0x0080)
      .u16(7)
      .i16(-1000)
      .i16(0);
    w.f2dot14(0).f2dot14(1).f2dot14(-1).f2dot14(0);
    const data = parseGlyphData(w.view(), 0, w.length);

    expect(data.kind === 'composite' && data.components).toEqual([
      {
        glyphIndex: 4,
        flags: 0x0022,
        transform: [1, 0, 0, 1],
        offset: { kind: 'xy', dx: -5, dy: 7 },
        scaledOffset: false,
      },
      {
        glyphIndex: 5,
        flags: 0x002b,
        transform: [-1, 0, 0, -1],
        offset: { kind: 'xy', dx: 606, dy: 708 },
        scaledOffset: false,
      },
      {
        glyphIndex: 6,
        flags: 0x0860,
        transform: [0.5, 0, 0, 1.5],
        offset: { kind: 'points', parentPoint: 3, childPoint: 1 },
        scaledOffset: true,
      },
      {
        glyphIndex: 7,
        flags: 0x0083,
        transform: [0, 1, -1, 0],
        offset: { kind: 'xy', dx: -1000, dy: 0 },
        scaledOffset: false,
      },
    ]);
  });
});

describe('resolveOutline', () => {
  // Glyph 1: a unit square. Glyph 2: a single point at (10, 0).
  const square: GlyphData = {
    kind: 'simple',
    xMin: 0,
    yMin: 0,
    xMax: 1,
    yMax: 1,
    endPtsOfContours: [3],
    points: [point(0, 0), point(1, 0), point(1, 1), point(0, 1)],
  };
  const bounds = { xMin: 0, yMin: 0, xMax: 0, yMax: 0 };
  const glyphs = new Map<number, GlyphData>([[1, square]]);
  const get = (glyphID: number): GlyphData => {
    const data = glyphs.get(glyphID);
    if (!data) {
      throw new Error(`no glyph ${glyphID}`);
    }
    return data;
  };

  test('moves and transforms components', () => {
    glyphs.set(10, {
      kind: 'composite',
      ...bounds,
      components: [
        {
          glyphIndex: 1,
          flags: 0,
          transform: [1, 0, 0, 1],
          offset: { kind: 'xy', dx: 5, dy: 0 },
          scaledOffset: false,
        },
        {
          // Scaled by 2 and rotated 90°: (x, y) → (-2y, 2x). The offset
          // (10, 0) isn't scaled.
          glyphIndex: 1,
          flags: 0,
          transform: [0, 2, -2, 0],
          offset: { kind: 'xy', dx: 10, dy: 0 },
          scaledOffset: false,
        },
      ],
    });
    expect(resolveOutline(get, 10)).toEqual({
      points: [
        point(5, 0),
        point(6, 0),
        point(6, 1),
        point(5, 1),
        point(10, 0),
        point(10, 2),
        point(8, 2),
        point(8, 0),
      ],
      endPtsOfContours: [3, 7],
    });
  });

  test('adds nothing for an empty component', () => {
    glyphs.set(30, { kind: 'empty' });
    glyphs.set(31, {
      kind: 'composite',
      ...bounds,
      components: [30, 1].map((glyphIndex) => ({
        glyphIndex,
        flags: 0,
        transform: [1, 0, 0, 1],
        offset: { kind: 'xy', dx: 0, dy: 0 },
        scaledOffset: false,
      })),
    });
    expect(resolveOutline(get, 31)).toEqual({
      points: square.points,
      endPtsOfContours: [3],
    });
    expect(resolveOutline(get, 30)).toEqual({
      points: [],
      endPtsOfContours: [],
    });
  });

  test('scales the offset when SCALED_COMPONENT_OFFSET is set', () => {
    glyphs.set(11, {
      kind: 'composite',
      ...bounds,
      components: [
        {
          glyphIndex: 1,
          flags: 0,
          transform: [3, 0, 0, 3],
          offset: { kind: 'xy', dx: 10, dy: 1 },
          scaledOffset: true,
        },
      ],
    });
    expect(resolveOutline(get, 11).points[0]).toEqual(point(30, 3));
  });

  test('matches points', () => {
    glyphs.set(12, {
      kind: 'composite',
      ...bounds,
      components: [
        {
          glyphIndex: 1,
          flags: 0,
          transform: [1, 0, 0, 1],
          offset: { kind: 'xy', dx: 0, dy: 0 },
          scaledOffset: false,
        },
        {
          // Put the second square's point 0 on the first one's point 2,
          // (1, 1).
          glyphIndex: 1,
          flags: 0,
          transform: [1, 0, 0, 1],
          offset: { kind: 'points', parentPoint: 2, childPoint: 0 },
          scaledOffset: false,
        },
      ],
    });
    expect(resolveOutline(get, 12).points.slice(4)).toEqual([
      point(1, 1),
      point(2, 1),
      point(2, 2),
      point(1, 2),
    ]);
  });

  test('rejects a point that does not exist', () => {
    glyphs.set(13, {
      kind: 'composite',
      ...bounds,
      components: [
        {
          glyphIndex: 1,
          flags: 0,
          transform: [1, 0, 0, 1],
          offset: { kind: 'points', parentPoint: 9, childPoint: 0 },
          scaledOffset: false,
        },
      ],
    });
    expect(() => resolveOutline(get, 13)).toThrow(
      "Glyph 13 matches a point that doesn't exist in component 1",
    );
  });

  // A composite glyph whose components are `uses` copies of `child`.
  const composite = (child: number, uses = 1): GlyphData => ({
    kind: 'composite',
    ...bounds,
    components: Array.from({ length: uses }, () => ({
      glyphIndex: child,
      flags: 0,
      transform: [1, 0, 0, 1] as const,
      offset: { kind: 'xy' as const, dx: 0, dy: 0 },
      scaledOffset: false,
    })),
  });

  test('rejects a glyph that uses itself, directly or not', () => {
    glyphs.set(14, composite(14));
    expect(() => resolveOutline(get, 14)).toThrow(
      'Glyph 14 uses itself as a component',
    );
    glyphs.set(15, composite(16));
    glyphs.set(16, composite(15));
    expect(() => resolveOutline(get, 15)).toThrow(
      'Glyph 15 uses itself as a component',
    );
  });

  test('rejects components nested more than 64 deep', () => {
    // Glyphs 100 to 164 each use the next, and 165 uses the square, 1.
    for (let glyphID = 100; glyphID < 165; glyphID++) {
      glyphs.set(glyphID, composite(glyphID + 1));
    }
    glyphs.set(165, composite(1));
    expect(() => resolveOutline(get, 100)).toThrow(
      'Glyph 165 nests components more than 64 deep',
    );
    // From glyph 102, the square is 64 levels deep, which is allowed.
    expect(resolveOutline(get, 102).points).toHaveLength(4);
  });

  test('resolves each glyph once, however often it is used', () => {
    // Glyphs 200 to 212 each use the next glyph twice, and 212 uses the
    // square twice: 2^13 = 8,192 squares. Without the cache that's 16,383
    // resolutions; with it, each of the 14 glyphs is read once.
    for (let glyphID = 200; glyphID < 212; glyphID++) {
      glyphs.set(glyphID, composite(glyphID + 1, 2));
    }
    glyphs.set(212, composite(1, 2));
    let calls = 0;
    const counting = (glyphID: number): GlyphData => {
      calls++;
      return get(glyphID);
    };
    expect(resolveOutline(counting, 200).points).toHaveLength(4 * 2 ** 13);
    expect(calls).toEqual(14);
  });
});

describe('outlineToPath', () => {
  const contour = (...points: GlyphPoint[]): Outline => ({
    points,
    endPtsOfContours: [points.length - 1],
  });

  test('draws lines between on-curve points', () => {
    expect(
      outlineToPath(contour(point(0, 0), point(10, 0), point(10, 10))),
    ).toEqual([
      { type: 'M', x: 0, y: 0 },
      { type: 'L', x: 10, y: 0 },
      { type: 'L', x: 10, y: 10 },
      // Z draws the line back to (0, 0).
      { type: 'Z' },
    ]);
  });

  test('draws a quadratic curve through an off-curve point', () => {
    expect(
      outlineToPath(contour(point(0, 0), point(10, 10, false), point(20, 0))),
    ).toEqual([
      { type: 'M', x: 0, y: 0 },
      { type: 'Q', x1: 10, y1: 10, x: 20, y: 0 },
      { type: 'Z' },
    ]);
  });

  test('implies an on-curve point between two off-curve points', () => {
    expect(
      outlineToPath(
        contour(point(0, 0), point(0, 10, false), point(20, 10, false)),
      ),
    ).toEqual([
      { type: 'M', x: 0, y: 0 },
      // Halfway between (0, 10) and (20, 10).
      { type: 'Q', x1: 0, y1: 10, x: 10, y: 10 },
      { type: 'Q', x1: 20, y1: 10, x: 0, y: 0 },
      { type: 'Z' },
    ]);
  });

  test('starts at the first on-curve point', () => {
    expect(
      outlineToPath(contour(point(5, 5, false), point(10, 0), point(0, 0))),
    ).toEqual([
      { type: 'M', x: 10, y: 0 },
      { type: 'L', x: 0, y: 0 },
      { type: 'Q', x1: 5, y1: 5, x: 10, y: 0 },
      { type: 'Z' },
    ]);
  });

  test('draws a contour with no on-curve points', () => {
    // A circle-like shape: every on-curve point is implied, starting
    // between the last point and the first.
    expect(
      outlineToPath(
        contour(
          point(0, 10, false),
          point(10, 10, false),
          point(10, 0, false),
          point(0, 0, false),
        ),
      ),
    ).toEqual([
      { type: 'M', x: 0, y: 5 },
      { type: 'Q', x1: 0, y1: 10, x: 5, y: 10 },
      { type: 'Q', x1: 10, y1: 10, x: 10, y: 5 },
      { type: 'Q', x1: 10, y1: 0, x: 5, y: 0 },
      { type: 'Q', x1: 0, y1: 0, x: 0, y: 5 },
      { type: 'Z' },
    ]);
  });

  test('skips single-point contours and draws each other contour', () => {
    const outline = {
      points: [point(7, 7), point(0, 0), point(1, 0), point(1, 1)],
      endPtsOfContours: [0, 3],
    };
    // Only the triangle: M (0, 0), L (1, 0), L (1, 1), then Z back.
    expect(outlineToPath(outline).map((command) => command.type)).toEqual([
      'M',
      'L',
      'L',
      'Z',
    ]);
  });
});

describe('parseName', () => {
  // Records must be sorted, but the parser doesn't rely on it.
  const writeName = (): ArrayBuffer => {
    const records = [
      { platform: 1, encoding: 0, language: 0, id: 1, text: 'Mac Family' },
      { platform: 3, encoding: 1, language: 0x407, id: 1, text: 'Familie' },
      { platform: 3, encoding: 1, language: 0x409, id: 1, text: 'Family' },
      { platform: 3, encoding: 10, language: 0x40c, id: 2, text: 'Gras' },
      { platform: 1, encoding: 0, language: 0, id: 4, text: 'Only Mac' },
    ];
    const strings = new Writer();
    const w = new Writer()
      .u16(0)
      .u16(records.length)
      .u16(6 + records.length * 12);
    for (const record of records) {
      const offset = strings.length;
      if (record.platform === 3) {
        for (const char of record.text) {
          strings.u16(char.charCodeAt(0));
        }
      } else {
        strings.tag(record.text);
      }
      w.u16(record.platform).u16(record.encoding).u16(record.language);
      w.u16(record.id)
        .u16(strings.length - offset)
        .u16(offset);
    }
    return w.bytesFrom(strings).buffer();
  };

  test('prefers US English Windows records, then any Windows, then Mac', async () => {
    const name = await parseName(fromArrayBuffer(writeName()));
    expect(name.getName(1)).toEqual('Family');
    expect(name.getName(2)).toEqual('Gras');
    expect(name.getName(4)).toEqual('Only Mac');
    expect(name.getName(16)).toBeUndefined();
  });
  test('treats a record that runs past the end of the table as missing', async () => {
    // Make the US English family name 200 bytes long, past the end.
    const bytes = new Uint8Array(writeName());
    const record = 6 + 2 * 12; // the third record
    bytes[record + 8] = 0;
    bytes[record + 9] = 200;
    const name = await parseName(fromArrayBuffer(bytes.buffer));
    // The next choice, any Windows Unicode record, is the German one.
    expect(name.getName(1)).toEqual('Familie');
  });
});

// The outlines of some of each font's glyphs, as the commands fontTools draws
// for it (M, L, Q and Z, with implied on-curve points, after shifting it so
// its left side bearing matches hmtx). Each row is [glyph ID, name, advance
// width, number of commands, the first 16 hex digits of the SHA-256 of the
// commands joined with '\n']. A command is written like 'Q 10 20 30.5 40',
// with integers written without a decimal point.
//
// The glyphs are x, (, ) and ∫ with their size variants and assembly parts
// in Pennstander, and x, π, 9, :, ↔ and the glyphs they're built from in
// Somerville, including three composite glyphs. To regenerate, run this on
// each font with fontTools:
//
//   from fontTools.ttLib import TTFont
//   from fontTools.pens.recordingPen import DecomposingRecordingPen
//   font = TTFont(path); glyphs = font.getGlyphSet()
//   for name in names:
//       pen = DecomposingRecordingPen(glyphs); glyphs[name].draw(pen)
//       # expand pen.value's qCurveTo segments into Q commands, with the
//       # on-curve points implied between consecutive off-curve points
type GlyphRow = [number, string, number, number, string];

const PENNSTANDER_GLYPHS: GlyphRow[] = [
  [0, '.notdef', 662, 49, '3b0ce2a6a755b080'],
  [1163, 'parenleft', 856, 21, '46f879f65e4f56a2'],
  [1164, 'parenleft.bot', 1635, 16, 'd7d7816594ac645a'],
  [1165, 'parenleft.ext', 1635, 5, '8191053aafbf9f8e'],
  [1166, 'parenleft.s01', 942, 22, 'ca21b9cccc626af5'],
  [1167, 'parenleft.s02', 1027, 26, 'f0e10a1d0e446e49'],
  [1168, 'parenleft.s03', 1113, 25, 'a37d9d766aa073a3'],
  [1169, 'parenleft.s04', 1199, 24, '7353a4eaf2b0d498'],
  [1170, 'parenleft.s05', 1284, 26, '7c61e7796c553803'],
  [1171, 'parenleft.s06', 1370, 26, '459f90201c1a8eca'],
  [1172, 'parenleft.s07', 1456, 26, '74fef432ca21f7c6'],
  [1173, 'parenleft.s08', 1541, 28, '2e50d90ba21fb1be'],
  [1174, 'parenleft.s09', 1627, 26, '7bc1edbcef9e80a8'],
  [1175, 'parenleft.s10', 1713, 26, '6bfbe7dc80d6a879'],
  [1176, 'parenleft.s11', 1798, 27, '4da531186c57613e'],
  [1177, 'parenleft.s12', 1884, 27, '14be5539f52212a7'],
  [1178, 'parenleft.top', 1635, 18, '1671795d01f84db7'],
  [1180, 'parenright', 856, 21, '39ac008fc3b4fd8f'],
  [1181, 'parenright.bot', 1635, 16, '1830a0c1099fddd1'],
  [1182, 'parenright.ext', 1635, 5, '201741444ea4b208'],
  [1183, 'parenright.s01', 942, 24, 'df90582b54291a9c'],
  [1184, 'parenright.s02', 1027, 25, '94bc9a52dd0c47f3'],
  [1185, 'parenright.s03', 1113, 25, '96e80e242035da4a'],
  [1186, 'parenright.s04', 1199, 24, '547b86e7d993211f'],
  [1187, 'parenright.s05', 1284, 26, 'a0dc20cf8a8b7bee'],
  [1188, 'parenright.s06', 1370, 26, '2b550d2d240cbe8b'],
  [1189, 'parenright.s07', 1456, 26, 'c350ceec0de08ba9'],
  [1190, 'parenright.s08', 1541, 26, '38969be36f7f4b4c'],
  [1191, 'parenright.s09', 1627, 26, 'deceda61e876975c'],
  [1192, 'parenright.s10', 1713, 25, 'da4b37abaaa56f26'],
  [1193, 'parenright.s11', 1798, 27, '360825306e89b374'],
  [1194, 'parenright.s12', 1884, 27, '536f649e1d5c3531'],
  [1195, 'parenright.top', 1690, 18, 'f1fad970cba03b2f'],
  [1547, 'singleintegral', 1239, 32, 'a6e9f48046662010'],
  [1548, 'singleintegral.disp.001', 1594, 41, '7a4129200d856f09'],
  [1549, 'singleintegral.bot', 847, 16, '2b0819a0cb74ef92'],
  [1550, 'singleintegral.ext', 847, 5, 'eb9e42ac0772c6c6'],
  [1551, 'singleintegral.top', 1310, 20, 'f8a7214d6a1ddee9'],
  [2076, 'x', 1079, 29, '74faf41389fdb248'],
];

const SOMERVILLE_GLYPHS: GlyphRow[] = [
  [0, '.notdef', 562, 10, '253bbde7a72df098'],
  [55, 'x', 707, 54, '0402a132f7ee5539'],
  [63, 'pi', 665, 59, '9e0767803283bb1e'], // composite
  [277, 'six', 606, 39, 'e534c188ba3ddb0e'],
  [280, 'nine', 606, 39, '58b13ca262df4df7'], // composite: six, rotated 180°
  [294, 'period', 314, 10, 'b12874ec8238b535'],
  [296, 'colon', 336, 20, '3107a433d72f412d'], // composite: period twice
  [805, 'arrowboth', 1200, 49, '97bdd3f89a505441'],
  [855, 'arrowright.rgt', 340, 23, '476e4b87347ec9e8'],
  [885, 'GL_piitalic_leftstem', 665, 21, '33156179631eeaab'],
  [886, 'GL_piitalic_rightstem', 665, 20, '7965ce938d4c51b0'],
  [887, 'GL_piitalic_top', 665, 18, 'f7c8164bf7b9caa5'],
];

const formatNumber = (value: number): string =>
  value === 0 ? '0' : String(value);

const hashPath = (glyphPath: Path): string =>
  crypto
    .createHash('sha256')
    .update(
      glyphPath
        .map((command) => {
          switch (command.type) {
            case 'M':
            case 'L':
              return `${command.type} ${formatNumber(command.x)} ${formatNumber(command.y)}`;
            case 'Q':
              return `Q ${[command.x1, command.y1, command.x, command.y].map(formatNumber).join(' ')}`;
            case 'Z':
              return 'Z';
            default:
              throw new Error(`unexpected ${command.type} command`);
          }
        })
        .join('\n'),
    )
    .digest('hex')
    .slice(0, 16);

describe.each([
  [PENNSTANDER, PENNSTANDER_GLYPHS],
  [SOMERVILLE, SOMERVILLE_GLYPHS],
])('%s', (file, rows) => {
  test('draws every glyph as fontTools does, with its advance from hmtx', async () => {
    const font = await parse(readFont(file));
    for (const [glyphID, name, advance, commandCount, hash] of rows) {
      const glyph = font.getGlyph(glyphID);
      expect([
        name,
        glyph.metrics.advance,
        glyph.path.length,
        hashPath(glyph.path),
      ]).toEqual([name, advance, commandCount, hash]);
    }
  });
});

describe('parse with TrueType outlines', () => {
  test('reads the other tables as it does for CFF fonts', async () => {
    const font = await parse(readFont(PENNSTANDER));
    expect(font.cff).toBeUndefined();
    expect(font.familyName).toEqual('Pennstander Math');
    expect(font.head.unitsPerEm).toEqual(2000);
    // fontTools: font.getBestCmap() and the MATH table's AxisHeight.
    expect(font.getGlyphID('x')).toEqual(2076);
    expect(font.getGlyphID('∫')).toEqual(1547);
    expect(font.math.constants.axisHeight).toEqual(600 / 2000);
    expect(
      font.math.variants.getVertGlyphConstruction(1163)?.mathGlyphVariantRecords
        .length,
    ).toBeGreaterThan(0);
  });

  test("measures glyphs from their outlines, which glyf's bounds agree with", async () => {
    const pennstander = await parse(readFont(PENNSTANDER));
    const somerville = await parse(readFont(SOMERVILLE));
    // fontTools: font['glyf'][name].xMin, yMin, xMax and yMax.
    const cases: [
      typeof pennstander,
      number,
      [number, number, number, number],
    ][] = [
      [pennstander, 2076, [88, -35, 991, 1052]], // x
      [pennstander, 1547, [130, -514, 1109, 1454]], // singleintegral
      [somerville, 63, [53, -10, 632, 520]], // pi
      [somerville, 280, [76, -14, 530, 722]], // nine
      [somerville, 296, [83, -14, 253, 528]], // colon
    ];
    for (const [font, glyphID, [xMin, yMin, xMax, yMax]] of cases) {
      expect(font.getGlyphMetrics(glyphID)).toMatchObject({
        bearingX: xMin,
        bearingY: yMax,
        width: xMax - xMin,
        height: yMax - yMin,
      });
    }
  });

  test('combines subsets of the same font, and not of different ones', async () => {
    const pennstander = await parse(readFont(PENNSTANDER));
    const somerville = await parse(readFont(SOMERVILLE));
    const font = combineFonts({ base: pennstander, calculus: pennstander });
    expect(font.familyName).toEqual('Pennstander Math');
    expect(font.cff).toBeUndefined();
    expect(() => font.withGroup('calculus', somerville)).toThrow(
      `Can't add "calculus" from "SomervilleMath" to a combined font made from "Pennstander Math"`,
    );
  });

  test('rejects a font without a required table', async () => {
    const bytes = withoutTable(readFont(PENNSTANDER), 'MATH');
    await expect(parse(bytes.buffer)).rejects.toThrow(
      "No TableRecord for 'MATH' table",
    );
  });

  test('gives a font without a name table an empty familyName', async () => {
    const bytes = withoutTable(readFont(PENNSTANDER), 'name');
    expect((await parse(bytes.buffer)).familyName).toEqual('');
  });

  test('rejects an empty string in getGlyphID', async () => {
    const font = await parse(readFont(PENNSTANDER));
    expect(() => font.getGlyphID('')).toThrow('Invalid char: ');
  });

  test('rejects a font with neither CFF nor TrueType outlines', async () => {
    const bytes = withoutTable(readFont(PENNSTANDER), 'glyf');
    await expect(parse(bytes.buffer)).rejects.toThrow(
      "No 'CFF ' or 'glyf' table, so the font has no outlines",
    );
  });
});

describe('createTrueTypeGlyphs', () => {
  const load = async (file: string): Promise<TrueTypeGlyphs> => {
    const blob = fromArrayBuffer(readFont(file));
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
    return createTrueTypeGlyphs(
      new DataView(await table('glyf').arrayBuffer()),
      await parseLoca(table('loca'), indexToLocFormat, numGlyphs),
      await parseHmtx(table('hmtx'), hhea.numberOfHMetrics, numGlyphs),
    );
  };

  test("reads Somerville Math's composite glyphs as fontTools does", async () => {
    const glyphs = await load(SOMERVILLE);
    // fontTools: font['glyf'][name].components; the flags are the raw ones,
    // before fontTools turns some of them into attributes.
    const nine = glyphs.getGlyphData(280);
    expect(nine).toMatchObject({
      kind: 'composite',
      xMin: 76,
      yMin: -14,
      xMax: 530,
      yMax: 722,
      components: [
        {
          glyphIndex: 277,
          flags: 0x040f,
          transform: [-1, 0, 0, -1],
          offset: { kind: 'xy', dx: 606, dy: 708 },
        },
      ],
    });
    const colon = glyphs.getGlyphData(296);
    expect(
      colon.kind === 'composite' &&
        colon.components.map(({ glyphIndex, offset }) => [glyphIndex, offset]),
    ).toEqual([
      [294, { kind: 'xy', dx: 11, dy: 0 }],
      [294, { kind: 'xy', dx: 11, dy: 372 }],
    ]);
  });

  // A glyf table with one 100-unit square whose xMin is 10, written with
  // long coordinates.
  const writeSquareGlyf = (): DataView => {
    const w = new Writer();
    w.i16(1).i16(10).i16(0).i16(110).i16(100);
    w.u16(3).u16(0); // endPtsOfContours, no instructions
    w.u8(0x01).u8(0x01).u8(0x01).u8(0x01); // on-curve, long x and y
    w.i16(10).i16(100).i16(0).i16(-100); // x deltas
    w.i16(0).i16(0).i16(100).i16(0); // y deltas
    return w.view();
  };
  const metrics = (advanceWidth: number, leftSideBearing: number) => ({
    getMetrics: () => ({ advanceWidth, leftSideBearing }),
  });

  test("shifts an outline whose xMin isn't its left side bearing", () => {
    // hmtx's left side bearing of 30 puts the left phantom point at
    // 10 - 30 = -20, so the outline moves right by 20.
    const glyf = writeSquareGlyf();
    const glyphs = createTrueTypeGlyphs(
      glyf,
      [0, glyf.byteLength],
      metrics(200, 30),
    );
    const glyph = glyphs.getGlyph(0);
    expect(glyph.path[0]).toEqual({ type: 'M', x: 30, y: 0 });
    expect(glyph.metrics.advance).toEqual(200);
    expect(glyphs.getGlyphData(0)).toMatchObject({ xMin: 10 });
  });

  test('draws an empty glyph with no shift', () => {
    const glyf = writeSquareGlyf();
    const glyphs = createTrueTypeGlyphs(
      glyf,
      [0, glyf.byteLength, glyf.byteLength],
      metrics(250, 40),
    );
    expect(glyphs.getGlyph(1).path).toEqual([]);
    expect(glyphs.getGlyph(1).metrics.advance).toEqual(250);
  });

  test('rejects a glyph that loca puts past the end of glyf', () => {
    const glyf = writeSquareGlyf();
    const glyphs = createTrueTypeGlyphs(
      glyf,
      [0, glyf.byteLength, glyf.byteLength + 10],
      metrics(200, 10),
    );
    expect(() => glyphs.getGlyph(1)).toThrow(
      'Glyph 1 extends past the end of glyf',
    );
  });

  test('rejects glyph IDs out of range', async () => {
    const glyphs = await load(SOMERVILLE);
    expect(() => glyphs.getGlyph(910)).toThrow('Glyph 910 is out of range');
  });
});

// The glyphs compared with fontTools above, in glyph ID order, as an SVG
// file that GitHub shows as an image. The comparisons are what check the
// outlines; these show what they look like, and show any change to them in
// a diff.
describe('SVG snapshots', () => {
  test.each([
    [PENNSTANDER, PENNSTANDER_GLYPHS, 10, 'pennstander-math'],
    [SOMERVILLE, SOMERVILLE_GLYPHS, 6, 'somerville-math'],
  ])('%s', async (file, glyphRows, perRow, name) => {
    const font = await parse(readFont(file));
    const fontSize = font.head.unitsPerEm * 0.1;
    const glyphIDs = glyphRows.map(([glyphID]) => glyphID);
    const rows = [];
    for (let first = 0; first < glyphIDs.length; first += perRow) {
      const ids = glyphIDs.slice(first, first + perRow);
      rows.push({
        label: `${ids[0]}–${ids[ids.length - 1]}`,
        glyphs: ids.map((glyphID) => font.getGlyph(glyphID)),
      });
    }
    await expect(
      glyphRowsToSvg(rows, { labelWidth: fontSize * 4, fontSize }),
    ).toMatchFileSnapshot(`__snapshots__/truetype-${name}.svg`);
  });
});
