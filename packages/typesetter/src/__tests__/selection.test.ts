import fs from 'fs';
import path from 'path';
import { Blob } from 'buffer';

import * as Editor from '@math-blocks/editor';
import { getFontData, parse } from '@math-blocks/opentype';

import * as Layout from '../layout';
import { MathStyle, RenderMode } from '../enums';
import { typeset } from '../typeset';
import type { Options } from '../typeset';

import type { FontData } from '@math-blocks/opentype';
import type { Context } from '../types';
import type { Node, Scene } from '../scene-graph';

const b = Editor.builders;
const chars = (text: string): Editor.types.CharAtom[] =>
  [...text].map((c) => b.char(c));

type Box = {
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
};

type GlyphBox = Box & { readonly char: string };

let fontData: FontData | null = null;

const loadFontData = async (): Promise<FontData> => {
  if (!fontData) {
    const fontPath = path.join(__dirname, '../../../../assets/STIX2Math.otf');
    const font = await parse(new Blob([fs.readFileSync(fontPath)]));
    fontData = getFontData(font, 'STIX2');
  }
  return fontData;
};

const FONT_SIZE = 64;

const typesetWithSelection = async (
  row: Editor.types.CharRow,
  selection: Editor.Selection,
  options: Options = {},
): Promise<Scene> => {
  const context: Context = {
    fontData: await loadFontData(),
    baseFontSize: FONT_SIZE,
    mathStyle: MathStyle.Display,
    renderMode: RenderMode.Dynamic,
    cramped: false,
    operators: [],
    selection,
  };
  return typeset(row, context, options);
};

// Walks the scene graph and calls `visit` on each node with its position
// relative to the scene's origin.
const walk = (
  node: Node,
  origin: { readonly x: number; readonly y: number },
  visit: (node: Node, x: number, y: number) => void,
): void => {
  visit(node, origin.x, origin.y);
  if (node.type === 'group') {
    const childOrigin = { x: origin.x + node.x, y: origin.y + node.y };
    for (const child of node.children) {
      walk(child, childOrigin, visit);
    }
  }
};

/** Returns the selection highlight rectangles, in scene coordinates. */
const getHighlights = (scene: Scene): Box[] => {
  const boxes: Box[] = [];
  walk(scene.selection, { x: 0, y: 0 }, (node, x, y) => {
    if (node.type === 'rect' && node.fill === 'Highlight') {
      boxes.push({
        left: x + node.x,
        right: x + node.x + node.width,
        top: y + node.y,
        bottom: y + node.y + node.height,
      });
    }
  });
  return boxes;
};

/** Returns the bounding box of each glyph, in scene coordinates. */
const getGlyphs = (scene: Scene): GlyphBox[] => {
  const boxes: GlyphBox[] = [];
  walk(scene.content, { x: 0, y: 0 }, (node, x, y) => {
    if (node.type === 'char') {
      boxes.push({
        // Letters are drawn as math italic characters, e.g. '𝑦' for 'y'.
        char: (node.glyph.char ?? '').normalize('NFKC'),
        left: x + node.x,
        right: x + node.x + node.width,
        top: y + node.y - Layout.getHeight(node.glyph),
        bottom: y + node.y + Layout.getDepth(node.glyph),
      });
    }
  });
  return boxes;
};

const getGlyph = (scene: Scene, char: string, index = 0): GlyphBox => {
  const glyph = getGlyphs(scene).filter((g) => g.char === char)[index];
  if (!glyph) {
    throw new Error(`No glyph for '${char}'`);
  }
  return glyph;
};

const EPSILON = 1e-6;

const expectToContain = (outer: Box, inner: Box): void => {
  expect(outer.left).toBeLessThanOrEqual(inner.left + EPSILON);
  expect(outer.right).toBeGreaterThanOrEqual(inner.right - EPSILON);
  expect(outer.top).toBeLessThanOrEqual(inner.top + EPSILON);
  expect(outer.bottom).toBeGreaterThanOrEqual(inner.bottom - EPSILON);
};

