// The glyphStrokeWidth option strokes each glyph's outline to make thin fonts
// look bolder, so the layout makes room for the stroke. See
// https://github.com/math-blocks/math-blocks/issues/1009.
import fs from 'fs';
import path from 'path';
import { Blob } from 'buffer';

import * as Editor from '@math-blocks/editor';
import { getFontData, parse } from '@math-blocks/opentype';

import * as Layout from '../layout';
import { typeset } from '../typeset';
import { MathStyle, RenderMode } from '../enums';

import type { FontData } from '@math-blocks/opentype';
import type { Context, HBox, VBox } from '../types';
import type * as SceneGraph from '../scene-graph';

const b = Editor.builders;
const chars = (text: string): Editor.types.CharAtom[] =>
  [...text].map((c) => b.char(c));

const FONT_SIZE = 64;
// A stroke of 0.02em is 1.28px at 64px.
const STROKE_WIDTH = 0.02;
const STROKE = STROKE_WIDTH * FONT_SIZE;

let fontData: FontData;

beforeAll(async () => {
  const fontPath = path.join(
    __dirname,
    '../../../../assets/latinmodern-math.otf',
  );
  const font = await parse(new Blob([fs.readFileSync(fontPath)]));
  fontData = getFontData(font, 'LatinModern');
});

const makeContext = (glyphStrokeWidth?: number): Context => ({
  fontData,
  baseFontSize: FONT_SIZE,
  mathStyle: MathStyle.Display,
  cramped: false,
  renderMode: RenderMode.Static,
  operators: [],
  glyphStrokeWidth,
});

const typesetWith = (
  row: Editor.types.CharRow,
  glyphStrokeWidth?: number,
): SceneGraph.Scene => typeset(row, makeContext(glyphStrokeWidth));

// The scene's glyphs and lines, with their positions in the scene rather than
// in their groups.
type Placed<T> = T & { readonly absX: number; readonly absY: number };

const flatten = (
  node: SceneGraph.Node,
  x = 0,
  y = 0,
): Placed<SceneGraph.Node>[] => {
  if (node.type === 'group') {
    return node.children.flatMap((child) =>
      flatten(child, x + node.x, y + node.y),
    );
  }
  return [{ ...node, absX: x, absY: y }];
};

const glyphsOf = (scene: SceneGraph.Scene): Placed<SceneGraph.Glyph>[] =>
  flatten(scene.content).filter(
    (node): node is Placed<SceneGraph.Glyph> => node.type === 'char',
  );

const linesOf = (scene: SceneGraph.Scene): Placed<SceneGraph.Line>[] =>
  flatten(scene.content).filter(
    (node): node is Placed<SceneGraph.Line> => node.type === 'line',
  );

// Where a glyph's ink is in the scene, stroke included. The renderer draws a
// stroked outline half the stroke to the right of the glyph's position, and
// the stroke adds half its width to every side of the outline.
const inkOf = (
  node: Placed<SceneGraph.Glyph>,
): {
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
} => {
  const { glyph } = node;
  const { font } = glyph.fontData;
  const scale = glyph.size / font.head.unitsPerEm;
  const metrics = font.getGlyphMetrics(glyph.glyphID);
  const stroke = (glyph.strokeWidth ?? 0) * glyph.size;
  const outlineX = node.absX + node.x + stroke / 2;
  const baseline = node.absY + node.y;
  return {
    left: outlineX + metrics.bearingX * scale - stroke / 2,
    right: outlineX + (metrics.bearingX + metrics.width) * scale + stroke / 2,
    top: baseline - metrics.bearingY * scale - stroke / 2,
    bottom: baseline + (metrics.height - metrics.bearingY) * scale + stroke / 2,
  };
};

const lineEdges = (
  line: Placed<SceneGraph.Line>,
): { readonly top: number; readonly bottom: number } => {
  const y = line.absY + line.y1;
  return { top: y - line.thickness / 2, bottom: y + line.thickness / 2 };
};

