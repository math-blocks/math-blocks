import fs from 'fs';
import path from 'path';

import { fromArrayBuffer } from '../byte-source';
import type { ByteSource } from '../byte-source';
import { parseDirectory } from '../parser';
import {
  parseGsub,
  readCoverage,
  readSingleSubstitution,
} from '../tables/gsub';
import type { GsubTable } from '../tables/gsub';
import { ASSETS, loadVariableGlyphs } from '../test-util';
import { glyphRowsToSvg } from './glyph-svg';
import { Writer } from './binary-writer';

const readGsub = async (file: string): Promise<GsubTable> => {
  const buffer = fs.readFileSync(path.join(ASSETS, file));
  const blob: ByteSource = fromArrayBuffer(
    buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.length),
  );
  const record = (await parseDirectory(blob)).tableRecords.GSUB;
  return parseGsub(blob.slice(record.offset, record.offset + record.length));
};

const entries = (map: ReadonlyMap<number, number>): [number, number][] =>
  [...map].sort(([a], [b]) => a - b);

// The sum of each substitution's `7 * from + to`, so a long list can be
// pinned without writing it all out.
const checksum = (map: ReadonlyMap<number, number>): number =>
  [...map].reduce((sum, [from, to]) => sum + from * 7 + to, 0);

// --- Hand-built tables ----------------------------------------------------

const coverage = (glyphs: readonly number[]): Writer => {
  const w = new Writer().u16(1).u16(glyphs.length);
  glyphs.forEach((glyph) => w.u16(glyph));
  return w;
};

const singleFormat1 = (glyphs: readonly number[], delta: number): Writer =>
  new Writer().u16(1).u16(6).i16(delta).bytesFrom(coverage(glyphs));

const singleFormat2 = (pairs: readonly [number, number][]): Writer => {
  const w = new Writer()
    .u16(2)
    .u16(6 + pairs.length * 2)
    .u16(pairs.length);
  pairs.forEach(([, to]) => w.u16(to));
  return w.bytesFrom(coverage(pairs.map(([from]) => from)));
};

const extension = (type: number, subTable: Writer): Writer =>
  new Writer().u16(1).u16(type).u32(8).bytesFrom(subTable);

type LookupSpec = { type: number; subTables: Writer[] };

type FeatureVariationSpec = {
  // [axisIndex, min, max], or 'other' for a condition of format 2. Null
  // writes a condition set offset of 0.
  conditions: ([number, number, number] | 'other')[] | null;
  // Null writes a feature table substitution offset of 0.
  substitutions: [number, number[]][] | null;
};

type GsubSpec = {
  script?: string | null;
  // False for a script with no default language system.
  defaultLangSys?: boolean;
  required?: number;
  languageSystem?: number[];
  features: [string, number[]][];
  lookups: LookupSpec[];
  featureVariations?: FeatureVariationSpec[];
  minorVersion?: number;
};

const featureTable = (lookups: readonly number[]): Writer => {
  const w = new Writer().u16(0).u16(lookups.length);
  lookups.forEach((index) => w.u16(index));
  return w;
};

// Lays out a list of tables after a header of `headerSize` bytes, returning
// each table's offset from the start of the header and the joined bytes.
const layout = (
  headerSize: number,
  tables: readonly Writer[],
): { offsets: number[]; body: Writer } => {
  const offsets: number[] = [];
  const body = new Writer();
  let at = headerSize;
  for (const table of tables) {
    offsets.push(at);
    body.bytesFrom(table);
    at += table.length;
  }
  return { offsets, body };
};

const buildScriptList = (spec: GsubSpec): Writer => {
  if (spec.script === null) {
    return new Writer().u16(0);
  }
  if (spec.defaultLangSys === false) {
    return new Writer()
      .u16(1)
      .tag(spec.script ?? 'math')
      .u16(8)
      .u16(0)
      .u16(0);
  }
  const indices = spec.languageSystem ?? spec.features.map((_, i) => i);
  const langSys = new Writer()
    .u16(0)
    .u16(spec.required ?? 0xffff)
    .u16(indices.length);
  indices.forEach((index) => langSys.u16(index));
  // ScriptList (2 + 6 bytes), then the Script (4 bytes), then its LangSys.
  return new Writer()
    .u16(1)
    .tag(spec.script ?? 'math')
    .u16(8)
    .u16(4)
    .u16(0)
    .bytesFrom(langSys);
};

