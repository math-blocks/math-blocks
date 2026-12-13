// Tests for drawScene and renderScene. The text snapshots show the Canvas 2D
// calls a scene is drawn with, which is what decides what's drawn, in a short
// text form. The other tests draw with @napi-rs/canvas, a Canvas 2D API for
// Node: some check pixels, and PNG snapshots in __image_snapshots__ show each
// feature as it's drawn.
import fs from 'fs';
import path from 'path';
import { Blob } from 'buffer';

import { createCanvas, Path2D } from '@napi-rs/canvas';
import type { Canvas } from '@napi-rs/canvas';

import * as Editor from '@math-blocks/editor';
import { getFontData, parse } from '@math-blocks/opentype';
import type { FontData } from '@math-blocks/opentype';
import * as Tex from '@math-blocks/tex';
import * as Typesetter from '@math-blocks/typesetter';

import { drawScene, renderScene } from '../draw-scene';
import type { CanvasContext, DrawSceneOptions } from '../draw-scene';
import { loadLatinModern, loadStix, loadStixBaseOnly } from './fonts';
import { expectToMatchImageSnapshot } from './image-snapshot';
import { getContext, installCanvasGlobals } from './napi-canvas';

let stix: FontData;

beforeAll(async () => {
  stix = await loadStix();
});

beforeEach(() => {
  installCanvasGlobals();
});

