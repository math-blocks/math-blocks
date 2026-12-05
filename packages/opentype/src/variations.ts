// Turns a variable font's user coordinates, such as wght=700, into the
// normalized coordinates (-1 to 1, with 0 at each axis's default) that its
// variation data is evaluated at. See
// https://learn.microsoft.com/en-us/typography/opentype/spec/otvaroverview#coordinate-scales-and-normalization
// and https://github.com/math-blocks/math-blocks/issues/813.
import type { AvarTable, SegmentMap } from './tables/avar';
import type { FvarTable, VariationAxis } from './tables/fvar';
import {
  getDelta,
  lookupDeltaSetIndex,
  toF2Dot14,
} from './tables/item-variation-store';

/**
 * Normalizes one axis's user coordinate, before `avar`: clamps it to the
 * axis's range, then maps min…default…max to -1…0…1.
 */
export const normalizeAxisValue = (
  axis: Pick<VariationAxis, 'minValue' | 'defaultValue' | 'maxValue'>,
  value: number,
): number => {
  const { minValue, defaultValue, maxValue } = axis;
  const clamped = Math.min(Math.max(value, minValue), maxValue);
  if (clamped < defaultValue) {
    return (clamped - defaultValue) / (defaultValue - minValue);
  }
  if (clamped > defaultValue) {
    return (clamped - defaultValue) / (maxValue - defaultValue);
  }
  return 0;
};

/**
 * Applies an `avar` segment map to a normalized coordinate, interpolating
 * between the map's points. An empty map changes nothing.
 */
export const applySegmentMap = (map: SegmentMap, value: number): number => {
  if (map.length === 0) {
    return value;
  }
  const first = map[0];
  const last = map[map.length - 1];
  // Outside the map, shift by the nearest end's offset. Valid maps run from
  // -1 to 1, so this only matters for malformed ones.
  if (value <= first.fromCoordinate) {
    return value + first.toCoordinate - first.fromCoordinate;
  }
  if (value >= last.fromCoordinate) {
    return value + last.toCoordinate - last.fromCoordinate;
  }
  for (let i = 1; i < map.length; i++) {
    const prev = map[i - 1];
    const next = map[i];
    if (value === next.fromCoordinate) {
      return next.toCoordinate;
    }
    if (value < next.fromCoordinate) {
      return (
        prev.toCoordinate +
        ((next.toCoordinate - prev.toCoordinate) *
          (value - prev.fromCoordinate)) /
          (next.fromCoordinate - prev.fromCoordinate)
      );
    }
  }
  return value;
};

/**
 * Returns a font's normalized coordinates, in `fvar` axis order, for a
 * location given in user coordinates by axis tag, e.g. `{ wght: 700 }`. Axes
 * the location leaves out are at their default. Values outside an axis's
 * range are clamped to it.
 *
 * The steps are those of the spec: default normalization, then the `avar`
 * version 1 segment maps, then the version 2 adjustments, which are all
 * evaluated at the coordinates the version 1 maps give. Each step's result is
 * rounded to F2DOT14, as the spec's integer arithmetic does.
 */
export const normalizeCoordinates = (
  fvar: FvarTable,
  avar: AvarTable | null,
  location: Readonly<Record<string, number>>,
): number[] => {
  const coords = fvar.axes.map((axis) =>
    toF2Dot14(
      normalizeAxisValue(axis, location[axis.tag] ?? axis.defaultValue),
    ),
  );
  if (!avar) {
    return coords;
  }

  const mapped = coords.map((value, i) => {
    const map = avar.segmentMaps[i];
    return map ? toF2Dot14(applySegmentMap(map, value)) : value;
  });

  const { varStore, axisIndexMap } = avar;
  if (!varStore) {
    return mapped;
  }
  return mapped.map((value, i) => {
    const index = axisIndexMap
      ? lookupDeltaSetIndex(axisIndexMap, i)
      : { outer: 0, inner: i };
    // The deltas are in F2DOT14 units.
    // They're computed even when every coordinate is 0: the zero-coordinate
    // rule, which skips deltas at the default instance, doesn't apply here.
    const delta = Math.round(
      getDelta(varStore, index, mapped, { atDefault: true }),
    );
    return Math.min(Math.max(value + delta / 16384, -1), 1);
  });
};
