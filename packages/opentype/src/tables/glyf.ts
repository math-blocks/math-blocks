// TrueType outlines: the glyph data table. Each glyph is either simple, a
// list of contours made of on-curve and off-curve (quadratic control)
// points, or composite, made of other glyphs moved and transformed. See
// https://learn.microsoft.com/en-us/typography/opentype/spec/glyf.
//
// The decoded points are kept separate from the Path they become, so that
// `gvar` variations can move them before they're drawn.
import type { Command, Path } from './cff-types';

/** A point of a TrueType contour, in font units. */
export type GlyphPoint = {
  readonly x: number;
  readonly y: number;
  /** False for a quadratic Bézier control point. */
  readonly onCurve: boolean;
};

export type GlyphBounds = {
  readonly xMin: number;
  readonly yMin: number;
  readonly xMax: number;
  readonly yMax: number;
};

export type SimpleGlyphData = GlyphBounds & {
  readonly kind: 'simple';
  /** The index of the last point of each contour. */
  readonly endPtsOfContours: readonly number[];
  readonly points: readonly GlyphPoint[];
};

/**
 * How a component is positioned: either by an x and y offset, or by moving
 * it so that one of its points lands on a point of the glyph built so far.
 */
export type ComponentOffset =
  | { readonly kind: 'xy'; readonly dx: number; readonly dy: number }
  | {
      readonly kind: 'points';
      readonly parentPoint: number;
      readonly childPoint: number;
    };

export type ComponentData = {
  readonly glyphIndex: number;
  readonly flags: number;
  /**
   * The component's 2×2 transform [a, b, c, d], which maps (x, y) to
   * (a·x + c·y, b·x + d·y). It's [1, 0, 0, 1] when the component isn't
   * scaled.
   */
  readonly transform: readonly [number, number, number, number];
  readonly offset: ComponentOffset;
  /** True if the offset is transformed too (SCALED_COMPONENT_OFFSET). */
  readonly scaledOffset: boolean;
};

export type CompositeGlyphData = GlyphBounds & {
  readonly kind: 'composite';
  readonly components: readonly ComponentData[];
};

/** A glyph with no outline, such as a space. */
export type EmptyGlyphData = { readonly kind: 'empty' };

export type GlyphData = SimpleGlyphData | CompositeGlyphData | EmptyGlyphData;

/** A glyph's contours with any components resolved, in font units. */
export type Outline = {
  readonly points: readonly GlyphPoint[];
  readonly endPtsOfContours: readonly number[];
};

// Simple glyph flags.
const ON_CURVE_POINT = 0x01;
const X_SHORT_VECTOR = 0x02;
const Y_SHORT_VECTOR = 0x04;
const REPEAT_FLAG = 0x08;
const X_IS_SAME_OR_POSITIVE_X_SHORT_VECTOR = 0x10;
const Y_IS_SAME_OR_POSITIVE_Y_SHORT_VECTOR = 0x20;

// Composite glyph flags.
const ARG_1_AND_2_ARE_WORDS = 0x0001;
const ARGS_ARE_XY_VALUES = 0x0002;
const WE_HAVE_A_SCALE = 0x0008;
const MORE_COMPONENTS = 0x0020;
const WE_HAVE_AN_X_AND_Y_SCALE = 0x0040;
const WE_HAVE_A_TWO_BY_TWO = 0x0080;
const SCALED_COMPONENT_OFFSET = 0x0800;
const UNSCALED_COMPONENT_OFFSET = 0x1000;

// How deeply composites may nest. Fonts nest a few levels at most; this
// stops a malformed font from recursing without end. The OpenType spec sets
// no limit, so this matches HarfBuzz's HB_MAX_NESTING_LEVEL, from
// https://github.com/harfbuzz/harfbuzz/blob/main/src/hb-limits.hh.
const MAX_COMPONENT_DEPTH = 64;

const parseSimpleGlyph = (
  view: DataView,
  offset: number,
  numberOfContours: number,
  bounds: GlyphBounds,
): SimpleGlyphData => {
  let pos = offset + 10;
  const endPtsOfContours: number[] = [];
  for (let i = 0; i < numberOfContours; i++) {
    endPtsOfContours.push(view.getUint16(pos));
    pos += 2;
  }
  const numPoints =
    numberOfContours > 0 ? endPtsOfContours[numberOfContours - 1] + 1 : 0;
  const instructionLength = view.getUint16(pos);
  pos += 2 + instructionLength; // Hinting instructions aren't used.

  const flags: number[] = [];
  while (flags.length < numPoints) {
    const flag = view.getUint8(pos++);
    flags.push(flag);
    if (flag & REPEAT_FLAG) {
      const repeats = view.getUint8(pos++);
      for (let i = 0; i < repeats; i++) {
        flags.push(flag);
      }
    }
  }
  if (flags.length > numPoints) {
    throw new Error('Invalid glyph: its flags repeat past its last point');
  }

  // Each coordinate is a delta from the previous point's.
  const readCoordinates = (shortFlag: number, sameFlag: number): number[] => {
    const values: number[] = [];
    let value = 0;
    for (const flag of flags) {
      if (flag & shortFlag) {
        const delta = view.getUint8(pos++);
        value += flag & sameFlag ? delta : -delta;
      } else if (!(flag & sameFlag)) {
        value += view.getInt16(pos);
        pos += 2;
      }
      values.push(value);
    }
    return values;
  };
  const xs = readCoordinates(
    X_SHORT_VECTOR,
    X_IS_SAME_OR_POSITIVE_X_SHORT_VECTOR,
  );
  const ys = readCoordinates(
    Y_SHORT_VECTOR,
    Y_IS_SAME_OR_POSITIVE_Y_SHORT_VECTOR,
  );

  return {
    kind: 'simple',
    ...bounds,
    endPtsOfContours,
    points: flags.map((flag, i) => ({
      x: xs[i],
      y: ys[i],
      onCurve: (flag & ON_CURVE_POINT) !== 0,
    })),
  };
};

