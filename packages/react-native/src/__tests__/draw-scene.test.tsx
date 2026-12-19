// Tests for drawScene and drawSceneToPicture. The text snapshots show the canvas
// calls that a scene is drawn with, which is what decides what's drawn, in a
// short text form. The other tests
// draw scenes with Skia's headless mode, which draws with CanvasKit (Skia
// compiled to WebAssembly) in Node: some check pixels, and PNG snapshots in
// __image_snapshots__ show each feature as it's drawn. See
// https://shopify.github.io/react-native-skia/docs/getting-started/headless
import * as React from 'react';
import { LoadSkiaWeb } from '@shopify/react-native-skia/lib/module/web';
import type {
  SkCanvas,
  SkImage,
  SkPaint,
  SkPath,
} from '@shopify/react-native-skia';

import * as Editor from '@math-blocks/editor';
import type { FontData } from '@math-blocks/opentype';
import * as Tex from '@math-blocks/tex';
import * as Typesetter from '@math-blocks/typesetter';

import type * as DrawScene from '../draw-scene';
import type * as DrawSceneToPicture from '../draw-scene-to-picture';
import { loadLatinModern, loadStix, loadStixBaseOnly } from './fonts';
import { expectToMatchImageSnapshot } from './image-snapshot';

type Headless = typeof import('@shopify/react-native-skia/lib/module/headless');

let drawScene: typeof DrawScene.drawScene;
let drawSceneOnCanvas: typeof DrawSceneToPicture.drawSceneOnCanvas;
let drawSceneToPicture: typeof DrawSceneToPicture.drawSceneToPicture;
let headless: Headless;
let stix: FontData;

beforeAll(async () => {
  await LoadSkiaWeb();
  // Skia's web build and the headless module read the CanvasKit instance
  // that LoadSkiaWeb sets up, so they're imported after it.
  ({ drawScene } = await import('../draw-scene'));
  ({ drawSceneOnCanvas, drawSceneToPicture } =
    await import('../draw-scene-to-picture'));
  headless = await import('@shopify/react-native-skia/lib/module/headless');
  stix = await loadStix();
});

const { char, row } = Editor.builders;

type TypesetOptions = Partial<Typesetter.Context> & Typesetter.Options;

const typeset = (
  math: Editor.types.CharRow,
  {
    showCursor,
    showActivePlaceholder,
    selectionColor,
    ...context
  }: TypesetOptions = {},
): Typesetter.SceneGraph.Scene =>
  Typesetter.typeset(
    math,
    {
      fontData: stix,
      baseFontSize: 60,
      mathStyle: Typesetter.MathStyle.Display,
      cramped: false,
      renderMode: Typesetter.RenderMode.Static,
      operators: Tex.operators,
      ...context,
    },
    { showCursor, showActivePlaceholder, selectionColor },
  );

// Numbers are rounded so that the snapshots don't change with floating point
// noise.
const round = (value: number): number => Math.round(value * 1000) / 1000;

const isPath = (value: object): value is SkPath =>
  'getBounds' in value && typeof value.getBounds === 'function';

const isPaint = (value: object): value is SkPaint =>
  'getStrokeWidth' in value && typeof value.getStrokeWidth === 'function';

const hex = (channel: number): string =>
  Math.round(channel * 255)
    .toString(16)
    .padStart(2, '0');

// A paint, by its color (with its alpha), and its stroke's width, join and cap if it strokes.
const formatPaint = (paint: SkPaint): string => {
  const [r, g, b, a] = paint.getColor();
  const parts = [`#${[r, g, b, a].map(hex).join('')}`];
  const width = paint.getStrokeWidth();
  if (width > 0) {
    parts.push(
      `stroke=${round(width)}`,
      `join=${paint.getStrokeJoin()}`,
      `cap=${paint.getStrokeCap()}`,
    );
  }
  return `paint(${parts.join(' ')})`;
};

const formatValue = (value: unknown): string => {
  if (typeof value === 'number') {
    return String(round(value));
  }
  if (typeof value === 'string') {
    return JSON.stringify(value);
  }
  if (value !== null && typeof value === 'object') {
    // A glyph's outline, which is shown by its bounds in font units.
    if (isPath(value)) {
      const { x, y, width, height } = value.getBounds();
      return `path(${[x, y, width, height].map(round).join(' ')})`;
    }
    if (isPaint(value)) {
      return formatPaint(value);
    }
    if ('rect' in value && 'rx' in value && 'ry' in value) {
      return `rrect(${formatValue(value.rect)} r=${formatValue(value.rx)})`;
    }
    if ('x' in value && 'y' in value && 'width' in value && 'height' in value) {
      const { x, y, width, height } = value as Record<string, number>;
      return `rect(${[x, y, width, height].map(round).join(' ')})`;
    }
  }
  return String(value);
};

