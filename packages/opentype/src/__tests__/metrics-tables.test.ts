import fs from 'fs';
import path from 'path';

import { fromArrayBuffer } from '../byte-source';
import type { ByteSource } from '../byte-source';
import { combineFonts } from '../combined-font';
import { parseDirectory } from '../parser';
import { parseHhea } from '../tables/hhea';
import { parseHmtx } from '../tables/hmtx';
import { parseMaxp } from '../tables/maxp';
import { ASSETS, loadFont, loadSubset } from '../test-util';
import { Writer } from './binary-writer';

// Returns the bytes of one table in a font file in assets/.
const readTable = async (file: string, tag: string): Promise<ByteSource> => {
  const buffer = fs.readFileSync(path.join(ASSETS, file));
  const blob = fromArrayBuffer(
    buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.length),
  );
  const record = (await parseDirectory(blob)).tableRecords[tag];
  if (!record) {
    throw new Error(`${file} has no '${tag}' table`);
  }
  return blob.slice(record.offset, record.offset + record.length);
};

describe('parseMaxp', () => {
  test('reads version 0.5, which CFF fonts use', async () => {
    const w = new Writer().u32(0x00005000).u16(1234);
    expect(await parseMaxp(fromArrayBuffer(w.buffer()))).toEqual({
      version: 0x00005000,
      numGlyphs: 1234,
    });
  });

  test('reads version 1.0, which TrueType fonts use', async () => {
    // Version 1.0 has 13 more uint16 fields after numGlyphs.
    const w = new Writer().u32(0x00010000).u16(7860);
    for (let i = 0; i < 13; i++) {
      w.u16(0);
    }
    expect((await parseMaxp(fromArrayBuffer(w.buffer()))).numGlyphs).toEqual(
      7860,
    );
  });

  test('rejects an unknown version', async () => {
    const w = new Writer().u32(0x00020000).u16(1);
    await expect(parseMaxp(fromArrayBuffer(w.buffer()))).rejects.toThrow(
      'Unsupported maxp version 0x20000',
    );
  });

  test('rejects a truncated table', async () => {
    const w = new Writer().u32(0x00005000).u8(0);
    await expect(parseMaxp(fromArrayBuffer(w.buffer()))).rejects.toThrow(
      'Invalid maxp: table is truncated',
    );
  });

  test("reads STIX Two Math's glyph count", async () => {
    // fontTools: TTFont('STIX2Math.otf')['maxp'].numGlyphs
    const maxp = await parseMaxp(await readTable('STIX2Math.otf', 'maxp'));
    expect(maxp.numGlyphs).toEqual(5543);
  });
});

describe('parseHhea', () => {
  test('reads each field', async () => {
    const w = new Writer().u16(1).u16(0);
    w.i16(800).i16(-200).i16(90); // ascender, descender, lineGap
    w.u16(1500).i16(-50).i16(-60).i16(1400); // advanceWidthMax … xMaxExtent
    w.i16(1).i16(0).i16(0); // caret
    w.i16(0).i16(0).i16(0).i16(0); // reserved
    w.i16(0).u16(42); // metricDataFormat, numberOfHMetrics
    expect(await parseHhea(fromArrayBuffer(w.buffer()))).toEqual({
      majorVersion: 1,
      minorVersion: 0,
      ascender: 800,
      descender: -200,
      lineGap: 90,
      advanceWidthMax: 1500,
      minLeftSideBearing: -50,
      minRightSideBearing: -60,
      xMaxExtent: 1400,
      caretSlopeRise: 1,
      caretSlopeRun: 0,
      caretOffset: 0,
      metricDataFormat: 0,
      numberOfHMetrics: 42,
    });
  });

  test('rejects an unknown version', async () => {
    const w = new Writer().u16(2).u16(0);
    for (let i = 0; i < 16; i++) {
      w.u16(0);
    }
    await expect(parseHhea(fromArrayBuffer(w.buffer()))).rejects.toThrow(
      'Unsupported hhea version 2.0',
    );
  });

  test('rejects a truncated table', async () => {
    // 35 of hhea's 36 bytes.
    const w = new Writer().u16(1).u16(0);
    for (let i = 0; i < 15; i++) {
      w.u16(0);
    }
    w.u8(0);
    await expect(parseHhea(fromArrayBuffer(w.buffer()))).rejects.toThrow(
      'Invalid hhea: table is truncated',
    );
  });

  test("matches fontTools for STIX Two Math's hhea", async () => {
    // fontTools: TTFont('STIX2Math.otf')['hhea'], whose ascent and descent
    // are this table's ascender and descender.
    const font = await loadFont('STIX2Math.otf');
    expect(font.hhea).toMatchObject({
      ascender: 762,
      descender: -238,
      lineGap: 250,
      advanceWidthMax: 3072,
      minLeftSideBearing: -978,
      minRightSideBearing: -581,
      xMaxExtent: 3072,
      caretSlopeRise: 1,
      caretSlopeRun: 0,
      numberOfHMetrics: 5540,
    });
  });

  test('is the same in each subset, and in a combined font', async () => {
    const base = await loadSubset('stix-two-math', 'base.woff');
    const calculus = await loadSubset('stix-two-math', 'calculus.woff');
    // The subsets keep the original's hhea, apart from the fields that
    // depend on which glyphs are in them.
    expect(base.hhea.ascender).toEqual(762);
    expect(calculus.hhea.descender).toEqual(-238);
    expect(combineFonts({ base, calculus }).hhea).toBe(base.hhea);
  });
});

