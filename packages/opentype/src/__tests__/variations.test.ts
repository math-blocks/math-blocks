import { fromArrayBuffer } from '../byte-source';
import { parseAvar } from '../tables/avar';
import type { AvarTable } from '../tables/avar';
import { parseFvar } from '../tables/fvar';
import type { FvarTable } from '../tables/fvar';
import {
  getDelta,
  getRegionScalar,
  lookupDeltaSetIndex,
  NO_VARIATION_INDEX,
  parseDeltaSetIndexMap,
  parseItemVariationStore,
  toF2Dot14,
} from '../tables/item-variation-store';
import type { VariationRegion } from '../tables/item-variation-store';
import {
  applySegmentMap,
  normalizeAxisValue,
  normalizeCoordinates,
} from '../variations';

/** Builds big-endian binary data, so tests can write tables by hand. */
class Writer {
  private readonly bytes: number[] = [];

  get length(): number {
    return this.bytes.length;
  }
  u8(value: number): this {
    this.bytes.push(value & 0xff);
    return this;
  }
  u16(value: number): this {
    return this.u8(value >> 8).u8(value);
  }
  i16(value: number): this {
    return this.u16(value & 0xffff);
  }
  u32(value: number): this {
    return this.u16(Math.floor(value / 0x10000)).u16(value & 0xffff);
  }
  fixed(value: number): this {
    return this.u32(Math.round(value * 65536) >>> 0);
  }
  f2dot14(value: number): this {
    return this.i16(Math.round(value * 16384));
  }
  tag(value: string): this {
    for (const char of value) {
      this.u8(char.charCodeAt(0));
    }
    return this;
  }
  bytesFrom(other: Writer): this {
    this.bytes.push(...other.bytes);
    return this;
  }
  buffer(): ArrayBuffer {
    return new Uint8Array(this.bytes).buffer;
  }
  view(): DataView {
    return new DataView(this.buffer());
  }
}

const fromHex = (hex: string): ArrayBuffer =>
  new Uint8Array(hex.match(/../g)?.map((byte) => parseInt(byte, 16)) ?? [])
    .buffer;

// The size of one F2DOT14 unit.
const UNIT = 1 / 16384;

describe('parseFvar', () => {
  // Two axes, the second hidden, and two instances.
  const writeFvar = (withPostScriptNames: boolean): ArrayBuffer => {
    const instanceSize = 4 + 2 * 4 + (withPostScriptNames ? 2 : 0);
    const w = new Writer();
    w.u16(1).u16(0).u16(16).u16(2).u16(2).u16(20).u16(2).u16(instanceSize);
    w.tag('wght').fixed(100).fixed(400).fixed(900).u16(0).u16(256);
    w.tag('TEST').fixed(-1.5).fixed(0).fixed(2.25).u16(1).u16(257);
    w.u16(258).u16(0).fixed(700).fixed(-0.75);
    if (withPostScriptNames) {
      w.u16(300);
    }
    w.u16(259).u16(0).fixed(250.5).fixed(2);
    if (withPostScriptNames) {
      w.u16(301);
    }
    return w.buffer();
  };

  test('reads the axes', async () => {
    const fvar = await parseFvar(fromArrayBuffer(writeFvar(false)));
    expect(fvar.axes).toEqual([
      {
        tag: 'wght',
        minValue: 100,
        defaultValue: 400,
        maxValue: 900,
        flags: 0,
        axisNameID: 256,
        hidden: false,
      },
      {
        tag: 'TEST',
        minValue: -1.5,
        defaultValue: 0,
        maxValue: 2.25,
        flags: 1,
        axisNameID: 257,
        hidden: true,
      },
    ]);
  });

  test('reads instances without PostScript names', async () => {
    const fvar = await parseFvar(fromArrayBuffer(writeFvar(false)));
    expect(fvar.instances).toEqual([
      {
        subfamilyNameID: 258,
        flags: 0,
        coordinates: [700, -0.75],
        postScriptNameID: null,
      },
      {
        subfamilyNameID: 259,
        flags: 0,
        coordinates: [250.5, 2],
        postScriptNameID: null,
      },
    ]);
  });

  test('reads instances with PostScript names', async () => {
    const fvar = await parseFvar(fromArrayBuffer(writeFvar(true)));
    expect(fvar.instances.map((instance) => instance.postScriptNameID)).toEqual(
      [300, 301],
    );
    expect(fvar.instances[1].coordinates).toEqual([250.5, 2]);
  });

  test('rejects an unknown version', async () => {
    const w = new Writer().u16(2).u16(0).u16(16).u16(2);
    w.u16(0).u16(20).u16(0).u16(0);
    await expect(parseFvar(fromArrayBuffer(w.buffer()))).rejects.toThrow(
      'Unsupported fvar version 2.0',
    );
  });
});

