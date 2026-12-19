import { UnreachableCaseError } from '@math-blocks/core';
import type * as OpenType from '@math-blocks/opentype';
import { SceneGraph } from '@math-blocks/typesetter';

// Draws a scene graph with the Canvas 2D API: the SVG renderer in
// @math-blocks/react and the Skia renderer in @math-blocks/react-native draw
// the same scene, layer by layer, and the arithmetic is shared through the
// helpers in SceneGraph, so all three draw the same thing.

/**
 * A 2D context to draw on: an HTML `<canvas>`'s, or an `OffscreenCanvas`'s,
 * such as one in a worker.
 */
export type CanvasContext =
  | CanvasRenderingContext2D
  | OffscreenCanvasRenderingContext2D;

/**
 * How empty rows, such as an empty numerator or subscript, are drawn, when
 * the scene was typeset with the context's `emptyRowPlaceholders` on:
 * - `'solid'`: a light gray filled box, which disappears, leaving only the
 *   cursor, in the row the cursor is in while the editor has focus.
 * - `'dashed'`: a box with a dashed outline and no fill. In the row the cursor
 *   is in, while the editor has focus, the outline is blue and the box is
 *   filled light blue.
 *
 * The same as `EmptyRowPlaceholders` in `@math-blocks/react`, without
 * `'none'`: a scene typeset without placeholders has none to draw. The colors
 * are set with `placeholderColors`.
 */
export type PlaceholderStyle = 'dashed' | 'solid';

/** Options for `drawScene` and `renderScene`. */
export type DrawSceneOptions = {
  /**
   * The color glyphs and rules are drawn in where the scene doesn't give one,
   * the role CSS `color` plays for the SVG renderer. Any CSS color. Defaults
   * to black.
   */
  readonly color?: string;
  /** Draws the bounding box of each group and glyph. */
  readonly showHitboxes?: boolean;
  /** A color to fill the whole drawing with, behind the math. */
  readonly highlight?: string;
  /**
   * How to draw the placeholders in empty rows, which the scene has when it
   * was typeset with the context's `emptyRowPlaceholders` on. Defaults to
   * `'solid'`.
   */
  readonly placeholders?: PlaceholderStyle;
  /**
   * The placeholders' colors. Any left out are the light color scheme's (see
   * `SceneGraph.PLACEHOLDER_COLORS` in `@math-blocks/typesetter`).
   */
  readonly placeholderColors?: Partial<SceneGraph.PlaceholderColors>;
};

type DrawContext = {
  // The color that SVG's `currentColor` resolves to: the color the scene is
  // drawn in, or the color of the nearest group that sets one.
  readonly color: string;
  readonly placeholders: PlaceholderStyle;
  readonly placeholderColors: SceneGraph.PlaceholderColors;
};

const pathFromFontPath = (path: OpenType.Path): Path2D => {
  const result = new Path2D();
  for (const cmd of path) {
    switch (cmd.type) {
      case 'M':
        result.moveTo(cmd.x, cmd.y);
        break;
      case 'L':
        result.lineTo(cmd.x, cmd.y);
        break;
      case 'C':
        result.bezierCurveTo(cmd.x1, cmd.y1, cmd.x2, cmd.y2, cmd.x, cmd.y);
        break;
      case 'Q':
        result.quadraticCurveTo(cmd.x1, cmd.y1, cmd.x, cmd.y);
        break;
      default:
        result.closePath();
    }
  }
  return result;
};

// Each glyph's Path2D is built once per font and reused by every drawing, the
// role the SVG renderer's <defs> play.
const getPath = SceneGraph.makeGlyphPathCache(pathFromFontPath);

const isNone = (color: string | undefined): boolean => color === 'none';

// The opacity pending glyphs and groups are drawn at.
const PENDING_OPACITY = 0.5;

type Layer = {
  readonly canvas: OffscreenCanvas | HTMLCanvasElement;
  readonly context: CanvasContext;
};

// The layers each canvas has drawn pending nodes in, one for each level of
// nesting, kept so that they're made once rather than on every draw.
const layers = new WeakMap<object, Layer[]>();

const makeCanvas = (
  like: CanvasContext['canvas'],
  width: number,
  height: number,
): OffscreenCanvas | HTMLCanvasElement | null => {
  if (typeof OffscreenCanvas !== 'undefined') {
    return new OffscreenCanvas(width, height);
  }
  const doc = 'ownerDocument' in like ? like.ownerDocument : undefined;
  if (!doc) {
    return null;
  }
  const canvas = doc.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
};

