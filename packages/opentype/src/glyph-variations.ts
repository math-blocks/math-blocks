// Applies `gvar` variations to TrueType glyphs, so they can be drawn at any
// location in a variable font's design space. See
// https://learn.microsoft.com/en-us/typography/opentype/spec/gvar.
import type { Glyph } from './tables/cff-types';
import {
  checkComponentPath,
  combineComponents,
  outlineToPath,
} from './tables/glyf';
import type { GlyphData, GlyphPoint, Outline } from './tables/glyf';
import type { GvarTable, Variation } from './tables/gvar';
import type { HmtxTable } from './tables/hmtx';
import { getRegionScalar } from './tables/item-variation-store';

type Delta = { x: number; y: number };

/**
 * Infers deltas for the points of one contour that a variation leaves out,
 * from the nearest points before and after it that the variation moves (IUP,
 * "interpolate untouched points"). Each coordinate is handled on its own:
 * between the two reference points' original coordinates, the delta is
 * interpolated; outside them, it's the nearer one's delta. `deltas` has
 * null for the points left out.
 */
export const interpolateUntouched = (
  original: readonly GlyphPoint[],
  deltas: readonly (Delta | null)[],
): Delta[] => {
  const touched = deltas.flatMap((delta, i) => (delta ? [i] : []));
  if (touched.length === 0) {
    return deltas.map(() => ({ x: 0, y: 0 }));
  }

  const interpolate = (
    coordinate: 'x' | 'y',
    point: number,
    ref1: number,
    ref2: number,
  ): number => {
    let c1 = original[ref1][coordinate];
    let c2 = original[ref2][coordinate];
    let d1 = (deltas[ref1] as Delta)[coordinate];
    let d2 = (deltas[ref2] as Delta)[coordinate];
    if (c1 === c2) {
      return d1 === d2 ? d1 : 0;
    }
    if (c1 > c2) {
      [c1, c2] = [c2, c1];
      [d1, d2] = [d2, d1];
    }
    const c = original[point][coordinate];
    if (c <= c1) {
      return d1;
    }
    if (c >= c2) {
      return d2;
    }
    return d1 + ((c - c1) * (d2 - d1)) / (c2 - c1);
  };

  return deltas.map((delta, i) => {
    if (delta) {
      return delta;
    }
    // The nearest touched points before and after this one, wrapping round
    // the contour. With one touched point, both are that point.
    const after = touched.find((t) => t > i) ?? touched[0];
    const before =
      [...touched].reverse().find((t) => t < i) ?? touched[touched.length - 1];
    return {
      x: interpolate('x', i, before, after),
      y: interpolate('y', i, before, after),
    };
  });
};

/**
 * Returns one variation's delta for each point, filling in the points it leaves
 * out. For a simple glyph, those get interpolated deltas within each
 * contour; phantom points, and a composite glyph's components, get none.
 */
const getVariationDeltas = (
  variation: Variation,
  pointCount: number,
  contours: {
    readonly points: readonly GlyphPoint[];
    readonly ends: readonly number[];
  } | null,
): Delta[] => {
  if (!variation.outlinePointIndices) {
    return variation.deltasX.map((x, i) => ({ x, y: variation.deltasY[i] }));
  }
  const sparse = Array.from({ length: pointCount }, (): Delta | null => null);
  variation.outlinePointIndices.forEach((index, i) => {
    if (index < pointCount) {
      sparse[index] = { x: variation.deltasX[i], y: variation.deltasY[i] };
    }
  });
  const result: Delta[] = sparse.map((delta) => delta ?? { x: 0, y: 0 });
  if (contours) {
    let start = 0;
    for (const end of contours.ends) {
      const filled = interpolateUntouched(
        contours.points.slice(start, end + 1),
        sparse.slice(start, end + 1),
      );
      filled.forEach((delta, i) => {
        result[start + i] = delta;
      });
      start = end + 1;
    }
  }
  return result;
};

/** A glyph's outline and horizontal metrics at a location. */
type VariedGlyph = {
  /** In the glyph's own coordinates, before any phantom-point shift. */
  readonly outline: Outline;
  /** The x of the left phantom point. */
  readonly left: number;
  readonly advance: number;
};

export type VariableGlyphs = {
  /**
   * Returns a glyph at the given normalized coordinates (in `fvar` axis
   * order; see `normalizeCoordinates`). It's drawn and measured as the
   * default glyph is, and its advance width is the distance between its
   * varied phantom points, unrounded.
   */
  readonly getGlyph: (glyphID: number, coords: readonly number[]) => Glyph;
};

