import fs from 'fs';
import path from 'path';

import { fromArrayBuffer } from '../byte-source';
import { parseAvar } from '../tables/avar';
import { parseFvar } from '../tables/fvar';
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

// Tables copied from two variable math fonts, with the values fontTools
// computes from them. scripts/variation-fixtures.py builds them.
const FIXTURES = path.join(__dirname, 'fixtures/variations');

type Expected = {
  readonly axes: readonly {
    readonly tag: string;
    readonly minValue: number;
    readonly defaultValue: number;
    readonly maxValue: number;
    readonly flags: number;
    readonly axisNameID: number;
  }[];
  readonly instances: readonly {
    readonly subfamilyNameID: number;
    readonly flags: number;
    readonly coordinates: readonly number[];
    readonly postScriptNameID: number | null;
  }[];
  readonly avarVersion: number | null;
  readonly normalized: readonly {
    readonly label: string;
    readonly location: Record<string, number>;
    readonly coords: readonly number[];
  }[];
  readonly gdefDeltas: readonly {
    readonly label: string;
    readonly coords: readonly number[];
    readonly deltas: readonly (readonly [number, number, number])[];
  }[];
};

const readTable = (font: string, tag: string): ArrayBuffer => {
  const buffer = fs.readFileSync(path.join(FIXTURES, font, `${tag}.bin`));
  return buffer.buffer.slice(
    buffer.byteOffset,
    buffer.byteOffset + buffer.byteLength,
  );
};

const readExpected = (font: string): Expected =>
  JSON.parse(
    fs.readFileSync(path.join(FIXTURES, font, 'expected.json'), 'utf8'),
  ) as Expected;

// fontTools keeps full precision between the normalization steps, while the
// spec, and this parser, round each step to F2DOT14. That can move a result
// by up to one unit.
const F2DOT14_UNIT = 1 / 16384;