describe('parseAvar', () => {
  test('reads version 1 segment maps', async () => {
    const w = new Writer();
    w.u16(1).u16(0).u16(0).u16(2);
    // Axis 0: -1→-1, 0→0, 0.5→0.8, 1→1.
    w.u16(4);
    w.f2dot14(-1).f2dot14(-1).f2dot14(0).f2dot14(0);
    w.f2dot14(0.5).f2dot14(0.8).f2dot14(1).f2dot14(1);
    // Axis 1: no map.
    w.u16(0);
    const avar = await parseAvar(fromArrayBuffer(w.buffer()));

    expect(avar.majorVersion).toEqual(1);
    expect(avar.segmentMaps[0]).toEqual([
      { fromCoordinate: -1, toCoordinate: -1 },
      { fromCoordinate: 0, toCoordinate: 0 },
      { fromCoordinate: 0.5, toCoordinate: toF2Dot14(0.8) },
      { fromCoordinate: 1, toCoordinate: 1 },
    ]);
    expect(avar.segmentMaps[1]).toEqual([]);
    expect(avar.axisIndexMap).toBeNull();
    expect(avar.varStore).toBeNull();
  });

  test('reads the version 2 index map and ItemVariationStore', async () => {
    // One axis with an empty map, then the two offsets, then the tables.
    const header = 8 + 2 + 8;
    const indexMap = new Writer().u8(0).u8(0x03).u16(1).u8(0x02);
    const store = new Writer();
    store
      .u16(1)
      .u32(12)
      .u16(1)
      .u32(12 + 10);
    store.u16(1).u16(1).f2dot14(0).f2dot14(1).f2dot14(1);
    store.u16(3).u16(0).u16(1).u16(0).u8(10).u8(20).u8(30);

    const w = new Writer().u16(2).u16(0).u16(0).u16(1).u16(0);
    w.u32(header).u32(header + indexMap.length);
    w.bytesFrom(indexMap).bytesFrom(store);
    const avar = await parseAvar(fromArrayBuffer(w.buffer()));

    expect(avar.majorVersion).toEqual(2);
    expect(avar.segmentMaps).toEqual([[]]);
    expect(avar.axisIndexMap?.entries).toEqual([{ outer: 0, inner: 2 }]);
    expect(avar.varStore?.itemVariationData[0]?.deltaSets).toEqual([
      [10],
      [20],
      [30],
    ]);
  });

  test('allows null offsets in version 2', async () => {
    const w = new Writer().u16(2).u16(0).u16(0).u16(1).u16(0).u32(0).u32(0);
    const avar = await parseAvar(fromArrayBuffer(w.buffer()));
    expect(avar.axisIndexMap).toBeNull();
    expect(avar.varStore).toBeNull();
  });

  test('rejects an unknown version', async () => {
    const w = new Writer().u16(3).u16(0).u16(0).u16(0);
    await expect(parseAvar(fromArrayBuffer(w.buffer()))).rejects.toThrow(
      'Unsupported avar version 3.0',
    );
  });
});