const buildFeatureList = (spec: GsubSpec): Writer => {
  const headerSize = 2 + spec.features.length * 6;
  const { offsets, body } = layout(
    headerSize,
    spec.features.map(([, lookups]) => featureTable(lookups)),
  );
  const w = new Writer().u16(spec.features.length);
  spec.features.forEach(([tag], i) => w.tag(tag).u16(offsets[i]));
  return w.bytesFrom(body);
};

const buildLookup = ({ type, subTables }: LookupSpec): Writer => {
  const { offsets, body } = layout(6 + subTables.length * 2, subTables);
  const w = new Writer().u16(type).u16(0).u16(subTables.length);
  offsets.forEach((offset) => w.u16(offset));
  return w.bytesFrom(body);
};

const buildLookupList = (spec: GsubSpec): Writer => {
  const { offsets, body } = layout(
    2 + spec.lookups.length * 2,
    spec.lookups.map(buildLookup),
  );
  const w = new Writer().u16(spec.lookups.length);
  offsets.forEach((offset) => w.u16(offset));
  return w.bytesFrom(body);
};

const buildConditionSet = (
  conditions: NonNullable<FeatureVariationSpec['conditions']>,
): Writer => {
  const tables = conditions.map((condition) =>
    condition === 'other'
      ? new Writer().u16(2).u16(0).u16(0)
      : new Writer()
          .u16(1)
          .u16(condition[0])
          .f2dot14(condition[1])
          .f2dot14(condition[2]),
  );
  const { offsets, body } = layout(2 + tables.length * 4, tables);
  const w = new Writer().u16(tables.length);
  offsets.forEach((offset) => w.u32(offset));
  return w.bytesFrom(body);
};

const buildSubstitutions = (
  substitutions: NonNullable<FeatureVariationSpec['substitutions']>,
): Writer => {
  const { offsets, body } = layout(
    6 + substitutions.length * 6,
    substitutions.map(([, lookups]) => featureTable(lookups)),
  );
  const w = new Writer().u16(1).u16(0).u16(substitutions.length);
  substitutions.forEach(([featureIndex], i) =>
    w.u16(featureIndex).u32(offsets[i]),
  );
  return w.bytesFrom(body);
};

const buildFeatureVariations = (
  records: readonly FeatureVariationSpec[],
): Writer => {
  // Each record's two tables, as indices into `tables`, or null for none.
  const tables: Writer[] = [];
  const add = (table: Writer | null): number | null =>
    table ? tables.push(table) - 1 : null;
  const indices = records.map((record) => [
    add(record.conditions && buildConditionSet(record.conditions)),
    add(record.substitutions && buildSubstitutions(record.substitutions)),
  ]);
  const { offsets, body } = layout(8 + records.length * 8, tables);
  const w = new Writer().u16(1).u16(0).u32(records.length);
  for (const pair of indices) {
    for (const index of pair) {
      w.u32(index === null ? 0 : offsets[index]);
    }
  }
  return w.bytesFrom(body);
};

const buildGsub = (spec: GsubSpec): ByteSource => {
  const minorVersion = spec.minorVersion ?? (spec.featureVariations ? 1 : 0);
  const tables = [
    buildScriptList(spec),
    buildFeatureList(spec),
    buildLookupList(spec),
  ];
  if (spec.featureVariations) {
    tables.push(buildFeatureVariations(spec.featureVariations));
  }
  const { offsets, body } = layout(minorVersion === 1 ? 14 : 10, tables);
  const w = new Writer().u16(1).u16(minorVersion);
  w.u16(offsets[0]).u16(offsets[1]).u16(offsets[2]);
  if (minorVersion === 1) {
    w.u32(spec.featureVariations ? offsets[3] : 0);
  }
  return fromArrayBuffer(w.bytesFrom(body).buffer());
};