const parseCompositeGlyph = (
  view: DataView,
  offset: number,
  bounds: GlyphBounds,
): CompositeGlyphData => {
  const f2dot14 = (at: number): number => view.getInt16(at) / 16384;
  const components: ComponentData[] = [];
  let pos = offset + 10;
  let flags: number;
  do {
    flags = view.getUint16(pos);
    const glyphIndex = view.getUint16(pos + 2);
    pos += 4;

    const xy = (flags & ARGS_ARE_XY_VALUES) !== 0;
    let arg1: number;
    let arg2: number;
    if (flags & ARG_1_AND_2_ARE_WORDS) {
      arg1 = xy ? view.getInt16(pos) : view.getUint16(pos);
      arg2 = xy ? view.getInt16(pos + 2) : view.getUint16(pos + 2);
      pos += 4;
    } else {
      arg1 = xy ? view.getInt8(pos) : view.getUint8(pos);
      arg2 = xy ? view.getInt8(pos + 1) : view.getUint8(pos + 1);
      pos += 2;
    }

    let transform: [number, number, number, number] = [1, 0, 0, 1];
    if (flags & WE_HAVE_A_SCALE) {
      const scale = f2dot14(pos);
      transform = [scale, 0, 0, scale];
      pos += 2;
    } else if (flags & WE_HAVE_AN_X_AND_Y_SCALE) {
      transform = [f2dot14(pos), 0, 0, f2dot14(pos + 2)];
      pos += 4;
    } else if (flags & WE_HAVE_A_TWO_BY_TWO) {
      transform = [
        f2dot14(pos),
        f2dot14(pos + 2),
        f2dot14(pos + 4),
        f2dot14(pos + 6),
      ];
      pos += 8;
    }

    components.push({
      glyphIndex,
      flags,
      transform,
      offset: xy
        ? { kind: 'xy', dx: arg1, dy: arg2 }
        : { kind: 'points', parentPoint: arg1, childPoint: arg2 },
      // fontTools and FreeType default to unscaled offsets, as Microsoft's
      // rasterizer does, unless the font asks otherwise.
      scaledOffset:
        (flags & SCALED_COMPONENT_OFFSET) !== 0 &&
        (flags & UNSCALED_COMPONENT_OFFSET) === 0,
    });
  } while (flags & MORE_COMPONENTS);
  // Any instructions after the last component aren't used.

  return { kind: 'composite', ...bounds, components };
};

/**
 * Parses one glyph's data, which starts at `offset` in `view` (the `glyf`
 * table) and is `length` bytes long, as `loca` gives them.
 */
export const parseGlyphData = (
  view: DataView,
  offset: number,
  length: number,
): GlyphData => {
  if (length === 0) {
    return { kind: 'empty' };
  }
  const numberOfContours = view.getInt16(offset);
  const bounds: GlyphBounds = {
    xMin: view.getInt16(offset + 2),
    yMin: view.getInt16(offset + 4),
    xMax: view.getInt16(offset + 6),
    yMax: view.getInt16(offset + 8),
  };
  return numberOfContours >= 0
    ? parseSimpleGlyph(view, offset, numberOfContours, bounds)
    : parseCompositeGlyph(view, offset, bounds);
};

const applyTransform = (
  [a, b, c, d]: readonly [number, number, number, number],
  x: number,
  y: number,
): [number, number] => [a * x + c * y, b * x + d * y];

/**
 * Builds a composite glyph's outline from its components' outlines. For
 * each component, `getChildOutline` returns the outline of the glyph it
 * uses, and `getOffset` returns its x and y offset (for components placed by
 * an offset rather than by matching points). The variable-font code passes
 * varied outlines and offsets; `resolveOutline` passes the font's own.
 */