afterEach(() => {
  vi.unstubAllGlobals();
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

const formatValue = (value: unknown): string => {
  if (typeof value === 'number') {
    return String(round(value));
  }
  if (typeof value === 'string') {
    return JSON.stringify(value);
  }
  if (value instanceof Path2D) {
    // A glyph's outline, which is shown by its bounds in font units.
    const [left, top, right, bottom] = value.computeTightBounds();
    return `path(${[left, top, right - left, bottom - top].map(round).join(' ')})`;
  }
  if (Array.isArray(value)) {
    return `[${value.map(formatValue).join(', ')}]`;
  }
  if (value !== null && typeof value === 'object' && 'width' in value) {
    const { width, height } = value as { width: number; height: number };
    return `canvas(${width}×${height})`;
  }
  return String(value);
};

// Wraps `context` so that each call made on it, and each property set, is
// written to `lines`, indented between each save and its restore.
const record = (
  context: CanvasContext,
  lines: string[],
  label: string,
): CanvasContext => {
  let indent = '';
  const write = (text: string): void => {
    lines.push(`${label}${indent}${text}`);
  };
  return new Proxy(context, {
    get: (target, name: string) => {
      const value = Reflect.get(target, name, target) as unknown;
      if (typeof value !== 'function') {
        return value;
      }
      return (...args: unknown[]): unknown => {
        if (name === 'restore') {
          indent = indent.slice(2);
        }
        if (name !== 'getTransform') {
          write([name, ...args.map(formatValue)].join(' '));
        }
        if (name === 'save') {
          indent += '  ';
        }
        return (value as (...a: unknown[]) => unknown).apply(target, args);
      };
    },
    set: (target, name: string, value: unknown) => {
      write(`${name} = ${formatValue(value)}`);
      return Reflect.set(target, name, value, target);
    },
  });
};

// The calls a scene is drawn with, one per line. The calls on a layer that
// a pending node is drawn in start with "layer".
const formatCalls = (
  scene: Typesetter.SceneGraph.Scene,
  options?: DrawSceneOptions,
): string[] => {
  const lines: string[] = [];
  let layers = 0;
  vi.stubGlobal(
    'OffscreenCanvas',
    class {
      constructor(width: number, height: number) {
        const canvas = createCanvas(width, height);
        const context = record(getContext(canvas), lines, `layer ${layers++}|`);
        canvas.getContext = (() => context) as unknown as Canvas['getContext'];
        return canvas;
      }
    },
  );
  const { width, height } = Typesetter.SceneGraph.getSceneSize(scene);
  const canvas = createCanvas(Math.ceil(width), Math.ceil(height));
  drawScene(record(getContext(canvas), lines, ''), scene, options);
  return lines;
};

const formatTree = (
  scene: Typesetter.SceneGraph.Scene,
  options?: DrawSceneOptions,
): string => `\n${formatCalls(scene, options).join('\n')}\n`;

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

const assembled = (depth: number, pending: boolean): Editor.types.CharRow =>
  row([
    Editor.builders.delimited(
      continuedFraction(depth),
      char('('),
      char(')', pending),
    ),
  ]);

const pendingParen = row([
  Editor.builders.delimited(
    [char('x'), char('+'), char('1')],
    char('('),
    char(')', true),
  ),
]);

// An empty numerator, with the cursor in it, and an empty denominator.
const emptyFraction = (
  options: TypesetOptions = {},
): Typesetter.SceneGraph.Scene =>
  typeset(row([Editor.builders.frac([], [])]), {
    emptyRowPlaceholders: true,
    selection: {
      anchor: { path: [0, 0], offset: 0 },
      focus: { path: [0, 0], offset: 0 },
    },
    showCursor: true,
    showActivePlaceholder: true,
    ...options,
  });

describe('drawScene calls', () => {
  test('glyphs, a fraction rule and a radical', () => {
    const scene = typeset(Tex.parse('\\frac{a+b}{\\sqrt{c}}'));
    expect(formatTree(scene)).toMatchSnapshot();
  });

  test('a pending glyph is drawn at half opacity', () => {
    const scene = typeset(pendingParen, {
      renderMode: Typesetter.RenderMode.Dynamic,
    });
    const text = formatTree(scene);
    // An unstroked glyph has no parts that overlap, so it needs no layer.
    expect(text).toContain('globalAlpha = 0.5');
    expect(text).not.toContain('layer');
    expect(text).toMatchSnapshot();
  });

  test('a pending stroked glyph is drawn in a layer', () => {
    const scene = typeset(pendingParen, {
      renderMode: Typesetter.RenderMode.Dynamic,
      glyphStrokeWidth: 0.015,
    });
    const lines = formatCalls(scene);
    // The fill and the stroke are drawn in the layer, and the layer is
    // drawn on the canvas at half opacity, as a whole.
    const layerCalls = lines.filter((line) => line.startsWith('layer 0|'));
    expect(layerCalls.some((line) => line.includes('fill path('))).toBe(true);
    expect(layerCalls.some((line) => line.includes('stroke path('))).toBe(true);
    const drawImage = lines.findIndex((line) => line.includes('drawImage'));
    expect(
      lines.slice(drawImage - 2, drawImage + 1).map((l) => l.trim()),
    ).toEqual([
      'setTransform 1 0 0 1 0 0',
      'globalAlpha = 0.5',
      expect.stringMatching(/^drawImage canvas\(\d+×\d+\) 0 0$/),
    ]);
  });

  test('a pending delimiter built from parts is dimmed as a whole', () => {
    const lines = formatCalls(typeset(assembled(5, true)));
    // Only the pending parenthesis's group is drawn in a layer: parts that
    // overlap, dimmed one by one, would look darker where they overlap.
    expect(lines.filter((line) => line.includes('drawImage'))).toHaveLength(1);
    const parts = lines.filter(
      (line) => line.startsWith('layer 0|') && line.includes('fill path('),
    );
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
    const scene = typeset(Tex.parse('\\left(\\frac{a}{b}\\right)'));
    const text = formatTree(scene);
    expect(text).toMatchSnapshot();
  });

  describe('empty row placeholders', () => {
    test('solid', () => {
      expect(
        formatTree(emptyFraction(), { placeholders: 'solid' }),
      ).toMatchSnapshot();
    });

    test('dashed', () => {
      expect(
        formatTree(emptyFraction(), { placeholders: 'dashed' }),
      ).toMatchSnapshot();
    });

    test('with colors of their own', () => {
      const text = formatTree(emptyFraction(), {
        placeholders: 'dashed',
        placeholderColors: { borderColor: 'gray', activeBorderColor: 'red' },
      });
      expect(text).toContain('strokeStyle = "gray"');
      expect(text).toContain('strokeStyle = "red"');
      // The colors it leaves out are the defaults.
      expect(text).toContain(
        `fillStyle = "${Typesetter.SceneGraph.PLACEHOLDER_COLORS.light.activeBackground}"`,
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

  test('a color and a highlight', () => {
    const scene = typeset(Tex.parse('\\frac{1}{2}'));
    const lines = formatCalls(scene, { color: 'teal', highlight: 'yellow' });
    const { width, height } = Typesetter.SceneGraph.getSceneSize(scene);
    // The highlight covers the whole drawing, behind the math.
    expect(lines.slice(0, 3)).toEqual([
      'save',
      '  fillStyle = "yellow"',
      `  fillRect 0 0 ${round(width)} ${round(height)}`,
    ]);
    const text = lines.join('\n');
    expect(text).toContain('"teal"');
    expect(text).not.toContain('"black"');
  });

  test("a group's stroke is the color of what's in it", () => {
    const scene = typeset(Tex.parse('x'));
    const text = formatTree({
      ...scene,
      content: { ...scene.content, style: { stroke: 'purple' } },
    });
    expect(text).toContain('fillStyle = "purple"');
    expect(text).not.toContain('"black"');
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
    const text = formatTree({
      ...scene,
      content: hide(scene.content) as Typesetter.SceneGraph.Group,
    });
    expect(formatTree(scene)).toContain('lineTo');
    expect(text).not.toContain('lineTo');
  });

  test('throws on a node of an unknown type', () => {
    const scene = typeset(Tex.parse('x'));
    const unknown = {
      type: 'circle',
      style: {},
    } as unknown as Typesetter.SceneGraph.Node;
    expect(() =>
      formatCalls({
        ...scene,
        content: { ...scene.content, children: [unknown] },
      }),
    ).toThrow();
  });

  test("leaves the context's state as it found it", () => {
    const lines = formatCalls(typeset(assembled(5, true)), {
      showHitboxes: true,
      highlight: 'yellow',
      placeholders: 'dashed',
    });
    const main = lines.filter((line) => !line.startsWith('layer'));
    // Every property it sets is set between a save and its restore.
    expect(main[0]).toEqual('save');
    expect(main[main.length - 1]).toEqual('restore');
    expect(main.filter((line) => line.trim() === 'save')).toHaveLength(
      main.filter((line) => line.trim() === 'restore').length,
    );
  });
});

describe('drawing with @napi-rs/canvas', () => {
  type Drawing = {
    readonly width: number;
    readonly height: number;
    readonly alpha: (x: number, y: number) => number;
  };

  const draw = (
    scene: Typesetter.SceneGraph.Scene,
    options?: DrawSceneOptions,
  ): Drawing => {
    const canvas = createCanvas(1, 1);
    renderScene(canvas as unknown as OffscreenCanvas, scene, {
      ...options,
      pixelRatio: 1,
    });
    const { data } = canvas
      .getContext('2d')
      .getImageData(0, 0, canvas.width, canvas.height);
    return {
      width: canvas.width,
      height: canvas.height,
      alpha: (x, y) => data[(y * canvas.width + x) * 4 + 3],
    };
  };

  const maxAlpha = (drawing: Drawing, fromX: number, toX: number): number => {
    let max = 0;
    for (let y = 0; y < drawing.height; y++) {
      for (let x = Math.floor(fromX); x < Math.ceil(toX); x++) {
        max = Math.max(max, drawing.alpha(x, y));
      }
    }
    return max;
  };

  test('draws the glyphs inside the drawing', () => {
    const drawing = draw(typeset(Tex.parse('x+1')));
    // Some pixels are opaque, and the corners, outside any glyph, are empty.
    expect(maxAlpha(drawing, 0, drawing.width)).toEqual(255);
    expect(drawing.alpha(0, 0)).toEqual(0);
    expect(drawing.alpha(drawing.width - 1, drawing.height - 1)).toEqual(0);
  });

  test.each([
    ['without a stroke', undefined],
    ['with a stroke, in a layer', 0.015],
  ])('draws a pending glyph at half opacity, %s', (_, glyphStrokeWidth) => {
    const scene = typeset(row([char('x'), char('y', true)]), {
      renderMode: Typesetter.RenderMode.Dynamic,
      glyphStrokeWidth,
    });
    // The row's two glyphs.
    const [x, y] = scene.content.children as Typesetter.SceneGraph.Glyph[];
    const drawing = draw(scene);
    expect(maxAlpha(drawing, x.x + 2, x.x + x.width - 2)).toEqual(255);
    // Where the stroke overlaps the fill, it's no darker than elsewhere.
    expect(maxAlpha(drawing, y.x + 4, y.x + y.width)).toBeCloseTo(128, -1);
  });

  test("draws a TrueType font's quadratic outlines", async () => {
    const file = path.join(
      __dirname,
      '../../../../assets/PennstanderMathVF.ttf',
    );
    const fontData = getFontData(
      await parse(new Blob([fs.readFileSync(file)])),
      'Pennstander',
    );
    const drawing = draw(typeset(Tex.parse('x+1'), { fontData }));
    expect(maxAlpha(drawing, 0, drawing.width)).toEqual(255);
  });

  test("without OffscreenCanvas, makes a layer with the canvas's document", () => {
    vi.stubGlobal('OffscreenCanvas', undefined);
    const scene = typeset(assembled(5, true));
    const { width, height } = Typesetter.SceneGraph.getSceneSize(scene);
    const canvas = createCanvas(Math.ceil(width), Math.ceil(height));
    const createElement = vi.fn(() => createCanvas(1, 1));
    const element = Object.assign(canvas, {
      ownerDocument: { createElement },
    });
    const context = getContext(canvas);
    Object.defineProperty(context, 'canvas', { value: element });
    drawScene(context, scene);
    expect(createElement).toHaveBeenCalledWith('canvas');
  });

  test('without OffscreenCanvas or a document, draws a pending group with globalAlpha', () => {
    vi.stubGlobal('OffscreenCanvas', undefined);
    const drawing = draw(typeset(assembled(5, true)));
    expect(maxAlpha(drawing, 0, drawing.width)).toEqual(255);
  });
});

describe('renderScene', () => {
  test('sizes the canvas for the pixel ratio and draws the scene scaled up', () => {
    const scene = typeset(Tex.parse('x^2'));
    const { width, height } = Typesetter.SceneGraph.getSceneSize(scene);
    const canvas = createCanvas(1, 1);
    renderScene(canvas as unknown as OffscreenCanvas, scene, {
      pixelRatio: 2,
    });
    expect(canvas.width).toEqual(Math.ceil(width * 2));
    expect(canvas.height).toEqual(Math.ceil(height * 2));

    // The same pixels as drawScene draws, scaled by 2.
    const expected = createCanvas(canvas.width, canvas.height);
    const context = getContext(expected);
    context.scale(2, 2);
    drawScene(context, scene);
    expect(
      canvas.toBuffer('image/png').equals(expected.toBuffer('image/png')),
    ).toBe(true);
  });

  test("sets an HTML canvas's CSS size to the drawing's size", () => {
    const scene = typeset(Tex.parse('x^2'));
    const canvas = createCanvas(1, 1);
    const style = { width: '', height: '' };
    const element = Object.assign(canvas, { style });
    renderScene(element as unknown as HTMLCanvasElement, scene, {
      pixelRatio: 3,
    });
    expect(style).toEqual({
      width: `${canvas.width / 3}px`,
      height: `${canvas.height / 3}px`,
    });
  });

  test('throws if the canvas has no 2D context', () => {
    const canvas = { width: 0, height: 0, getContext: () => null };
    expect(() =>
      renderScene(canvas as unknown as OffscreenCanvas, typeset(row([]))),
    ).toThrow(/no 2D context/);
  });
});

// One PNG per feature that drawScene draws, at a small size, so that a change
// to how any of them looks shows in a PR as a before and after image.
describe('PNG snapshots', () => {
  const FONT_SIZE = 32;

  type Case = () => Promise<{
    readonly scene: Typesetter.SceneGraph.Scene;
    readonly options?: DrawSceneOptions;
  }>;

  const small = (
    math: Editor.types.CharRow,
    options: TypesetOptions = {},
  ): Typesetter.SceneGraph.Scene =>
    typeset(math, { baseFontSize: FONT_SIZE, ...options });

  const cases: Record<string, Case> = {
    'glyphs-fraction-radical': async () => ({
      scene: small(Tex.parse('\\frac{a+b}{\\sqrt{c}}+x^2')),
    }),
    'pending-glyph': async () => ({
      scene: small(pendingParen, {
        renderMode: Typesetter.RenderMode.Dynamic,
      }),
    }),
    'assembled-delimiters': async () => ({
      scene: small(assembled(4, false)),
    }),
    // The parts overlap, so the right parenthesis is only even if it's dimmed
    // as a whole.
    'pending-assembled-delimiter': async () => ({
      scene: small(assembled(4, true)),
    }),
    // Parentheses this size blend two of STIX's size variants.
    'interpolated-delimiters': async () => ({
      scene: small(Tex.parse('\\left(\\frac{a}{b}\\right)')),
    }),
    'placeholder-glyphs': async () => ({
      scene: small(row([char('θ'), char('+'), char('π', true)]), {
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
      scene: emptyFraction({ baseFontSize: FONT_SIZE }),
      options: { placeholders: 'solid' },
    }),
    'dashed-placeholders': async () => ({
      scene: emptyFraction({ baseFontSize: FONT_SIZE }),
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
    const canvas = createCanvas(Math.ceil(width), Math.ceil(height));
    const context = getContext(canvas);
    // On white, so that the PNG looks the same on GitHub's light and dark
    // backgrounds.
    context.fillStyle = 'white';
    context.fillRect(0, 0, canvas.width, canvas.height);
    drawScene(context, scene, options);
    expectToMatchImageSnapshot(canvas, name);
  });
});