describe('parseHmtx', () => {
  // Three glyphs with their own advance widths, then two that share the
  // last one and only have left side bearings.
  const writeHmtx = (): ArrayBuffer => {
    const w = new Writer();
    w.u16(500).i16(10);
    w.u16(600).i16(-20);
    w.u16(700).i16(30);
    w.i16(40).i16(-50);
    return w.buffer();
  };

  test('reads advance widths and left side bearings', async () => {
    const hmtx = await parseHmtx(fromArrayBuffer(writeHmtx()), 3, 5);
    expect(hmtx.getMetrics(0)).toEqual({
      advanceWidth: 500,
      leftSideBearing: 10,
    });
    expect(hmtx.getMetrics(1)).toEqual({
      advanceWidth: 600,
      leftSideBearing: -20,
    });
    expect(hmtx.getMetrics(2)).toEqual({
      advanceWidth: 700,
      leftSideBearing: 30,
    });
  });

  test('gives the glyphs after numberOfHMetrics the last advance width', async () => {
    const hmtx = await parseHmtx(fromArrayBuffer(writeHmtx()), 3, 5);
    expect(hmtx.getMetrics(3)).toEqual({
      advanceWidth: 700,
      leftSideBearing: 40,
    });
    expect(hmtx.getMetrics(4)).toEqual({
      advanceWidth: 700,
      leftSideBearing: -50,
    });
  });

  test('rejects glyph IDs out of range', async () => {
    const hmtx = await parseHmtx(fromArrayBuffer(writeHmtx()), 3, 5);
    expect(() => hmtx.getMetrics(5)).toThrow('Glyph 5 is out of range');
    expect(() => hmtx.getMetrics(-1)).toThrow('Glyph -1 is out of range');
  });

  test('rejects an invalid numberOfHMetrics', async () => {
    await expect(parseHmtx(fromArrayBuffer(writeHmtx()), 0, 5)).rejects.toThrow(
      'Invalid hmtx: numberOfHMetrics is 0 for 5 glyphs',
    );
    await expect(parseHmtx(fromArrayBuffer(writeHmtx()), 6, 5)).rejects.toThrow(
      'Invalid hmtx: numberOfHMetrics is 6 for 5 glyphs',
    );
  });

  test('rejects a truncated table', async () => {
    // 3 pairs and 2 bearings need 16 bytes; the table has 16, so asking for
    // a sixth glyph needs 2 more.
    await expect(parseHmtx(fromArrayBuffer(writeHmtx()), 3, 6)).rejects.toThrow(
      'Invalid hmtx: table is truncated (16 bytes, needs 18)',
    );
  });

  test("matches fontTools for STIX Two Math's hmtx", async () => {
    // STIX has 5,543 glyphs but only 5,540 advance widths, so the last three
    // glyphs come from the trailing left side bearings.
    const hhea = await parseHhea(await readTable('STIX2Math.otf', 'hhea'));
    const hmtx = await parseHmtx(
      await readTable('STIX2Math.otf', 'hmtx'),
      hhea.numberOfHMetrics,
      5543,
    );
    // fontTools: TTFont('STIX2Math.otf')['hmtx'][name], as (advance, lsb).
    const expected: [number, string, number, number][] = [
      [0, '.notdef', 605, 10],
      [1, 'space', 235, 0],
      [29, 'Agrave', 718, 3],
      [279, 'x', 479, -2],
      [1064, 'parenleft', 357, 45],
      [1698, 'uni222B', 684, 30],
      [5539, 'uni2063', 0, 0],
      [5540, 'uni2063.edit', 0, -207],
      [5542, 'uni2064.edit', 0, -207],
    ];
    for (const [glyphID, name, advanceWidth, leftSideBearing] of expected) {
      expect([name, hmtx.getMetrics(glyphID)]).toEqual([
        name,
        { advanceWidth, leftSideBearing },
      ]);
    }
  });

  test('agrees with the CFF advance widths in STIX Two Math', async () => {
    const font = await loadFont('STIX2Math.otf');
    const hmtx = await parseHmtx(
      await readTable('STIX2Math.otf', 'hmtx'),
      font.hhea.numberOfHMetrics,
      5543,
    );
    for (let glyphID = 0; glyphID < 5543; glyphID += 37) {
      expect([glyphID, hmtx.getMetrics(glyphID).advanceWidth]).toEqual([
        glyphID,
        font.getGlyph(glyphID).metrics.advance,
      ]);
    }
  });
});