describe('glyphStrokeWidth', () => {
  describe('when it is off', () => {
    const rows = {
      'a row': b.row(chars('2x+5=10')),
      'a fraction': b.row([b.frac(chars('x+1'), chars('y'))]),
      'a root': b.row([b.root(chars('3'), chars('x'))]),
      'tall delimiters': b.row([
        b.delimited([b.frac(chars('1'), chars('2'))], b.char('('), b.char(')')),
      ]),
    };

    test.each(Object.entries(rows))(
      '%s lays out the same as without the option',
      (_, row) => {
        const without = typesetWith(row);
        expect(typesetWith(row, 0)).toEqual(without);
      },
    );

    test('glyphs have no strokeWidth', () => {
      for (const width of [undefined, 0]) {
        const glyph = Layout.makeGlyph('x', 1, makeContext(width));
        expect('strokeWidth' in glyph).toBe(false);
      }
    });
  });

  describe('glyph metrics', () => {
    test('grow by the stroke: half on each side', () => {
      const glyphID = fontData.font.getGlyphID('x');
      const plain = Layout.makeGlyph('x', glyphID, makeContext());
      const stroked = Layout.makeGlyph('x', glyphID, makeContext(STROKE_WIDTH));

      expect(stroked.strokeWidth).toEqual(STROKE_WIDTH);
      expect(Layout.getGlyphStroke(stroked)).toBeCloseTo(STROKE);
      expect(Layout.getCharAdvance(stroked)).toBeCloseTo(
        Layout.getCharAdvance(plain) + STROKE,
      );
      expect(Layout.getCharWidth(stroked)).toBeCloseTo(
        Layout.getCharWidth(plain) + STROKE,
      );
      expect(Layout.getCharHeight(stroked)).toBeCloseTo(
        Layout.getCharHeight(plain) + STROKE / 2,
      );
      expect(Layout.getCharDepth(stroked)).toBeCloseTo(
        Layout.getCharDepth(plain) + STROKE / 2,
      );
      // The outline is drawn half the stroke to the right, so the ink starts
      // where it would without the stroke.
      expect(Layout.getCharBearingX(stroked)).toBeCloseTo(
        Layout.getCharBearingX(plain),
      );
    });

    test('a script glyph gets a stroke in proportion to its size', () => {
      const context = {
        ...makeContext(STROKE_WIDTH),
        mathStyle: MathStyle.Script,
      };
      const glyph = Layout.makeGlyph('x', 1, context);
      expect(Layout.getGlyphStroke(glyph)).toBeCloseTo(
        STROKE_WIDTH * Layout.fontSizeForContext(context),
      );
    });

    test('interpolated glyphs grow by the stroke too', () => {
      const { font } = fontData;
      const glyphID = font.getGlyphID('(');
      const plain = Layout.makeInterpolatedGlyph(
        '(',
        glyphID,
        glyphID,
        0.5,
        makeContext(),
      );
      const stroked = Layout.makeInterpolatedGlyph(
        '(',
        glyphID,
        glyphID,
        0.5,
        makeContext(STROKE_WIDTH),
      );
      expect(Layout.getWidth(stroked)).toBeCloseTo(
        Layout.getWidth(plain) + STROKE,
      );
      expect(Layout.getHeight(stroked)).toBeCloseTo(
        Layout.getHeight(plain) + STROKE / 2,
      );
      expect(Layout.getDepth(stroked)).toBeCloseTo(
        Layout.getDepth(plain) + STROKE / 2,
      );
    });
  });

  describe('spacing', () => {
    test('the gaps between glyphs in a row stay the same', () => {
      const row = b.row(chars('xyz'));
      const gaps = (scene: SceneGraph.Scene): number[] => {
        const inks = glyphsOf(scene).map(inkOf);
        return inks.slice(1).map((ink, i) => ink.left - inks[i].right);
      };

      const plain = gaps(typesetWith(row));
      const stroked = gaps(typesetWith(row, STROKE_WIDTH));

      expect(stroked).toHaveLength(2);
      stroked.forEach((gap, i) => expect(gap).toBeCloseTo(plain[i]));
    });

    test('the space around an operator stays the same', () => {
      const row = b.row(chars('a+b'));
      const gaps = (scene: SceneGraph.Scene): number[] => {
        const inks = glyphsOf(scene).map(inkOf);
        return inks.slice(1).map((ink, i) => ink.left - inks[i].right);
      };

      const plain = gaps(typesetWith(row));
      const stroked = gaps(typesetWith(row, STROKE_WIDTH));

      stroked.forEach((gap, i) => expect(gap).toBeCloseTo(plain[i]));
    });

    test("a glyph's ink stays inside the row's bounds", () => {
      const scene = typesetWith(b.row(chars('fy')), STROKE_WIDTH);
      // The row's group is at its baseline.
      const { bounds, y: baseline } = scene.content;
      for (const node of glyphsOf(scene)) {
        const ink = inkOf(node);
        expect(ink.top).toBeGreaterThanOrEqual(baseline - bounds.height - 1e-9);
        expect(ink.bottom).toBeLessThanOrEqual(baseline + bounds.depth + 1e-9);
      }
    });
  });

  describe('fractions', () => {
    const row = b.row([b.frac(chars('y'), chars('y'))]);

    test('the fraction bar thickens by the stroke', () => {
      const [plain] = linesOf(typesetWith(row));
      const [stroked] = linesOf(typesetWith(row, STROKE_WIDTH));
      expect(stroked.thickness).toBeCloseTo(plain.thickness + STROKE);
    });

    test('the gaps between the bar and the numerator and denominator stay the same', () => {
      const gaps = (
        scene: SceneGraph.Scene,
      ): { readonly above: number; readonly below: number } => {
        const [num, den] = glyphsOf(scene).map(inkOf);
        const bar = lineEdges(linesOf(scene)[0]);
        return { above: bar.top - num.bottom, below: den.top - bar.bottom };
      };

      const plain = gaps(typesetWith(row));
      const stroked = gaps(typesetWith(row, STROKE_WIDTH));

      expect(stroked.above).toBeGreaterThan(0);
      expect(stroked.below).toBeGreaterThan(0);
      expect(stroked.above).toBeCloseTo(plain.above);
      expect(stroked.below).toBeCloseTo(plain.below);
    });

    test('the bar stays centred on the math axis', () => {
      // How far the bar's centre is above the baseline, which is where the
      // row's group is.
      const centre = (scene: SceneGraph.Scene): number => {
        const line = linesOf(scene)[0];
        return scene.content.y - (line.absY + line.y1);
      };
      expect(centre(typesetWith(row, STROKE_WIDTH))).toBeCloseTo(
        centre(typesetWith(row)),
      );
    });
  });

  describe('radicals', () => {
    const row = b.row([b.root(null, chars('x'))]);

    test('the overbar thickens by the stroke', () => {
      const [plain] = linesOf(typesetWith(row));
      const [stroked] = linesOf(typesetWith(row, STROKE_WIDTH));
      expect(stroked.thickness).toBeCloseTo(plain.thickness + STROKE);
    });

    test('the top of the surd meets the top of the overbar', () => {
      const offset = (scene: SceneGraph.Scene): number => {
        const surd = glyphsOf(scene).find((node) => node.glyph.char === '√');
        if (!surd) {
          throw new Error('No surd');
        }
        return inkOf(surd).top - lineEdges(linesOf(scene)[0]).top;
      };

      // They meet when the stroke is off, and still meet with it on.
      expect(offset(typesetWith(row, STROKE_WIDTH))).toBeCloseTo(
        offset(typesetWith(row)),
      );
    });

    test('the gap between the radicand and the overbar stays the same', () => {
      const gap = (scene: SceneGraph.Scene): number => {
        // The radicand, a math italic x.
        const x = glyphsOf(scene).find((node) => node.glyph.char !== '√');
        if (!x) {
          throw new Error('No radicand');
        }
        return inkOf(x).top - lineEdges(linesOf(scene)[0]).bottom;
      };
      expect(gap(typesetWith(row, STROKE_WIDTH))).toBeCloseTo(
        gap(typesetWith(row)),
      );
    });
  });

  describe('glyph assemblies', () => {
    // A box taller than Latin Modern's largest parenthesis, so the parenthesis
    // is built from its glyph assembly.
    const tallBox = (context: Context): HBox => ({
      ...Layout.makeStaticHBox([Layout.makeKern(0)], context),
      height: 4 * FONT_SIZE,
      depth: 4 * FONT_SIZE,
    });
    const options = { value: 'sum', strict: true } as const;

    const assemblyOf = (glyphStrokeWidth?: number): VBox => {
      const context = makeContext(glyphStrokeWidth);
      const delimiter = Layout.makeDelimiter(
        '(',
        tallBox(context),
        options,
        context,
      );
      if (delimiter.type !== 'VBox') {
        throw new Error('Expected a glyph assembly');
      }
      return delimiter;
    };

    test('the parts are stroked', () => {
      const parts = assemblyOf(STROKE_WIDTH).content.filter(
        (node) => node.type === 'Glyph',
      );
      expect(parts.length).toBeGreaterThan(1);
      for (const part of parts) {
        expect(part.type === 'Glyph' && part.strokeWidth).toEqual(STROKE_WIDTH);
      }
    });

    test('the ink is as tall as without the stroke', () => {
      // The parts' outlines cover the target less the stroke, and the stroke
      // adds half its width at the top and at the bottom.
      expect(Layout.vsize(assemblyOf(STROKE_WIDTH))).toBeCloseTo(
        Layout.vsize(assemblyOf()),
      );
    });

    test("each part's baseline is where the font puts it", () => {
      // The distance between neighbouring parts' baselines, from the top
      // down: a part's depth, the kern below it and the next part's height.
      const steps = (box: VBox): number[] => {
        const result: number[] = [];
        let pen = 0;
        let last: number | null = null;
        for (const node of box.content) {
          if (node.type === 'Glyph') {
            pen += Layout.getHeight(node);
            if (last !== null) {
              result.push(pen - last);
            }
            last = pen;
            pen += Layout.getDepth(node);
          } else {
            pen += Layout.vsize(node);
          }
        }
        return result;
      };
      const plain = steps(assemblyOf());
      const stroked = steps(assemblyOf(STROKE_WIDTH));
      // The stroked outlines aim slightly shorter, so the joints overlap a
      // little more, by the stroke spread over the joints.
      expect(stroked).toHaveLength(plain.length);
      const shortfall =
        plain.reduce((a, b) => a + b, 0) - stroked.reduce((a, b) => a + b, 0);
      expect(shortfall).toBeCloseTo(STROKE);
    });
  });

  describe('table rules', () => {
    // A 1x2 table whose second row has a border above it.
    const tableRow = (): Editor.types.CharRow =>
      b.row([
        {
          ...b.table([b.row(chars('x')), b.row(chars('y'))], 1, 2),
          rowStyles: [null, { border: 'top' }],
        },
      ]);

    test('a row border thickens by the stroke', () => {
      const [plain] = linesOf(typesetWith(tableRow()));
      const [stroked] = linesOf(typesetWith(tableRow(), STROKE_WIDTH));
      expect(plain).toBeDefined();
      expect(stroked.thickness).toBeCloseTo(plain.thickness + STROKE);
    });
  });

  describe('cancel lines', () => {
    const cancelled = (text: string, id: number): Editor.types.CharAtom[] =>
      chars(text).map((atom) => ({ ...atom, style: { cancel: id } }));

    test.each([undefined, STROKE_WIDTH])(
      'both cancel lines are as thick as a fraction bar (stroke: %s)',
      (glyphStrokeWidth) => {
        const [fracBar] = linesOf(
          typesetWith(
            b.row([b.frac(chars('x'), chars('y'))]),
            glyphStrokeWidth,
          ),
        );
        const midRow = b.row([...cancelled('x', 1), ...chars('+a')]);
        const endOfRow = b.row([...chars('a+'), ...cancelled('x', 1)]);
        for (const row of [midRow, endOfRow]) {
          const [line] = linesOf(typesetWith(row, glyphStrokeWidth));
          expect(line.thickness).toBeCloseTo(fracBar.thickness);
        }
      },
    );

    test('a cancel line at the end of a row thickens by the stroke', () => {
      const row = b.row([...chars('a+'), ...cancelled('x', 1)]);
      const [plain] = linesOf(typesetWith(row));
      const [stroked] = linesOf(typesetWith(row, STROKE_WIDTH));
      expect(plain).toBeDefined();
      expect(stroked.thickness).toBeCloseTo(plain.thickness + STROKE);
    });

    describe('colour', () => {
      const coloured = (
        text: string,
        id: number,
        color: string,
      ): Editor.types.CharAtom[] =>
        chars(text).map((atom) => ({ ...atom, style: { cancel: id, color } }));

      test.each([
        [
          'at the end of a row',
          (c: Editor.types.CharAtom[]) => [...chars('a+'), ...c],
        ],
        [
          'followed by more of the row',
          (c: Editor.types.CharAtom[]) => [...c, ...chars('+a')],
        ],
      ])(
        'a cancel line %s takes the colour of the math it crosses',
        (_, build) => {
          const row = b.row(build(coloured('2x', 1, 'red')));
          const [line] = linesOf(typesetWith(row));
          expect(line.style).toEqual({ stroke: 'red' });
        },
      );

      test('a cancel line over mixed colours takes the default colour', () => {
        const row = b.row([
          ...coloured('2', 1, 'red'),
          ...coloured('x', 1, 'blue'),
        ]);
        const [line] = linesOf(typesetWith(row));
        expect(line.style).toEqual({});
      });

      test('a cancel line over coloured and uncoloured math takes the default colour', () => {
        const row = b.row([...coloured('2', 1, 'red'), ...cancelled('x', 1)]);
        const [line] = linesOf(typesetWith(row));
        expect(line.style).toEqual({});
      });

      test('a cancel line over uncoloured math takes the default colour', () => {
        const [line] = linesOf(typesetWith(b.row(cancelled('2x', 1))));
        expect(line.style).toEqual({});
      });

      describe('with a cancelColor option', () => {
        const lineStyles = (row: Editor.types.CharRow) =>
          linesOf(typeset(row, makeContext(), { cancelColor: 'green' })).map(
            (line) => line.style,
          );

        test.each([
          ['coloured math', [...coloured('2x', 1, 'red')]],
          [
            'mixed colours',
            [...coloured('2', 1, 'red'), ...coloured('x', 1, 'blue')],
          ],
          ['uncoloured math', cancelled('2x', 1)],
        ])("a cancel line over %s takes the option's colour", (_, atoms) => {
          expect(lineStyles(b.row([...atoms, ...chars('+a')]))).toEqual([
            { stroke: 'green' },
          ]);
        });

        test("a cancel line at the end of a row takes the option's colour", () => {
          const row = b.row([...chars('a+'), ...coloured('x', 1, 'red')]);
          expect(lineStyles(row)).toEqual([{ stroke: 'green' }]);
        });

        test("a fraction bar isn't drawn in the cancel colour", () => {
          const row = b.row([b.frac(chars('x'), chars('y'))]);
          const [bar] = lineStyles(row);
          expect(bar).toBeDefined();
          expect(bar.stroke).not.toBe('green');
        });
      });

      test('side-by-side cancel lines each take their own colour', () => {
        const row = b.row([
          ...coloured('2', 1, 'red'),
          ...coloured('x', 2, 'blue'),
        ]);
        const lines = linesOf(typesetWith(row));
        expect(lines.map((line) => line.style)).toEqual([
          { stroke: 'red' },
          { stroke: 'blue' },
        ]);
      });
    });

    test('a cancel line followed by more of the row thickens by the stroke', () => {
      const row = b.row([...cancelled('x', 1), ...chars('+a')]);
      const [plain] = linesOf(typesetWith(row));
      const [stroked] = linesOf(typesetWith(row, STROKE_WIDTH));
      expect(plain).toBeDefined();
      expect(stroked.thickness).toBeCloseTo(plain.thickness + STROKE);
    });
  });

  describe('the cursor', () => {
    const { makeSelection } = Editor.SelectionUtils;

    const cursorScene = (
      row: Editor.types.CharRow,
      glyphStrokeWidth?: number,
    ): SceneGraph.Scene =>
      typeset(
        row,
        {
          ...makeContext(glyphStrokeWidth),
          renderMode: RenderMode.Dynamic,
          selection: makeSelection([], 0),
        },
        { showCursor: true },
      );

    // The cursor's top and bottom relative to the row's baseline, which is
    // where the row's group is.
    const cursorExtent = (
      scene: SceneGraph.Scene,
    ): { readonly top: number; readonly bottom: number } => {
      const { cursor } = scene;
      if (!cursor) {
        throw new Error('No cursor');
      }
      return {
        top: cursor.y - scene.content.y,
        bottom: cursor.y + cursor.height - scene.content.y,
      };
    };

    test('grows by half the stroke at the top and at the bottom', () => {
      const row = b.row(chars('x+1'));
      const plain = cursorExtent(cursorScene(row));
      const stroked = cursorExtent(cursorScene(row, STROKE_WIDTH));
      expect(stroked.top).toBeCloseTo(plain.top - STROKE / 2);
      expect(stroked.bottom).toBeCloseTo(plain.bottom + STROKE / 2);
    });

    test('is the same height as the drawn cursor', () => {
      const scene = cursorScene(b.row(chars('x+1')), STROKE_WIDTH);
      const drawn = flatten(scene.selection).find(
        (node) => node.type === 'rect' && node.className === 'blink',
      );
      expect(drawn?.type === 'rect' && drawn.height).toBeCloseTo(
        scene.cursor?.height ?? NaN,
      );
    });

    test('stays inside the bounds of an empty row', () => {
      const scene = cursorScene(b.row([]), STROKE_WIDTH);
      const { bounds } = scene.content;
      const cursor = cursorExtent(scene);
      expect(cursor.top).toBeGreaterThanOrEqual(-bounds.height - 1e-9);
      expect(cursor.bottom).toBeLessThanOrEqual(bounds.depth + 1e-9);
    });
  });
});
