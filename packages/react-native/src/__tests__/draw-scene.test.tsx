// Tests for drawScene. The text snapshots show the Skia elements it returns,
// which is what decides what's drawn, in a short text form. The other tests
// draw scenes with Skia's headless mode, which draws with CanvasKit (Skia
// compiled to WebAssembly) in Node: some check pixels, and PNG snapshots in
// __image_snapshots__ show each feature as it's drawn. See
// https://shopify.github.io/react-native-skia/docs/getting-started/headless
import * as React from 'react';
import { LoadSkiaWeb } from '@shopify/react-native-skia/lib/module/web';
import type { SkImage, SkPath } from '@shopify/react-native-skia';

import * as Editor from '@math-blocks/editor';
import type { FontData } from '@math-blocks/opentype';
import * as Tex from '@math-blocks/tex';
import * as Typesetter from '@math-blocks/typesetter';

import type * as DrawScene from '../draw-scene';
import type * as RecordScene from '../record-scene';
import { loadLatinModern, loadStix, loadStixBaseOnly } from './fonts';
import { expectToMatchImageSnapshot } from './image-snapshot';

type Headless = typeof import('@shopify/react-native-skia/lib/module/headless');

let drawScene: typeof DrawScene.drawScene;
let recordScene: typeof RecordScene.recordScene;
let headless: Headless;
let stix: FontData;