describe('normalizeAxisValue', () => {
  const axis = {
    tag: 'wght',
    minValue: 100,
    defaultValue: 400,
    maxValue: 900,
    flags: 0,
    axisNameID: 256,
    hidden: false,
  };

  test('maps min, default and max to -1, 0 and 1', () => {
    expect(normalizeAxisValue(axis, 100)).toEqual(-1);
    expect(normalizeAxisValue(axis, 250)).toEqual(-0.5);
    expect(normalizeAxisValue(axis, 400)).toEqual(0);
    expect(normalizeAxisValue(axis, 650)).toEqual(0.5);
    expect(normalizeAxisValue(axis, 900)).toEqual(1);
  });

  test('clamps values outside the range', () => {
    expect(normalizeAxisValue(axis, 0)).toEqual(-1);
    expect(normalizeAxisValue(axis, 1000)).toEqual(1);
  });

  test('handles an axis whose default is its minimum', () => {
    const minDefault = { ...axis, minValue: 400 };
    expect(normalizeAxisValue(minDefault, 100)).toEqual(0);
    expect(normalizeAxisValue(minDefault, 900)).toEqual(1);
  });

  test('handles an axis whose default is its maximum', () => {
    const maxDefault = { ...axis, maxValue: 400 };
    expect(normalizeAxisValue(maxDefault, 100)).toEqual(-1);
    expect(normalizeAxisValue(maxDefault, 250)).toEqual(-0.5);
    expect(normalizeAxisValue(maxDefault, 400)).toEqual(0);
    // Above the maximum, it's clamped to the default.
    expect(normalizeAxisValue(maxDefault, 900)).toEqual(0);
  });
});

describe('applySegmentMap', () => {
  const map = [
    { fromCoordinate: -1, toCoordinate: -1 },
    { fromCoordinate: 0, toCoordinate: 0 },
    { fromCoordinate: 0.5, toCoordinate: 0.8 },
    { fromCoordinate: 1, toCoordinate: 1 },
  ];

  test('interpolates between the points', () => {
    expect(applySegmentMap(map, 0.5)).toEqual(0.8);
    // Halfway from 0→0 to 0.5→0.8.
    expect(applySegmentMap(map, 0.25)).toBeCloseTo(0.4);
    // Halfway from 0.5→0.8 to 1→1.
    expect(applySegmentMap(map, 0.75)).toBeCloseTo(0.9);
    expect(applySegmentMap(map, -0.5)).toEqual(-0.5);
    expect(applySegmentMap(map, 1)).toEqual(1);
  });

  test('changes nothing when the map is empty', () => {
    expect(applySegmentMap([], 0.3)).toEqual(0.3);
  });
});

describe('getRegionScalar', () => {
  const tent = (start: number, peak: number, end: number): VariationRegion => [
    { start, peak, end },
  ];

  test('is 1 at the peak and falls to 0 at the ends', () => {
    const region = tent(0, 1, 1);
    expect(getRegionScalar(region, [1])).toEqual(1);
    expect(getRegionScalar(region, [0.25])).toEqual(0.25);
    expect(getRegionScalar(region, [0])).toEqual(0);
    expect(getRegionScalar(region, [-0.5])).toEqual(0);
  });

  test('handles intermediate regions', () => {
    const region = tent(0.2, 0.6, 1);
    expect(getRegionScalar(region, [0.4])).toBeCloseTo(0.5);
    expect(getRegionScalar(region, [0.8])).toBeCloseTo(0.5);
    expect(getRegionScalar(region, [0.2])).toEqual(0);
    expect(getRegionScalar(region, [1])).toEqual(0);
    expect(getRegionScalar(region, [0.1])).toEqual(0);
  });

  test('handles negative regions', () => {
    const region = tent(-1, -1, 0);
    expect(getRegionScalar(region, [-1])).toEqual(1);
    expect(getRegionScalar(region, [-0.5])).toEqual(0.5);
    expect(getRegionScalar(region, [0.5])).toEqual(0);
  });

  test('multiplies the axes together', () => {
    const region = [
      { start: 0, peak: 1, end: 1 },
      { start: 0, peak: 1, end: 1 },
    ];
    expect(getRegionScalar(region, [0.5, 0.5])).toEqual(0.25);
    expect(getRegionScalar(region, [0.5, 0])).toEqual(0);
  });

  test('treats a missing coordinate as 0', () => {
    expect(getRegionScalar(tent(-1, -1, 0), [])).toEqual(0);
  });

  test('is 1 everywhere for a region with no active axes', () => {
    expect(getRegionScalar(tent(-1, 0, 1), [0])).toEqual(1);
    expect(getRegionScalar(tent(0, 0, 0), [-0.3])).toEqual(1);
    expect(getRegionScalar([], [0.5])).toEqual(1);
  });

  test('ignores an axis whose peak is 0', () => {
    expect(getRegionScalar(tent(-1, 0, 1), [0.7])).toEqual(1);
  });

  test('ignores malformed axes, as fontTools and HarfBuzz do', () => {
    // start after peak
    expect(getRegionScalar(tent(0.8, 0.5, 1), [0.1])).toEqual(1);
    // peak after end
    expect(getRegionScalar(tent(0, 0.9, 0.5), [0.1])).toEqual(1);
    // crosses zero with a non-zero peak
    expect(getRegionScalar(tent(-0.5, 0.5, 1), [0.1])).toEqual(1);
    // A malformed axis doesn't stop a well-formed one from applying.
    expect(
      getRegionScalar(
        [
          { start: 0.8, peak: 0.5, end: 1 },
          { start: 0, peak: 1, end: 1 },
        ],
        [0.1, 0.5],
      ),
    ).toEqual(0.5);
  });
});

