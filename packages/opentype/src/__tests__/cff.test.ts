import type { Mutable } from 'utility-types';

import { fromArrayBuffer } from '../byte-source';
import { parseCFF, parseTopDictData } from '../tables/cff';
import type { Command, TopDict } from '../tables/cff-types';
import { loadFont } from '../test-util';

import u1D670RecordingPen from './__fixtures__/STIX2Math-u1D670.json';

const emptyStringIndex = {
  count: 0,
  offSize: 1,
  offsets: [1],
  data: new Uint8Array(),
};

// Each entry is one operand or operator, as the bytes it's encoded with.
const parseDict = (
  entries: readonly (readonly number[])[],
): Mutable<TopDict> => {
  const dict = {} as Mutable<TopDict>;
  parseTopDictData(new Uint8Array(entries.flat()), dict, emptyStringIndex);
  return dict;
};

describe('parseTopDictData', () => {
  describe('operand 28 (int16)', () => {
    test('negative values are sign-extended', () => {
      // This is how fontTools encodes STIX Two Math's FontBBox when it
      // subsets the font.
      const dict = parseDict([
        [28, 0xfc, 0x2e], // -978
        [28, 0xf9, 0x97], // -1641
        [28, 0x0c, 0x00], // 3072
        [28, 0x0a, 0x43], // 2627
        [5], // FontBBox
      ]);

      expect(dict.FontBBox).toEqual([-978, -1641, 3072, 2627]);
    });

    test('the int16 range limits are decoded correctly', () => {
      const dict = parseDict([
        [28, 0x80, 0x00], // -32768
        [20], // defaultWidthX
        [28, 0x7f, 0xff], // 32767
        [21], // nominalWidthX
      ]);

      expect(dict.defaultWidthX).toEqual(-32768);
      expect(dict.nominalWidthX).toEqual(32767);
    });
  });
});

// Charstring and DICT encoding helpers, for building small CFF tables.

// A small integer operand (-107 to 107), which is one byte.
const op = (n: number): number => {
  if (n < -107 || n > 107) {
    throw new Error(`${n} doesn't fit in one byte`);
  }
  return n + 139;
};

// A DICT integer operand as 5 bytes, so its size doesn't depend on its value.
const dictInt = (n: number): number[] => [
  29,
  (n >> 24) & 0xff,
  (n >> 16) & 0xff,
  (n >> 8) & 0xff,
  n & 0xff,
];

// An INDEX with 1-byte offsets, or just its count if it's empty.
const index = (items: readonly (readonly number[])[]): number[] => {
  if (items.length === 0) {
    return [0, 0];
  }
  const offsets = [1];
  for (const item of items) {
    offsets.push(offsets[offsets.length - 1] + item.length);
  }
  if (offsets[offsets.length - 1] > 0xff) {
    throw new Error('INDEX too large for 1-byte offsets');
  }
  return [
    items.length >> 8,
    items.length & 0xff,
    1,
    ...offsets,
    ...items.flat(),
  ];
};

// Charstrings call a subroutine by its index minus the bias, which is 107 for
// an INDEX with fewer than 1240 subroutines.
const SUBR_BIAS = 107;
const CALLSUBR = 10;
const RETURN = 11;
const ENDCHAR = 14;
const RLINETO = 5;
const RMOVETO = 21;
const CALLGSUBR = 29;
const ESCAPE = 12;
const HFLEX = [ESCAPE, 34];
const FLEX = [ESCAPE, 35];
const HFLEX1 = [ESCAPE, 36];
const FLEX1 = [ESCAPE, 37];