// A canvas's 2D context. Both kinds of canvas return the same kinds of
// context, and the cast picks getContext's overload for '2d' on either, which
// older versions of TypeScript can't do on a union of the two.
const get2dContext = (
  canvas: HTMLCanvasElement | OffscreenCanvas,
): CanvasContext | null => (canvas as HTMLCanvasElement).getContext('2d');

// A transparent canvas the size of `context`'s, with the same transform, to
// draw a pending node in, or null where one can't be made.
const getLayer = (context: CanvasContext, depth: number): Layer | null => {
  const { canvas } = context;
  let stack = layers.get(canvas);
  if (!stack) {
    stack = [];
    layers.set(canvas, stack);
  }
  let layer: Layer | undefined = stack[depth];
  if (
    !layer ||
    layer.canvas.width !== canvas.width ||
    layer.canvas.height !== canvas.height
  ) {
    const layerCanvas = makeCanvas(canvas, canvas.width, canvas.height);
    const layerContext = layerCanvas && get2dContext(layerCanvas);
    if (!layerCanvas || !layerContext) {
      return null;
    }
    layer = { canvas: layerCanvas, context: layerContext };
    stack[depth] = layer;
  }
  const { context: layerContext } = layer;
  layerContext.setTransform(1, 0, 0, 1, 0, 0);
  layerContext.clearRect(0, 0, canvas.width, canvas.height);
  layerContext.setTransform(context.getTransform());
  return layer;
};

// How deep the pending layer being drawn in is, so that a pending glyph in a
// pending group gets a layer of its own.
let layerDepth = 0;

/**
 * Draws something pending at half opacity, composited as a whole, as SVG's
 * `opacity` and Skia's `saveLayer` do, so that where its parts overlap, such
 * as a glyph's fill and stroke, or the parts of a delimiter built from a glyph
 * assembly, it isn't any darker. That takes a layer, a canvas of its own to
 * draw in. `overlaps` says whether the drawing has parts that overlap: if it
 * doesn't, it's drawn with `globalAlpha` instead, which is quicker.
 */
const drawPending = (
  context: CanvasContext,
  overlaps: boolean,
  draw: (context: CanvasContext) => void,
): void => {
  const layer = overlaps ? getLayer(context, layerDepth) : null;
  if (!layer) {
    context.save();
    context.globalAlpha *= PENDING_OPACITY;
    draw(context);
    context.restore();
    return;
  }
  layerDepth++;
  try {
    draw(layer.context);
  } finally {
    layerDepth--;
  }
  context.save();
  context.setTransform(1, 0, 0, 1, 0, 0);
  context.globalAlpha *= PENDING_OPACITY;
  context.drawImage(layer.canvas, 0, 0);
  context.restore();
};

const drawOutline = (
  context: CanvasContext,
  path: Path2D,
  color: string,
  { x, y, scale, strokeWidth, pending }: SceneGraph.GlyphDrawing,
): void => {
  const draw = (target: CanvasContext): void => {
    target.save();
    target.translate(x, y);
    target.scale(scale, -scale);
    target.fillStyle = color;
    target.fill(path);
    if (strokeWidth > 0) {
      target.strokeStyle = color;
      target.lineWidth = strokeWidth;
      target.lineJoin = 'round';
      target.stroke(path);
    }
    target.restore();
  };
  if (pending) {
    drawPending(context, strokeWidth > 0, draw);
  } else {
    draw(context);
  }
};

const roundRect = (
  context: CanvasContext,
  { x, y, width, height, radius }: SceneGraph.PlaceholderBox,
): void => {
  context.beginPath();
  context.roundRect(x, y, width, height, radius);
};

