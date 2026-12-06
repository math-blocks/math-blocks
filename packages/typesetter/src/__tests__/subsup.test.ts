// Where superscripts and subscripts sit relative to their base.
import fs from 'fs';
import path from 'path';
import { Blob } from 'buffer';

import * as Editor from '@math-blocks/editor';
import { getFontData, parse } from '@math-blocks/opentype';
import type { Mutable } from 'utility-types';

import * as Layout from '../layout';
import { typeset } from '../typeset';
import { typesetSubsup } from '../typesetters/subsup';
import { getMathItalicChar } from '../typesetters/atom';
import { MathStyle, RenderMode } from '../enums';

import type { FontData } from '@math-blocks/opentype';
import type { Context, HBox, Node } from '../types';

const b = Editor.builders;

const ASSETS = path.join(__dirname, '../../../../assets');

const loadFontData = async (file: string): Promise<FontData> =>
  getFontData(
    await parse(new Blob([fs.readFileSync(path.join(ASSETS, file))])),
    file,
  );

const makeContext = (
  fontData: FontData,
  renderMode: RenderMode = RenderMode.Static,
): Context => ({
  fontData,
  baseFontSize: 64,
  mathStyle: MathStyle.Display,
  cramped: false,
  renderMode,
  operators: [],
});

// An empty box with the given dimensions.
const makeBox = (
  height: number,
  depth: number,
  context: Context,
): Mutable<HBox> => {
  const box: Mutable<HBox> = Layout.makeStaticHBox([], context);
  box.width = 10;
  box.height = height;
  box.depth = depth;
  return box;
};

// A script of the given height and depth, standing in for a typeset row.
const SCRIPT_HEIGHT = 20;
const SCRIPT_DEPTH = 2;
const typesetScript = (index: number, context: Context): HBox =>
  makeBox(SCRIPT_HEIGHT, SCRIPT_DEPTH, context);
const typesetNoScript = (): null => null;

const superscript = b.subsup(undefined, [b.char('2')]);
const subscript = b.subsup([b.char('1')], undefined);

// How far the superscript's baseline is above the base's baseline.
const supShift = (
  base: Node,
  context: Context,
  isLargeOperator = false,
): number => {
  const box = typesetSubsup(
    (index, childContext) =>
      index === 1 ? typesetScript(index, childContext) : typesetNoScript(),
    superscript,
    context,
    base,
    isLargeOperator,
  );
  return Layout.getHeight(box) - SCRIPT_HEIGHT;
};

// How far the subscript's baseline is below the base's baseline.
const subShift = (
  base: Node,
  context: Context,
  isLargeOperator = false,
): number => {
  const box = typesetSubsup(
    (index, childContext) =>
      index === 0 ? typesetScript(index, childContext) : typesetNoScript(),
    subscript,
    context,
    base,
    isLargeOperator,
  );
  return Layout.getDepth(box) - SCRIPT_DEPTH;
};

const glyph = (char: string, context: Context): Node =>
  Layout.makeGlyphForChar(
    /[a-z]/.test(char) ? getMathItalicChar(char) : char,
    context,
  );

