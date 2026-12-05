// The ItemVariationStore and DeltaSetIndexMap, which variable fonts use to
// vary values with the font's axes. `avar` version 2 uses them now; `GDEF`
// (for MATH values, #815) and later `HVAR`, `MVAR` and CFF2 use the same
// structures. See
// https://learn.microsoft.com/en-us/typography/opentype/spec/otvarcommonformats
// and https://github.com/math-blocks/math-blocks/issues/813.

/** One axis of a variation region: a tent from `start` through `peak` to `end`. */
export type RegionAxisCoordinates = {
  readonly start: number; // F2DOT14
  readonly peak: number; // F2DOT14
  readonly end: number; // F2DOT14
};

/** A region of the design space: one tent per axis, in `fvar` axis order. */
export type VariationRegion = readonly RegionAxisCoordinates[];

/** A block of delta sets that share the same regions. */
export type ItemVariationData = {
  readonly regionIndexes: readonly number[];
  /** deltaSets[inner][i] is the delta for region regionIndexes[i]. */
  readonly deltaSets: readonly (readonly number[])[];
};

export type ItemVariationStore = {
  readonly regions: readonly VariationRegion[];
  readonly itemVariationData: readonly (ItemVariationData | null)[];
};

/**
 * An index into an ItemVariationStore: `outer` picks the ItemVariationData,
 * `inner` the delta set inside it.
 */
export type DeltaSetIndex = {
  readonly outer: number;
  readonly inner: number;
};

/** Maps an item, such as a glyph ID or an axis index, to a delta-set index. */
export type DeltaSetIndexMap = {
  readonly entries: readonly DeltaSetIndex[];
};

/**
 * The delta-set index that means "no variation", for example in a
 * VariationIndex table or a DeltaSetIndexMap entry.
 */
export const NO_VARIATION_INDEX: DeltaSetIndex = {
  outer: 0xffff,
  inner: 0xffff,
};

const f2dot14 = (view: DataView, offset: number): number =>
  view.getInt16(offset) / 16384;

/** Rounds a normalized coordinate to the nearest F2DOT14 value. */
export const toF2Dot14 = (value: number): number =>
  Math.round(value * 16384) / 16384;

const parseRegionList = (
  view: DataView,
  offset: number,
): readonly VariationRegion[] => {
  const axisCount = view.getUint16(offset);
  const regionCount = view.getUint16(offset + 2);
  const regions: VariationRegion[] = [];
  let pos = offset + 4;
  for (let r = 0; r < regionCount; r++) {
    const region: RegionAxisCoordinates[] = [];
    for (let a = 0; a < axisCount; a++) {
      region.push({
        start: f2dot14(view, pos),
        peak: f2dot14(view, pos + 2),
        end: f2dot14(view, pos + 4),
      });
      pos += 6;
    }
    regions.push(region);
  }
  return regions;
};

// wordDeltaCount's high bit: word deltas are 32-bit and the rest 16-bit,
// instead of 16-bit and 8-bit.
const LONG_WORDS = 0x8000;
const WORD_DELTA_COUNT_MASK = 0x7fff;

const parseItemVariationData = (
  view: DataView,
  offset: number,
): ItemVariationData => {
  const itemCount = view.getUint16(offset);
  const wordDeltaCount = view.getUint16(offset + 2);
  const regionIndexCount = view.getUint16(offset + 4);

  const longWords = (wordDeltaCount & LONG_WORDS) !== 0;
  const wordCount = wordDeltaCount & WORD_DELTA_COUNT_MASK;
  if (wordCount > regionIndexCount) {
    throw new Error(
      `ItemVariationData has ${wordCount} word deltas but only ${regionIndexCount} regions`,
    );
  }

  const regionIndexes: number[] = [];
  let pos = offset + 6;
  for (let i = 0; i < regionIndexCount; i++) {
    regionIndexes.push(view.getUint16(pos));
    pos += 2;
  }

  const deltaSets: number[][] = [];
  for (let item = 0; item < itemCount; item++) {
    const deltas: number[] = [];
    for (let i = 0; i < regionIndexCount; i++) {
      if (i < wordCount) {
        if (longWords) {
          deltas.push(view.getInt32(pos));
          pos += 4;
        } else {
          deltas.push(view.getInt16(pos));
          pos += 2;
        }
      } else if (longWords) {
        deltas.push(view.getInt16(pos));
        pos += 2;
      } else {
        deltas.push(view.getInt8(pos));
        pos += 1;
      }
    }
    deltaSets.push(deltas);
  }

  return { regionIndexes, deltaSets };
};

/**
 * Parses an ItemVariationStore that starts at `offset` in `view`. `view` is
 * usually the whole table that contains it, since its offsets are relative to
 * its own start.
 */
export const parseItemVariationStore = (
  view: DataView,
  offset: number,
): ItemVariationStore => {
  const format = view.getUint16(offset);
  if (format !== 1) {
    throw new Error(`Invalid ItemVariationStore format = ${format}`);
  }
  const regionListOffset = view.getUint32(offset + 2);
  const dataCount = view.getUint16(offset + 6);

  const regions = parseRegionList(view, offset + regionListOffset);

  const itemVariationData: (ItemVariationData | null)[] = [];
  for (let i = 0; i < dataCount; i++) {
    const dataOffset = view.getUint32(offset + 8 + i * 4);
    // A null offset is allowed; its delta sets are all zero.
    itemVariationData.push(
      dataOffset ? parseItemVariationData(view, offset + dataOffset) : null,
    );
  }

  return { regions, itemVariationData };
};

