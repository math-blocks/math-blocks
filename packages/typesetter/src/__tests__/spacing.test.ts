// Unicode spacing code points in a row, such as U+2009 thin space.
import fs from 'fs';
import path from 'path';
import { Blob } from 'buffer';

import * as Editor from '@math-blocks/editor';
import { getFontData, parse } from '@math-blocks/opentype';

import { typeset } from '../typeset';
import { glyphGroupsForRow } from '../glyph-groups';
import { findIntersections } from '../scene-graph';
import { getMathItalicChar } from '../typesetters/atom';
import { MathStyle, RenderMode } from '../enums';

import type { FontData } from '@math-blocks/opentype';
import type { Context } from '../types';
import type { Node as SceneNode } from '../scene-graph';

const b = Editor.builders;

const FONT_SIZE = 64;

let fontData: FontData;

beforeAll(async () => {
  const fontPath = path.join(__dirname, '../../../../assets/STIX2Math.otf');
  const font = await parse(new Blob([fs.readFileSync(fontPath)]));
  fontData = getFontData(font, 'STIX2');
});

const makeContext = (): Context => ({
  fontData,
  baseFontSize: FONT_SIZE,
  mathStyle: MathStyle.Display,
  cramped: false,
  renderMode: RenderMode.Static,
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

// The x of the last glyph for `char` in the scene for a row of `chars`.
const xOf = (chars: readonly string[], char: string): number => {
  const scene = typeset(b.row(chars.map((c) => b.char(c))), makeContext());
  const glyph = glyphXs(scene.content)
    .reverse()
    .find((g) => g.char === char);
  if (!glyph) {
    throw new Error(`No glyph for ${char}`);
  }
  return glyph.x;
};

const THIN_SPACE = '\u2009';
const EM_SPACE = '\u2003';
const NO_BREAK_SPACE = '\u00A0';

const A = getMathItalicChar('a');
const B = getMathItalicChar('b');

describe('Unicode spacing', () => {
  test.each([
    ['\u200A', 'hair space', 1 / 24],
    ['\u2009', 'thin space', 3 / 18],
    ['\u205F', 'medium mathematical space', 4 / 18],
    ['\u2004', 'three-per-em space', 1 / 3],
    ['\u2005', 'four-per-em space', 1 / 4],
    ['\u2006', 'six-per-em space', 1 / 6],
    ['\u2002', 'en space', 1 / 2],
    ['\u2003', 'em space', 1],
  ])('%s (%s) is %s em wide', (char, _name, width) => {
    const spaced = xOf(['a', char, 'b'], B) - xOf(['a', char, 'b'], A);
    const unspaced = xOf(['a', 'b'], B) - xOf(['a', 'b'], A);
    expect(spaced - unspaced).toBeCloseTo(width * FONT_SIZE, 6);
  });

  test("a no-break space is as wide as the font's space", () => {
    const { font } = fontData;
    const space = font.getGlyphMetrics(font.getGlyphID(' '));
    const spaced =
      xOf(['a', NO_BREAK_SPACE, 'b'], B) - xOf(['a', NO_BREAK_SPACE, 'b'], A);
    const unspaced = xOf(['a', 'b'], B) - xOf(['a', 'b'], A);
    expect(spaced - unspaced).toBeCloseTo(
      (space.advance / font.head.unitsPerEm) * FONT_SIZE,
      6,
    );
  });

  test('a no-break space is 1/4 em wide when the font has no space', () => {
    const { font } = fontData;
    const fontWithoutSpace = Object.create(font, {
      getGlyphID: {
        value: (char: string): number => {
          if (char === ' ') {
            throw new Error('No glyph for the space');
          }
          return font.getGlyphID(char);
        },
      },
    });
    const context: Context = {
      ...makeContext(),
      fontData: { ...fontData, font: fontWithoutSpace },
    };
    const width = (chars: readonly string[]): number =>
      typeset(b.row(chars.map((c) => b.char(c))), context).content.bounds.width;
    expect(width(['a', NO_BREAK_SPACE, 'b']) - width(['a', 'b'])).toBeCloseTo(
      FONT_SIZE / 4,
      6,
    );
  });

  test('a space draws no glyph', () => {
    const scene = typeset(
      b.row([b.char('a'), b.char(EM_SPACE), b.char('b')]),
      makeContext(),
    );
    expect(glyphXs(scene.content).map((g) => g.char)).toEqual([A, B]);
  });

  // The left edge and width of the hitbox for the node with `id`, from the
  // left edge of the scene.
  const hitboxOf = (
    node: SceneNode,
    id: number,
    offset = 0,
  ): { x: number; width: number } | undefined => {
    if (node.type !== 'group') {
      return undefined;
    }
    const x = offset + node.x;
    if (node.id === id) {
      return { x, width: node.bounds.width };
    }
    for (const child of node.children) {
      const found = hitboxOf(child, id, x);
      if (found) {
        return found;
      }
    }
    return undefined;
  };

  // A space anywhere in a row, including first or alone, gets its own box
  // with its id, and a click in the middle of it lands on it.
  describe.each([
    ['first in the row', [EM_SPACE, 'a', 'b'], 0],
    ['between two letters', ['a', EM_SPACE, 'b'], 1],
    ['last in the row', ['a', 'b', EM_SPACE], 2],
    ['alone in the row', [EM_SPACE], 0],
  ])('a space %s', (_name, chars, index) => {
    const makeRow = (): {
      row: Editor.types.CharRow;
      space: Editor.types.CharAtom;
    } => {
      const nodes = chars.map((c) => b.char(c));
      return { row: b.row(nodes), space: nodes[index] };
    };

    test('has a box as wide as the space, with its id', () => {
      const { row, space } = makeRow();
      const scene = typeset(row, makeContext());
      expect(hitboxOf(scene.hitboxes, space.id)?.width).toBeCloseTo(
        FONT_SIZE,
        6,
      );
    });

    test('is where a click in the middle of it lands', () => {
      const { row, space } = makeRow();
      const scene = typeset(row, makeContext());
      const box = hitboxOf(scene.hitboxes, space.id);
      if (!box) {
        throw new Error('No hitbox for the space');
      }
      // Halfway across the space, on the baseline.
      const point = { x: box.x + box.width / 2, y: scene.content.y };
      expect(findIntersections(point, scene.hitboxes)).toContainEqual(
        expect.objectContaining({ type: 'content', id: space.id }),
      );
    });
  });

  test('a minus after a space at the start of a row is unary', () => {
    // A thin space before the minus in `\,-1` doesn't make it binary, so
    // the minus gets no space around it.
    const minus = '\u2212';
    const withSpace =
      xOf([THIN_SPACE, minus, '1'], '1') - xOf([THIN_SPACE, minus, '1'], minus);
    const without = xOf([minus, '1'], '1') - xOf([minus, '1'], minus);
    expect(withSpace).toBeCloseTo(without, 6);
  });

  test("a space doesn't make a minus after a relation binary", () => {
    // In `x=\,-1` the minus is still unary, so it gets no space around it.
    const minus = '−';
    const withSpace =
      xOf(['x', '=', THIN_SPACE, minus, '1'], '1') -
      xOf(['x', '=', THIN_SPACE, minus, '1'], '=');
    const without =
      xOf(['x', '=', minus, '1'], '1') - xOf(['x', '=', minus, '1'], '=');
    expect(withSpace - without).toBeCloseTo((3 / 18) * FONT_SIZE, 6);
  });

  test('a space needs no glyph groups', () => {
    expect(glyphGroupsForRow(b.row([b.char(THIN_SPACE)]))).toEqual([]);
  });
});