export const combineComponents = (
  glyphID: number,
  data: CompositeGlyphData,
  getChildOutline: (component: ComponentData) => Outline,
  getOffset: (
    offset: Extract<ComponentOffset, { kind: 'xy' }>,
    index: number,
  ) => readonly [number, number],
): Outline => {
  const points: GlyphPoint[] = [];
  const endPtsOfContours: number[] = [];
  data.components.forEach((component, index) => {
    const child = getChildOutline(component);
    const transformed = child.points.map((point) => {
      const [x, y] = applyTransform(component.transform, point.x, point.y);
      return { x, y, onCurve: point.onCurve };
    });

    let dx: number;
    let dy: number;
    const { offset } = component;
    if (offset.kind === 'xy') {
      const [x, y] = getOffset(offset, index);
      [dx, dy] = component.scaledOffset
        ? applyTransform(component.transform, x, y)
        : [x, y];
    } else {
      const parent = points[offset.parentPoint];
      const childPoint = transformed[offset.childPoint];
      if (!parent || !childPoint) {
        throw new Error(
          `Glyph ${glyphID} matches a point that doesn't exist in component ${component.glyphIndex}`,
        );
      }
      dx = parent.x - childPoint.x;
      dy = parent.y - childPoint.y;
    }

    const base = points.length;
    for (const point of transformed) {
      points.push({ x: point.x + dx, y: point.y + dy, onCurve: point.onCurve });
    }
    for (const end of child.endPtsOfContours) {
      endPtsOfContours.push(base + end);
    }
  });
  return { points, endPtsOfContours };
};

/**
 * Throws if resolving `glyphID` would loop, because it's already among the
 * glyphs being resolved (`path`, outermost first), or would nest components
 * deeper than a font could reasonably need.
 */
export const checkComponentPath = (
  glyphID: number,
  path: readonly number[],
): void => {
  if (path.includes(glyphID)) {
    throw new Error(`Glyph ${glyphID} uses itself as a component`);
  }
  if (path.length > MAX_COMPONENT_DEPTH) {
    throw new Error(
      `Glyph ${glyphID} nests components more than ${MAX_COMPONENT_DEPTH} deep`,
    );
  }
};

/**
 * Returns a glyph's outline with its components, and theirs, resolved into
 * plain contours. `getGlyphData` returns a glyph's data by glyph ID.
 *
 * `cache` keeps each glyph's resolved outline, so a glyph used by several
 * components, or several glyphs, is only resolved once. Without it, a deep
 * chain of glyphs that each use the next one twice would take exponential
 * time. Pass the same map to later calls to share the work. `path` is the
 * glyphs being resolved, outermost first, for catching a glyph that uses
 * itself.
 */
export const resolveOutline = (
  getGlyphData: (glyphID: number) => GlyphData,
  glyphID: number,
  cache: Map<number, Outline> = new Map(),
  path: readonly number[] = [],
): Outline => {
  const cached = cache.get(glyphID);
  if (cached) {
    return cached;
  }
  checkComponentPath(glyphID, path);
  const data = getGlyphData(glyphID);
  const outline =
    data.kind === 'composite'
      ? combineComponents(
          glyphID,
          data,
          (component) =>
            resolveOutline(getGlyphData, component.glyphIndex, cache, [
              ...path,
              glyphID,
            ]),
          ({ dx, dy }) => [dx, dy],
        )
      : data.kind === 'simple'
        ? data
        : { points: [], endPtsOfContours: [] };
  cache.set(glyphID, outline);
  return outline;
};

const midpoint = (p: GlyphPoint, q: GlyphPoint): GlyphPoint => ({
  x: (p.x + q.x) / 2,
  y: (p.y + q.y) / 2,
  onCurve: true,
});

/**
 * Turns an outline's contours into a Path of M, L, Q and Z commands. Two
 * off-curve points in a row have an on-curve point implied halfway between
 * them, and a contour may start with an off-curve point.
 */
export const outlineToPath = (outline: Outline): Path => {
  const path: Command[] = [];
  let start = 0;
  for (const end of outline.endPtsOfContours) {
    const contour = outline.points.slice(start, end + 1);
    start = end + 1;
    // A single point is an anchor, not something drawn.
    if (contour.length < 2) {
      continue;
    }

    // Start at an on-curve point, or, if there are none, at the point
    // implied between the last and first.
    const firstOn = contour.findIndex((point) => point.onCurve);
    const startPoint =
      firstOn >= 0
        ? contour[firstOn]
        : midpoint(contour[contour.length - 1], contour[0]);
    const rest =
      firstOn >= 0
        ? [...contour.slice(firstOn + 1), ...contour.slice(0, firstOn)]
        : contour;

    path.push({ type: 'M', x: startPoint.x, y: startPoint.y });
    let control: GlyphPoint | null = null;
    const points = [...rest, startPoint];
    for (const [i, point] of points.entries()) {
      if (point.onCurve) {
        if (control) {
          path.push({
            type: 'Q',
            x1: control.x,
            y1: control.y,
            x: point.x,
            y: point.y,
          });
        } else if (i < points.length - 1) {
          // A straight line back to the start is left to Z, as fontTools
          // and FreeType do.
          path.push({ type: 'L', x: point.x, y: point.y });
        }
        control = null;
      } else {
        if (control) {
          const implied = midpoint(control, point);
          path.push({
            type: 'Q',
            x1: control.x,
            y1: control.y,
            x: implied.x,
            y: implied.y,
          });
        }
        control = point;
      }
    }
    path.push({ type: 'Z' });
  }
  return path;
};