// One axis, two regions: 0…1 peaking at 1, and -1…0 peaking at -1.
const writeRegionList = (w: Writer): void => {
  w.u16(1).u16(2);
  w.f2dot14(0).f2dot14(1).f2dot14(1);
  w.f2dot14(-1).f2dot14(-1).f2dot14(0);
};

describe('parseItemVariationStore', () => {
  test('reads 16- and 8-bit deltas', () => {
    const w = new Writer();
    // Header: format, region list offset, one ItemVariationData.
    w.u16(1)
      .u32(12)
      .u16(1)
      .u32(12 + 16);
    writeRegionList(w);
    // ItemVariationData: 2 items, 1 word delta, 2 regions.
    w.u16(2).u16(1).u16(2).u16(0).u16(1);
    w.i16(-300).u8(-5);
    w.u16(1000).u8(127);
    const store = parseItemVariationStore(w.view(), 0);

    expect(store.regions).toHaveLength(2);
    expect(store.itemVariationData[0]?.deltaSets).toEqual([
      [-300, -5],
      [1000, 127],
    ]);
    expect(getDelta(store, { outer: 0, inner: 0 }, [1])).toEqual(-300);
    expect(getDelta(store, { outer: 0, inner: 0 }, [-0.5])).toEqual(-2.5);
    expect(getDelta(store, { outer: 0, inner: 1 }, [0.5])).toEqual(500);
  });

  test('reads 32- and 16-bit deltas when LONG_WORDS is set', () => {
    const w = new Writer();
    w.u16(1)
      .u32(12)
      .u16(1)
      .u32(12 + 16);
    writeRegionList(w);
    w.u16(1)
      .u16(0x8000 | 1)
      .u16(2)
      .u16(0)
      .u16(1);
    w.u32(-100000 >>> 0).i16(-2000);
    const store = parseItemVariationStore(w.view(), 0);

    expect(store.itemVariationData[0]?.deltaSets).toEqual([[-100000, -2000]]);
    expect(getDelta(store, { outer: 0, inner: 0 }, [1])).toEqual(-100000);
    expect(getDelta(store, { outer: 0, inner: 0 }, [-1])).toEqual(-2000);
  });

  test("sums each region's delta times its scalar", () => {
    // Two axes, wght and opsz, and two regions:
    //   A: wght 0…0.5…1 (intermediate), opsz -1…-1…0
    //   B: wght 0…1…1
    // One delta set: A +100, B -40.
    const w = new Writer();
    w.u16(1)
      .u32(12)
      .u16(1)
      .u32(12 + 28);
    w.u16(2).u16(2);
    w.f2dot14(0).f2dot14(0.5).f2dot14(1);
    w.f2dot14(-1).f2dot14(-1).f2dot14(0);
    w.f2dot14(0).f2dot14(1).f2dot14(1);
    w.f2dot14(0).f2dot14(0).f2dot14(0);
    w.u16(1).u16(0).u16(2).u16(0).u16(1).u8(100).u8(-40);
    const store = parseItemVariationStore(w.view(), 0);
    const index = { outer: 0, inner: 0 };

    // At (0.25, -0.5): A = (0.25 / 0.5) × (0.5 / 1) = 0.25 and B = 0.25, so
    // 100 × 0.25 - 40 × 0.25 = 15.
    expect(getDelta(store, index, [0.25, -0.5])).toEqual(15);
    // At (0.75, -1): A = (0.25 / 0.5) × 1 = 0.5 and B = 0.75, so
    // 100 × 0.5 - 40 × 0.75 = 20.
    expect(getDelta(store, index, [0.75, -1])).toEqual(20);
    // At (1, 0): A = 0 (wght is at its end) and B = 1, so -40.
    expect(getDelta(store, index, [1, 0])).toEqual(-40);
    // At (0.5, 0): A = 1 × 0 (opsz is at its end) and B = 0.5, so -20.
    expect(getDelta(store, index, [0.5, 0])).toEqual(-20);
  });

  test('allows a null ItemVariationData offset', () => {
    const w = new Writer();
    w.u16(1).u32(12).u16(1).u32(0);
    writeRegionList(w);
    const store = parseItemVariationStore(w.view(), 0);
    expect(store.itemVariationData).toEqual([null]);
    expect(getDelta(store, { outer: 0, inner: 0 }, [1])).toEqual(0);
  });

  test('returns 0 for NO_VARIATION_INDEX and indexes out of range', () => {
    const w = new Writer();
    w.u16(1)
      .u32(12)
      .u16(1)
      .u32(12 + 16);
    writeRegionList(w);
    w.u16(1).u16(1).u16(1).u16(0).u16(50);
    const store = parseItemVariationStore(w.view(), 0);

    expect(getDelta(store, { outer: 0, inner: 0 }, [1])).toEqual(50);
    expect(getDelta(store, NO_VARIATION_INDEX, [1])).toEqual(0);
    expect(getDelta(store, { outer: 0, inner: 1 }, [1])).toEqual(0);
    expect(getDelta(store, { outer: 1, inner: 0 }, [1])).toEqual(0);
  });

  test('applies no deltas when every coordinate is 0, unless asked to', () => {
    // One region with no active axes (peak 0), so its scalar is always 1.
    const w = new Writer();
    w.u16(1)
      .u32(12)
      .u16(1)
      .u32(12 + 10);
    w.u16(1).u16(1).f2dot14(-1).f2dot14(0).f2dot14(1);
    w.u16(1).u16(1).u16(1).u16(0).u16(50);
    const store = parseItemVariationStore(w.view(), 0);
    const index = { outer: 0, inner: 0 };

    // The draft ISO corrections' zero-coordinate rule.
    expect(getDelta(store, index, [0])).toEqual(0);
    expect(getDelta(store, index, [])).toEqual(0);
    expect(getDelta(store, index, [0], { atDefault: true })).toEqual(50);
    expect(getDelta(store, index, [0.5])).toEqual(50);
  });

  test('rejects an unknown format', () => {
    const w = new Writer().u16(2).u32(0).u16(0);
    expect(() => parseItemVariationStore(w.view(), 0)).toThrow(
      'Invalid ItemVariationStore format = 2',
    );
  });

  test('rejects more word deltas than regions', () => {
    const w = new Writer();
    w.u16(1)
      .u32(12)
      .u16(1)
      .u32(12 + 16);
    writeRegionList(w);
    w.u16(0).u16(3).u16(1).u16(0);
    expect(() => parseItemVariationStore(w.view(), 0)).toThrow(
      'ItemVariationData has 3 word deltas but only 1 regions',
    );
  });
});

