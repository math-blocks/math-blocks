import type { Mutable } from 'utility-types';

import * as Layout from '../layout';
import { degreeClearance } from '../typesetters/root-clearance';
import { MathStyle, RenderMode } from '../enums';

import type { Font, FontData, GlyphMetrics, Path } from '@math-blocks/opentype';
import type { Context, Glyph, HBox, Node } from '../types';

// A fake font with 1000 units per em, used at a font size of 1000, so font
// units and layout units are the same.
const SURD = 1;
const DEGREE = 2;

const glyphs: Record<number, { path: Path; metrics: GlyphMetrics }> = {
  [SURD]: {
    // Two contours: a 100 × 100 square made of lines, and an arch made of a
    // quadratic curve whose highest point is (250, 150).
    path: [
      { type: 'M', x: 0, y: 0 },
      { type: 'L', x: 100, y: 0 },
      { type: 'L', x: 100, y: 100 },
      { type: 'L', x: 0, y: 100 },
      { type: 'Z' },
      { type: 'M', x: 200, y: 0 },
      { type: 'Q', x1: 250, y1: 300, x: 300, y: 0 },
      { type: 'Z' },
    ],
    metrics: {
      advance: 300,
      bearingX: 0,
      bearingY: 150,
      width: 300,
      height: 150,
    },
  },
  [DEGREE]: {
    // A 50 × 50 square sitting on the baseline.
    path: [],
    metrics: { advance: 50, bearingX: 0, bearingY: 50, width: 50, height: 50 },
  },
};

const font = {
  head: { unitsPerEm: 1000 },
  math: { constants: {} },
  getGlyph: (glyphID: number) => ({ ...glyphs[glyphID], name: '' }),
  getGlyphMetrics: (glyphID: number) => glyphs[glyphID].metrics,
} as unknown as Font;

const fontData: FontData = { font, fontFamily: 'Fake' };

const context: Context = {
  fontData,
  baseFontSize: 1000,
  mathStyle: MathStyle.Display,
  cramped: false,
  renderMode: RenderMode.Static,
  operators: [],
};

const surdBox = (node: Node): HBox => Layout.makeStaticHBox([node], context);
const degreeGlyph = (): Glyph => Layout.makeGlyph('d', DEGREE, context);

// How far a degree box has to be raised to clear the fake surd, with the
// degree's left edge at `x` and its baseline `raise` above the baseline.
const clearance = (
  degree: HBox,
  x: number,
  raise: number,
  surd: HBox = surdBox(Layout.makeGlyph('s', SURD, context)),
  gap = 0,
): number => degreeClearance(degree, x, -raise, surd, 0, 0, gap);

