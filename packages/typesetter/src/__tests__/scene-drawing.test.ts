// The helpers that renderers use to draw a scene.
import fs from 'fs';
import path from 'path';
import { Blob } from 'buffer';

import * as Editor from '@math-blocks/editor';
import { getFontData, lerpPath, parse } from '@math-blocks/opentype';

import * as Layout from '../layout';
import { typeset } from '../typeset';
import { MathStyle, RenderMode } from '../enums';
import * as SceneGraph from '../scene-graph';

import type { FontData } from '@math-blocks/opentype';
import type { Context, Glyph } from '../types';

const ASSETS = path.join(__dirname, '../../../../assets');

const loadFontData = async (file: string): Promise<FontData> =>
  getFontData(
    await parse(new Blob([fs.readFileSync(path.join(ASSETS, file))])),
    file,
  );

const makeContext = (
  fontData: FontData,
  glyphStrokeWidth?: number,
): Context => ({
  fontData,
  baseFontSize: 64,
  mathStyle: MathStyle.Display,
  cramped: false,
  renderMode: RenderMode.Static,
  operators: [],
  glyphStrokeWidth,
});

const STYLE = {};

const charNode = (glyph: Glyph, x = 0, y = 0): SceneGraph.Glyph => ({
  type: 'char',
  x,
  y,
  width: 0,
  glyph,
  style: STYLE,
});

const groupNode = (children: readonly SceneGraph.Node[]): SceneGraph.Group => ({
  type: 'group',
  x: 0,
  y: 0,
  bounds: { width: 0, height: 0, depth: 0 },
  children,
  style: STYLE,
});

let stix: FontData;
let latinModern: FontData;

beforeAll(async () => {
  stix = await loadFontData('STIX2Math.otf');
  latinModern = await loadFontData('latinmodern-math.otf');
});

describe('getSceneOffset and getSceneSize', () => {
  test('leave room for the cursor and put the baseline where the content is', () => {
    const b = Editor.builders;
    const row = b.row([b.frac([b.char('1')], [b.char('2')])]);
    const scene = typeset(row, makeContext(stix));
    const { bounds } = scene.content;

    expect(SceneGraph.getSceneOffset(scene)).toEqual({
      x: SceneGraph.CURSOR_WIDTH / 2,
      y: scene.height - (bounds.depth + bounds.height),
    });
    expect(SceneGraph.getSceneSize(scene)).toEqual({
      width: scene.width + SceneGraph.CURSOR_WIDTH,
      height: scene.height,
    });
  });
});