const drawGlyph = (
  context: CanvasContext,
  node: SceneGraph.Glyph,
  drawContext: DrawContext,
): void => {
  const { glyph, style } = node;
  const color = style.fill ?? drawContext.color;
  const placeholder = SceneGraph.getPlaceholderGlyphGeometry(node);
  if (!placeholder) {
    drawOutline(
      context,
      getPath(glyph.fontData.font, glyph.glyphID),
      color,
      SceneGraph.getGlyphDrawing(node),
    );
    return;
  }
  const { box, mark } = placeholder;
  const draw = (target: CanvasContext): void => {
    target.save();
    roundRect(target, box);
    target.strokeStyle = color;
    target.lineWidth = box.strokeWidth;
    target.stroke();
    target.restore();
    drawOutline(target, getPath(glyph.fontData.font, mark.glyphID), color, {
      ...mark,
      pending: false,
    });
  };
  if (glyph.pending) {
    drawPending(context, mark.strokeWidth > 0, draw);
  } else {
    draw(context);
  }
};

const drawInterpolatedGlyph = (
  context: CanvasContext,
  node: SceneGraph.InterpolatedGlyph,
  drawContext: DrawContext,
): void => {
  drawOutline(
    context,
    pathFromFontPath(SceneGraph.getInterpolatedGlyphPath(node)),
    node.style.fill ?? drawContext.color,
    SceneGraph.getGlyphDrawing(node),
  );
};

const drawLine = (
  context: CanvasContext,
  node: SceneGraph.Line,
  drawContext: DrawContext,
): void => {
  // An empty stroke is unset, as in the SVG renderer, where `stroke="none"`
  // draws nothing. Canvas would ignore 'none' and stroke in the last color.
  const stroke = node.style.stroke || drawContext.color;
  if (isNone(stroke)) {
    return;
  }
  context.save();
  context.beginPath();
  context.moveTo(node.x1, node.y1);
  context.lineTo(node.x2, node.y2);
  context.strokeStyle = stroke;
  context.lineWidth = node.thickness;
  context.lineCap = 'butt';
  context.stroke();
  context.restore();
};

const drawPlaceholder = (
  context: CanvasContext,
  node: SceneGraph.Rect,
  state: NonNullable<SceneGraph.Rect['placeholder']>,
  drawContext: DrawContext,
): void => {
  const colors = drawContext.placeholderColors;
  const box = SceneGraph.getPlaceholderBox(node);
  if (drawContext.placeholders === 'solid') {
    if (state === 'idle') {
      context.save();
      roundRect(context, box);
      context.fillStyle = colors.solidBackground;
      context.fill();
      context.restore();
    }
    return;
  }
  context.save();
  roundRect(context, box);
  if (state === 'active') {
    context.fillStyle = colors.activeBackground;
    context.fill();
  }
  context.strokeStyle =
    state === 'active' ? colors.activeBorderColor : colors.borderColor;
  context.lineWidth = SceneGraph.PLACEHOLDER_BORDER_WIDTH;
  context.setLineDash([...SceneGraph.PLACEHOLDER_DASH]);
  context.stroke();
  context.restore();
};

const drawRect = (
  context: CanvasContext,
  node: SceneGraph.Rect,
  drawContext: DrawContext,
): void => {
  const fill = node.style.fill ?? node.fill ?? drawContext.color;
  const stroke = node.style.stroke;
  const { x, y, width, height } = node;
  if (!isNone(fill)) {
    context.fillStyle = fill;
    context.fillRect(x, y, width, height);
  }
  if (stroke !== undefined && !isNone(stroke)) {
    context.save();
    context.strokeStyle = stroke;
    context.lineWidth = 1;
    context.strokeRect(x, y, width, height);
    context.restore();
  }
};

const drawGroup = (
  context: CanvasContext,
  node: SceneGraph.Group,
  drawContext: DrawContext,
): void => {
  const childContext = node.style.stroke
    ? { ...drawContext, color: node.style.stroke }
    : drawContext;
  const draw = (target: CanvasContext): void => {
    target.save();
    target.translate(node.x, node.y);
    for (const child of node.children) {
      drawNode(target, child, childContext);
    }
    target.restore();
  };
  if (node.pending) {
    // A pending group is a delimiter built from parts, which overlap.
    drawPending(context, true, draw);
  } else {
    draw(context);
  }
};

const drawNode = (
  context: CanvasContext,
  node: SceneGraph.Node,
  drawContext: DrawContext,
): void => {
  switch (node.type) {
    case 'char':
      return drawGlyph(context, node, drawContext);
    case 'interpolated':
      return drawInterpolatedGlyph(context, node, drawContext);
    case 'group':
      return drawGroup(context, node, drawContext);
    case 'line':
      return drawLine(context, node, drawContext);
    case 'rect':
      return node.placeholder
        ? drawPlaceholder(context, node, node.placeholder, drawContext)
        : drawRect(context, node, drawContext);
    default:
      throw new UnreachableCaseError(node);
  }
};