describe('readCoverage', () => {
  test('reads both formats', () => {
    expect(readCoverage(coverage([3, 9, 12]).view(), 0)).toEqual([3, 9, 12]);
    // Format 2: ranges 5–7 and 20–21.
    const w = new Writer().u16(2).u16(2);
    w.u16(5).u16(7).u16(0).u16(20).u16(21).u16(3);
    expect(readCoverage(w.view(), 0)).toEqual([5, 6, 7, 20, 21]);
  });

  test('rejects an unknown format', () => {
    expect(() => readCoverage(new Writer().u16(3).view(), 0)).toThrow(
      'Unsupported Coverage format 3',
    );
  });
});

describe('readSingleSubstitution', () => {
  test('adds format 1’s delta, wrapping round at 65536', () => {
    const into = new Map<number, number>();
    readSingleSubstitution(singleFormat1([10, 65530], 10).view(), 0, into);
    expect(entries(into)).toEqual([
      [10, 20],
      [65530, 4],
    ]);
    readSingleSubstitution(singleFormat1([10], -3).view(), 0, into);
    expect(into.get(10)).toEqual(7);
  });

  test('reads format 2’s substitutes', () => {
    const into = new Map<number, number>();
    readSingleSubstitution(
      singleFormat2([
        [4, 40],
        [5, 50],
      ]).view(),
      0,
      into,
    );
    expect(entries(into)).toEqual([
      [4, 40],
      [5, 50],
    ]);
  });

  test('rejects an unknown format', () => {
    const w = new Writer()
      .u16(3)
      .u16(4)
      .bytesFrom(coverage([1]));
    expect(() => readSingleSubstitution(w.view(), 0, new Map())).toThrow(
      'Unsupported single substitution format 3',
    );
  });
});