describe('degreeClearance', () => {
  const degree = Layout.makeStaticHBox([degreeGlyph()], context);

  test('returns 0 when the degree is above the surd', () => {
    expect(clearance(degree, 0, 120)).toBe(0);
  });

  test('raises the degree so that it clears the surd by the gap', () => {
    expect(clearance(degree, 0, 105, undefined, 10)).toBeCloseTo(5);
  });

  test('returns 0 when the surd has no ink under the degree', () => {
    expect(clearance(degree, 120, 0)).toBe(0);
  });

  test('follows curves in the outline', () => {
    // The arch's highest point is 150 at x = 250.
    expect(clearance(degree, 225, 100)).toBeCloseTo(50);
  });

  test('handles degrees with a cursor or a selection', () => {
    const withCursor = Layout.makeCursorHBox([degreeGlyph()], [], context);
    const withSelection = Layout.makeSelectionHBox(
      [],
      [degreeGlyph()],
      [],
      context,
    );
    expect(clearance(withCursor, 0, 90)).toBeCloseTo(10);
    expect(clearance(withSelection, 0, 90)).toBeCloseTo(10);
  });

  test('handles nested boxes, shifts and kerns', () => {
    const inner: Mutable<HBox> = Layout.makeStaticHBox(
      [degreeGlyph()],
      context,
    );
    inner.shift = 20; // down
    const nested = Layout.makeStaticHBox([Layout.makeKern(10), inner], context);
    expect(clearance(nested, 0, 105)).toBeCloseTo(15);
  });

  test('counts rules, vertical boxes and interpolated glyphs as boxes', () => {
    const rule = Layout.makeStaticHBox([Layout.makeHRule(10, 50)], context);
    expect(clearance(rule, 0, 100)).toBeCloseTo(5);

    const vbox = Layout.makeStaticHBox(
      [
        Layout.makeVBox(
          50,
          degreeGlyph(),
          [],
          [Layout.makeHRule(10, 50)],
          context,
        ),
      ],
      context,
    );
    expect(clearance(vbox, 0, 100)).toBeCloseTo(10);

    const interpolated = Layout.makeStaticHBox(
      [Layout.makeInterpolatedGlyph('d', DEGREE, DEGREE, 0.5, context)],
      context,
    );
    expect(clearance(interpolated, 0, 90)).toBeCloseTo(10);
  });

  test('uses the advance and depth of a placeholder in the degree', () => {
    const placeholder: Glyph = {
      ...degreeGlyph(),
      placeholder: {
        advance: 50,
        bearingX: 0,
        bearingY: 60,
        width: 50,
        height: 70,
      },
    };
    const box = Layout.makeStaticHBox([placeholder], context);
    // The placeholder reaches 10 below its baseline.
    expect(clearance(box, 0, 100)).toBeCloseTo(10);
  });

  test("counts an empty row's placeholder as the box inside its margins", () => {
    const placeholder: HBox = {
      ...Layout.makeStaticHBox([], context),
      width: 70,
      height: 60,
      depth: 10,
      emptyRowPlaceholder: { margin: 10 },
    };
    const box = Layout.makeStaticHBox([placeholder], context);
    // The box drawn inside the margins reaches 10 below the baseline, over
    // the square.
    expect(clearance(box, 0, 100)).toBeCloseTo(10);
    // The left margin reaches over the square, but the box drawn inside it
    // doesn't.
    expect(clearance(box, 95, 0)).toBe(0);
  });

  test('returns 0 when the surd has no outline', () => {
    const placeholderSurd: Glyph = {
      ...Layout.makeGlyph('s', SURD, context),
      placeholder: glyphs[SURD].metrics,
    };
    expect(clearance(degree, 0, 0, surdBox(placeholderSurd))).toBe(0);
    expect(clearance(degree, 0, 0, surdBox(Layout.makeKern(10)))).toBe(0);
    expect(clearance(degree, 0, 0, Layout.makeStaticHBox([], context))).toBe(0);
  });
});

// With a glyph stroke, each glyph's ink reaches half the stroke beyond its
// outline, and the outline is drawn half the stroke to the right. See
// https://github.com/math-blocks/math-blocks/issues/1009.
describe('degreeClearance with a glyph stroke', () => {
  // 0.02em at 1000 units per em is a 20-unit stroke: 10 units of ink beyond
  // each outline.
  const stroked: Context = { ...context, glyphStrokeWidth: 0.02 };
  const strokedSurd = (): HBox =>
    Layout.makeStaticHBox([Layout.makeGlyph('s', SURD, stroked)], stroked);
  const strokedDegree = (): HBox =>
    Layout.makeStaticHBox([Layout.makeGlyph('d', DEGREE, stroked)], stroked);
  const plainDegree = (): HBox =>
    Layout.makeStaticHBox([degreeGlyph()], context);

  test("keeps the degree's ink clear of the surd's ink", () => {
    // Without a stroke, a degree 100 above the baseline sits on the square's
    // top. With one, the square's ink reaches 110 and the degree's ink
    // reaches 10 below its baseline, so it has to go up another 20.
    expect(clearance(plainDegree(), 0, 100)).toBe(0);
    expect(clearance(strokedDegree(), 0, 100, strokedSurd())).toBeCloseTo(20);
  });

  test("counts surd ink beyond the side of the surd's outline", () => {
    // The square's outline is drawn from x = 10 to 110, and its ink reaches
    // x = 120, under a degree at x = 115. Without a stroke the square ends at
    // x = 100, clear of the degree.
    expect(clearance(plainDegree(), 115, 90)).toBe(0);
    expect(clearance(strokedDegree(), 115, 90, strokedSurd())).toBeCloseTo(30);
  });
});