// The calls a scene is drawn with, one per line, indented between each save
// and its restore.
const formatCalls = (
  scene: Typesetter.SceneGraph.Scene,
  options?: DrawScene.DrawSceneOptions,
): string[] => {
  const lines: string[] = [];
  let indent = '';
  const canvas = new Proxy(
    {},
    {
      get:
        (_, name: string) =>
        (...args: unknown[]): void => {
          if (name === 'restore') {
            indent = indent.slice(2);
          }
          lines.push(`${indent}${[name, ...args.map(formatValue)].join(' ')}`);
          if (name === 'save' || name === 'saveLayer') {
            indent += '  ';
          }
        },
    },
  ) as SkCanvas;
  drawSceneOnCanvas(canvas, scene, options);
  return lines;
};

// How a paint of `color` shows in formatCalls's lines, up to its stroke.
const colorText = async (color: string): Promise<string> => {
  const { Skia } = await import('@shopify/react-native-skia');
  const [r, g, b, a] = Skia.Color(color);
  return `paint(#${[r, g, b, a].map(hex).join('')}`;
};

const formatTree = (
  scene: Typesetter.SceneGraph.Scene,
  options?: DrawScene.DrawSceneOptions,
): string => `\n${formatCalls(scene, options).join('\n')}\n`;