const getSingleHighlight = (scene: Scene): Box => {
  const highlights = getHighlights(scene);
  expect(highlights).toHaveLength(1);
  return highlights[0];
};

describe('selection highlight', () => {
  test('no highlight is drawn when the selection is collapsed', async () => {
    const scene = await typesetWithSelection(
      b.row(chars('x+y')),
      Editor.SelectionUtils.makeSelection([], 1),
    );
    expect(getHighlights(scene)).toEqual([]);
  });

  test('a selection in a row of short content is one rectangle', async () => {
    const scene = await typesetWithSelection(
      b.row(chars('2x+5')),
      Editor.SelectionUtils.makeRangeSelection([], 0, [], 4),
    );
    const highlight = getSingleHighlight(scene);

    for (const glyph of getGlyphs(scene)) {
      expectToContain(highlight, glyph);
    }
    expect(highlight.left).toBeCloseTo(getGlyph(scene, '2').left);
    expect(highlight.right).toBeCloseTo(getGlyph(scene, '5').right);
  });

  test('a selection spanning tall and short content is one rectangle covering all of it', async () => {
    // y + 1/2 + z
    const row = b.row([
      ...chars('y+'),
      b.frac(chars('1'), chars('2')),
      ...chars('+z'),
    ]);
    const scene = await typesetWithSelection(
      row,
      Editor.SelectionUtils.makeRangeSelection([], 0, [], 5),
    );
    const highlight = getSingleHighlight(scene);

    for (const glyph of getGlyphs(scene)) {
      expectToContain(highlight, glyph);
    }
    expect(highlight.left).toBeCloseTo(getGlyph(scene, 'y').left);
    expect(highlight.right).toBeCloseTo(getGlyph(scene, 'z').right);
  });

  test('a selection next to a fraction is only as tall as the selected content', async () => {
    // 1/2 + z, with '+z' selected
    const row = b.row([b.frac(chars('1'), chars('2')), ...chars('+z')]);
    const scene = await typesetWithSelection(
      row,
      Editor.SelectionUtils.makeRangeSelection([], 1, [], 3),
    );
    const highlight = getSingleHighlight(scene);

    expectToContain(highlight, getGlyph(scene, '+'));
    expectToContain(highlight, getGlyph(scene, 'z'));
    // The numerator and denominator aren't selected, so the highlight
    // doesn't stretch to cover them.
    expect(highlight.top).toBeGreaterThan(getGlyph(scene, '1').top);
    expect(highlight.bottom).toBeLessThan(getGlyph(scene, '2').bottom);
  });

  // https://github.com/math-blocks/math-blocks/issues/399
  test('a selection across a subscript covers the subscript', async () => {
    // x_1 + y
    const row = b.row([b.char('x'), b.subsup(chars('1')), ...chars('+y')]);
    const scene = await typesetWithSelection(
      row,
      Editor.SelectionUtils.makeRangeSelection([], 0, [], 4),
    );
    const highlight = getSingleHighlight(scene);

    for (const glyph of getGlyphs(scene)) {
      expectToContain(highlight, glyph);
    }
  });

  test('a selection across a superscript covers the superscript', async () => {
    // a^2 + c
    const row = b.row([
      b.char('a'),
      b.subsup(undefined, chars('2')),
      ...chars('+c'),
    ]);
    const scene = await typesetWithSelection(
      row,
      Editor.SelectionUtils.makeRangeSelection([], 0, [], 4),
    );
    const highlight = getSingleHighlight(scene);

    for (const glyph of getGlyphs(scene)) {
      expectToContain(highlight, glyph);
    }
  });

  test('a selection of only a subscript covers it', async () => {
    // x_1, with the subsup node selected
    const row = b.row([b.char('x'), b.subsup(chars('1'))]);
    const scene = await typesetWithSelection(
      row,
      Editor.SelectionUtils.makeRangeSelection([], 1, [], 2),
    );
    const highlight = getSingleHighlight(scene);

    // The subscript is moved left by the base's italic correction, so it can
    // overhang its box a little horizontally. Only check the vertical extent.
    const one = getGlyph(scene, '1');
    expect(highlight.top).toBeLessThanOrEqual(one.top);
    expect(highlight.bottom).toBeGreaterThanOrEqual(one.bottom);
    expect(highlight.left).toBeGreaterThanOrEqual(
      getGlyph(scene, 'x').right - EPSILON,
    );
  });

  test('a selection inside a subscript fits the subscript row', async () => {
    // x_{123}, with '23' selected
    const row = b.row([b.char('x'), b.subsup(chars('123'))]);
    const scene = await typesetWithSelection(
      row,
      Editor.SelectionUtils.makeRangeSelection([1, 0], 1, [1, 0], 3),
    );
    const highlight = getSingleHighlight(scene);

    expectToContain(highlight, getGlyph(scene, '2'));
    expectToContain(highlight, getGlyph(scene, '3'));
    expect(highlight.left).toBeCloseTo(getGlyph(scene, '2').left);
    expect(highlight.right).toBeCloseTo(getGlyph(scene, '3').right);
    // The subscript is drawn at a smaller size, so its highlight is shorter
    // than a highlight in the outer row.
    const outer = getSingleHighlight(
      await typesetWithSelection(
        row,
        Editor.SelectionUtils.makeRangeSelection([], 0, [], 1),
      ),
    );
    expect(highlight.bottom - highlight.top).toBeLessThan(
      outer.bottom - outer.top,
    );
    // ...and it sits lower, with the subscript.
    expect(highlight.bottom).toBeGreaterThan(outer.bottom);
  });

  test('a selection inside a numerator fits the numerator', async () => {
    // 123/4, with '23' selected
    const row = b.row([b.frac(chars('123'), chars('4'))]);
    const scene = await typesetWithSelection(
      row,
      Editor.SelectionUtils.makeRangeSelection([0, 0], 1, [0, 0], 3),
    );
    const highlight = getSingleHighlight(scene);

    expectToContain(highlight, getGlyph(scene, '2'));
    expectToContain(highlight, getGlyph(scene, '3'));
    expect(highlight.left).toBeCloseTo(getGlyph(scene, '2').left);
    expect(highlight.right).toBeCloseTo(getGlyph(scene, '3').right);
    // It doesn't reach the denominator.
    expect(highlight.bottom).toBeLessThan(getGlyph(scene, '4').top);
  });

  test('a selection inside a denominator fits the denominator', async () => {
    // 1/456, with '56' selected
    const row = b.row([b.frac(chars('1'), chars('456'))]);
    const scene = await typesetWithSelection(
      row,
      Editor.SelectionUtils.makeRangeSelection([0, 1], 1, [0, 1], 3),
    );
    const highlight = getSingleHighlight(scene);

    expectToContain(highlight, getGlyph(scene, '5'));
    expectToContain(highlight, getGlyph(scene, '6'));
    expect(highlight.left).toBeCloseTo(getGlyph(scene, '5').left);
    // It doesn't reach the numerator.
    expect(highlight.top).toBeGreaterThan(getGlyph(scene, '1').bottom);
  });
});

describe('selection highlight color', () => {
  // The fills of the rects on the selection layer.
  const fills = (scene: Scene): (string | undefined)[] => {
    const result: (string | undefined)[] = [];
    walk(scene.selection, { x: 0, y: 0 }, (node) => {
      if (node.type === 'rect') {
        result.push(node.fill);
      }
    });
    return result;
  };

  const selection = Editor.SelectionUtils.makeRangeSelection([], 0, [], 2);

  test('is the system’s Highlight color by default', async () => {
    const scene = await typesetWithSelection(b.row(chars('x+y')), selection);
    expect(fills(scene)).toEqual(['Highlight']);
  });

  test('is the selectionColor option where it’s given', async () => {
    const scene = await typesetWithSelection(b.row(chars('x+y')), selection, {
      selectionColor: 'rgba(255, 170, 0, 0.45)',
    });
    expect(fills(scene)).toEqual(['rgba(255, 170, 0, 0.45)']);
  });
});
