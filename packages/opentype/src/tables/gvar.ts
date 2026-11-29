// The glyph variations table: for each glyph, variations of x and y deltas
// that move its points, each scaled by how much its region applies at the
// current location. See
// https://learn.microsoft.com/en-us/typography/opentype/spec/gvar and
// https://learn.microsoft.com/en-us/typography/opentype/spec/otvarcommonformats#tuple-variation-store.
import type { ByteSource } from '../byte-source';
import type { VariationRegion } from './item-variation-store';

/**
 * One of a glyph's variations: deltas for some of its points, and the region
 * of the design space they apply over. The spec calls it a tuple variation.
 */
export type Variation = {
  /**
   * The region the variation applies over, one tent per axis. Without an
   * intermediate region, each axis runs from 0 to the peak.
   */
  readonly region: VariationRegion;
  /**
   * The indices of the outline points the deltas are for, in the glyph's
   * list of points with the four phantom points after it. Undefined means
   * every point. Points left out get deltas inferred from their neighbours
   * (see `interpolateUntouched`).
   */
  readonly outlinePointIndices?: readonly number[];
  readonly deltasX: readonly number[];
  readonly deltasY: readonly number[];
};

export type GvarTable = {
  readonly axisCount: number;
  /**
   * Returns a glyph's variations. `pointCount` is the number of points the
   * deltas cover: a simple glyph's points, or one per component of a
   * composite glyph, plus the four phantom points.
   */
  readonly getVariations: (
    glyphID: number,
    pointCount: number,
  ) => readonly Variation[];
};

// gvar flags.
const LONG_OFFSETS = 0x0001;

// tupleVariationCount flags.
const SHARED_POINT_NUMBERS = 0x8000;
const COUNT_MASK = 0x0fff;

// tupleIndex flags.
const EMBEDDED_PEAK_TUPLE = 0x8000;
const INTERMEDIATE_REGION = 0x4000;
const PRIVATE_POINT_NUMBERS = 0x2000;
const TUPLE_INDEX_MASK = 0x0fff;

// Packed point numbers.
const POINTS_ARE_WORDS = 0x80;
const POINT_RUN_COUNT_MASK = 0x7f;

// Packed deltas.
const DELTAS_ARE_ZERO = 0x80;
const DELTAS_ARE_WORDS = 0x40;
// Both flags together mean 32-bit deltas, added to the spec in 2024.
const DELTAS_ARE_LONGS = DELTAS_ARE_ZERO | DELTAS_ARE_WORDS;
const DELTA_RUN_COUNT_MASK = 0x3f;

type Cursor = { pos: number };

/**
 * Reads outline point indices, which the spec calls packed point numbers.
 * Returns undefined for "every point", which a count of 0 means.
 */
export const readPackedOutlinePointIndices = (
  view: DataView,
  cursor: Cursor,
): number[] | undefined => {
  let count = view.getUint8(cursor.pos++);
  if (count & 0x80) {
    count = ((count & 0x7f) << 8) | view.getUint8(cursor.pos++);
  }
  if (count === 0) {
    return undefined;
  }
  const indices: number[] = [];
  let index = 0;
  while (indices.length < count) {
    const control = view.getUint8(cursor.pos++);
    const runCount = (control & POINT_RUN_COUNT_MASK) + 1;
    for (let i = 0; i < runCount && indices.length < count; i++) {
      // Each number is the difference from the one before.
      if (control & POINTS_ARE_WORDS) {
        index += view.getUint16(cursor.pos);
        cursor.pos += 2;
      } else {
        index += view.getUint8(cursor.pos++);
      }
      indices.push(index);
    }
  }
  return indices;
};

/** Reads `count` packed deltas. */
export const readPackedDeltas = (
  view: DataView,
  cursor: Cursor,
  count: number,
): number[] => {
  const deltas: number[] = [];
  while (deltas.length < count) {
    const control = view.getUint8(cursor.pos++);
    const runCount = (control & DELTA_RUN_COUNT_MASK) + 1;
    const size = control & DELTAS_ARE_LONGS;
    for (let i = 0; i < runCount && deltas.length < count; i++) {
      switch (size) {
        case DELTAS_ARE_ZERO:
          deltas.push(0);
          break;
        case DELTAS_ARE_WORDS:
          deltas.push(view.getInt16(cursor.pos));
          cursor.pos += 2;
          break;
        case DELTAS_ARE_LONGS:
          deltas.push(view.getInt32(cursor.pos));
          cursor.pos += 4;
          break;
        default:
          deltas.push(view.getInt8(cursor.pos++));
      }
    }
  }
  return deltas;
};