describe('drawScene', () => {
  test('glyphs, a fraction rule and a radical', () => {
    const scene = typeset(Tex.parse('\\frac{a+b}{\\sqrt{c}}'));
    expect(formatTree(scene)).toMatchSnapshot();
  });

  test('a pending glyph is in a half-opacity layer', () => {
    const scene = typeset(
      row([
        Editor.builders.delimited(
          [char('x'), char('+'), char('1')],
          char('('),
          char(')', true),
        ),
      ]),
      { renderMode: Typesetter.RenderMode.Dynamic },
    );
    expect(formatTree(scene)).toMatchSnapshot();
  });

  test('a pending delimiter built from parts is dimmed as a whole', () => {
    const continuedFraction = (depth: number): Editor.types.CharNode[] =>
      depth === 0
        ? [char('x')]
        : [
            Editor.builders.frac(
              [char('1')],
              [char('1'), char('+'), ...continuedFraction(depth - 1)],
            ),
          ];
    const scene = typeset(
      row([
        Editor.builders.delimited(
          continuedFraction(5),
          char('('),
          char(')', true),
        ),
      ]),
    );
    const lines = formatCalls(scene);
    // Only the pending parenthesis's group is dimmed: parts that overlap,
    // dimmed one by one, would look darker where they overlap.
    const dimmed = lines.filter((line) => line.includes('saveLayer'));
    expect(dimmed).toHaveLength(1);
    const index = lines.indexOf(dimmed[0]);
    const indent = (line: string): number => line.search(/\S/);
    const end = lines.findIndex(
      (line, i) => i > index && indent(line) <= indent(dimmed[0]),
    );
    const parts = lines
      .slice(index + 1, end)
      .filter((line) => line.trim().startsWith('drawPath'));
    // The group is moved to where it goes in the layer, and its parts drawn.
    expect(lines[index + 1]).toMatch(/^ *translate [\d.]+ /);
    expect(parts.length).toBeGreaterThan(1);
  });

  test("characters the font can't draw are drawn as placeholders", async () => {
    const scene = typeset(row([char('θ'), char('+'), char('π', true)]), {
      fontData: await loadStixBaseOnly(),
    });
    expect(formatTree(scene)).toMatchSnapshot();
  });

  test('glyph strokes', async () => {
    const scene = typeset(Tex.parse('x^2+\\frac{1}{y}'), {
      fontData: await loadLatinModern(),
      glyphStrokeWidth: 0.015,
    });
    expect(formatTree(scene)).toMatchSnapshot();
  });

  test('an interpolated glyph', () => {
    const scene = typeset(row([char('x')]));
    const parenID = stix.font.getGlyphID('(');
    const interpolated: Typesetter.SceneGraph.InterpolatedGlyph = {
      type: 'interpolated',
      x: 40,
      y: 0,
      width: 20,
      amount: 0.5,
      style: {},
      interpolatedGlyph: {
        type: 'InterpolatedGlyph',
        glyphID1: parenID,
        // The next size of the parenthesis.
        glyphID2:
          stix.font.math.variants.getVertGlyphConstruction(parenID)
            ?.mathGlyphVariantRecords[1].variantGlyph ?? parenID,
        amount: 0.5,
        size: 60,
        fontData: stix,
        isDelimiter: true,
        pending: true,
        style: {},
      },
    };
    const text = formatTree({
      ...scene,
      content: {
        ...scene.content,
        children: [...scene.content.children, interpolated],
      },
    });
    expect(text).toMatchSnapshot();
  });

  describe('empty row placeholders', () => {
    // An empty numerator, with the cursor in it, and an empty denominator.
    const math = row([Editor.builders.frac([], [])]);
    const cursor: Editor.Selection = {
      anchor: { path: [0, 0], offset: 0 },
      focus: { path: [0, 0], offset: 0 },
    };
    const scene = (): Typesetter.SceneGraph.Scene =>
      typeset(math, {
        emptyRowPlaceholders: true,
        selection: cursor,
        showCursor: true,
        showActivePlaceholder: true,
      });

    test('solid', () => {
      expect(formatTree(scene(), { placeholders: 'solid' })).toMatchSnapshot();
    });

    test('dashed', () => {
      expect(formatTree(scene(), { placeholders: 'dashed' })).toMatchSnapshot();
    });

    test('with colors of their own', async () => {
      const text = formatTree(scene(), {
        placeholders: 'dashed',
        placeholderColors: { borderColor: 'gray', activeBorderColor: 'red' },
      });
      expect(text).toContain(await colorText('gray'));
      expect(text).toContain(await colorText('red'));
      // The colors it leaves out are the defaults.
      expect(text).toContain(
        await colorText(
          Typesetter.SceneGraph.PLACEHOLDER_COLORS.light.activeBackground,
        ),
      );
    });
  });

  test('a selection', () => {
    const scene = typeset(Tex.parse('a+b'), {
      selection: {
        anchor: { path: [], offset: 0 },
        focus: { path: [], offset: 2 },
      },
      selectionColor: '#b4d5fe',
    });
    expect(formatTree(scene)).toMatchSnapshot();
  });

  test('hitboxes', () => {
    const scene = typeset(Tex.parse('x^2'));
    expect(formatTree(scene, { showHitboxes: true })).toMatchSnapshot();
  });

  test("draws nothing for a line whose stroke is 'none'", () => {
    const scene = typeset(Tex.parse('\\frac{1}{2}'));
    const hide = (
      node: Typesetter.SceneGraph.Node,
    ): Typesetter.SceneGraph.Node =>
      node.type === 'line'
        ? { ...node, style: { stroke: 'none' } }
        : node.type === 'group'
          ? { ...node, children: node.children.map(hide) }
          : node;
    const lines = formatCalls({
      ...scene,
      content: hide(scene.content) as Typesetter.SceneGraph.Group,
    });
    expect(formatCalls(scene).some((l) => l.includes('drawLine'))).toBe(true);
    expect(lines.some((l) => l.includes('drawLine'))).toBe(false);
  });

  test('a color and a highlight', async () => {
    const scene = typeset(Tex.parse('\\frac{1}{2}'));
    const lines = formatCalls(scene, { color: 'teal', highlight: 'yellow' });
    const { width, height } = Typesetter.SceneGraph.getSceneSize(scene);
    // The highlight covers the whole drawing, behind the math.
    expect(lines[0]).toEqual(
      `drawRect rect(0 0 ${round(width)} ${round(height)}) ${await colorText('yellow')})`,
    );
    const text = lines.join('\n');
    expect(text).toContain(await colorText('teal'));
    expect(text).not.toContain(await colorText('black'));
  });
});