describe('parseGsub', () => {
  test('composes a feature’s lookups in lookup-list order', async () => {
    // Lookup 0: 1 → 2. Lookup 1: 2 → 3 and 7 → 8. The feature lists them
    // in reverse, which doesn't change the order they apply in.
    const gsub = await parseGsub(
      buildGsub({
        features: [['test', [1, 0]]],
        lookups: [
          { type: 1, subTables: [singleFormat1([1], 1)] },
          {
            type: 1,
            subTables: [
              singleFormat2([
                [2, 3],
                [7, 8],
              ]),
            ],
          },
        ],
      }),
    );
    expect(entries(gsub.getSingleSubstitutions('test'))).toEqual([
      [1, 3],
      [2, 3],
      [7, 8],
    ]);
    expect(gsub.getSingleSubstitutions('none').size).toEqual(0);
    expect(gsub.featureVariations).toEqual([]);
  });

  test('reads extension lookups, skips other types, and lets the first subtable win', async () => {
    const gsub = await parseGsub(
      buildGsub({
        features: [['test', [0, 1, 2]]],
        lookups: [
          { type: 7, subTables: [extension(1, singleFormat1([5], 1))] },
          // An alternate substitution, which isn't read.
          { type: 3, subTables: [new Writer().u16(1)] },
          {
            type: 1,
            subTables: [singleFormat1([9], 1), singleFormat1([9, 10], 2)],
          },
        ],
      }),
    );
    expect(entries(gsub.getSingleSubstitutions('test'))).toEqual([
      [5, 6],
      [9, 10],
      [10, 12],
    ]);
  });

  test('skips extension lookups of other types', async () => {
    const gsub = await parseGsub(
      buildGsub({
        features: [['test', [0]]],
        lookups: [{ type: 7, subTables: [extension(3, new Writer().u16(1))] }],
      }),
    );
    expect(gsub.getSingleSubstitutions('test').size).toEqual(0);
  });

  test('uses the math script’s language system, with its required feature', async () => {
    const lookups = [
      { type: 1, subTables: [singleFormat1([1], 1)] },
      { type: 1, subTables: [singleFormat1([3], 1)] },
    ];
    // Features 0 and 1 are both 'test'; the language system only lists 1,
    // as its required feature.
    const gsub = await parseGsub(
      buildGsub({
        required: 1,
        languageSystem: [],
        features: [
          ['test', [0]],
          ['test', [1]],
        ],
        lookups,
      }),
    );
    expect(entries(gsub.getSingleSubstitutions('test'))).toEqual([[3, 4]]);
  });

  test('falls back to the default script, and to every feature', async () => {
    const lookups = [
      { type: 1, subTables: [singleFormat1([1], 1)] },
      { type: 1, subTables: [singleFormat1([3], 1)] },
    ];
    const features: [string, number[]][] = [
      ['test', [0]],
      ['test', [1]],
    ];
    const dflt = await parseGsub(
      buildGsub({ script: 'DFLT', languageSystem: [0], features, lookups }),
    );
    expect(entries(dflt.getSingleSubstitutions('test'))).toEqual([[1, 2]]);
    // With only a script the reader doesn't use, every feature counts.
    const latn = await parseGsub(
      buildGsub({ script: 'latn', languageSystem: [0], features, lookups }),
    );
    expect(entries(latn.getSingleSubstitutions('test'))).toEqual([
      [1, 2],
      [3, 4],
    ]);
    const none = await parseGsub(
      buildGsub({ script: null, features, lookups }),
    );
    expect(none.getSingleSubstitutions('test').size).toEqual(2);
    // So does a math script with no default language system.
    const noLangSys = await parseGsub(
      buildGsub({ defaultLangSys: false, features, lookups }),
    );
    expect(noLangSys.getSingleSubstitutions('test').size).toEqual(2);
  });

  test('uses the first feature variation whose conditions all hold', async () => {
    const gsub = await parseGsub(
      buildGsub({
        features: [
          ['rvrn', []],
          ['othr', [2]],
        ],
        lookups: [
          { type: 1, subTables: [singleFormat1([1], 10)] },
          { type: 1, subTables: [singleFormat1([2], 10)] },
          { type: 1, subTables: [singleFormat1([3], 10)] },
        ],
        featureVariations: [
          // Axis 0 from 0.5 to 1, and axis 1 from -1 to 0.
          {
            conditions: [
              [0, 0.5, 1],
              [1, -1, 0],
            ],
            substitutions: [[0, [0, 1]]],
          },
          // Axis 0 from 0.25 to 1.
          { conditions: [[0, 0.25, 1]], substitutions: [[0, [1]]] },
          // A condition format the reader doesn't know, so never true.
          { conditions: ['other'], substitutions: [[0, [2]]] },
          // No conditions, so always true.
          { conditions: [], substitutions: [[1, []]] },
        ],
      }),
    );
    expect(gsub.featureVariations[0]).toEqual({
      conditions: [
        { axisIndex: 0, min: 0.5, max: 1 },
        { axisIndex: 1, min: -1, max: 0 },
      ],
      substitutions: new Map([[0, [0, 1]]]),
    });
    expect(gsub.featureVariations[2].conditions).toBeNull();

    // Both of the first record's conditions hold, including at the
    // boundaries.
    expect(gsub.findFeatureVariation([0.5, 0])).toEqual(0);
    expect(entries(gsub.getSingleSubstitutions('rvrn', [0.75, -1]))).toEqual([
      [1, 11],
      [2, 12],
    ]);
    // Axis 1 is out of the first record's range.
    expect(gsub.findFeatureVariation([0.75, 0.5])).toEqual(1);
    expect(entries(gsub.getSingleSubstitutions('rvrn', [0.3, 0]))).toEqual([
      [2, 12],
    ]);
    // A missing coordinate is 0; record 2 never holds, so record 3 applies,
    // which leaves 'rvrn' alone and empties 'othr'.
    expect(gsub.findFeatureVariation([0.1])).toEqual(3);
    expect(gsub.getSingleSubstitutions('rvrn', [0.1]).size).toEqual(0);
    expect(gsub.getSingleSubstitutions('othr').size).toEqual(0);
  });

  test('reads offsets of 0 as no conditions and no substitutions', async () => {
    const gsub = await parseGsub(
      buildGsub({
        features: [['rvrn', []]],
        lookups: [{ type: 1, subTables: [singleFormat1([1], 1)] }],
        featureVariations: [
          // Substitutes nothing, from 0.5 to 1 on axis 0.
          { conditions: [[0, 0.5, 1]], substitutions: null },
          // No condition set, so it always applies.
          { conditions: null, substitutions: [[0, [0]]] },
        ],
      }),
    );
    expect(gsub.featureVariations[0].substitutions.size).toEqual(0);
    expect(gsub.featureVariations[1].conditions).toEqual([]);
    // Record 0 holds, and leaves rvrn's own empty lookup list.
    expect(gsub.findFeatureVariation([0.6])).toEqual(0);
    expect(gsub.getSingleSubstitutions('rvrn', [0.6]).size).toEqual(0);
    // Elsewhere record 1 applies.
    expect(gsub.findFeatureVariation([0])).toEqual(1);
    expect(entries(gsub.getSingleSubstitutions('rvrn', [0]))).toEqual([[1, 2]]);
  });

  test('applies no feature variation when none holds', async () => {
    const gsub = await parseGsub(
      buildGsub({
        features: [['rvrn', [0]]],
        lookups: [{ type: 1, subTables: [singleFormat1([1], 1)] }],
        featureVariations: [{ conditions: [[0, 0.5, 1]], substitutions: [] }],
      }),
    );
    expect(gsub.findFeatureVariation([0])).toEqual(-1);
    expect(entries(gsub.getSingleSubstitutions('rvrn', [0]))).toEqual([[1, 2]]);
  });

  test('keeps results per feature variation record', async () => {
    const gsub = await parseGsub(
      buildGsub({
        features: [['rvrn', []]],
        lookups: [{ type: 1, subTables: [singleFormat1([1], 1)] }],
        featureVariations: [
          { conditions: [[0, 0.5, 1]], substitutions: [[0, [0]]] },
        ],
      }),
    );
    // Within one record, the result is the same map.
    expect(gsub.getSingleSubstitutions('rvrn', [0.6])).toBe(
      gsub.getSingleSubstitutions('rvrn', [0.9]),
    );
    expect(gsub.getSingleSubstitutions('rvrn', [0.6])).not.toBe(
      gsub.getSingleSubstitutions('rvrn', [0.1]),
    );
  });

  test('reads a version 1.1 table without feature variations', async () => {
    const gsub = await parseGsub(
      buildGsub({
        minorVersion: 1,
        features: [['test', [0]]],
        lookups: [{ type: 1, subTables: [singleFormat1([1], 1)] }],
      }),
    );
    expect(gsub.featureVariations).toEqual([]);
    expect(gsub.findFeatureVariation([1])).toEqual(-1);
  });

  test('rejects unknown versions', async () => {
    await expect(
      parseGsub(fromArrayBuffer(new Writer().u16(2).u16(0).buffer())),
    ).rejects.toThrow('Unsupported GSUB version 2.0');
    await expect(
      parseGsub(fromArrayBuffer(new Writer().u16(1).u16(2).buffer())),
    ).rejects.toThrow('Unsupported GSUB version 1.2');
    // A FeatureVariations table of version 2.0.
    const table = new Uint8Array(
      await buildGsub({
        features: [['rvrn', []]],
        lookups: [],
        featureVariations: [],
      }).arrayBuffer(),
    );
    const view = new DataView(table.buffer);
    view.setUint16(view.getUint32(10), 2);
    await expect(parseGsub(fromArrayBuffer(table.buffer))).rejects.toThrow(
      'Unsupported FeatureVariations version 2',
    );
  });
});