const readTuple = (
  view: DataView,
  offset: number,
  axisCount: number,
): number[] => {
  const tuple: number[] = [];
  for (let i = 0; i < axisCount; i++) {
    tuple.push(view.getInt16(offset + i * 2) / 16384);
  }
  return tuple;
};

export const parseGvar = async (blob: ByteSource): Promise<GvarTable> => {
  const view = new DataView(await blob.arrayBuffer());
  const majorVersion = view.getUint16(0);
  if (majorVersion !== 1) {
    throw new Error(
      `Unsupported gvar version ${majorVersion}.${view.getUint16(2)}`,
    );
  }
  const axisCount = view.getUint16(4);
  const sharedTupleCount = view.getUint16(6);
  const sharedTuplesOffset = view.getUint32(8);
  const glyphCount = view.getUint16(12);
  const flags = view.getUint16(14);
  const dataArrayOffset = view.getUint32(16);

  const sharedTuples: number[][] = [];
  for (let i = 0; i < sharedTupleCount; i++) {
    sharedTuples.push(
      readTuple(view, sharedTuplesOffset + i * axisCount * 2, axisCount),
    );
  }

  const glyphDataRange = (glyphID: number): [number, number] => {
    if (flags & LONG_OFFSETS) {
      return [
        view.getUint32(20 + glyphID * 4),
        view.getUint32(20 + (glyphID + 1) * 4),
      ];
    }
    return [
      view.getUint16(20 + glyphID * 2) * 2,
      view.getUint16(20 + (glyphID + 1) * 2) * 2,
    ];
  };

  const getVariations = (glyphID: number, pointCount: number): Variation[] => {
    if (glyphID >= glyphCount) {
      return [];
    }
    const [start, end] = glyphDataRange(glyphID);
    if (end <= start) {
      return [];
    }
    const base = dataArrayOffset + start;
    const tupleVariationCount = view.getUint16(base);
    const serializedData: Cursor = { pos: base + view.getUint16(base + 2) };
    const sharedIndices =
      tupleVariationCount & SHARED_POINT_NUMBERS
        ? readPackedOutlinePointIndices(view, serializedData)
        : undefined;

    const variations: Variation[] = [];
    let header = base + 4;
    for (let t = 0; t < (tupleVariationCount & COUNT_MASK); t++) {
      const variationDataSize = view.getUint16(header);
      const tupleIndex = view.getUint16(header + 2);
      header += 4;

      let peak: number[];
      if (tupleIndex & EMBEDDED_PEAK_TUPLE) {
        peak = readTuple(view, header, axisCount);
        header += axisCount * 2;
      } else {
        const shared = sharedTuples[tupleIndex & TUPLE_INDEX_MASK];
        if (!shared) {
          throw new Error(
            `Glyph ${glyphID} uses shared tuple ${tupleIndex & TUPLE_INDEX_MASK}, which doesn't exist`,
          );
        }
        peak = shared;
      }
      let region: VariationRegion;
      if (tupleIndex & INTERMEDIATE_REGION) {
        const starts = readTuple(view, header, axisCount);
        const ends = readTuple(view, header + axisCount * 2, axisCount);
        header += axisCount * 4;
        region = peak.map((p, i) => ({
          start: starts[i],
          peak: p,
          end: ends[i],
        }));
      } else {
        region = peak.map((p) => ({
          start: Math.min(p, 0),
          peak: p,
          end: Math.max(p, 0),
        }));
      }

      const cursor: Cursor = { pos: serializedData.pos };
      const outlinePointIndices =
        tupleIndex & PRIVATE_POINT_NUMBERS
          ? readPackedOutlinePointIndices(view, cursor)
          : sharedIndices;
      const count = outlinePointIndices
        ? outlinePointIndices.length
        : pointCount;
      const deltasX = readPackedDeltas(view, cursor, count);
      const deltasY = readPackedDeltas(view, cursor, count);
      serializedData.pos += variationDataSize;

      variations.push({
        region,
        ...(outlinePointIndices && { outlinePointIndices }),
        deltasX,
        deltasY,
      });
    }
    return variations;
  };

  return { axisCount, getVariations };
};