describe('drawing with CanvasKit', () => {
  const draw = async (
    scene: Typesetter.SceneGraph.Scene,
    options?: DrawScene.DrawSceneOptions,
  ): Promise<{
    width: number;
    height: number;
    alpha: (x: number, y: number) => number;
  }> => {
    const { width, height } = Typesetter.SceneGraph.getSceneSize(scene);
    const w = Math.ceil(width);
    const h = Math.ceil(height);
    const surface = headless.makeOffscreenSurface(w, h);
    const image: SkImage = await headless.drawOffscreen(
      surface,
      drawScene(scene, options),
    );
    const pixels = image.readPixels(0, 0, image.getImageInfo()) as Uint8Array;
    return {
      width: w,
      height: h,
      alpha: (x, y) => pixels[(y * w + x) * 4 + 3],
    };
  };

  const maxAlpha = (
    drawing: Awaited<ReturnType<typeof draw>>,
    fromX: number,
    toX: number,
  ): number => {
    let max = 0;
    for (let y = 0; y < drawing.height; y++) {
      for (let x = Math.floor(fromX); x < Math.ceil(toX); x++) {
        max = Math.max(max, drawing.alpha(x, y));
      }
    }
    return max;
  };

  test('draws the glyphs inside the drawing', async () => {
    const drawing = await draw(typeset(Tex.parse('x+1')));
    // Some pixels are opaque, and the corners, outside any glyph, are empty.
    expect(maxAlpha(drawing, 0, drawing.width)).toEqual(255);
    expect(drawing.alpha(0, 0)).toEqual(0);
    expect(drawing.alpha(drawing.width - 1, drawing.height - 1)).toEqual(0);
  });

  test('draws a pending glyph at half opacity', async () => {
    const scene = typeset(row([char('x'), char('y', true)]), {
      renderMode: Typesetter.RenderMode.Dynamic,
    });
    // The row's two glyphs.
    const [x, y] = scene.content.children as Typesetter.SceneGraph.Glyph[];
    const drawing = await draw(scene);
    expect(maxAlpha(drawing, x.x + 2, x.x + x.width - 2)).toEqual(255);
    expect(maxAlpha(drawing, y.x + 4, y.x + y.width)).toBeCloseTo(128, -1);
  });
});

describe('drawSceneToPicture', () => {
  test('makes one paint for each way of painting, not one per glyph', async () => {
    const { Skia } = await import('@shopify/react-native-skia');
    const makePaint = vi.spyOn(Skia, 'Paint');
    try {
      // Eleven glyphs, all in black, filled.
      drawSceneToPicture(typeset(Tex.parse('a+b+c+d+e+f')));
      expect(makePaint).toHaveBeenCalledTimes(1);
    } finally {
      makePaint.mockRestore();
    }
  });
});

describe('drawSceneOnCanvas', () => {
  // Draws `element` off screen and returns its pixels.
  const pixelsOf = async (element: React.ReactElement): Promise<Uint8Array> => {
    const surface = headless.makeOffscreenSurface(200, 120);
    const image: SkImage = await headless.drawOffscreen(surface, element);
    return image.readPixels(0, 0, image.getImageInfo()) as Uint8Array;
  };

  test('drawn into a recording at an offset, matches drawScene there', async () => {
    const { Skia } = await import('@shopify/react-native-skia');
    const scene = typeset(Tex.parse('\\frac{a+b}{\\sqrt{c}}+x^2'), {
      baseFontSize: 32,
    });
    const options: DrawScene.DrawSceneOptions = {
      color: 'teal',
      highlight: 'yellow',
    };
    const [x, y] = [37, 21];

    // A background and the scene, recorded as one picture.
    const recorder = Skia.PictureRecorder();
    const canvas = recorder.beginRecording();
    const white = Skia.Paint();
    white.setColor(Skia.Color('white'));
    canvas.drawPaint(white);
    canvas.save();
    canvas.translate(x, y);
    drawSceneOnCanvas(canvas, scene, options);
    canvas.restore();
    // The canvas is as it was before: this is drawn at the origin.
    const red = Skia.Paint();
    red.setColor(Skia.Color('red'));
    canvas.drawRect(Skia.XYWHRect(0, 0, 4, 4), red);
    const picture = recorder.finishRecordingAsPicture();

    const recorded = await pixelsOf(<headless.Picture picture={picture} />);
    const expected = await pixelsOf(
      <headless.Group>
        <headless.Fill color="white" />
        <headless.Group transform={[{ translateX: x }, { translateY: y }]}>
          {drawScene(scene, options)}
        </headless.Group>
        <headless.Rect x={0} y={0} width={4} height={4} color="red" />
      </headless.Group>,
    );
    // Something was drawn, and it's the same, pixel for pixel.
    expect(new Set(recorded).size).toBeGreaterThan(2);
    expect(Buffer.from(recorded).equals(Buffer.from(expected))).toBe(true);
    picture.dispose();
    recorder.dispose();
  });
});