// --- The fonts in assets/, against fontTools ---------------------------------
//
// To regenerate: for a font and normalized coordinates, take the math
// script's (else DFLT's) default LangSys, apply the first record of
// font['GSUB'].table.FeatureVariations whose ConditionTables all hold
// (FilterRangeMinValue <= coord <= FilterRangeMaxValue), then compose the
// single substitutions (lookup type 1, or type 7 wrapping type 1) of the
// feature's lookups in lookup-list order. Glyph IDs are
// font.getGlyphID(name).

describe('Pennstander Math’s rvrn', () => {
  // Axes: wght, MWGT, MLNT. Three records, all on wght alone and all for
  // rvrn (feature 10): from 0.75, 0.625 and 0.5 up to 1.
  test('reads its feature variations', async () => {
    const gsub = await readGsub('PennstanderMathVF.ttf');
    expect(gsub.featureVariations).toEqual([
      {
        conditions: [{ axisIndex: 0, min: 0.75, max: 1 }],
        substitutions: new Map([[10, [13, 14, 15]]]),
      },
      {
        conditions: [{ axisIndex: 0, min: 0.625, max: 1 }],
        substitutions: new Map([[10, [14, 15]]]),
      },
      {
        conditions: [{ axisIndex: 0, min: 0.5, max: 1 }],
        substitutions: new Map([[10, [15]]]),
      },
    ]);
  });

  const heavyDollar: [number, number] = [6274, 6273]; // dollar.ss06 → dollar.heavy
  const heavyIntegral: [number, number] = [888, 7488]; // uni2A0B → uni2A0B.heavy
  test.each<[number[], number, [number, number][]]>([
    [[0, 0, 0], -1, []],
    [[0.49, 0, 0], -1, []],
    [[0.5, 0, 0], 2, [heavyDollar]],
    [[0.6, 0, 0], 2, [heavyDollar]],
    [[0.625, 0, 0], 1, [heavyIntegral, heavyDollar]],
    [
      [0.75, 1, -1],
      0,
      [
        [603, 604], // multiset → multiset.heavy
        heavyIntegral,
        [2226, 2227], // QdoubleStruck → QdoubleStruck.heavy
        heavyDollar,
      ],
    ],
    [[1, 0, 0], 0, [[603, 604], heavyIntegral, [2226, 2227], heavyDollar]],
  ])('at %j', async (coords, record, expected) => {
    const gsub = await readGsub('PennstanderMathVF.ttf');
    expect(gsub.findFeatureVariation(coords)).toEqual(record);
    // The dollar sign's ss06 form is swapped from wght 0.5 on.
    expect(gsub.substitute('rvrn', heavyDollar[0], coords)).toEqual(
      record === -1 ? heavyDollar[0] : heavyDollar[1],
    );
    expect(entries(gsub.getSingleSubstitutions('rvrn', coords))).toEqual(
      [...expected].sort(([a], [b]) => a - b),
    );
  });
});