describe('getSceneBaseline', () => {
  const b = Editor.builders;
  const x = b.char('x');

  // Where the glyph of the "x" (math italic, U+1D465) at the top level of
  // the scene sits, in the drawing: the content layer is drawn moved down by
  // the scene offset, and a glyph's y is its baseline.
  const baselineOfX = (scene: SceneGraph.Scene): number => {
    const glyph = scene.content.children.find(
      (node): node is SceneGraph.Glyph =>
        node.type === 'char' && node.glyph.char === '\u{1D465}',
    );
    if (!glyph) {
      throw new Error('no x at the top level');
    }
    return SceneGraph.getSceneOffset(scene).y + scene.content.y + glyph.y;
  };

  // The baseline, in pixels down from the top edge of the drawing, and the
  // drawing's height, at 64px in STIX Two Math. The height is rounded up to a
  // whole pixel; the math's depth, height - baseline, is below the baseline.
  test.each<[string, Editor.types.CharNode[], number, number]>([
    ['a single letter', [x], 31.36, 32],
    // The "+" is taller than the "x", so the baseline is lower.
    ['a letter with a descender', [x, b.char('+'), b.char('y')], 35.92, 50],
    [
      'a fraction',
      [b.frac([b.char('1')], [b.char('2')]), b.char('+'), x],
      69.52,
      106,
    ],
    [
      'a tall matrix',
      [
        b.matrix(
          [1, 2, 3, 4, 5, 6].map((n) => b.row([b.char(String(n))])),
          1,
          6,
          { left: b.char('('), right: b.char(')') },
        ),
        x,
      ],
      // The matrix is centred on the math axis, 16.51px above the baseline
      // (STIX's AxisHeight, 0.258em at 64px). It reaches 248.01px above the
      // baseline and 214.99px below it, so the baseline is 248.013px down
      // from the top: 16.51px below the middle of the 463px drawing.
      248.013,
      463,
    ],
  ])(
    'is where the letters sit, with %s',
    (_, children, expectedBaseline, expectedHeight) => {
      const scene = typeset(b.row(children), makeContext(stix));
      const baseline = SceneGraph.getSceneBaseline(scene);
      expect(baseline).toBeCloseTo(expectedBaseline, 3);
      expect(scene.height).toEqual(expectedHeight);
      expect(baseline).toBeCloseTo(baselineOfX(scene), 6);
    },
  );

  test('a single letter has almost no depth', () => {
    const scene = typeset(b.row([x]), makeContext(stix));
    const depth = scene.height - SceneGraph.getSceneBaseline(scene);
    expect(depth).toBeGreaterThanOrEqual(0);
    expect(depth).toBeLessThan(64 * 0.05);
  });

  test('a descender, a fraction and a tall matrix go below it', () => {
    const depthOf = (children: Editor.types.CharNode[]): number => {
      const scene = typeset(b.row(children), makeContext(stix));
      return scene.height - SceneGraph.getSceneBaseline(scene);
    };
    const letter = depthOf([x]);
    const descender = depthOf([b.char('y')]);
    const fraction = depthOf([b.frac([b.char('1')], [b.char('2')])]);
    const matrix = depthOf([
      b.matrix(
        [1, 2, 3, 4, 5, 6].map((n) => b.row([b.char(String(n))])),
        1,
        6,
      ),
    ]);
    expect(descender).toBeGreaterThan(letter + 64 * 0.15);
    expect(fraction).toBeGreaterThan(descender);
    // A matrix is centered on the math axis, so about half of it is below.
    expect(matrix).toBeGreaterThan(fraction * 2);
  });
});

describe('getSceneMetrics', () => {
  test('is the size and baseline of the drawing', () => {
    const b = Editor.builders;
    const scene = typeset(
      b.row([b.frac([b.char('1')], [b.char('y')])]),
      makeContext(stix),
    );
    expect(SceneGraph.getSceneMetrics(scene)).toEqual({
      ...SceneGraph.getSceneSize(scene),
      baseline: SceneGraph.getSceneBaseline(scene),
    });
  });
});

describe('getStroke and getStrokeInFontUnits', () => {
  test('are 0 without a glyph stroke', () => {
    const glyph = Layout.makeGlyph('x', 1, makeContext(stix));
    expect(SceneGraph.getStroke(glyph)).toBe(0);
    expect(SceneGraph.getStrokeInFontUnits(glyph, stix.font)).toBe(0);
  });

  test('scale the em fraction to pixels and to font units', () => {
    const glyph = { size: 64, strokeWidth: 0.02 };
    expect(SceneGraph.getStroke(glyph)).toBeCloseTo(1.28);
    // STIX Two Math has 1000 units per em.
    expect(SceneGraph.getStrokeInFontUnits(glyph, stix.font)).toBe(
      0.02 * stix.font.head.unitsPerEm,
    );
  });
});

const interpolatedNode = (
  fontData: FontData,
  amount: number,
  strokeWidth?: number,
): SceneGraph.InterpolatedGlyph => ({
  type: 'interpolated',
  x: 10,
  y: 20,
  width: 0,
  amount,
  interpolatedGlyph: {
    type: 'InterpolatedGlyph',
    glyphID1: fontData.font.getGlyphID('('),
    glyphID2: fontData.font.getGlyphID(')'),
    amount,
    size: 64,
    fontData,
    isDelimiter: true,
    pending: true,
    strokeWidth,
    style: STYLE,
  },
  style: STYLE,
});