describe.each([
  ['pennstander-math-vf', 3, 2],
  ['somerville-math-vf', 9, 1],
])('%s', (font, axisCount, avarVersion) => {
  const expected = readExpected(font);

  test('parses the axes and named instances in fvar', async () => {
    const fvar = await parseFvar(fromArrayBuffer(readTable(font, 'fvar')));
    expect(fvar.axes).toHaveLength(axisCount);
    expect(fvar.axes.map(({ hidden: _hidden, ...axis }) => axis)).toEqual(
      expected.axes,
    );
    expect(fvar.instances).toEqual(expected.instances);
  });

  test('parses avar', async () => {
    const avar = await parseAvar(fromArrayBuffer(readTable(font, 'avar')));
    expect(avar.majorVersion).toEqual(avarVersion);
    expect(avar.majorVersion).toEqual(expected.avarVersion);
    expect(avar.segmentMaps).toHaveLength(axisCount);
    if (avarVersion === 2) {
      expect(avar.varStore).not.toBeNull();
    } else {
      expect(avar.varStore).toBeNull();
      expect(avar.axisIndexMap).toBeNull();
    }
  });

  test('normalizes coordinates as fontTools does', async () => {
    const fvar = await parseFvar(fromArrayBuffer(readTable(font, 'fvar')));
    const avar = await parseAvar(fromArrayBuffer(readTable(font, 'avar')));
    for (const { label, location, coords } of expected.normalized) {
      const actual = normalizeCoordinates(fvar, avar, location);
      actual.forEach((value, i) => {
        const difference = Math.abs(value - coords[i]);
        if (difference > F2DOT14_UNIT + 1e-9) {
          throw new Error(
            `${label}, axis ${fvar.axes[i].tag}: ${value} != ${coords[i]}`,
          );
        }
      });
    }
  });

  test("evaluates deltas in GDEF's ItemVariationStore as fontTools does", () => {
    const gdef = new DataView(readTable(font, 'GDEF'));
    // GDEF 1.3's header ends with the store's offset.
    expect(gdef.getUint16(0)).toEqual(1);
    expect(gdef.getUint16(2)).toEqual(3);
    const store = parseItemVariationStore(gdef, gdef.getUint32(14));
    for (const { label, coords, deltas } of expected.gdefDeltas) {
      for (const [outer, inner, delta] of deltas) {
        const actual = getDelta(store, { outer, inner }, coords);
        if (Math.abs(actual - delta) > 1e-4) {
          throw new Error(
            `${label}, (${outer}, ${inner}): ${actual} != ${delta}`,
          );
        }
      }
    }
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
    expect(applySegmentMap(map, 0.25)).toBeCloseTo(0.4);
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

/** Builds big-endian binary data for the tests below. */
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
  u32(value: number): this {
    return this.u16(Math.floor(value / 0x10000)).u16(value & 0xffff);
  }
  f2dot14(value: number): this {
    return this.u16(Math.round(value * 16384) & 0xffff);
  }
  view(): DataView {
    return new DataView(new Uint8Array(this.bytes).buffer);
  }
}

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
    w.u16(-300 & 0xffff).u8(-5 & 0xff);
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
    expect(getDelta(store, { outer: 0, inner: 1 }, [0])).toEqual(0);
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
    w.u32(-100000 >>> 0).u16(-2000 & 0xffff);
    const store = parseItemVariationStore(w.view(), 0);

    expect(store.itemVariationData[0]?.deltaSets).toEqual([[-100000, -2000]]);
    expect(getDelta(store, { outer: 0, inner: 0 }, [1])).toEqual(-100000);
    expect(getDelta(store, { outer: 0, inner: 0 }, [-1])).toEqual(-2000);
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
  const fvar = {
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

  test('works without avar', () => {
    expect(normalizeCoordinates(fvar, null, { wght: 650 })).toEqual([0.5]);
    expect(normalizeCoordinates(fvar, null, {})).toEqual([0]);
  });

  test('rounds to F2DOT14', () => {
    const [value] = normalizeCoordinates(fvar, null, { wght: 401 });
    expect(value).toEqual(toF2Dot14(1 / 500));
    expect(value * 16384).toEqual(Math.round(value * 16384));
  });

  test('applies avar 2 adjustments and clamps them to -1…1', () => {
    // A store with one region (wght 0…1, peak 1) and one delta set of +16384,
    // a whole unit, which pushes any positive weight past 1.
    const w = new Writer();
    w.u16(1)
      .u32(12)
      .u16(1)
      .u32(12 + 10);
    w.u16(1).u16(1).f2dot14(0).f2dot14(1).f2dot14(1);
    w.u16(1).u16(0).u16(1).u16(0).u8(64); // 64 units, at the peak
    const store = parseItemVariationStore(w.view(), 0);
    const avar = {
      majorVersion: 2,
      minorVersion: 0,
      segmentMaps: [[]],
      axisIndexMap: null,
      varStore: store,
    };
    expect(normalizeCoordinates(fvar, avar, { wght: 650 })).toEqual([
      0.5 + 32 / 16384,
    ]);
    expect(normalizeCoordinates(fvar, avar, { wght: 900 })).toEqual([1]);
    expect(normalizeCoordinates(fvar, avar, { wght: 100 })).toEqual([-1]);
  });

  test('applies avar 2 adjustments at the default location', () => {
    // A region with no active axes and a delta of +1638 units (about 0.1),
    // so even the default weight maps to a non-zero coordinate, as the draft
    // ISO corrections allow.
    const w = new Writer();
    w.u16(1)
      .u32(12)
      .u16(1)
      .u32(12 + 10);
    w.u16(1).u16(1).f2dot14(0).f2dot14(0).f2dot14(0);
    w.u16(1).u16(1).u16(1).u16(0).u16(1638);
    const avar = {
      majorVersion: 2,
      minorVersion: 0,
      segmentMaps: [[]],
      axisIndexMap: null,
      varStore: parseItemVariationStore(w.view(), 0),
    };
    expect(normalizeCoordinates(fvar, avar, {})).toEqual([1638 / 16384]);
  });
});
