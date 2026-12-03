// The size of a large operator in display style, and where its limits go.
import fs from 'fs';
import path from 'path';
import { Blob } from 'buffer';

import * as Editor from '@math-blocks/editor';
import { getFontData, parse } from '@math-blocks/opentype';

import * as Layout from '../layout';
import { typeset } from '../typeset';
import { MathStyle, RenderMode } from '../enums';

import type { FontData } from '@math-blocks/opentype';
import type { Context, Glyph } from '../types';
import type { Node as SceneNode } from '../scene-graph';

const b = Editor.builders;

const ASSETS = path.join(__dirname, '../../../../assets');

const FONTS = [
  'STIX2Math.otf',
  'latinmodern-math.otf',
  'texgyrepagella-math.otf',
  'PennstanderMath-Regular.otf',
];

const fonts: Record<string, FontData> = {};

beforeAll(async () => {
  for (const file of FONTS) {
    fonts[file] = getFontData(
      await parse(new Blob([fs.readFileSync(path.join(ASSETS, file))])),
      file,
    );
  }
});

const makeContext = (
  fontData: FontData,
  options: {
    mathStyle?: MathStyle;
    renderMode?: RenderMode;
    fontSize?: number;
  } = {},
): Context => ({
  fontData,
  baseFontSize: options.fontSize ?? 64,
  mathStyle: options.mathStyle ?? MathStyle.Display,
  cramped: false,
  renderMode: options.renderMode ?? RenderMode.Static,
  operators: [],
});

// Each glyph in the scene with its baseline's position, y going down.
const glyphsOf = (
  node: SceneNode,
  x = 0,
  y = 0,
): { glyph: Glyph; x: number; y: number }[] => {
  switch (node.type) {
    case 'group':
      return node.children.flatMap((child) =>
        glyphsOf(child, x + node.x, y + node.y),
      );
    case 'char':
      return [{ glyph: node.glyph, x: x + node.x, y: y + node.y }];
    default:
      return [];
  }
};

const findGlyph = (
  row: Editor.types.CharRow,
  char: string,
  context: Context,
): { glyph: Glyph; x: number; y: number } => {
  const found = glyphsOf(typeset(row, context).content).find(
    (g) => g.glyph.char === char,
  );
  if (!found) {
    throw new Error(`No glyph for ${char}`);
  }
  return found;
};

// The glyph ID the display-style rule picks for `char`: the smallest size
// variant at least DisplayOperatorMinHeight tall, or the largest.
const displayVariant = (char: string, fontData: FontData): number => {
  const { font } = fontData;
  const glyphID = font.getGlyphID(char);
  const records =
    font.math.variants.getVertGlyphConstruction(glyphID)
      ?.mathGlyphVariantRecords ?? [];
  const minHeight =
    font.math.constants.displayOperatorMinHeight * font.head.unitsPerEm;
  const record =
    records.find((r) => r.advanceMeasurement >= minHeight) ??
    records[records.length - 1];
  return record?.variantGlyph ?? glyphID;
};

const SUM = '∑';
const PRODUCT = '∏';
const INTEGRAL = '∫';

const withLimits = (op: string): Editor.types.CharRow =>
  b.row([b.limits(b.char(op), [b.char('0')], [b.char('1')]), b.char('x')]);

describe('large operators in display style', () => {
  describe.each(FONTS)('%s', (file) => {
    test.each([SUM, PRODUCT, INTEGRAL])(
      '%s uses the size variant DisplayOperatorMinHeight picks',
      (op) => {
        const fontData = fonts[file];
        const { glyph } = findGlyph(withLimits(op), op, makeContext(fontData));
        const expected = displayVariant(op, fontData);
        expect(glyph.glyphID).toBe(expected);
        // It's larger than the base glyph.
        expect(expected).not.toBe(fontData.font.getGlyphID(op));
      },
    );

    test.each([SUM, PRODUCT, INTEGRAL])(
      '%s uses its base glyph in text style',
      (op) => {
        const fontData = fonts[file];
        const { glyph } = findGlyph(
          withLimits(op),
          op,
          makeContext(fontData, { mathStyle: MathStyle.Text }),
        );
        expect(glyph.glyphID).toBe(fontData.font.getGlyphID(op));
      },
    );
  });

  test('a TeX Gyre integral uses a variant taller than its second one', () => {
    // TeX Gyre Pagella's second ∫ variant is only 1.19em tall, shorter than
    // its DisplayOperatorMinHeight of 1.5em.
    const fontData = fonts['texgyrepagella-math.otf'];
    const { font } = fontData;
    const records =
      font.math.variants.getVertGlyphConstruction(font.getGlyphID(INTEGRAL))
        ?.mathGlyphVariantRecords ?? [];
    const { glyph } = findGlyph(
      withLimits(INTEGRAL),
      INTEGRAL,
      makeContext(fontData),
    );
    expect(glyph.glyphID).not.toBe(records[1].variantGlyph);
    const chosen = records.find((r) => r.variantGlyph === glyph.glyphID);
    expect(chosen?.advanceMeasurement).toBeGreaterThanOrEqual(
      font.math.constants.displayOperatorMinHeight * font.head.unitsPerEm,
    );
  });
});