// entryFormat's fields.
const INNER_INDEX_BIT_COUNT_MASK = 0x0f;
const MAP_ENTRY_SIZE_MASK = 0x30;

/** Parses a DeltaSetIndexMap that starts at `offset` in `view`. */
export const parseDeltaSetIndexMap = (
  view: DataView,
  offset: number,
): DeltaSetIndexMap => {
  const format = view.getUint8(offset);
  const entryFormat = view.getUint8(offset + 1);
  let mapCount: number;
  let pos: number;
  if (format === 0) {
    mapCount = view.getUint16(offset + 2);
    pos = offset + 4;
  } else if (format === 1) {
    mapCount = view.getUint32(offset + 2);
    pos = offset + 6;
  } else {
    throw new Error(`Invalid DeltaSetIndexMap format = ${format}`);
  }

  const entrySize = ((entryFormat & MAP_ENTRY_SIZE_MASK) >> 4) + 1;
  const innerBits = (entryFormat & INNER_INDEX_BIT_COUNT_MASK) + 1;

  const entries: DeltaSetIndex[] = [];
  for (let i = 0; i < mapCount; i++) {
    let entry = 0;
    for (let b = 0; b < entrySize; b++) {
      // Multiplying, rather than shifting, keeps 32-bit entries positive.
      entry = entry * 256 + view.getUint8(pos + b);
    }
    pos += entrySize;
    const innerRange = 2 ** innerBits;
    entries.push({
      outer: Math.floor(entry / innerRange),
      inner: entry % innerRange,
    });
  }

  return { entries };
};

/**
 * Returns the delta-set index for `index` in `map`. An index past the end of
 * the map uses the last entry, as the spec says. Returns NO_VARIATION_INDEX
 * for an empty map.
 */
export const lookupDeltaSetIndex = (
  map: DeltaSetIndexMap,
  index: number,
): DeltaSetIndex => {
  const { entries } = map;
  if (entries.length === 0) {
    return NO_VARIATION_INDEX;
  }
  return entries[Math.min(index, entries.length - 1)];
};

/**
 * Returns how much a region applies at `coords`, from 0 to 1: the product of
 * each axis's tent function. `coords` are normalized coordinates in `fvar`
 * axis order; a missing one counts as 0, the default.
 *
 * An axis whose peak is 0 is ignored (its scalar is 1), as the spec says, so
 * a region with no other axes applies everywhere.
 *
 * An axis whose tent is malformed (start after peak, peak after end, or a
 * tent that crosses zero with a non-zero peak) is ignored too. The draft ISO
 * corrections to the spec leave that case unspecified
 * (https://github.com/harfbuzz/boring-expansion-spec/blob/main/iso_docs/WG03-OFF-2026-corrections.md,
 * section 6); ignoring the axis is what fontTools and HarfBuzz do.
 */
export const getRegionScalar = (
  region: VariationRegion,
  coords: readonly number[],
): number => {
  let scalar = 1;
  for (let axis = 0; axis < region.length; axis++) {
    const { start, peak, end } = region[axis];
    if (peak === 0 || start > peak || peak > end) {
      continue;
    }
    if (start < 0 && end > 0) {
      continue;
    }
    const coord = coords[axis] ?? 0;
    if (coord === peak) {
      continue;
    }
    if (coord <= start || coord >= end) {
      return 0;
    }
    scalar *=
      coord < peak
        ? (coord - start) / (peak - start)
        : (end - coord) / (end - peak);
  }
  return scalar;
};

/**
 * Returns the delta for `index` at `coords`: the sum of each region's delta
 * times its scalar. The result isn't rounded; callers round it where the
 * value they adjust is an integer.
 *
 * When every coordinate is 0 (the default instance), this returns 0, as the
 * draft ISO corrections' zero-coordinate rule requires for font data, even
 * if a region with no active axes would apply there. `avar` version 2's
 * coordinate adjustments are exempt from that rule, so `normalizeCoordinates`
 * passes `{ atDefault: true }` to evaluate them anyway.
 *
 * Returns 0 for NO_VARIATION_INDEX and for an index that's out of range, as
 * HarfBuzz and fontTools do, so a bad index in a font doesn't break layout.
 */
export const getDelta = (
  store: ItemVariationStore,
  index: DeltaSetIndex,
  coords: readonly number[],
  options: { readonly atDefault?: boolean } = {},
): number => {
  if (!options.atDefault && coords.every((coord) => coord === 0)) {
    return 0;
  }
  const data = store.itemVariationData[index.outer];
  if (!data) {
    return 0;
  }
  const deltas = data.deltaSets[index.inner];
  if (!deltas) {
    return 0;
  }
  let total = 0;
  for (let i = 0; i < deltas.length; i++) {
    const region = store.regions[data.regionIndexes[i]];
    if (!region || deltas[i] === 0) {
      continue;
    }
    total += deltas[i] * getRegionScalar(region, coords);
  }
  return total;
};