/**
 * Applies `gvar` to the glyphs in a `glyf` table. `getGlyphData` returns a
 * glyph's decoded data, as `createTrueTypeGlyphs` does.
 */
export const createVariableGlyphs = (
  getGlyphData: (glyphID: number) => GlyphData,
  hmtx: HmtxTable,
  gvar: GvarTable,
): VariableGlyphs => {
  // Each glyph's variations, parsed once. A glyph's point count never
  // changes, so its variations don't either.
  const variationCache = new Map<number, readonly Variation[]>();
  const getVariations = (
    glyphID: number,
    pointCount: number,
  ): readonly Variation[] => {
    let variations = variationCache.get(glyphID);
    if (!variations) {
      variations = gvar.getVariations(glyphID, pointCount);
      variationCache.set(glyphID, variations);
    }
    return variations;
  };

  // `varied` holds the glyphs already varied at `coords` during one
  // getGlyph call, so a component used more than once is varied once.
  // `path` is the glyphs being varied, outermost first.
  const vary = (
    glyphID: number,
    coords: readonly number[],
    varied: Map<number, VariedGlyph>,
    path: readonly number[],
  ): VariedGlyph => {
    const cached = varied.get(glyphID);
    if (cached) {
      return cached;
    }
    checkComponentPath(glyphID, path);
    const data = getGlyphData(glyphID);
    const { advanceWidth, leftSideBearing } = hmtx.getMetrics(glyphID);

    // The points the deltas move: a simple glyph's points, or one per
    // composite component (its offset), then the four phantom points:
    // left, right, top and bottom. Only the first two matter here.
    const left = (data.kind === 'empty' ? 0 : data.xMin) - leftSideBearing;
    const phantoms: GlyphPoint[] = [
      { x: left, y: 0, onCurve: true },
      { x: left + advanceWidth, y: 0, onCurve: true },
      { x: 0, y: 0, onCurve: true },
      { x: 0, y: 0, onCurve: true },
    ];
    let own: GlyphPoint[] = [];
    if (data.kind === 'simple') {
      own = [...data.points];
    } else if (data.kind === 'composite') {
      own = data.components.map(({ offset }) =>
        offset.kind === 'xy'
          ? { x: offset.dx, y: offset.dy, onCurve: true }
          : { x: 0, y: 0, onCurve: true },
      );
    }
    const points = [...own, ...phantoms];

    // At the default location, no deltas apply (the draft ISO corrections'
    // zero-coordinate rule).
    if (coords.some((coord) => coord !== 0)) {
      const contours =
        data.kind === 'simple'
          ? { points: data.points, ends: data.endPtsOfContours }
          : null;
      for (const variation of getVariations(glyphID, points.length)) {
        const scalar = getRegionScalar(variation.region, coords);
        if (scalar === 0) {
          continue;
        }
        getVariationDeltas(variation, points.length, contours).forEach(
          (delta, i) => {
            if (i < points.length) {
              points[i] = {
                ...points[i],
                x: points[i].x + delta.x * scalar,
                y: points[i].y + delta.y * scalar,
              };
            }
          },
        );
      }
    }

    const [pp1, pp2] = points.slice(own.length);
    let outline: Outline;
    if (data.kind === 'simple') {
      outline = {
        points: points.slice(0, own.length),
        endPtsOfContours: data.endPtsOfContours,
      };
    } else if (data.kind === 'composite') {
      outline = combineComponents(
        glyphID,
        data,
        (component) =>
          vary(component.glyphIndex, coords, varied, [...path, glyphID])
            .outline,
        (_, index) => [points[index].x, points[index].y],
      );
    } else {
      outline = { points: [], endPtsOfContours: [] };
    }
    const result = { outline, left: pp1.x, advance: pp2.x - pp1.x };
    varied.set(glyphID, result);
    return result;
  };

  return {
    getGlyph: (glyphID: number, coords: readonly number[]): Glyph => {
      const { outline, left, advance } = vary(glyphID, coords, new Map(), []);
      // Put the left phantom point at x = 0, as for default glyphs.
      const shifted =
        left === 0
          ? outline
          : {
              endPtsOfContours: outline.endPtsOfContours,
              points: outline.points.map((point) => ({
                ...point,
                x: point.x - left,
              })),
            };
      return {
        path: outlineToPath(shifted),
        metrics: { advance },
        name: '',
      };
    },
  };
};