// Builds a CFF table with one font whose glyphs have the given charstrings.
const buildCFF = ({
  charStrings,
  globalSubrs = [],
  localSubrs = [],
}: {
  readonly charStrings: readonly (readonly number[])[];
  readonly globalSubrs?: readonly (readonly number[])[];
  readonly localSubrs?: readonly (readonly number[])[];
}): ArrayBuffer => {
  const header = [1, 0, 4, 4];
  const nameIndex = index([[...new TextEncoder().encode('Test')]]);
  const stringIndex = index([]);
  const globalSubrIndex = index(globalSubrs);
  // Format 0: one SID per glyph after .notdef. SID 1 is "space".
  const charset = [0, ...charStrings.slice(1).flatMap(() => [0, 1])];
  const charStringsIndex = index(charStrings);
  const localSubrIndex = index(localSubrs);

  // Private DICT: Subrs, as an offset from the start of the Private DICT.
  const privateDictSize = localSubrs.length > 0 ? 6 : 0;
  const privateDict =
    localSubrs.length > 0 ? [...dictInt(privateDictSize), 19] : [];

  // Top DICT: charset, CharStrings and Private, with fixed-size operands.
  const topDictSize = 5 + 1 + 5 + 1 + 5 + 5 + 1;
  const topDictIndexSize = index([
    new Array<number>(topDictSize).fill(0),
  ]).length;

  const charsetOffset =
    header.length +
    nameIndex.length +
    topDictIndexSize +
    stringIndex.length +
    globalSubrIndex.length;
  const charStringsOffset = charsetOffset + charset.length;
  const privateOffset = charStringsOffset + charStringsIndex.length;

  const topDict = [
    ...dictInt(charsetOffset),
    15,
    ...dictInt(charStringsOffset),
    17,
    ...dictInt(privateDictSize),
    ...dictInt(privateOffset),
    18,
  ];
  const topDictIndex = index([topDict]);
  expect(topDictIndex.length).toEqual(topDictIndexSize);

  return new Uint8Array([
    ...header,
    ...nameIndex,
    ...topDictIndex,
    ...stringIndex,
    ...globalSubrIndex,
    ...charset,
    ...charStringsIndex,
    ...privateDict,
    ...localSubrIndex,
  ]).buffer;
};

const NOTDEF = [ENDCHAR];