describe('getGlyphDrawing', () => {
  test('scales a glyph from font units to its size, at its position', () => {
    const glyph = Layout.makeGlyph(
      'x',
      stix.font.getGlyphID('x'),
      makeContext(stix),
    );
    expect(SceneGraph.getGlyphDrawing(charNode(glyph, 10, 20))).toEqual({
      x: 10,
      y: 20,
      scale: glyph.size / stix.font.head.unitsPerEm,
      strokeWidth: 0,
      pending: false,
    });
  });

  test('moves a stroked glyph half its stroke to the right', () => {
    const glyph = Layout.makeGlyph(
      'x',
      stix.font.getGlyphID('x'),
      makeContext(stix, 0.02),
    );
    const drawing = SceneGraph.getGlyphDrawing(charNode(glyph, 10, 20));
    expect(drawing.x).toBeCloseTo(10 + SceneGraph.getStroke(glyph) / 2);
    expect(drawing.strokeWidth).toBe(
      SceneGraph.getStrokeInFontUnits(glyph, stix.font),
    );
  });

  test('places an interpolated glyph the same way, and says it is pending', () => {
    const node = interpolatedNode(stix, 0.5, 0.02);
    expect(SceneGraph.getGlyphDrawing(node)).toEqual({
      x: 10 + SceneGraph.getStroke(node.interpolatedGlyph) / 2,
      y: 20,
      scale: 64 / stix.font.head.unitsPerEm,
      strokeWidth: SceneGraph.getStrokeInFontUnits(
        node.interpolatedGlyph,
        stix.font,
      ),
      pending: true,
    });
  });
});

describe('getInterpolatedGlyphPath', () => {
  test("is between the two glyphs' outlines by the amount", () => {
    const node = interpolatedNode(stix, 0.25);
    const { glyphID1, glyphID2 } = node.interpolatedGlyph;
    expect(SceneGraph.getInterpolatedGlyphPath(node)).toEqual(
      lerpPath(
        stix.font.getGlyph(glyphID1).path,
        stix.font.getGlyph(glyphID2).path,
        0.25,
      ),
    );
  });
});

describe('makeGlyphPathCache', () => {
  test('converts each glyph once per font and returns the same path', () => {
    const convert = vi.fn((path: unknown) => ({ path }));
    const getPath = SceneGraph.makeGlyphPathCache(convert);
    const id = stix.font.getGlyphID('x');

    const first = getPath(stix.font, id);
    expect(getPath(stix.font, id)).toBe(first);
    expect(first.path).toBe(stix.font.getGlyph(id).path);
    expect(convert).toHaveBeenCalledTimes(1);

    // The same glyph ID in another font is another glyph.
    expect(getPath(latinModern.font, id)).not.toBe(first);
    expect(convert).toHaveBeenCalledTimes(2);
  });
});

describe('getPlaceholderBox', () => {
  const rect = (width: number): SceneGraph.Rect => ({
    type: 'rect',
    x: 1,
    y: 2,
    width,
    height: 30,
    placeholder: 'idle',
    style: STYLE,
  });

  test("is the rect's box with corners of radius 2", () => {
    expect(SceneGraph.getPlaceholderBox(rect(20))).toEqual({
      x: 1,
      y: 2,
      width: 20,
      height: 30,
      radius: 2,
    });
  });

  test('rounds the corners of a narrow box less', () => {
    expect(SceneGraph.getPlaceholderBox(rect(8)).radius).toBe(1);
  });
});