describe('limits in display style', () => {
  // How far the limits' ink is from the operator's ink.
  const placement = (
    op: string,
    context: Context,
  ): {
    upperRise: number;
    upperGap: number;
    lowerDrop: number;
    lowerGap: number;
  } => {
    const row = b.row([
      b.limits(b.char(op), [b.char('0')], [b.char('1')]),
      b.char('x'),
    ]);
    const operator = findGlyph(row, op, context);
    const upper = findGlyph(row, '1', context);
    const lower = findGlyph(row, '0', context);
    const top = operator.y - Layout.getHeight(operator.glyph);
    const bottom = operator.y + Layout.getDepth(operator.glyph);
    return {
      upperRise: top - upper.y,
      upperGap: top - (upper.y + Layout.getDepth(upper.glyph)),
      lowerDrop: lower.y - bottom,
      lowerGap: lower.y - Layout.getHeight(lower.glyph) - bottom,
    };
  };

  describe.each(FONTS)('%s', (file) => {
    test.each([SUM, PRODUCT])(
      'the limits on %s follow the font’s limit constants',
      (op) => {
        const context = makeContext(fonts[file]);
        const { constants } = fonts[file].font.math;
        const value = (constant: number): number =>
          Layout.getConstantValue(constant, context);
        const { upperRise, upperGap, lowerDrop, lowerGap } = placement(
          op,
          context,
        );

        // Each limit is as close as both of its constants allow.
        expect(upperRise).toBeGreaterThanOrEqual(
          value(constants.upperLimitBaselineRiseMin) - 1e-6,
        );
        expect(upperGap).toBeGreaterThanOrEqual(
          value(constants.upperLimitGapMin) - 1e-6,
        );
        expect(
          Math.min(
            upperRise - value(constants.upperLimitBaselineRiseMin),
            upperGap - value(constants.upperLimitGapMin),
          ),
        ).toBeCloseTo(0, 6);

        expect(lowerDrop).toBeGreaterThanOrEqual(
          value(constants.lowerLimitBaselineDropMin) - 1e-6,
        );
        expect(lowerGap).toBeGreaterThanOrEqual(
          value(constants.lowerLimitGapMin) - 1e-6,
        );
        expect(
          Math.min(
            lowerDrop - value(constants.lowerLimitBaselineDropMin),
            lowerGap - value(constants.lowerLimitGapMin),
          ),
        ).toBeCloseTo(0, 6);
      },
    );

    test('the limits scale with the font size', () => {
      const small = placement(SUM, makeContext(fonts[file], { fontSize: 20 }));
      const large = placement(SUM, makeContext(fonts[file], { fontSize: 80 }));
      expect(large.upperGap).toBeCloseTo(small.upperGap * 4, 6);
      expect(large.lowerGap).toBeCloseTo(small.lowerGap * 4, 6);
    });

    test('the limits are in the same place in static and dynamic mode', () => {
      for (const op of [SUM, PRODUCT]) {
        const staticPlacement = placement(op, makeContext(fonts[file]));
        const dynamicPlacement = placement(
          op,
          makeContext(fonts[file], { renderMode: RenderMode.Dynamic }),
        );
        expect(dynamicPlacement.upperRise).toBeCloseTo(
          staticPlacement.upperRise,
          6,
        );
        expect(dynamicPlacement.lowerDrop).toBeCloseTo(
          staticPlacement.lowerDrop,
          6,
        );
      }
    });

    test('the limits on lim are in the same place in static and dynamic mode', () => {
      const lim = b.row([
        b.limits(b.row([b.char('l'), b.char('i'), b.char('m')]), [b.char('0')]),
        b.char('x'),
      ]);
      const lowerOffset = (context: Context): number =>
        findGlyph(lim, '0', context).y - findGlyph(lim, 'l', context).y;
      expect(
        lowerOffset(
          makeContext(fonts[file], { renderMode: RenderMode.Dynamic }),
        ),
      ).toBeCloseTo(lowerOffset(makeContext(fonts[file])), 6);
    });
  });
});