describe('parseCFF', () => {
  test('parses a glyph without subroutines', async () => {
    const cff = await parseCFF(
      fromArrayBuffer(
        buildCFF({
          charStrings: [
            NOTDEF,
            [op(100), op(50), RMOVETO, op(10), op(0), RLINETO, ENDCHAR],
          ],
        }),
      ),
    );

    expect(cff.getGlyph(1).path).toEqual([
      { type: 'M', x: 100, y: 50 },
      { type: 'L', x: 110, y: 50 },
      { type: 'Z' },
    ]);
  });

  describe('callgsubr', () => {
    test('calls a global subroutine', async () => {
      const cff = await parseCFF(
        fromArrayBuffer(
          buildCFF({
            globalSubrs: [
              // Global subr 0: two lines.
              [op(100), op(0), RLINETO, op(0), op(100), RLINETO, RETURN],
              // Global subr 1: a move.
              [op(10), op(20), RMOVETO, RETURN],
            ],
            charStrings: [
              NOTDEF,
              [
                op(1 - SUBR_BIAS),
                CALLGSUBR,
                op(0 - SUBR_BIAS),
                CALLGSUBR,
                ENDCHAR,
              ],
            ],
          }),
        ),
      );

      expect(cff.getGlyph(1).path).toEqual([
        { type: 'M', x: 10, y: 20 },
        { type: 'L', x: 110, y: 20 },
        { type: 'L', x: 110, y: 120 },
        { type: 'Z' },
      ]);
    });

    test('global and local subroutines use their own INDEX and bias', async () => {
      const cff = await parseCFF(
        fromArrayBuffer(
          buildCFF({
            globalSubrs: [[op(0), op(7), RLINETO, RETURN]],
            localSubrs: [
              [op(5), op(0), RLINETO, RETURN],
              // Local subr 1 calls global subr 0.
              [op(0 - SUBR_BIAS), CALLGSUBR, RETURN],
            ],
            charStrings: [
              NOTDEF,
              [
                op(0),
                op(0),
                RMOVETO,
                op(0 - SUBR_BIAS),
                CALLSUBR,
                op(1 - SUBR_BIAS),
                CALLSUBR,
                op(0 - SUBR_BIAS),
                CALLGSUBR,
                ENDCHAR,
              ],
            ],
          }),
        ),
      );

      expect(cff.getGlyph(1).path).toEqual([
        { type: 'M', x: 0, y: 0 },
        { type: 'L', x: 5, y: 0 },
        { type: 'L', x: 5, y: 7 },
        { type: 'L', x: 5, y: 14 },
        { type: 'Z' },
      ]);
    });

    test('operands below the subroutine number stay on the stack for the subroutine', async () => {
      // Each subroutine draws a line from operands that the charstring pushed
      // before the subroutine number.
      const cff = await parseCFF(
        fromArrayBuffer(
          buildCFF({
            globalSubrs: [[RLINETO, RETURN]],
            localSubrs: [[RLINETO, RETURN]],
            charStrings: [
              NOTDEF,
              [
                op(0),
                op(0),
                RMOVETO,
                op(30),
                op(40),
                op(0 - SUBR_BIAS),
                CALLGSUBR,
                op(5),
                op(6),
                op(0 - SUBR_BIAS),
                CALLSUBR,
                ENDCHAR,
              ],
            ],
          }),
        ),
      );

      expect(cff.getGlyph(1).path).toEqual([
        { type: 'M', x: 0, y: 0 },
        { type: 'L', x: 30, y: 40 },
        { type: 'L', x: 35, y: 46 },
        { type: 'Z' },
      ]);
    });

    test('throws for a global subroutine past the end of the INDEX', async () => {
      const cff = await parseCFF(
        fromArrayBuffer(
          buildCFF({
            globalSubrs: [[RETURN]],
            charStrings: [NOTDEF, [op(1 - SUBR_BIAS), CALLGSUBR, ENDCHAR]],
          }),
        ),
      );

      expect(() => cff.getGlyph(1)).toThrow('no data for global subr = -106');
    });

    test('throws when the font has no global subroutines', async () => {
      const cff = await parseCFF(
        fromArrayBuffer(
          buildCFF({
            charStrings: [NOTDEF, [op(0 - SUBR_BIAS), CALLGSUBR, ENDCHAR]],
          }),
        ),
      );

      expect(() => cff.getGlyph(1)).toThrow('no data for global subr = -107');
    });
  });

  describe('callsubr', () => {
    test('throws for a local subroutine one past the end of the INDEX', async () => {
      // Index count is one past the last subroutine. It used to read past the
      // end of the INDEX instead of throwing.
      const cff = await parseCFF(
        fromArrayBuffer(
          buildCFF({
            localSubrs: [[RETURN], [RETURN]],
            charStrings: [NOTDEF, [op(2 - SUBR_BIAS), CALLSUBR, ENDCHAR]],
          }),
        ),
      );

      expect(() => cff.getGlyph(1)).toThrow('no data for subr = -105');
    });
  });
});

type RecordingPenValue = readonly (readonly [
  string,
  readonly (readonly number[])[],
])[];

// Converts the output of fontTools' RecordingPen to our path commands.
const fromRecordingPen = (value: RecordingPenValue): Command[] =>
  value.map(([operator, points]): Command => {
    switch (operator) {
      case 'moveTo':
        return { type: 'M', x: points[0][0], y: points[0][1] };
      case 'lineTo':
        return { type: 'L', x: points[0][0], y: points[0][1] };
      case 'curveTo': {
        const [[x1, y1], [x2, y2], [x, y]] = points;
        return { type: 'C', x1, y1, x2, y2, x, y };
      }
      case 'closePath':
        return { type: 'Z' };
      default:
        throw new Error(`Unexpected RecordingPen operator ${operator}`);
    }
  });