describe('Somerville Math’s rvrn', () => {
  // Axes: wdth, wght, MGHT, opsz, STYA, STYB, ARLN, ARHD, INSL. 16 records,
  // all for rvrn (feature 3), on wdth, wght and opsz.
  const at = (wdth: number, wght: number, opsz: number): number[] => [
    wdth,
    wght,
    0,
    opsz,
    0,
    0,
    0,
    0,
    0,
  ];

  test('reads its feature variations', async () => {
    const gsub = await readGsub('SomervilleMathVF.ttf');
    expect(gsub.featureVariations).toHaveLength(16);
    // fontTools: the first record's ConditionTables, with FilterRange values
    // as F2DOT14.
    expect(gsub.featureVariations[0]).toEqual({
      conditions: [
        { axisIndex: 0, min: 0, max: 0.111083984375 },
        { axisIndex: 1, min: 0.629638671875, max: 1 },
        { axisIndex: 3, min: 0.16400146484375, max: 0.24688720703125 },
      ],
      substitutions: new Map([[3, [11, 13, 14, 15, 16]]]),
    });
    expect(gsub.featureVariations[15]).toEqual({
      conditions: [{ axisIndex: 1, min: 0.4444580078125, max: 1 }],
      substitutions: new Map([[3, [15]]]),
    });
  });

  // At the default location, record 8 (opsz from 0 to 0.1632) holds, so
  // even the default glyphs are swapped.
  const lowercase: [number, number][] = [
    [14, 909], // K → K.varAlt01
    [36, 892], // g → g.varAlt01
    [37, 893], // h → h.varAlt01
    [42, 907], // k → k.varAlt01
    [44, 894], // m → m.varAlt01
    [45, 895], // n → n.varAlt01
  ];
  const g = [190, 901] as [number, number]; // u1D454 → u1D454.varAlt01
  const w2: [number, number][] = [
    [205, 904], // u1D464 → u1D464.varAlt02
    [903, 904], // u1D464.varAlt01 → u1D464.varAlt02
  ];
  const z2: [number, number][] = [
    [208, 906], // u1D467 → u1D467.varAlt02
    [905, 906], // u1D467.varAlt01 → u1D467.varAlt02
  ];
  const atDefault: [number, number][] = [
    ...lowercase,
    [101, 908], // u1D43D → u1D43D.varAlt01
    [117, 900], // u1D44D → u1D44D.varAlt01
    g,
    [204, 902], // u1D463 → u1D463.varAlt01
    [205, 903], // u1D464 → u1D464.varAlt01
    [208, 905], // u1D467 → u1D467.varAlt01
  ];

  test.each<[number[], number, [number, number][]]>([
    [at(0, 0, 0), 8, atDefault],
    // Record 8's upper boundary.
    [at(0, 0, 0.1632080078125), 8, atDefault],
    // Between record 8's range and record 2's, which starts at 0.1640, so
    // record 11 (opsz from 0 to 0.2469) holds.
    [at(0, 0, 0.1636), 11, [...lowercase, g]],
    [at(0, 0, 0.2), 2, [...lowercase, g, ...w2]],
    [at(0, 0.5, 0.2), 1, [...lowercase, g, ...w2, ...z2]],
    [
      at(0.05, 0.7, 0.2),
      0,
      [
        ...lowercase,
        [53, 896], // v → v.varAlt01
        [54, 897], // w → w.varAlt01
        [55, 898], // x → x.varAlt01
        [56, 899], // y → y.varAlt01
        g,
        ...w2,
        ...z2,
      ],
    ],
    [at(0, 0, 0.3), 5, [...lowercase, ...w2]],
    [at(0, 0.5, 0.5), 15, z2],
    [at(0, 0, 0.5), -1, []],
  ])('at %j', async (coords, record, expected) => {
    const gsub = await readGsub('SomervilleMathVF.ttf');
    expect(gsub.findFeatureVariation(coords)).toEqual(record);
    expect(entries(gsub.getSingleSubstitutions('rvrn', coords))).toEqual(
      [...expected].sort(([a], [b]) => a - b),
    );
  });

  test('reads aalt through its extension lookup', async () => {
    // Lookup 0 is an extension lookup (type 7) wrapping a single
    // substitution with 24 glyphs.
    const gsub = await readGsub('SomervilleMathVF.ttf');
    const aalt = gsub.getSingleSubstitutions('aalt');
    expect(aalt.size).toEqual(24);
    expect(aalt.get(38)).toEqual(39); // i → dotlessi
    expect(aalt.get(862)).toEqual(864); // uni25A1 → uni25A1.case
    expect(checksum(aalt)).toEqual(44304);
  });
});

