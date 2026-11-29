// The axis variations table, which changes how user coordinates map to
// normalized ones. Version 1 has a piecewise-linear map per axis; version 2
// adds an ItemVariationStore that adjusts each axis using the others. See
// https://learn.microsoft.com/en-us/typography/opentype/spec/avar and
// https://github.com/harfbuzz/boring-expansion-spec/blob/main/avar2.md.
import type { ByteSource } from '../byte-source';

import {
  parseDeltaSetIndexMap,
  parseItemVariationStore,
} from './item-variation-store';
import type {
  DeltaSetIndexMap,
  ItemVariationStore,
} from './item-variation-store';

/** One point of an axis's map, in normalized coordinates. */
export type AxisValueMap = {
  readonly fromCoordinate: number; // F2DOT14
  readonly toCoordinate: number; // F2DOT14
};

/** An axis's map. Empty means no change. */
export type SegmentMap = readonly AxisValueMap[];

export type AvarTable = {
  readonly majorVersion: number;
  readonly minorVersion: number;
  /** One map per axis, in `fvar` axis order. */
  readonly segmentMaps: readonly SegmentMap[];
  /**
   * Version 2 only: maps each axis index to a delta set in `varStore`. With
   * no map, axis i uses delta set (0, i).
   */
  readonly axisIndexMap: DeltaSetIndexMap | null;
  /** Version 2 only: the deltas that adjust each normalized coordinate. */
  readonly varStore: ItemVariationStore | null;
};

export const parseAvar = async (blob: ByteSource): Promise<AvarTable> => {
  const view = new DataView(await blob.arrayBuffer());

  const majorVersion = view.getUint16(0);
  const minorVersion = view.getUint16(2);
  if (majorVersion !== 1 && majorVersion !== 2) {
    throw new Error(`Unsupported avar version ${majorVersion}.${minorVersion}`);
  }
  // 2 bytes reserved.
  const axisCount = view.getUint16(6);

  const segmentMaps: SegmentMap[] = [];
  let pos = 8;
  for (let a = 0; a < axisCount; a++) {
    const positionMapCount = view.getUint16(pos);
    pos += 2;
    const map: AxisValueMap[] = [];
    for (let i = 0; i < positionMapCount; i++) {
      map.push({
        fromCoordinate: view.getInt16(pos) / 16384,
        toCoordinate: view.getInt16(pos + 2) / 16384,
      });
      pos += 4;
    }
    segmentMaps.push(map);
  }

  if (majorVersion === 1) {
    return {
      majorVersion,
      minorVersion,
      segmentMaps,
      axisIndexMap: null,
      varStore: null,
    };
  }

  // Version 2: two offsets, from the start of the table, follow the maps.
  const axisIndexMapOffset = view.getUint32(pos);
  const varStoreOffset = view.getUint32(pos + 4);
  return {
    majorVersion,
    minorVersion,
    segmentMaps,
    axisIndexMap: axisIndexMapOffset
      ? parseDeltaSetIndexMap(view, axisIndexMapOffset)
      : null,
    varStore: varStoreOffset
      ? parseItemVariationStore(view, varStoreOffset)
      : null,
  };
};