describe('getPlaceholderGlyphGeometry', () => {
  test('is null for a glyph the font has', () => {
    const context = makeContext(stix);
    const glyph = Layout.makeGlyph('x', stix.font.getGlyphID('x'), context);
    expect(SceneGraph.getPlaceholderGlyphGeometry(charNode(glyph))).toBeNull();
  });

  describe.each(['STIX2Math.otf', 'latinmodern-math.otf'])('%s', (file) => {
    const fontData = (): FontData =>
      file === 'STIX2Math.otf' ? stix : latinModern;

    test("the box's outside edge matches the glyph's metrics", () => {
      const context = makeContext(fontData());
      const glyph = Layout.makePlaceholderGlyph('θ', context);
      const metrics = glyph.placeholder!;
      const scale = glyph.size / fontData().font.head.unitsPerEm;
      const x = 10;
      const y = 50;

      const { box } = SceneGraph.getPlaceholderGlyphGeometry(
        charNode(glyph, x, y),
      )!;

      const half = box.strokeWidth / 2;
      expect(box.x - half).toBeCloseTo(x + metrics.bearingX * scale);
      expect(box.y - half).toBeCloseTo(y - metrics.bearingY * scale);
      expect(box.width + box.strokeWidth).toBeCloseTo(metrics.width * scale);
      expect(box.height + box.strokeWidth).toBeCloseTo(metrics.height * scale);
      expect(box.radius).toBeCloseTo(box.width * 0.2);
    });

    test('the "?" is centred in the box', () => {
      const context = makeContext(fontData());
      const glyph = Layout.makePlaceholderGlyph('θ', context);
      const { box, mark } = SceneGraph.getPlaceholderGlyphGeometry(
        charNode(glyph),
      )!;
      const metrics = fontData().font.getGlyphMetrics(mark.glyphID);

      expect(mark.glyphID).toBe(glyph.glyphID);
      expect(mark.scale).toBeLessThan(
        glyph.size / fontData().font.head.unitsPerEm,
      );
      // The mark is drawn flipped, so its top is at y - bearingY * scale.
      const left = mark.x + metrics.bearingX * mark.scale;
      const top = mark.y - metrics.bearingY * mark.scale;
      const right = left + metrics.width * mark.scale;
      const bottom = top + metrics.height * mark.scale;
      expect((left + right) / 2).toBeCloseTo(box.x + box.width / 2);
      expect((top + bottom) / 2).toBeCloseTo(box.y + box.height / 2);
      expect(mark.strokeWidth).toBe(0);
    });

    test('a glyph stroke thickens the outline but keeps the box inside it the same', () => {
      const plain = Layout.makePlaceholderGlyph('θ', makeContext(fontData()));
      const stroked = Layout.makePlaceholderGlyph(
        'θ',
        makeContext(fontData(), 0.02),
      );
      const a = SceneGraph.getPlaceholderGlyphGeometry(charNode(plain))!;
      const b = SceneGraph.getPlaceholderGlyphGeometry(charNode(stroked))!;

      const stroke = SceneGraph.getStroke(stroked);
      expect(b.box.strokeWidth).toBeCloseTo(a.box.strokeWidth + stroke);
      expect(b.box.width).toBeCloseTo(a.box.width);
      expect(b.box.height).toBeCloseTo(a.box.height);
      // The "?" is scaled down, so its stroke is widened to match the
      // glyphs around it once it's scaled.
      expect(b.mark.strokeWidth * b.mark.scale).toBeCloseTo(stroke);
    });
  });
});

describe('forEachGlyph', () => {
  const visit = (nodes: readonly SceneGraph.Node[]): [FontData, number][] => {
    const visited: [FontData, number][] = [];
    SceneGraph.forEachGlyph(nodes, (fontData, glyphID) => {
      visited.push([fontData, glyphID]);
    });
    return visited;
  };

  test('visits each distinct glyph once, in the order it is first drawn, inside groups', () => {
    const context = makeContext(stix);
    const glyph = (char: string): SceneGraph.Glyph =>
      charNode(Layout.makeGlyph(char, stix.font.getGlyphID(char), context));

    const visited = visit([
      groupNode([glyph('b'), glyph('a')]),
      groupNode([groupNode([glyph('a'), glyph('c')]), glyph('b')]),
    ]);

    expect(visited).toEqual([
      [stix, stix.font.getGlyphID('b')],
      [stix, stix.font.getGlyphID('a')],
      [stix, stix.font.getGlyphID('c')],
    ]);
  });

  test('tells the same glyph ID apart in different fonts', () => {
    const id = 10;
    const visited = visit([
      charNode(Layout.makeGlyph('x', id, makeContext(stix))),
      charNode(Layout.makeGlyph('x', id, makeContext(latinModern))),
      charNode(Layout.makeGlyph('x', id, makeContext(stix))),
    ]);
    expect(visited).toEqual([
      [stix, id],
      [latinModern, id],
    ]);
  });

  test('skips placeholder glyphs, interpolated glyphs, lines and rects', () => {
    const context = makeContext(stix);
    const placeholder = Layout.makePlaceholderGlyph('θ', context);
    const interpolated: SceneGraph.InterpolatedGlyph = {
      type: 'interpolated',
      x: 0,
      y: 0,
      width: 0,
      amount: 0.5,
      interpolatedGlyph: {
        type: 'InterpolatedGlyph',
        glyphID1: 1,
        glyphID2: 2,
        amount: 0.5,
        size: 64,
        fontData: stix,
        isDelimiter: false,
        style: STYLE,
      },
      style: STYLE,
    };
    const visited = visit([
      charNode(placeholder),
      interpolated,
      { type: 'line', x1: 0, y1: 0, x2: 1, y2: 0, thickness: 1, style: STYLE },
      { type: 'rect', x: 0, y: 0, width: 1, height: 1, style: STYLE },
    ]);
    expect(visited).toEqual([]);
  });
});