describe('parseDeltaSetIndexMap', () => {
  test('reads format 0 with 1-byte entries', () => {
    // entryFormat 0x03: 1-byte entries, 4 inner bits.
    const w = new Writer().u8(0).u8(0x03).u16(3).u8(0x12).u8(0x05).u8(0xff);
    const map = parseDeltaSetIndexMap(w.view(), 0);
    expect(map.entries).toEqual([
      { outer: 1, inner: 2 },
      { outer: 0, inner: 5 },
      { outer: 15, inner: 15 },
    ]);
  });

  test('reads format 1 with 4-byte entries', () => {
    // entryFormat 0x3f: 4-byte entries, 16 inner bits.
    const w = new Writer().u8(1).u8(0x3f).u32(2);
    w.u16(0x0002).u16(0x0007);
    w.u16(0xffff).u16(0xffff);
    const map = parseDeltaSetIndexMap(w.view(), 0);
    expect(map.entries).toEqual([{ outer: 2, inner: 7 }, NO_VARIATION_INDEX]);
  });

  test('reads 2- and 3-byte entries', () => {
    // entryFormat 0x17: 2-byte entries, 8 inner bits.
    const two = new Writer().u8(0).u8(0x17).u16(1).u16(0x0304);
    expect(parseDeltaSetIndexMap(two.view(), 0).entries).toEqual([
      { outer: 3, inner: 4 },
    ]);
    // entryFormat 0x2b: 3-byte entries, 12 inner bits.
    const three = new Writer().u8(0).u8(0x2b).u16(1).u8(0x12).u8(0x34).u8(0x56);
    expect(parseDeltaSetIndexMap(three.view(), 0).entries).toEqual([
      { outer: 0x123, inner: 0x456 },
    ]);
  });

  test('uses the last entry for an index past the end', () => {
    const w = new Writer().u8(0).u8(0x03).u16(2).u8(0x10).u8(0x20);
    const map = parseDeltaSetIndexMap(w.view(), 0);
    expect(lookupDeltaSetIndex(map, 1)).toEqual({ outer: 2, inner: 0 });
    expect(lookupDeltaSetIndex(map, 10)).toEqual({ outer: 2, inner: 0 });
    expect(lookupDeltaSetIndex({ entries: [] }, 0)).toEqual(NO_VARIATION_INDEX);
  });

  test('rejects an unknown format', () => {
    const w = new Writer().u8(2).u8(0).u16(0);
    expect(() => parseDeltaSetIndexMap(w.view(), 0)).toThrow(
      'Invalid DeltaSetIndexMap format = 2',
    );
  });
});