/**
 * Draws a scene on a canvas's 2D context, with the top-left corner of the
 * drawing at the context's origin, and leaves the context's state (its
 * transform, styles and clip) as it found it. The drawing is
 * `SceneGraph.getSceneSize(scene)` in size, in the context's units.
 *
 * Use it to draw math as part of a drawing of your own: for example, a
 * diagram's background, then each of its math labels, translated to its
 * place. To draw only the math, filling a canvas, use `renderScene`, which
 * also sizes the canvas.
 *
 * Pending glyphs and groups, such as a closing parenthesis the editor added,
 * are drawn at half opacity. Where they have parts that overlap, they're drawn
 * in a canvas of their own first, made with `OffscreenCanvas` or the canvas's
 * document, so that the overlaps aren't darker.
 *
 * @param context The context to draw on.
 * @param scene The scene to draw.
 * @param options How to draw it.
 */
export const drawScene = (
  context: CanvasContext,
  scene: SceneGraph.Scene,
  options: DrawSceneOptions = {},
): void => {
  const drawContext: DrawContext = {
    color: options.color ?? 'black',
    placeholders: options.placeholders ?? 'solid',
    placeholderColors: {
      ...SceneGraph.PLACEHOLDER_COLORS.light,
      ...options.placeholderColors,
    },
  };
  const { width, height } = SceneGraph.getSceneSize(scene);
  const { x: padding, y: yAdjust } = SceneGraph.getSceneOffset(scene);
  context.save();
  try {
    if (options.highlight !== undefined) {
      context.fillStyle = options.highlight;
      context.fillRect(0, 0, width, height);
    }
    context.save();
    context.translate(padding, yAdjust);
    // The selection layer is empty when nothing is selected and there's no
    // cursor to draw.
    if (scene.selection.children.length > 0) {
      drawGroup(context, scene.selection, drawContext);
    }
    drawGroup(context, scene.content, drawContext);
    context.restore();
    // As in the SVG renderer, the hitboxes aren't moved down by yAdjust.
    if (options.showHitboxes) {
      context.translate(padding, 0);
      drawGroup(context, scene.hitboxes, drawContext);
    }
  } finally {
    context.restore();
  }
};

/** Options for `renderScene`. */
export type RenderSceneOptions = DrawSceneOptions & {
  /**
   * How many of the canvas's pixels there are to each CSS pixel of the
   * scene. Defaults to `window.devicePixelRatio` where there is a window, so
   * that the math is sharp on high-density screens, and to 1 elsewhere.
   */
  readonly pixelRatio?: number;
};

/**
 * Draws a scene on a canvas, by itself: it sizes the canvas to fit the
 * drawing, clears it, and draws the scene with `drawScene`. An HTML
 * `<canvas>` is also given a CSS width and height, the drawing's size in CSS
 * pixels, so that it's shown at that size, with `pixelRatio` canvas pixels to
 * each CSS pixel.
 *
 * @param canvas The canvas to draw on: an HTML `<canvas>` or an
 *   `OffscreenCanvas`.
 * @param scene The scene to draw.
 * @param options How to draw it.
 * @throws If the canvas has no 2D context, as when it already has a WebGL
 *   one.
 */
export const renderScene = (
  canvas: HTMLCanvasElement | OffscreenCanvas,
  scene: SceneGraph.Scene,
  options: RenderSceneOptions = {},
): void => {
  const pixelRatio =
    options.pixelRatio ??
    (typeof window !== 'undefined' ? window.devicePixelRatio : undefined) ??
    1;
  const { width, height } = SceneGraph.getSceneSize(scene);
  canvas.width = Math.ceil(width * pixelRatio);
  canvas.height = Math.ceil(height * pixelRatio);
  if ('style' in canvas) {
    canvas.style.width = `${canvas.width / pixelRatio}px`;
    canvas.style.height = `${canvas.height / pixelRatio}px`;
  }
  const context = get2dContext(canvas);
  if (!context) {
    throw new Error("The canvas has no 2D context: it can't draw math.");
  }
  // Setting a canvas's size clears it and resets its context's state.
  context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
  drawScene(context, scene, options);
};