describe('PLACEHOLDER_COLORS', () => {
  test('has the same colors for each scheme', () => {
    expect(Object.keys(SceneGraph.PLACEHOLDER_COLORS.dark).sort()).toEqual(
      Object.keys(SceneGraph.PLACEHOLDER_COLORS.light).sort(),
    );
  });
});

describe('getPlaceholderPaint', () => {
  test.each<
    [
      SceneGraph.PlaceholderStyle,
      'idle' | 'active',
      SceneGraph.PlaceholderPaint,
    ]
  >([
    ['solid', 'idle', { fill: 'solidBackground', stroke: null }],
    // The cursor stands in for the active solid placeholder.
    ['solid', 'active', { fill: null, stroke: null }],
    ['dashed', 'idle', { fill: null, stroke: 'borderColor' }],
    [
      'dashed',
      'active',
      { fill: 'activeBackground', stroke: 'activeBorderColor' },
    ],
  ])('%s and %s', (style, state, paint) => {
    expect(SceneGraph.getPlaceholderPaint(style, state)).toEqual(paint);
  });
});

describe('colors', () => {
  const line = (stroke?: string): SceneGraph.Line => ({
    type: 'line',
    x1: 0,
    y1: 0,
    x2: 10,
    y2: 0,
    thickness: 1,
    style: { stroke },
  });

  const rect = (
    style: { fill?: string; stroke?: string },
    fill?: string,
  ): SceneGraph.Rect => ({
    type: 'rect',
    x: 0,
    y: 0,
    width: 1,
    height: 1,
    fill,
    style,
  });

  test("getGroupColor is the group's stroke, or else the inherited color", () => {
    const group = (stroke?: string): SceneGraph.Group => ({
      ...groupNode([]),
      style: { stroke },
    });
    expect(SceneGraph.getGroupColor(group('red'), 'black')).toBe('red');
    expect(SceneGraph.getGroupColor(group(), 'black')).toBe('black');
    expect(SceneGraph.getGroupColor(group(''), 'black')).toBe('black');
  });

  test("getGlyphColor is the glyph's fill, or else the inherited color", () => {
    const glyph = Layout.makeGlyph('x', 1, makeContext(stix));
    expect(
      SceneGraph.getGlyphColor(
        { ...charNode(glyph), style: { fill: 'red' } },
        'black',
      ),
    ).toBe('red');
    expect(SceneGraph.getGlyphColor(charNode(glyph), 'black')).toBe('black');
  });

  test("getLineColor is the line's stroke, or else the inherited color, and null for 'none'", () => {
    expect(SceneGraph.getLineColor(line('red'), 'black')).toBe('red');
    expect(SceneGraph.getLineColor(line(), 'black')).toBe('black');
    expect(SceneGraph.getLineColor(line(''), 'black')).toBe('black');
    expect(SceneGraph.getLineColor(line('none'), 'black')).toBeNull();
    expect(SceneGraph.getLineColor(line(), 'none')).toBeNull();
  });

  test('getRectPaint fills with style.fill, then fill, then the inherited color', () => {
    expect(
      SceneGraph.getRectPaint(rect({ fill: 'red' }, 'blue'), 'black'),
    ).toEqual({ fill: 'red', stroke: null });
    expect(SceneGraph.getRectPaint(rect({}, 'blue'), 'black')).toEqual({
      fill: 'blue',
      stroke: null,
    });
    expect(SceneGraph.getRectPaint(rect({}), 'black')).toEqual({
      fill: 'black',
      stroke: null,
    });
  });

  test("getRectPaint outlines only with style.stroke, and draws nothing for 'none'", () => {
    expect(
      SceneGraph.getRectPaint(rect({ fill: 'none', stroke: 'red' }), 'black'),
    ).toEqual({ fill: null, stroke: 'red' });
    expect(SceneGraph.getRectPaint(rect({ stroke: 'none' }), 'black')).toEqual({
      fill: 'black',
      stroke: null,
    });
  });
});
