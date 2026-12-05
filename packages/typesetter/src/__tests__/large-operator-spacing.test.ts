// The space after a large operator, such as ∑, which TeX typesets as an Op
// atom.
import fs from 'fs';
import path from 'path';
import { Blob } from 'buffer';

import * as Editor from '@math-blocks/editor';
import { getFontData, parse } from '@math-blocks/opentype';

import * as Layout from '../layout';
import { typeset } from '../typeset';
import { getMathItalicChar } from '../typesetters/atom';
import { MathStyle, RenderMode } from '../enums';

import type { FontData } from '@math-blocks/opentype';
import type { Context } from '../types';
import type { Node as SceneNode } from '../scene-graph';

const b = Editor.builders;

const FONT_SIZE = 64;
// TeX's thin space, 3mu, where a mu is 1/18 of an em.
const THIN_SPACE = (3 * FONT_SIZE) / 18;

let fontData: FontData;

beforeAll(async () => {
  const fontPath = path.join(__dirname, '../../../../assets/STIX2Math.otf');
  const font = await parse(new Blob([fs.readFileSync(fontPath)]));
  fontData = getFontData(font, 'STIX2');
});

const makeContext = (
  mathStyle: MathStyle,
  renderMode: RenderMode = RenderMode.Static,
): Context => ({
  fontData,
  baseFontSize: FONT_SIZE,
  mathStyle,
  cramped: false,
  renderMode,
  operators: [],
});

// The x of each glyph in the scene, from the left edge of the scene, in the
// order they're drawn.
const glyphXs = (
  node: SceneNode,
  offset = 0,
): { char: string | undefined; x: number }[] => {
  switch (node.type) {
    case 'group':
      return node.children.flatMap((child) => glyphXs(child, offset + node.x));
    case 'char':
      return [{ char: node.glyph.char, x: offset + node.x }];
    default:
      return [];
  }
};

// The x of the last `char` glyph in `row`'s scene.
const xOf = (
  row: Editor.types.CharRow,
  char: string,
  context: Context,
): number => {
  const scene = typeset(row, context);
  const glyph = glyphXs(scene.content)
    .reverse()
    .find((g) => g.char === char);
  if (!glyph) {
    throw new Error(`No glyph for ${char}`);
  }
  return glyph.x;
};

// The space between the end of `operator` and the start of `next`, when `next`
// follows the operator in a row. `char` is the last glyph in `next`.
const spaceAfter = (
  operator: Editor.types.CharNode[],
  next: Editor.types.CharNode,
  char: string,
  context: Context,
): number => {
  const operatorWidth = typeset(b.row(operator), context).content.bounds.width;
  const together = xOf(b.row([...operator, next]), char, context);
  const alone = xOf(b.row([next]), char, context);
  return together - operatorWidth - alone;
};

const x = (): Editor.types.CharAtom => b.char('x');
const X = getMathItalicChar('x');

const sumWithLimits = (): Editor.types.CharNode[] => [
  b.limits(b.char('∑'), [b.char('i')], [b.char('n')]),
];

describe('space after a large operator', () => {
  describe.each([
    ['display', MathStyle.Display],
    ['text', MathStyle.Text],
  ])('in %s style', (_, mathStyle) => {
    test.each([
      ['∑ with limits', sumWithLimits],
      ['∑ without limits', () => [b.char('∑')]],
      ['∑ with scripts', () => [b.char('∑'), b.subsup([b.char('i')])]],
      [
        '∫ with limits',
        () => [b.limits(b.char('∫'), [b.char('0')], [b.char('1')])],
      ],
      [
        '∏ with limits',
        () => [b.limits(b.char('∏'), [b.char('i')], [b.char('n')])],
      ],
    ])('%s is followed by a thin space before a letter', (_, operator) => {
      const context = makeContext(mathStyle);
      expect(spaceAfter(operator(), x(), X, context)).toBeCloseTo(
        THIN_SPACE,
        6,
      );
    });

    test('∑ is followed by a thin space before a fraction', () => {
      const context = makeContext(mathStyle);
      const frac = b.frac([b.char('1')], [b.char('n')]);
      expect(spaceAfter(sumWithLimits(), frac, '1', context)).toBeCloseTo(
        THIN_SPACE,
        6,
      );
    });

    test('∑ is followed by a thin space before another ∑', () => {
      const context = makeContext(mathStyle);
      expect(spaceAfter([b.char('∑')], b.char('∑'), '∑', context)).toBeCloseTo(
        THIN_SPACE,
        6,
      );
    });

    test('∑ is followed by no space before an opening parenthesis', () => {
      const context = makeContext(mathStyle);
      expect(spaceAfter(sumWithLimits(), b.char('('), '(', context)).toBe(0);
    });

    test('a minus sign after ∑ is unary, with a thin space before it', () => {
      const context = makeContext(mathStyle);
      for (const operator of [sumWithLimits(), [b.char('∑')]]) {
        expect(spaceAfter(operator, b.char('−'), '−', context)).toBeCloseTo(
          THIN_SPACE,
          6,
        );
      }
    });

    test('a relation after ∑ keeps its own space and gets no more', () => {
      const context = makeContext(mathStyle);
      // The relation's own space is in its box, so it isn't counted here.
      expect(
        spaceAfter(sumWithLimits(), b.char('='), '=', context),
      ).toBeCloseTo(0, 6);
    });

    test('the space is the same in dynamic mode', () => {
      const context = makeContext(mathStyle, RenderMode.Dynamic);
      expect(spaceAfter(sumWithLimits(), x(), X, context)).toBeCloseTo(
        THIN_SPACE,
        6,
      );
    });
  });

  describe('in script style', () => {
    test('∑ is followed by a thin space before a letter', () => {
      const context = makeContext(MathStyle.Script);
      const scriptSize = Layout.fontSizeForContext(context);
      expect(scriptSize).toBeLessThan(FONT_SIZE);
      expect(spaceAfter([b.char('∑')], x(), X, context)).toBeCloseTo(
        (3 * scriptSize) / 18,
        6,
      );
    });

    test('∑ is followed by no space before a fraction', () => {
      const context = makeContext(MathStyle.Script);
      const frac = b.frac([b.char('1')], [b.char('n')]);
      expect(spaceAfter([b.char('∑')], frac, '1', context)).toBeCloseTo(0, 6);
    });
  });
});