describe('normalizeCoordinates', () => {
  const fvar: FvarTable = {
    majorVersion: 1,
    minorVersion: 0,
    axes: [
      {
        tag: 'wght',
        minValue: 100,
        defaultValue: 400,
        maxValue: 900,
        flags: 0,
        axisNameID: 256,
        hidden: false,
      },
    ],
    instances: [],
  };

  // An avar 2 table with one region and one delta set for wght.
  const avar2 = (
    [start, peak, end]: readonly [number, number, number],
    delta: number,
  ): AvarTable => {
    const w = new Writer();
    w.u16(1)
      .u32(12)
      .u16(1)
      .u32(12 + 10);
    w.u16(1).u16(1).f2dot14(start).f2dot14(peak).f2dot14(end);
    w.u16(1).u16(1).u16(1).u16(0).i16(delta);
    return {
      majorVersion: 2,
      minorVersion: 0,
      segmentMaps: [[]],
      axisIndexMap: null,
      varStore: parseItemVariationStore(w.view(), 0),
    };
  };

  test('works without avar', () => {
    expect(normalizeCoordinates(fvar, null, { wght: 650 })).toEqual([0.5]);
    expect(normalizeCoordinates(fvar, null, {})).toEqual([0]);
  });

  test('rounds to F2DOT14', () => {
    const [value] = normalizeCoordinates(fvar, null, { wght: 401 });
    expect(value).toEqual(toF2Dot14(1 / 500));
    expect(value * 16384).toEqual(Math.round(value * 16384));
  });

  test('applies avar 1 segment maps', () => {
    const avar = {
      majorVersion: 1,
      minorVersion: 0,
      segmentMaps: [
        [
          { fromCoordinate: -1, toCoordinate: -1 },
          { fromCoordinate: 0, toCoordinate: 0 },
          { fromCoordinate: 0.5, toCoordinate: 0.8 },
          { fromCoordinate: 1, toCoordinate: 1 },
        ],
      ],
      axisIndexMap: null,
      varStore: null,
    };
    // 650 is 0.5 before the map, so 0.8 after it.
    expect(normalizeCoordinates(fvar, avar, { wght: 650 })).toEqual([
      toF2Dot14(0.8),
    ]);
    // 525 is 0.25, halfway along the 0→0 to 0.5→0.8 segment, so 0.4.
    expect(normalizeCoordinates(fvar, avar, { wght: 525 })).toEqual([
      toF2Dot14(0.4),
    ]);
  });

  test('applies avar 2 adjustments and clamps them to -1…1', () => {
    // 64 units, scaled by a region that peaks at wght's max.
    const avar = avar2([0, 1, 1], 64);
    // At 0.5 the region gives half the delta: 32 units.
    expect(normalizeCoordinates(fvar, avar, { wght: 650 })).toEqual([
      0.5 + 32 * UNIT,
    ]);
    expect(normalizeCoordinates(fvar, avar, { wght: 900 })).toEqual([1]);
    expect(normalizeCoordinates(fvar, avar, { wght: 100 })).toEqual([-1]);
  });

  test('applies avar 2 adjustments at the default location', () => {
    // A region with no active axes applies everywhere, so even the default
    // weight maps to a non-zero coordinate, as the draft ISO corrections
    // allow.
    const avar = avar2([0, 0, 0], 1638);
    expect(normalizeCoordinates(fvar, avar, {})).toEqual([1638 * UNIT]);
  });

  test("uses the avar 2 axis index map to pick each axis's delta set", () => {
    const twoAxes: FvarTable = {
      ...fvar,
      axes: [
        ...fvar.axes,
        {
          ...fvar.axes[0],
          tag: 'wdth',
          minValue: 50,
          defaultValue: 100,
          maxValue: 200,
        },
      ],
    };
    // Two delta sets for a region with no active axes: 0 and 1638 units.
    // The region list is 4 bytes plus 6 per axis.
    const w = new Writer();
    w.u16(1)
      .u32(12)
      .u16(1)
      .u32(12 + 4 + 2 * 6);
    w.u16(2).u16(1).f2dot14(0).f2dot14(0).f2dot14(0);
    w.f2dot14(0).f2dot14(0).f2dot14(0);
    w.u16(2).u16(1).u16(1).u16(0).i16(0).i16(1638);
    // The map swaps them: wght uses delta set 1 and wdth delta set 0.
    const map = new Writer().u8(0).u8(0x03).u16(2).u8(0x01).u8(0x00);
    const avar = {
      majorVersion: 2,
      minorVersion: 0,
      segmentMaps: [[], []],
      axisIndexMap: parseDeltaSetIndexMap(map.view(), 0),
      varStore: parseItemVariationStore(w.view(), 0),
    };
    expect(normalizeCoordinates(twoAxes, avar, {})).toEqual([1638 * UNIT, 0]);
  });
});