describe('typesetSubsup', () => {
  const fonts = ['STIX2Math.otf', 'latinmodern-math.otf'];

  describe.each(fonts)('%s', (file) => {
    let fontData: FontData;
    let superscriptShiftUp: number;
    let subscriptShiftDown: number;
    let superscriptBaselineDropMax: number;
    let subscriptBaselineDropMin: number;

    beforeAll(async () => {
      fontData = await loadFontData(file);
      // The constants are the same in both render modes.
      const context = makeContext(fontData);
      const { constants } = fontData.font.math;
      superscriptShiftUp = Layout.getConstantValue(
        constants.superscriptShiftUp,
        context,
      );
      subscriptShiftDown = Layout.getConstantValue(
        constants.subscriptShiftDown,
        context,
      );
      superscriptBaselineDropMax = Layout.getConstantValue(
        constants.superscriptBaselineDropMax,
        context,
      );
      subscriptBaselineDropMin = Layout.getConstantValue(
        constants.subscriptBaselineDropMin,
        context,
      );
    });

    // Where scripts sit on a base they clear: a superscript at least
    // superscriptBaselineDropMax below its top, a subscript at least
    // subscriptBaselineDropMin below its bottom.
    const clearSupShift = (base: Node): number =>
      Math.max(
        superscriptShiftUp,
        Layout.getHeight(base) - superscriptBaselineDropMax,
      );
    const clearSubShift = (base: Node): number =>
      Math.max(
        subscriptShiftDown,
        Layout.getDepth(base) + subscriptBaselineDropMin,
      );

    // Letters with and without ascenders and descenders, and tall glyphs.
    const chars = ['a', 'b', 'g', 'f', 'x', ')', '1'];

    test('"b" has an ascender that would push a superscript up, and "g" a descender that would push a subscript down', () => {
      // Otherwise the tests below don't show anything.
      const context = makeContext(fontData);
      expect(clearSupShift(glyph('b', context))).toBeGreaterThan(
        superscriptShiftUp,
      );
      expect(clearSubShift(glyph('g', context))).toBeGreaterThan(
        subscriptShiftDown,
      );
    });

    // The editor typesets in dynamic mode. Scripts on a character sit at the
    // same height whatever the character, so typing doesn't move them.
    describe('single characters (dynamic)', () => {
      let context: Context;

      beforeAll(() => {
        context = makeContext(fontData, RenderMode.Dynamic);
      });

      test.each(chars)(
        'a superscript on "%s" sits at superscriptShiftUp',
        (char) => {
          expect(supShift(glyph(char, context), context)).toBeCloseTo(
            superscriptShiftUp,
          );
        },
      );

      test.each(chars)(
        'a subscript on "%s" sits at subscriptShiftDown',
        (char) => {
          expect(subShift(glyph(char, context), context)).toBeCloseTo(
            subscriptShiftDown,
          );
        },
      );

      test('a glyph padded with kerns, like an operator, counts as a single character', () => {
        const padded = Layout.makeStaticHBox(
          [
            Layout.makeKern(16),
            Layout.makeGlyphForChar('=', context),
            Layout.makeKern(16),
          ],
          context,
        );
        expect(supShift(padded, context)).toBeCloseTo(superscriptShiftUp);
        expect(subShift(padded, context)).toBeCloseTo(subscriptShiftDown);
      });

      test('a placeholder glyph counts as a single character', () => {
        const placeholder = Layout.makePlaceholderGlyph('θ', context);
        expect(supShift(placeholder, context)).toBeCloseTo(superscriptShiftUp);
      });

      test('operators that aren’t large, like + and −, are characters', () => {
        for (const char of ['+', '−', '=']) {
          expect(supShift(glyph(char, context), context)).toBeCloseTo(
            superscriptShiftUp,
          );
        }
      });
    });

    // Scripts clear a character's ascender or descender in static mode.
    describe('single characters (static)', () => {
      let context: Context;

      beforeAll(() => {
        context = makeContext(fontData, RenderMode.Static);
      });

      test.each(chars)('a superscript clears "%s"', (char) => {
        const base = glyph(char, context);
        expect(supShift(base, context)).toBeCloseTo(clearSupShift(base));
      });

      test.each(chars)('a subscript clears "%s"', (char) => {
        const base = glyph(char, context);
        expect(subShift(base, context)).toBeCloseTo(clearSubShift(base));
      });

      test('an ascender pushes a superscript up, and a descender pushes a subscript down', () => {
        expect(supShift(glyph('b', context), context)).toBeGreaterThan(
          supShift(glyph('a', context), context),
        );
        expect(subShift(glyph('g', context), context)).toBeGreaterThan(
          subShift(glyph('a', context), context),
        );
      });
    });

    // Bases other than a character keep their scripts clear in both modes.
    describe.each([RenderMode.Static, RenderMode.Dynamic])(
      'compound bases (%s)',
      (renderMode) => {
        let context: Context;

        beforeAll(() => {
          context = makeContext(fontData, renderMode);
        });

        test('scripts clear a tall, deep base, like a fraction or a delimited group', () => {
          const base = makeBox(100, 60, context);
          expect(supShift(base, context)).toBeCloseTo(
            100 - superscriptBaselineDropMax,
          );
          expect(subShift(base, context)).toBeCloseTo(
            60 + subscriptBaselineDropMin,
          );
        });

        test('a short base still uses superscriptShiftUp and subscriptShiftDown', () => {
          const shortBase = makeBox(1, 0, context);
          expect(supShift(shortBase, context)).toBeCloseTo(superscriptShiftUp);
          expect(subShift(shortBase, context)).toBeCloseTo(subscriptShiftDown);
        });

        test('a vertical box, like a fraction, is a compound base', () => {
          // A glyph stacked on another, as in a fraction.
          const stack = Layout.makeVBox(
            10,
            glyph('a', context),
            [Layout.makeKern(10), glyph('b', context)],
            [],
            context,
          );
          expect(supShift(stack, context)).toBeCloseTo(clearSupShift(stack));
          expect(subShift(stack, context)).toBeCloseTo(clearSubShift(stack));
          // Otherwise this doesn't show anything.
          expect(clearSupShift(stack)).toBeGreaterThan(superscriptShiftUp);
        });

        test('a row of glyphs is a compound base', () => {
          const row = Layout.makeStaticHBox(
            [glyph('a', context), glyph('b', context)],
            context,
          );
          expect(supShift(row, context)).toBeCloseTo(clearSupShift(row));
        });

        // Parsing TeX such as \int_0^1 gives a plain ∫ followed by scripts,
        // so these don't come through the limits typesetter.
        test.each(['∫', '∑', '∬', '⋃'])(
          'a large operator glyph, "%s", keeps its scripts clear of its height and depth',
          (char) => {
            const operator = glyph(char, context);
            expect(supShift(operator, context)).toBeCloseTo(
              clearSupShift(operator),
            );
            expect(subShift(operator, context)).toBeCloseTo(
              clearSubShift(operator),
            );
          },
        );

        test('a large operator from the limits typesetter keeps its scripts clear', () => {
          const integral = glyph('∫', context);
          expect(supShift(integral, context, true)).toBeCloseTo(
            clearSupShift(integral),
          );
          expect(subShift(integral, context, true)).toBeCloseTo(
            clearSubShift(integral),
          );
        });
      },
    );

    const rootOf = (
      char: string,
      script: Editor.types.CharSubSup,
    ): Editor.types.CharRow => b.row([b.root(null, [b.char(char), script])]);

    describe('typeset (dynamic)', () => {
      let ctx: Context;

      beforeAll(() => {
        ctx = makeContext(fontData, RenderMode.Dynamic);
      });

      test('√(a²) and √(b²) have the same height', () => {
        const a = typeset(rootOf('a', superscript), ctx);
        const bScene = typeset(rootOf('b', superscript), ctx);
        expect(bScene.height).toBeCloseTo(a.height);
      });

      test('√(a₁) and √(g₁) have the same height', () => {
        const a = typeset(rootOf('a', subscript), ctx);
        const g = typeset(rootOf('g', subscript), ctx);
        expect(g.height).toBeCloseTo(a.height);
      });

      test('a² and b² have the same height with the cursor in the superscript', () => {
        const withCursor = (char: string): number => {
          const row = b.row([b.char(char), b.subsup(undefined, [b.char('2')])]);
          // The cursor after the 2, inside the superscript.
          const selection = Editor.SelectionUtils.makeSelection([1, 1], 1);
          return typeset(row, { ...ctx, selection }).height;
        };
        expect(withCursor('b')).toBeCloseTo(withCursor('a'));
      });
    });

    describe('the width of the scripts', () => {
      // The display-style integral, the size variant the limits typesetter
      // uses, and an italic f. Both have a large italic correction.
      const bases = (context: Context): [string, Node][] => {
        const { font } = context.fontData;
        const integralID = font.getGlyphID('\u222B');
        const variant =
          font.math.variants.getVertGlyphConstruction(integralID)
            ?.mathGlyphVariantRecords[1]?.variantGlyph ?? integralID;
        return [
          ['display ∫', Layout.makeGlyph('\u222B', variant, context, true)],
          ['italic f', glyph('f', context)],
        ];
      };

      const italicCorrectionOf = (base: Node, context: Context): number => {
        if (base.type !== 'Glyph') {
          throw new Error('Expected a glyph');
        }
        const { font } = context.fontData;
        const correction = font.math.glyphInfo.getItalicCorrection(
          base.glyphID,
        );
        return (
          ((correction?.value ?? 0) * Layout.fontSizeForContext(context)) /
          font.head.unitsPerEm
        );
      };

      // The width of the scripts on `base`, with a subscript and a
      // superscript of the given widths.
      const scriptsWidth = (
        base: Node,
        subWidth: number,
        supWidth: number,
        context: Context,
      ): number => {
        const script = (width: number): Mutable<HBox> => {
          const box = makeBox(SCRIPT_HEIGHT, SCRIPT_DEPTH, context);
          box.width = width;
          return box;
        };
        const box = typesetSubsup(
          (index) => script(index === 0 ? subWidth : supWidth),
          b.subsup([b.char('1')], [b.char('2')]),
          context,
          base,
          true,
        );
        return Layout.getWidth(box);
      };

      test('the base has an italic correction to shift the subscript by', () => {
        const context = makeContext(fontData);
        for (const [, base] of bases(context)) {
          expect(italicCorrectionOf(base, context)).toBeGreaterThan(0);
        }
      });

      test('a subscript wider than the superscript ends where its own box does, shifted left by the italic correction', () => {
        const context = makeContext(fontData);
        for (const [, base] of bases(context)) {
          const correction = italicCorrectionOf(base, context);
          expect(scriptsWidth(base, 100, 20, context)).toBeCloseTo(
            100 - correction,
          );
        }
      });

      test('a superscript wider than the shifted subscript sets the width', () => {
        const context = makeContext(fontData);
        for (const [, base] of bases(context)) {
          expect(scriptsWidth(base, 40, 60, context)).toBeCloseTo(60);
        }
      });

      test('a subscript narrower than the italic correction leaves no width', () => {
        const context = makeContext(fontData);
        const [, integral] = bases(context)[0];
        const correction = italicCorrectionOf(integral, context);
        expect(scriptsWidth(integral, correction / 2, 0, context)).toBe(0);
      });
    });

    describe('typeset (static)', () => {
      test('b² is taller than a², since the 2 clears the b', () => {
        const ctx = makeContext(fontData, RenderMode.Static);
        const squared = (char: string): number =>
          typeset(b.row([b.char(char), superscript]), ctx).height;
        expect(squared('b')).toBeGreaterThan(squared('a'));
      });
    });
  });
});