// One PNG per feature that drawScene draws, at a small size, so that a change
// to how any of them looks shows in a PR as a before and after image.
describe('PNG snapshots', () => {
  const FONT_SIZE = 32;

  type Case = () => Promise<{
    readonly scene: Typesetter.SceneGraph.Scene;
    readonly options?: DrawScene.DrawSceneOptions;
  }>;

  const small = (
    math: Editor.types.CharRow,
    options: TypesetOptions = {},
  ): Typesetter.SceneGraph.Scene =>
    typeset(math, { baseFontSize: FONT_SIZE, ...options });

  // An empty numerator with the cursor in it, and an empty denominator.
  const emptyFraction = (): Typesetter.SceneGraph.Scene =>
    small(row([Editor.builders.frac([], [])]), {
      emptyRowPlaceholders: true,
      selection: {
        anchor: { path: [0, 0], offset: 0 },
        focus: { path: [0, 0], offset: 0 },
      },
      showCursor: true,
      showActivePlaceholder: true,
    });

  // A continued fraction tall enough that STIX builds its parentheses from
  // parts: a top, a bottom and an extender between them.
  const continuedFraction = (depth: number): Editor.types.CharNode[] =>
    depth === 0
      ? [char('x')]
      : [
          Editor.builders.frac(
            [char('1')],
            [char('1'), char('+'), ...continuedFraction(depth - 1)],
          ),
        ];
  const assembled = (pending: boolean): Editor.types.CharRow =>
    row([
      Editor.builders.delimited(
        continuedFraction(4),
        char('('),
        char(')', pending),
      ),
    ]);

  const cases: Record<string, Case> = {
    'glyphs-fraction-radical': async () => ({
      scene: small(Tex.parse('\\frac{a+b}{\\sqrt{c}}+x^2')),
    }),
    'pending-glyph': async () => ({
      scene: small(
        row([
          Editor.builders.delimited(
            [char('x'), char('+'), char('1')],
            char('('),
            char(')', true),
          ),
        ]),
        { renderMode: Typesetter.RenderMode.Dynamic },
      ),
    }),
    'assembled-delimiters': async () => ({
      scene: small(assembled(false)),
    }),
    // The parts overlap, so the right parenthesis is only even if it's dimmed
    // as a whole.
    'pending-assembled-delimiter': async () => ({
      scene: small(assembled(true)),
    }),
    // Parentheses this size blend two of STIX's size variants.
    'interpolated-delimiters': async () => ({
      scene: small(Tex.parse('\\left(\\frac{a}{b}\\right)')),
    }),
    'placeholder-glyphs': async () => ({
      scene: small(row([char('\u03B8'), char('+'), char('\u03C0', true)]), {
        fontData: await loadStixBaseOnly(),
      }),
    }),
    'glyph-stroke': async () => ({
      scene: small(Tex.parse('x^2+\\frac{1}{y}'), {
        fontData: await loadLatinModern(),
        glyphStrokeWidth: 0.015,
      }),
    }),
    'solid-placeholders': async () => ({
      scene: emptyFraction(),
      options: { placeholders: 'solid' },
    }),
    'dashed-placeholders': async () => ({
      scene: emptyFraction(),
      options: { placeholders: 'dashed' },
    }),
    selection: async () => ({
      scene: small(Tex.parse('a+b'), {
        selection: {
          anchor: { path: [], offset: 0 },
          focus: { path: [], offset: 2 },
        },
        selectionColor: '#b4d5fe',
      }),
    }),
    hitboxes: async () => ({
      scene: small(Tex.parse('x^2')),
      options: { showHitboxes: true },
    }),
    'color-and-highlight': async () => ({
      scene: small(Tex.parse('\\frac{1}{2}')),
      options: { color: 'teal', highlight: 'yellow' },
    }),
  };

  test.each(Object.keys(cases))('%s', async (name) => {
    const { scene, options } = await cases[name]();
    const { width, height } = Typesetter.SceneGraph.getSceneSize(scene);
    const surface = headless.makeOffscreenSurface(
      Math.ceil(width),
      Math.ceil(height),
    );
    // On white, so that the PNG looks the same on GitHub's light and dark
    // backgrounds.
    const image: SkImage = await headless.drawOffscreen(
      surface,
      <headless.Group>
        <headless.Fill color="white" />
        {drawScene(scene, options)}
      </headless.Group>,
    );
    expectToMatchImageSnapshot(headless, image, name);
  });
});