describe('dtls, for dotless i and j', () => {
  test('in STIX Two Math, a static font with GSUB 1.0', async () => {
    const gsub = await readGsub('STIX2Math.otf');
    const dtls = gsub.getSingleSubstitutions('dtls');
    expect(gsub.featureVariations).toEqual([]);
    expect(dtls.size).toEqual(30);
    expect(dtls.get(263)).toEqual(368); // i → i.dotless
    expect(dtls.get(3911)).toEqual(3912); // u1D693 → u1D693.dotless
    expect(checksum(dtls)).toEqual(780229);
  });

  test('in Pennstander Math', async () => {
    const gsub = await readGsub('PennstanderMathVF.ttf');
    const dtls = gsub.getSingleSubstitutions('dtls', [0, 0, 0]);
    expect(dtls.size).toEqual(12);
    expect(dtls.get(2056)).toEqual(2057); // i → dotlessi
    expect(dtls.get(2620)).toEqual(2640); // u1D48B → jdotlessbolditalic-math
    expect(checksum(dtls)).toEqual(233030);
  });

  test('ssty is an alternate substitution, which this reader skips', async () => {
    // fontTools: every font's ssty lookups are LookupType 3.
    const gsub = await readGsub('STIX2Math.otf');
    expect(gsub.getSingleSubstitutions('ssty').size).toEqual(0);
  });
});