// Pennstander Math's fvar and avar tables, from PennstanderMathVF.ttf in
// https://github.com/juliusross1/Pennstander at 994a1cd: 3 axes and avar
// version 2. Copyright 2020 The Grandstander Project Authors and 2024 Julius
// Ross, under the SIL Open Font License 1.1, like the static Pennstander Math
// in @math-blocks/fonts (see packages/fonts/LICENSE.md).
const PENNSTANDER_FVAR =
  '0001000000100002000300140009001277676874006400000064000003840000' +
  '000001004d574754000000000000000000640000000001014d4c4e54fff10000' +
  '000000000000000000000102010300000064000000000000fff8800001040105' +
  '000000c8000000000000fff88000010601070000012c000000000000fff88000' +
  '0108000200000190000000000000fff880000109010a000001f4000000000000' +
  'fff88000010b010c00000258000000000000fff88000010d010e000002bc0000' +
  '00000000fff88000010f011000000320000000000000fff88000011101120000' +
  '0384000000000000fff880000113';
const PENNSTANDER_AVAR =
  '00020000000000030003c000c00000000000400040000003c000c00000000000' +
  '400040000003c000c00000000000400040000000003a00000041000100030001' +
  '0200010000000c00010000007c00030006000000004000000000004000000000' +
  '0000000000300040000000000040000000000000000000400040000000000040' +
  '0000000000000000000000400000004000400000000000000000004000400000' +
  '0040004000000000000000000030004000000040004000000000000000000300' +
  '06000600000001000200030004000500000000000000000000000010000c0030' +
  '00f000d000f400000000000000000000000000';

