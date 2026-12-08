// The placeholders drawn in empty rows, such as an empty numerator, when the
// context's emptyRowPlaceholders is on.
import fs from 'fs';
import path from 'path';
import { Blob } from 'buffer';

import * as Editor from '@math-blocks/editor';
import { GlyphNotFoundError, getFontData, parse } from '@math-blocks/opentype';

import { typeset } from '../typeset';
import { findIntersections } from '../scene-graph';
import { MathStyle, RenderMode } from '../enums';

import type { Font, FontData } from '@math-blocks/opentype';
import type { Context } from '../types';
import type { Options } from '../typeset';
import type { Node as SceneNode, Rect, Scene } from '../scene-graph';

const b = Editor.builders;
const { makeSelection } = Editor.SelectionUtils;

const ASSETS = path.join(__dirname, '../../../../assets');

const FONTS = [
  'STIX2Math.otf',
  'latinmodern-math.otf',
  'texgyrepagella-math.otf',
  'texgyrebonum-math.otf',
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

const makeContext = (overrides: Partial<Context> = {}): Context => ({
  fontData: fonts['STIX2Math.otf'],
  baseFontSize: 64,
  mathStyle: MathStyle.Display,
  cramped: false,
  renderMode: RenderMode.Dynamic,
  operators: [],
  emptyRowPlaceholders: true,
  ...overrides,
});

const render = (
  row: Editor.types.CharRow,
  overrides: Partial<Context> = {},
  options: Options = { showCursor: true },
): Scene => typeset(row, makeContext(overrides), options);

// A rect in the scene, at its position in the scene rather than in its group.
type Placed = Rect & { readonly cx: number; readonly cy: number };

// Every rect in `group` that `keep` accepts, with its position in the scene.
const findRects = (
  group: SceneNode,
  keep: (rect: Rect) => boolean,
  x = 0,
  y = 0,
): Placed[] => {
  if (group.type === 'rect') {
    return keep(group) ? [{ ...group, cx: x + group.x, cy: y + group.y }] : [];
  }
  if (group.type !== 'group') {
    return [];
  }
  return group.children.flatMap((child) =>
    findRects(child, keep, x + group.x, y + group.y),
  );
};

const placeholdersOf = (scene: Scene): Placed[] =>
  findRects(scene.content, (rect) => rect.placeholder !== undefined);

const cursorsOf = (scene: Scene): Placed[] =>
  [scene.content, scene.selection].flatMap((layer) =>
    findRects(layer, (rect) => rect.className === 'blink'),
  );

// The scene's width, without the end padding a fraction or root adds.
const widthOf = (row: Editor.types.CharRow, overrides = {}): number =>
  render(row, overrides).content.bounds.width;

describe('empty row placeholders', () => {
  test('an empty fraction draws one in its numerator and its denominator', () => {
    const scene = render(b.row([b.frac([], [])]), {}, {});
    const placeholders = placeholdersOf(scene);
    expect(placeholders).toHaveLength(2);
    expect(placeholders.map((p) => p.placeholder)).toEqual(['idle', 'idle']);
    // The numerator's is above the denominator's.
    expect(placeholders[0].cy).toBeLessThan(placeholders[1].cy);
  });

  test('none are drawn when emptyRowPlaceholders is off', () => {
    const scene = render(b.row([b.frac([], [])]), {
      emptyRowPlaceholders: false,
    });
    expect(placeholdersOf(scene)).toEqual([]);
  });

  test('turning them off lays out empty rows as before', () => {
    // Without placeholders, an empty row is half an em wide, and an empty
    // fraction is at least half an em wide plus its end padding.
    const { constants } = fonts['STIX2Math.otf'].font.math;
    const endPadding = 64 * constants.fractionRuleThickness;
    expect(
      widthOf(b.row([b.frac([], [])]), { emptyRowPlaceholders: false }),
    ).toBeCloseTo(32 + 2 * endPadding);
  });

  // STIX Two Math with getGlyphID replaced, e.g. to act as a font without a
  // "0".
  const withGetGlyphID = (getGlyphID: Font['getGlyphID']): FontData => {
    const fontData = fonts['STIX2Math.otf'];
    const font: Font = Object.create(fontData.font, {
      getGlyphID: { value: getGlyphID },
    });
    return { ...fontData, font };
  };

  test('a font without a "0" gets a placeholder half an em wide', () => {
    const { font } = fonts['STIX2Math.otf'];
    const fontData = withGetGlyphID((char) => {
      if (char === '0') {
        throw new GlyphNotFoundError('0'.codePointAt(0) ?? 0);
      }
      return font.getGlyphID(char);
    });
    const [placeholder] = placeholdersOf(
      render(b.row([b.frac([], [])]), { fontData }, {}),
    );
    // Half an em plus its padding of 0.03em on each side, at 64px.
    expect(placeholder.width).toBeCloseTo((0.5 + 0.06) * 64);
    // From 0.015em below the baseline to 0.68em above it, plus the padding.
    expect(placeholder.height).toBeCloseTo((0.68 + 0.015 + 0.06) * 64);
  });

  test('other errors from looking up the "0" are thrown', () => {
    const fontData = withGetGlyphID(() => {
      throw new Error('broken font');
    });
    expect(() => render(b.row([b.frac([], [])]), { fontData })).toThrow(
      'broken font',
    );
  });

  test('the top-level row never gets one', () => {
    expect(placeholdersOf(render(b.row([])))).toEqual([]);
  });

  test("the name of a command being typed doesn't get one", () => {
    expect(placeholdersOf(render(b.row([b.macro([])])))).toEqual([]);
  });

  test.each([
    ['a numerator and a denominator', b.frac([], []), 2],
    ['a subscript', b.subsup([], undefined), 1],
    ['a superscript', b.subsup(undefined, []), 1],
    ['the limits of a ∑', b.limits(b.char('∑'), [], []), 2],
    ['a radicand', b.root(null, []), 1],
    ['a radicand and its index', b.root([], []), 2],
    [
      'the cells of a matrix',
      b.matrix([b.row([]), b.row([]), b.row([]), b.row([])], 2, 2, {
        left: b.char('['),
        right: b.char(']'),
      }),
      4,
    ],
    ['a delimited group', b.delimited([], b.char('('), b.char(')')), 1],
    ['an accent', b.accent([], Editor.AccentType.Hat), 1],
  ])('%s', (_, node, count) => {
    const scene = render(b.row([b.char('x'), node]));
    expect(placeholdersOf(scene)).toHaveLength(count);
  });

  test("rows with content don't get one", () => {
    const scene = render(b.row([b.frac([b.char('1')], [b.char('2')])]));
    expect(placeholdersOf(scene)).toEqual([]);
  });

  describe('the active placeholder', () => {
    // The cursor at the start of the empty denominator.
    const frac = b.frac([], []);
    const row = b.row([frac]);
    const inDenominator = makeSelection([0, 1], 0);

    test('is the one in the row the cursor is in', () => {
      const scene = render(row, { selection: inDenominator });
      expect(placeholdersOf(scene).map((p) => p.placeholder)).toEqual([
        'idle',
        'active',
      ]);
    });

    test("isn't drawn when the cursor isn't (the editor doesn't have focus)", () => {
      const scene = render(row, { selection: inDenominator }, {});
      expect(placeholdersOf(scene).map((p) => p.placeholder)).toEqual([
        'idle',
        'idle',
      ]);
      expect(cursorsOf(scene)).toEqual([]);
    });

    test("isn't drawn when showActivePlaceholder is off, e.g. when read-only", () => {
      const scene = render(
        row,
        { selection: inDenominator },
        { showCursor: true, showActivePlaceholder: false },
      );
      expect(placeholdersOf(scene).map((p) => p.placeholder)).toEqual([
        'idle',
        'idle',
      ]);
      // The cursor is still drawn, inside the placeholder.
      expect(cursorsOf(scene)).toHaveLength(1);
    });

    test('has the cursor drawn inside it, near its left edge', () => {
      const scene = render(row, { selection: inDenominator });
      const active = placeholdersOf(scene)[1];
      const cursors = cursorsOf(scene);
      expect(cursors).toHaveLength(1);
      const [cursor] = cursors;
      expect(cursor.cx).toBeGreaterThan(active.cx);
      expect(cursor.cx + cursor.width).toBeLessThan(
        active.cx + active.width / 2,
      );
      // scene.cursor, which the editor scrolls to, is the same box.
      expect(scene.cursor).toEqual({
        x: cursor.cx,
        y: cursor.cy,
        width: cursor.width,
        height: cursor.height,
      });
    });
  });

  describe('the cursor in an empty row', () => {
    // The height of the cursor at the start of the denominator of `frac`.
    const cursorHeightIn = (
      frac: Editor.types.CharFrac,
      overrides: Partial<Context> = {},
    ): number => {
      const scene = render(b.row([frac]), {
        selection: makeSelection([0, 1], 0),
        ...overrides,
      });
      const cursors = cursorsOf(scene);
      expect(cursors).toHaveLength(1);
      return cursors[0].height;
    };

    test.each(FONTS)(
      'is as tall as the cursor in a row with content in %s',
      (file) => {
        const overrides = { fontData: fonts[file] };
        expect(cursorHeightIn(b.frac([], []), overrides)).toBeCloseTo(
          cursorHeightIn(b.frac([], [b.char('2')]), overrides),
        );
      },
    );

    test('is as tall as the cursor in a row with content with a glyph stroke', () => {
      const overrides = { glyphStrokeWidth: 0.02 };
      expect(cursorHeightIn(b.frac([], []), overrides)).toBeCloseTo(
        cursorHeightIn(b.frac([], [b.char('2')]), overrides),
      );
    });

    test("reaches past the top and the bottom of the placeholder's outline by default", () => {
      const scene = render(b.row([b.frac([], [])]), {
        selection: makeSelection([0, 1], 0),
      });
      const active = placeholdersOf(scene)[1];
      const [cursor] = cursorsOf(scene);
      expect(cursor.cy).toBeLessThan(active.cy);
      expect(cursor.cy + cursor.height).toBeGreaterThan(
        active.cy + active.height,
      );
    });

    test("stays inside the placeholder's outline when it's inset", () => {
      const scene = render(
        b.row([b.frac([], [])]),
        { selection: makeSelection([0, 1], 0) },
        { showCursor: true, placeholderCursor: 'inset' },
      );
      const active = placeholdersOf(scene)[1];
      const [cursor] = cursorsOf(scene);
      expect(cursor.cx).toBeGreaterThan(active.cx);
      expect(cursor.cy).toBeGreaterThan(active.cy);
      expect(cursor.cy + cursor.height).toBeLessThan(active.cy + active.height);
      // scene.cursor, which the editor scrolls to, is the same box.
      expect(scene.cursor).toEqual({
        x: cursor.cx,
        y: cursor.cy,
        width: cursor.width,
        height: cursor.height,
      });
    });

    test('is shorter in a subscript, where the font is smaller', () => {
      const row = b.row([b.char('x'), b.subsup([], undefined)]);
      const inSubscript = render(row, { selection: makeSelection([1, 0], 0) });
      const inRow = render(b.row([b.char('x')]), {
        selection: makeSelection([], 0),
      });
      const [subCursor] = cursorsOf(inSubscript);
      const [rowCursor] = cursorsOf(inRow);
      expect(subCursor.height).toBeLessThan(rowCursor.height);
    });
  });

  describe('size', () => {
    test.each(FONTS)("takes the font's metrics for a '0' in %s", (file) => {
      const { font } = fonts[file];
      const em = font.head.unitsPerEm;
      const zero = font.getGlyphMetrics(font.getGlyphID('0'));
      const scene = render(
        b.row([b.char('x'), b.subsup(undefined, [])]),
        { fontData: fonts[file], renderMode: RenderMode.Static },
        {},
      );
      const [placeholder] = placeholdersOf(scene);
      // In a superscript, the font size is scaled down.
      const fontSize = (64 * font.math.constants.scriptPercentScaleDown) / 100;
      // As wide as a '0' advances, and as tall as its ink, padded by 0.03em
      // on each side.
      expect(placeholder.width).toBeCloseTo(
        (zero.advance / em + 0.06) * fontSize,
      );
      expect(placeholder.height).toBeCloseTo(
        (zero.height / em + 0.06) * fontSize,
      );
      // About 0.55em wide and 0.72em tall in every font.
      expect(placeholder.width / fontSize).toBeGreaterThan(0.5);
      expect(placeholder.width / fontSize).toBeLessThan(0.7);
      expect(placeholder.height / fontSize).toBeGreaterThan(0.68);
      expect(placeholder.height / fontSize).toBeLessThan(0.78);
    });

    test('it sits on the baseline, reaching a little below it like a digit', () => {
      // A placeholder in a row with a digit, e.g. a matrix cell next to one.
      const scene = render(
        b.row([b.delimited([], b.char('('), b.char(')'))]),
        { renderMode: RenderMode.Static },
        {},
      );
      const [placeholder] = placeholdersOf(scene);
      const baseline = scene.content.y;
      const bottom = placeholder.cy + placeholder.height;
      expect(bottom).toBeGreaterThan(baseline);
      expect(bottom - baseline).toBeLessThan(0.1 * 64);
    });

    test('scales down in scripts and limits', () => {
      const display = placeholdersOf(
        render(b.row([b.delimited([], b.char('('), b.char(')'))])),
      )[0];
      const script = placeholdersOf(
        render(b.row([b.char('x'), b.subsup([], undefined)])),
      )[0];
      const scriptScript = placeholdersOf(
        render(
          b.row([
            b.frac([b.char('x'), b.subsup([], undefined)], [b.char('1')]),
          ]),
          {
            mathStyle: MathStyle.Text,
          },
        ),
      )[0];
      expect(script.height).toBeLessThan(display.height);
      expect(scriptScript.height).toBeLessThan(script.height);
    });

    test('grows with the glyph stroke', () => {
      const row = b.row([b.root(null, [])]);
      const plain = placeholdersOf(render(row))[0];
      const stroked = placeholdersOf(
        render(row, { glyphStrokeWidth: 0.05 }),
      )[0];
      expect(stroked.width - plain.width).toBeCloseTo(0.05 * 64);
      expect(stroked.height - plain.height).toBeCloseTo(0.05 * 64);
    });
  });

  describe('layout', () => {
    test("sets an empty fraction's width", () => {
      const { constants } = fonts['STIX2Math.otf'].font.math;
      const endPadding = 64 * constants.fractionRuleThickness;
      const scene = render(b.row([b.frac([], [])]));
      const [placeholder] = placeholdersOf(scene);
      // The placeholder plus a margin on each side, plus the end padding.
      const margin = 0.04 * 64;
      expect(scene.content.bounds.width).toBeCloseTo(
        placeholder.width + 2 * margin + 2 * endPadding,
      );
    });

    test("doesn't change the width of a narrow fraction without an empty row", () => {
      // i/l is narrower than the half-em minimum a fraction has either way.
      const row = b.row([b.frac([b.char('i')], [b.char('l')])]);
      expect(widthOf(row)).toBeCloseTo(
        widthOf(row, { emptyRowPlaceholders: false }),
      );
    });

    test("sets an empty radicand's width, which the rule covers", () => {
      const scene = render(b.row([b.root(null, [])]));
      const [placeholder] = placeholdersOf(scene);
      const rules = findRuleEnds(scene.content);
      expect(rules).toHaveLength(1);
      const [rule] = rules;
      expect(rule.x1).toBeLessThan(placeholder.cx);
      expect(rule.x2).toBeGreaterThan(placeholder.cx + placeholder.width);
    });
  });

  describe('hit-testing', () => {
    test('a click on a placeholder puts the cursor at the start of its row', () => {
      const frac = b.frac([], []);
      const scene = render(b.row([frac]), {}, {});
      const [, denominator] = placeholdersOf(scene);
      const point = {
        x: denominator.cx + denominator.width / 2,
        y: denominator.cy + denominator.height / 2,
      };
      const intersections = findIntersections(point, scene.hitboxes);
      const state: Editor.State = {
        row: b.row([frac]),
        selection: makeSelection([], 0),
        selecting: false,
      };
      const next = Editor.getReducer({})(state, {
        type: 'UpdateSelection',
        intersections,
        selecting: false,
      });
      expect(next.selection).toEqual(makeSelection([0, 1], 0));
    });
  });
});

// The horizontal rules in `group`, with their ends in the scene.
const findRuleEnds = (
  group: SceneNode,
  x = 0,
): { readonly x1: number; readonly x2: number }[] => {
  if (group.type === 'line') {
    return [{ x1: x + group.x1, x2: x + group.x2 }];
  }
  if (group.type !== 'group') {
    return [];
  }
  return group.children.flatMap((child) => findRuleEnds(child, x + group.x));
};