beforeAll(async () => {
  await LoadSkiaWeb();
  // Skia's web build and the headless module read the CanvasKit instance
  // that LoadSkiaWeb sets up, so they're imported after it.
  ({ drawScene } = await import('../draw-scene'));
  ({ recordScene } = await import('../record-scene'));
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

const isPoint = (value: object): value is { x: number; y: number } =>
  'x' in value &&
  'y' in value &&
  typeof value.x === 'number' &&
  typeof value.y === 'number';

const formatValue = (value: unknown): string => {
  if (typeof value === 'number') {
    return String(round(value));
  }
  if (typeof value === 'string') {
    return JSON.stringify(value);
  }
  if (React.isValidElement(value)) {
    return formatLines(value).join(' ');
  }
  if (Array.isArray(value)) {
    return `[${value.map(formatValue).join(', ')}]`;
  }
  if (value !== null && typeof value === 'object') {
    // A glyph's outline, which is shown by its bounds in font units.
    if (isPath(value)) {
      const { x, y, width, height } = value.getBounds();
      return `path(${[x, y, width, height].map(round).join(' ')})`;
    }
    // A point from vec(), which keeps a reference to CanvasKit.
    if (isPoint(value)) {
      return `(${round(value.x)}, ${round(value.y)})`;
    }
    return `{${Object.entries(value)
      .map(([key, v]) => `${key}: ${formatValue(v)}`)
      .join(', ')}}`;
  }
  return String(value);
};

// One line per element, with its children indented below it.
const formatLines = (element: React.ReactNode, indent = ''): string[] => {
  if (!React.isValidElement(element)) {
    return [];
  }
  const { type } = element;
  const name =
    typeof type === 'string' ? type : (type as { name: string }).name;
  const { children, ...props } = element.props as Record<string, unknown> & {
    children?: React.ReactNode;
  };
  const attributes = Object.entries(props)
    .filter(([, value]) => value !== undefined)
    .map(([key, value]) => `${key}=${formatValue(value)}`);
  return [
    `${indent}${[name, ...attributes].join(' ')}`,
    ...React.Children.toArray(children).flatMap((child) =>
      formatLines(child, `${indent}  `),
    ),
  ];
};

const formatTree = (element: React.ReactElement): string =>
  `\n${formatLines(element).join('\n')}\n`;

describe('drawScene', () => {
  test('glyphs, a fraction rule and a radical', () => {
    const scene = typeset(Tex.parse('\\frac{a+b}{\\sqrt{c}}'));
    expect(formatTree(drawScene(scene))).toMatchSnapshot();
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
    expect(formatTree(drawScene(scene))).toMatchSnapshot();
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
    const lines = formatLines(drawScene(scene));
    // Only the pending parenthesis's group is dimmed: parts that overlap,
    // dimmed one by one, would look darker where they overlap.
    const dimmed = lines.filter((line) => line.includes('layer='));
    expect(dimmed).toHaveLength(1);
    const index = lines.indexOf(dimmed[0]);
    const indent = (line: string): number => line.search(/\S/);
    const parts = lines
      .slice(index + 1)
      .filter((line) => indent(line) === indent(dimmed[0]) + 2);
    expect(dimmed[0]).toMatch(/^ *Group transform=\[\{translateX: [\d.]+\}/);
    expect(parts.length).toBeGreaterThan(1);
  });

  test("characters the font can't draw are drawn as placeholders", async () => {
    const scene = typeset(row([char('θ'), char('+'), char('π', true)]), {
      fontData: await loadStixBaseOnly(),
    });
    expect(formatTree(drawScene(scene))).toMatchSnapshot();
  });

  test('glyph strokes', async () => {
    const scene = typeset(Tex.parse('x^2+\\frac{1}{y}'), {
      fontData: await loadLatinModern(),
      glyphStrokeWidth: 0.015,
    });
    expect(formatTree(drawScene(scene))).toMatchSnapshot();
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
    const element = drawScene({
      ...scene,
      content: {
        ...scene.content,
        children: [...scene.content.children, interpolated],
      },
    });
    expect(formatTree(element)).toMatchSnapshot();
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
      expect(
        formatTree(drawScene(scene(), { placeholders: 'solid' })),
      ).toMatchSnapshot();
    });

    test('dashed', () => {
      expect(
        formatTree(drawScene(scene(), { placeholders: 'dashed' })),
      ).toMatchSnapshot();
    });

    test('with colors of their own', () => {
      const element = drawScene(scene(), {
        placeholders: 'dashed',
        placeholderColors: { borderColor: 'gray', activeBorderColor: 'red' },
      });
      const text = formatTree(element);
      expect(text).toContain('color="gray"');
      expect(text).toContain('color="red"');
      // The colors it leaves out are the defaults.
      expect(text).toContain(
        `color="${Typesetter.SceneGraph.PLACEHOLDER_COLORS.light.activeBackground}"`,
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
    expect(formatTree(drawScene(scene))).toMatchSnapshot();
  });

  test('hitboxes', () => {
    const scene = typeset(Tex.parse('x^2'));
    expect(
      formatTree(drawScene(scene, { showHitboxes: true })),
    ).toMatchSnapshot();
  });

  test('a color and a highlight', () => {
    const scene = typeset(Tex.parse('\\frac{1}{2}'));
    const text = formatTree(
      drawScene(scene, { color: 'teal', highlight: 'yellow' }),
    );
    const { width, height } = Typesetter.SceneGraph.getSceneSize(scene);
    // The highlight covers the whole drawing, behind the math.
    expect(text.split('\n')[2]).toEqual(
      `  Rect x=0 y=0 width=${round(width)} height=${round(height)} color="yellow"`,
    );
    expect(text).toContain('color="teal"');
    expect(text).not.toContain('color="black"');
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

describe('recordScene', () => {
  test('makes one paint for each way of painting, not one per glyph', async () => {
    const { Skia } = await import('@shopify/react-native-skia');
    const makePaint = vi.spyOn(Skia, 'Paint');
    try {
      // Eleven glyphs, all in black, filled.
      recordScene(typeset(Tex.parse('a+b+c+d+e+f')));
      expect(makePaint).toHaveBeenCalledTimes(1);
    } finally {
      makePaint.mockRestore();
    }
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

  // recordScene draws the same as drawScene, so each PNG is checked against
  // both.
  const drawings = {
    drawScene: (
      scene: Typesetter.SceneGraph.Scene,
      options?: DrawScene.DrawSceneOptions,
    ): React.ReactElement => drawScene(scene, options),
    recordScene: (
      scene: Typesetter.SceneGraph.Scene,
      options?: DrawScene.DrawSceneOptions,
    ): React.ReactElement => (
      <headless.Picture picture={recordScene(scene, options)} />
    ),
  };

  test.each(
    Object.keys(cases).flatMap((name) =>
      (['drawScene', 'recordScene'] as const).map((by) => [name, by] as const),
    ),
  )('%s, drawn by %s', async (name, by) => {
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
        {drawings[by](scene, options)}
      </headless.Group>,
    );
    expectToMatchImageSnapshot(headless, image, name);
  });
});