describe('Pennstander Math', () => {
  test('parses its axes and named instances', async () => {
    const fvar = await parseFvar(fromArrayBuffer(fromHex(PENNSTANDER_FVAR)));
    expect(
      fvar.axes.map(({ tag, minValue, defaultValue, maxValue }) => [
        tag,
        minValue,
        defaultValue,
        maxValue,
      ]),
    ).toEqual([
      ['wght', 100, 100, 900],
      ['MWGT', 0, 0, 100],
      ['MLNT', -15, 0, 0],
    ]);
    expect(fvar.axes.map((axis) => axis.axisNameID)).toEqual([256, 257, 258]);
    // Nine weights, Thin to Black, all at half slant.
    expect(fvar.instances.map((instance) => instance.coordinates)).toEqual(
      [100, 200, 300, 400, 500, 600, 700, 800, 900].map((wght) => [
        wght,
        0,
        -7.5,
      ]),
    );
    expect(fvar.instances[3]).toEqual({
      subfamilyNameID: 2,
      flags: 0,
      coordinates: [400, 0, -7.5],
      postScriptNameID: 265,
    });
  });

  test('parses its avar 2 table', async () => {
    const avar = await parseAvar(fromArrayBuffer(fromHex(PENNSTANDER_AVAR)));
    expect(avar.majorVersion).toEqual(2);
    // Each axis maps -1, 0 and 1 to themselves.
    for (const map of avar.segmentMaps) {
      expect(map).toEqual([
        { fromCoordinate: -1, toCoordinate: -1 },
        { fromCoordinate: 0, toCoordinate: 0 },
        { fromCoordinate: 1, toCoordinate: 1 },
      ]);
    }
    expect(avar.axisIndexMap?.entries).toEqual([
      { outer: 0, inner: 0 },
      { outer: 0, inner: 1 },
      { outer: 0, inner: 2 },
    ]);
    expect(avar.varStore?.regions).toHaveLength(6);
    // Only MWGT is adjusted.
    expect(avar.varStore?.itemVariationData[0]?.deltaSets).toEqual([
      [0, 0, 0, 0, 0, 0],
      [4096, 3072, 12288, -4096, -12288, -3072],
      [0, 0, 0, 0, 0, 0],
    ]);
  });

  // The expected values come from fontTools 4.68.0, as an independent
  // implementation, run on PennstanderMathVF.ttf:
  //
  //   from fontTools.ttLib import TTFont
  //   from fontTools.varLib.models import normalizeLocation
  //   font = TTFont('PennstanderMathVF.ttf')
  //   axes = {a.axisTag: (a.minValue, a.defaultValue, a.maxValue)
  //           for a in font['fvar'].axes}
  //   font['avar'].renormalizeLocation(
  //       normalizeLocation(location, axes), font, dropZeroes=False)
  //
  // fontTools doesn't round between the steps, so allow one F2DOT14 unit.
  // Without avar 2, MWGT would be 0, 0, 0, 0.5, 0, 0.3 and 0.8.
  test.each([
    [{}, [0, 0.25, 0]],
    [{ wght: 400 }, [0.375, 0.625, 0]],
    [{ wght: 900 }, [1, 1, 0]],
    [{ MWGT: 50 }, [0, 0.625, 0]],
    [{ MLNT: -15 }, [0, 0.25, -1]],
    [{ wght: 700, MWGT: 30, MLNT: -7.5 }, [0.75, 1, -0.5]],
    [{ wght: 250, MWGT: 80 }, [0.1875, 0.887512, 0]],
  ])('normalizes %o as fontTools does', async (location, expected) => {
    const fvar = await parseFvar(fromArrayBuffer(fromHex(PENNSTANDER_FVAR)));
    const avar = await parseAvar(fromArrayBuffer(fromHex(PENNSTANDER_AVAR)));
    const actual = normalizeCoordinates(fvar, avar, location);
    actual.forEach((value, i) => {
      expect(Math.abs(value - expected[i])).toBeLessThanOrEqual(UNIT);
    });
  });
});