describe('flex operators', () => {
  // Parses one glyph that moves to (10, 20) and then runs `operands` and
  // `operator`.
  const parseFlex = async (
    operands: readonly number[],
    operator: readonly number[],
  ): Promise<readonly Command[]> => {
    const cff = await parseCFF(
      fromArrayBuffer(
        buildCFF({
          charStrings: [
            NOTDEF,
            [
              op(10),
              op(20),
              RMOVETO,
              ...operands.map(op),
              ...operator,
              ENDCHAR,
            ],
          ],
        }),
      ),
    );
    return cff.getGlyph(1).path;
  };

  // The expected paths are from drawing the same charstrings with fontTools'
  // T2CharString and RecordingPen.

  test('flex', async () => {
    const path = await parseFlex(
      [10, 5, 10, 5, 10, 0, 10, 0, 10, -5, 10, -5, 50],
      FLEX,
    );
    expect(path).toEqual(
      fromRecordingPen([
        ['moveTo', [[10, 20]]],
        [
          'curveTo',
          [
            [20, 25],
            [30, 30],
            [40, 30],
          ],
        ],
        [
          'curveTo',
          [
            [50, 30],
            [60, 25],
            [70, 20],
          ],
        ],
        ['closePath', []],
      ]),
    );
  });

  test('hflex', async () => {
    const path = await parseFlex([10, 10, 6, 10, 10, 10, 10], HFLEX);
    expect(path).toEqual(
      fromRecordingPen([
        ['moveTo', [[10, 20]]],
        [
          'curveTo',
          [
            [20, 20],
            [30, 26],
            [40, 26],
          ],
        ],
        [
          'curveTo',
          [
            [50, 26],
            [60, 20],
            [70, 20],
          ],
        ],
        ['closePath', []],
      ]),
    );
  });

  test('hflex1', async () => {
    const path = await parseFlex([10, 3, 10, 4, 10, 10, 10, -5, 10], HFLEX1);
    expect(path).toEqual(
      fromRecordingPen([
        ['moveTo', [[10, 20]]],
        [
          'curveTo',
          [
            [20, 23],
            [30, 27],
            [40, 27],
          ],
        ],
        [
          'curveTo',
          [
            [50, 27],
            [60, 22],
            [70, 20],
          ],
        ],
        ['closePath', []],
      ]),
    );
  });

  test('flex1 that moves further horizontally ends at the starting y', async () => {
    const path = await parseFlex(
      [10, 3, 10, 4, 10, 1, 10, -1, 10, -3, 10],
      FLEX1,
    );
    expect(path).toEqual(
      fromRecordingPen([
        ['moveTo', [[10, 20]]],
        [
          'curveTo',
          [
            [20, 23],
            [30, 27],
            [40, 28],
          ],
        ],
        [
          'curveTo',
          [
            [50, 27],
            [60, 24],
            [70, 20],
          ],
        ],
        ['closePath', []],
      ]),
    );
  });

  test('flex1 that moves further vertically ends at the starting x', async () => {
    const path = await parseFlex(
      [3, 10, 4, 10, 1, 10, -1, 10, -3, 10, 10],
      FLEX1,
    );
    expect(path).toEqual(
      fromRecordingPen([
        ['moveTo', [[10, 20]]],
        [
          'curveTo',
          [
            [13, 30],
            [17, 40],
            [18, 50],
          ],
        ],
        [
          'curveTo',
          [
            [17, 60],
            [14, 70],
            [10, 80],
          ],
        ],
        ['closePath', []],
      ]),
    );
  });

  test('flex1 that moves equally far both ways ends at the starting x', async () => {
    const path = await parseFlex([5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 7], FLEX1);
    expect(path).toEqual(
      fromRecordingPen([
        ['moveTo', [[10, 20]]],
        [
          'curveTo',
          [
            [15, 25],
            [20, 30],
            [25, 35],
          ],
        ],
        [
          'curveTo',
          [
            [30, 40],
            [35, 45],
            [10, 52],
          ],
        ],
        ['closePath', []],
      ]),
    );
  });

  test('STIX Two Math u1D670 (uses hflex) matches fontTools', async () => {
    // __fixtures__/STIX2Math-u1D670.json is the value of a fontTools
    // RecordingPen after drawing the glyph:
    //
    //   font = TTFont('assets/STIX2Math.otf')
    //   pen = RecordingPen()
    //   font.getGlyphSet()['u1D670'].draw(pen)
    //   pen.value
    const font = await loadFont('STIX2Math.otf');
    const glyph = font.getGlyph(font.getGlyphID('\u{1D670}'));

    expect(glyph.name).toEqual('u1D670');
    expect(glyph.path).toEqual(
      fromRecordingPen(u1D670RecordingPen as unknown as RecordingPenValue),
    );
  });
});