// The glyphs that rvrn swaps in each font, drawn at locations on both sides
// of its feature variations' boundaries, as an SVG file that GitHub shows as
// an image. Each row substitutes the glyphs through rvrn at its location,
// then varies them there with gvar, so a swapped design shows up as a
// change of shape from the row before. The comparisons with fontTools above
// are what check the substitutions; these show what they look like.
describe('SVG snapshots of rvrn', () => {
  test.each([
    {
      file: 'PennstanderMathVF.ttf',
      name: 'pennstander-math',
      unitsPerEm: 2000,
      axes: ['wght', 'MWGT', 'MLNT'],
      // dollar.ss06, ⨋, ⊎ and ℚ, which swap from wght 0.5, 0.625 and 0.75.
      glyphIDs: [6274, 888, 603, 2226],
      rows: [
        { coords: [0.49, 0, 0] },
        { coords: [0.5, 0, 0] },
        { coords: [0.625, 0, 0] },
        { coords: [0.75, 0, 0] },
        { coords: [1, 0, 0] },
      ],
    },
    {
      file: 'SomervilleMathVF.ttf',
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
      // K, g, m, w, 𝑔, 𝑤 and 𝑧.
      glyphIDs: [14, 36, 44, 54, 190, 205, 208],
      rows: [
        // The default glyphs as stored, before rvrn swaps any of them.
        { coords: [0, 0, 0, 0, 0, 0, 0, 0, 0], withoutRvrn: true },
        { coords: [0, 0, 0, 0, 0, 0, 0, 0, 0] },
        { coords: [0, 0, 0, 0.2, 0, 0, 0, 0, 0] },
        { coords: [0.05, 0.7, 0, 0.2, 0, 0, 0, 0, 0] },
        { coords: [0, 0.5, 0, 0.5, 0, 0, 0, 0, 0] },
        { coords: [0, 0, 0, 0.5, 0, 0, 0, 0, 0] },
      ],
    },
  ])('$file', async ({ file, name, unitsPerEm, axes, glyphIDs, rows }) => {
    const gsub = await readGsub(file);
    const { variable } = await loadVariableGlyphs(file);
    const fontSize = unitsPerEm * 0.06;
    const svgRows = rows.map(({ coords, withoutRvrn = false }) => {
      const location =
        coords
          .flatMap((coord, i) => (coord === 0 ? [] : [`${axes[i]} ${coord}`]))
          .join(', ') || 'default';
      const record = gsub.findFeatureVariation(coords);
      const label = withoutRvrn
        ? `${location}, without rvrn`
        : `${location}: ${record === -1 ? 'no record' : `record ${record}`}`;
      return {
        label,
        glyphs: glyphIDs.map((glyphID) =>
          variable.getGlyph(
            withoutRvrn ? glyphID : gsub.substitute('rvrn', glyphID, coords),
            coords,
          ),
        ),
      };
    });
    // Wide enough for the longest label.
    const labelWidth =
      Math.max(...svgRows.map((row) => row.label.length)) * fontSize * 0.55;
    await expect(
      glyphRowsToSvg(svgRows, { labelWidth, fontSize }),
    ).toMatchFileSnapshot(`__snapshots__/gsub-rvrn-${name}.svg`);
  });
});
