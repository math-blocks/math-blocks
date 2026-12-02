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
    let context: Context;
    let superscriptShiftUp: number;
    let subscriptShiftDown: number;

    beforeAll(async () => {
      fontData = await loadFontData(file);
      context = makeContext(fontData);
      const { constants } = fontData.font.math;
      superscriptShiftUp = Layout.getConstantValue(
        constants.superscriptShiftUp,
        context,
      );
      subscriptShiftDown = Layout.getConstantValue(
        constants.subscriptShiftDown,
        context,
      );
    });

    describe('single-glyph bases', () => {
      // Letters with and without ascenders and descenders, and tall glyphs.
      const chars = ['a', 'b', 'g', 'f', 'x', ')', '1'];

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

      test('"b" has an ascender that would push a superscript up, and "g" a descender that would push a subscript down', () => {
        // Otherwise the tests above don't show anything.
        const { constants } = fontData.font.math;
        const drop = Layout.getConstantValue(
          constants.superscriptBaselineDropMax,
          context,
        );
        const subDrop = Layout.getConstantValue(
          constants.subscriptBaselineDropMin,
          context,
        );
        expect(Layout.getHeight(glyph('b', context)) - drop).toBeGreaterThan(
          superscriptShiftUp,
        );
        expect(Layout.getDepth(glyph('g', context)) + subDrop).toBeGreaterThan(
          subscriptShiftDown,
        );
      });

      test('a glyph padded with kerns, like an operator, counts as a single glyph', () => {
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

      test('a placeholder glyph counts as a single glyph', () => {
        const placeholder = Layout.makePlaceholderGlyph('θ', context);
        expect(supShift(placeholder, context)).toBeCloseTo(superscriptShiftUp);
      });
    });

    describe('compound bases', () => {
      // A tall, deep base, like a fraction or a delimited group.
      const tallBase = (): Node => makeBox(100, 60, context);

      test('a superscript clears a tall base by superscriptBaselineDropMax', () => {
        const drop = Layout.getConstantValue(
          fontData.font.math.constants.superscriptBaselineDropMax,
          context,
        );
        expect(supShift(tallBase(), context)).toBeCloseTo(100 - drop);
      });

      test('a subscript clears a deep base by subscriptBaselineDropMin', () => {
        const drop = Layout.getConstantValue(
          fontData.font.math.constants.subscriptBaselineDropMin,
          context,
        );
        expect(subShift(tallBase(), context)).toBeCloseTo(60 + drop);
      });

      test('a short base still uses superscriptShiftUp and subscriptShiftDown', () => {
        const shortBase = makeBox(1, 0, context);
        expect(supShift(shortBase, context)).toBeCloseTo(superscriptShiftUp);
        expect(subShift(shortBase, context)).toBeCloseTo(subscriptShiftDown);
      });

      // Parsing TeX such as \int_0^1 gives a plain ∫ followed by scripts, so
      // these don't come through the limits typesetter.
      test.each(['∫', '∑', '∬', '⋃'])(
        'a large operator glyph, "%s", keeps its scripts clear of its height and depth',
        (char) => {
          const operator = glyph(char, context);
          const { constants } = fontData.font.math;
          const drop = Layout.getConstantValue(
            constants.superscriptBaselineDropMax,
            context,
          );
          const subDrop = Layout.getConstantValue(
            constants.subscriptBaselineDropMin,
            context,
          );
          expect(supShift(operator, context)).toBeCloseTo(
            Math.max(superscriptShiftUp, Layout.getHeight(operator) - drop),
          );
          expect(subShift(operator, context)).toBeCloseTo(
            Math.max(subscriptShiftDown, Layout.getDepth(operator) + subDrop),
          );
        },
      );

      test('operators that aren’t large, like + and −, are characters', () => {
        for (const char of ['+', '−', '=']) {
          expect(supShift(glyph(char, context), context)).toBeCloseTo(
            superscriptShiftUp,
          );
        }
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
        const { constants } = fontData.font.math;
        const drop = Layout.getConstantValue(
          constants.superscriptBaselineDropMax,
          context,
        );
        const subDrop = Layout.getConstantValue(
          constants.subscriptBaselineDropMin,
          context,
        );
        expect(supShift(stack, context)).toBeCloseTo(
          Math.max(superscriptShiftUp, Layout.getHeight(stack) - drop),
        );
        expect(subShift(stack, context)).toBeCloseTo(
          Math.max(subscriptShiftDown, Layout.getDepth(stack) + subDrop),
        );
        // Otherwise this doesn't show anything.
        expect(Layout.getHeight(stack) - drop).toBeGreaterThan(
          superscriptShiftUp,
        );
      });

      test('a row of glyphs is a compound base', () => {
        const row = Layout.makeStaticHBox(
          [glyph('a', context), glyph('b', context)],
          context,
        );
        const drop = Layout.getConstantValue(
          fontData.font.math.constants.superscriptBaselineDropMax,
          context,
        );
        expect(supShift(row, context)).toBeCloseTo(
          Math.max(superscriptShiftUp, Layout.getHeight(row) - drop),
        );
      });

      test('a large operator such as ∫ keeps its scripts clear of its height and depth', () => {
        const integral = glyph('∫', context);
        const { constants } = fontData.font.math;
        const drop = Layout.getConstantValue(
          constants.superscriptBaselineDropMax,
          context,
        );
        const subDrop = Layout.getConstantValue(
          constants.subscriptBaselineDropMin,
          context,
        );
        expect(supShift(integral, context, true)).toBeCloseTo(
          Math.max(superscriptShiftUp, Layout.getHeight(integral) - drop),
        );
        expect(subShift(integral, context, true)).toBeCloseTo(
          Math.max(subscriptShiftDown, Layout.getDepth(integral) + subDrop),
        );
      });
    });

    describe.each([RenderMode.Static, RenderMode.Dynamic])(
      'typeset (%s)',
      (renderMode) => {
        const rootOf = (
          char: string,
          script: Editor.types.CharSubSup,
        ): Editor.types.CharRow =>
          b.row([b.root(null, [b.char(char), script])]);

        test('√(a²) and √(b²) have the same height', () => {
          const ctx = makeContext(fontData, renderMode);
          const a = typeset(rootOf('a', superscript), ctx);
          const bScene = typeset(rootOf('b', superscript), ctx);
          expect(bScene.height).toBeCloseTo(a.height);
        });

        test('√(a₁) and √(g₁) have the same height', () => {
          const ctx = makeContext(fontData, renderMode);
          const a = typeset(rootOf('a', subscript), ctx);
          const g = typeset(rootOf('g', subscript), ctx);
          expect(g.height).toBeCloseTo(a.height);
        });

        test('a² and b² have the same height with the cursor in the superscript', () => {
          const ctx = makeContext(fontData, renderMode);
          const withCursor = (char: string): number => {
            const row = b.row([
              b.char(char),
              b.subsup(undefined, [b.char('2')]),
            ]);
            // The cursor after the 2, inside the superscript.
            const selection = Editor.SelectionUtils.makeSelection([1, 1], 1);
            return typeset(row, { ...ctx, selection }).height;
          };
          expect(withCursor('b')).toBeCloseTo(withCursor('a'));
        });
      },
    );
  });
});
