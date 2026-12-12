import {
  PaintStyle,
  Skia,
  StrokeCap,
  StrokeJoin,
} from '@shopify/react-native-skia';
import type {
  SkCanvas,
  SkPaint,
  SkPath,
  SkPicture,
} from '@shopify/react-native-skia';

import { UnreachableCaseError } from '@math-blocks/core';
import * as OpenType from '@math-blocks/opentype';
import { SceneGraph } from '@math-blocks/typesetter';

// A Skia port of SceneView in @math-blocks/react. It draws the same scene
// graph, layer by layer, with Skia's canvas calls instead of SVG elements, and
// records them as a picture, which `drawScene` and the editor draw. The
// arithmetic is shared with the SVG renderer through the helpers in
// SceneGraph, so both draw the same thing. On the web, Skia draws with
// CanvasKit into a <canvas>; on iOS and Android it draws with the native Skia
// module, from the same code.
//
// Canvas calls, rather than Skia's React elements, because an editor draws
// its math again each time the cursor or selection moves, and the loupe draws
// it as the finger moves: recording a picture takes a fraction of the time
// that rendering an element for each glyph, and drawing them, does.

/**
 * Builds a Skia path from a glyph's outline in a font.
 *
 * @param path The outline's commands, from `@math-blocks/opentype`.
 * @returns The Skia path.
 */
export const skiaPathFromFontPath = (path: OpenType.Path): SkPath => {
  const builder = Skia.PathBuilder.Make();
  for (const cmd of path) {
    switch (cmd.type) {
      case 'M':
        builder.moveTo(cmd.x, cmd.y);
        break;
      case 'L':
        builder.lineTo(cmd.x, cmd.y);
        break;
      case 'C':
        builder.cubicTo(cmd.x1, cmd.y1, cmd.x2, cmd.y2, cmd.x, cmd.y);
        break;
      case 'Q':
        builder.quadTo(cmd.x1, cmd.y1, cmd.x, cmd.y);
        break;
      default:
        builder.close();
    }
  }
  return builder.build();
};

// A font's glyph outlines never change, so each glyph's SkPath is built once
// per font and reused by every render and every renderer. This plays the role
// of the SVG renderer's <defs>.
const pathCache = new WeakMap<OpenType.Font, Map<number, SkPath>>();

/**
 * Gets the Skia path of a glyph, built the first time it's asked for.
 *
 * @param font The font the glyph is in.
 * @param glyphID The glyph's ID in the font.
 * @returns The glyph's path, the same one each time.
 */
export const getPath = (font: OpenType.Font, glyphID: number): SkPath => {
  let paths = pathCache.get(font);
  if (!paths) {
    paths = new Map();
    pathCache.set(font, paths);
  }
  let path = paths.get(glyphID);
  if (path === undefined) {
    path = skiaPathFromFontPath(font.getGlyph(glyphID).path);
    paths.set(glyphID, path);
  }
  return path;
};

/**
 * How empty rows, such as an empty numerator or subscript, are drawn:
 * - `'solid'`: a light gray filled box, which disappears, leaving only the
 *   cursor, in the row the cursor is in while the editor has focus.
 * - `'dashed'`: a box with a dashed outline and no fill. In the row the cursor
 *   is in, while the editor has focus, the outline is blue and the box is
 *   filled light blue.
 * - `'none'`: nothing; an empty row is left blank.
 *
 * The same as `EmptyRowPlaceholders` in `@math-blocks/react`. The colors are
 * set with `placeholderColors`.
 */
export type EmptyRowPlaceholders = 'dashed' | 'solid' | 'none';

export type DrawContext = {
  // The color that SVG's `currentColor` resolves to: the color the scene is
  // drawn in, or the color of the nearest group that sets one.
  readonly color: string;
  readonly placeholders: Exclude<EmptyRowPlaceholders, 'none'>;
  readonly placeholderColors: SceneGraph.PlaceholderColors;
};

/** Options for `drawScene`. */
export type DrawSceneOptions = {
  /**
   * The color glyphs and rules are drawn in where the scene doesn't give one,
   * the role CSS `color` plays for the SVG renderer. Defaults to black.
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
  readonly placeholders?: Exclude<EmptyRowPlaceholders, 'none'>;
  /**
   * The placeholders' colors. Any left out are the light color scheme's (see
   * `SceneGraph.PLACEHOLDER_COLORS` in `@math-blocks/typesetter`).
   */
  readonly placeholderColors?: Partial<SceneGraph.PlaceholderColors>;
};

/**
 * The colors and placeholder style a scene is drawn with.
 *
 * @param options The options it's drawn with.
 * @returns The options' values, with the defaults for those left out.
 */
export const getSceneDrawContext = (
  options: DrawSceneOptions,
): DrawContext => ({
  color: options.color ?? 'black',
  placeholders: options.placeholders ?? 'solid',
  placeholderColors: {
    ...SceneGraph.PLACEHOLDER_COLORS.light,
    ...options.placeholderColors,
  },
});

// The width of a dashed placeholder's outline, as in the SVG renderer.
export const PLACEHOLDER_BORDER_WIDTH = 1.5;

const { getStroke, getStrokeInFontUnits } = SceneGraph;

const isNone = (color: string | undefined): boolean => color === 'none';

type Stroke = {
  readonly width: number;
  readonly join?: StrokeJoin;
  readonly cap?: StrokeCap;
  // A dashed outline, as a dashed placeholder's.
  readonly dashed?: boolean;
};

// The paints made for the recording in progress, by what they paint, so
// that each glyph, rule and box of a color reuses one, rather than making a
// native paint each. A picture keeps its own copy of each paint it's drawn
// with, so they're disposed of once the recording ends.
let paints: Map<string, SkPaint> | null = null;

const getPaint = (key: string, make: () => SkPaint): SkPaint => {
  let paint = paints?.get(key);
  if (!paint) {
    paint = make();
    paints?.set(key, paint);
  }
  return paint;
};

const makePaint = (color: string, stroke?: Stroke): SkPaint =>
  getPaint(
    stroke
      ? `${color} ${stroke.width} ${stroke.join} ${stroke.cap} ${stroke.dashed}`
      : color,
    () => {
      const paint = Skia.Paint();
      paint.setAntiAlias(true);
      paint.setColor(Skia.Color(color));
      if (stroke) {
        paint.setStyle(PaintStyle.Stroke);
        paint.setStrokeWidth(stroke.width);
        if (stroke.join !== undefined) {
          paint.setStrokeJoin(stroke.join);
        }
        if (stroke.cap !== undefined) {
          paint.setStrokeCap(stroke.cap);
        }
        if (stroke.dashed) {
          paint.setPathEffect(Skia.PathEffect.MakeDash([3, 2], 0));
        }
      }
      return paint;
    },
  );

/**
 * Saves the canvas's state before drawing a glyph or group. A pending one is
 * drawn in a layer, which composites it at half opacity as a whole.
 *
 * @param canvas The canvas being recorded.
 * @param pending Whether the glyph or group is pending.
 */
const saveLayer = (canvas: SkCanvas, pending: boolean | undefined): void => {
  if (pending) {
    canvas.saveLayer(
      getPaint('pending layer', () => {
        const paint = Skia.Paint();
        paint.setAntiAlias(true);
        paint.setAlphaf(0.5);
        return paint;
      }),
    );
  } else {
    canvas.save();
  }
};

const drawOutline = (
  canvas: SkCanvas,
  path: SkPath,
  color: string,
  strokeWidth: number,
  [x, y, scale]: readonly [number, number, number],
  pending: boolean | undefined,
): void => {
  saveLayer(canvas, pending);
  canvas.translate(x, y);
  canvas.scale(scale, -scale);
  canvas.drawPath(path, makePaint(color));
  if (strokeWidth > 0) {
    canvas.drawPath(
      path,
      makePaint(color, { width: strokeWidth, join: StrokeJoin.Round }),
    );
  }
  canvas.restore();
};

const drawGlyph = (
  canvas: SkCanvas,
  node: SceneGraph.Glyph,
  context: DrawContext,
): void => {
  const { glyph, style } = node;
  const color = style.fill ?? context.color;
  const placeholder = SceneGraph.getPlaceholderGlyphGeometry(node);
  if (placeholder) {
    const { box, mark } = placeholder;
    saveLayer(canvas, glyph.pending);
    canvas.drawRRect(
      Skia.RRectXY(
        Skia.XYWHRect(box.x, box.y, box.width, box.height),
        box.radius,
        box.radius,
      ),
      makePaint(color, { width: box.strokeWidth }),
    );
    drawOutline(
      canvas,
      getPath(glyph.fontData.font, mark.glyphID),
      color,
      mark.strokeWidth,
      [mark.x, mark.y, mark.scale],
      false,
    );
    canvas.restore();
    return;
  }
  const { font } = glyph.fontData;
  drawOutline(
    canvas,
    getPath(font, glyph.glyphID),
    color,
    getStrokeInFontUnits(glyph, font),
    [node.x + getStroke(glyph) / 2, node.y, glyph.size / font.head.unitsPerEm],
    glyph.pending,
  );
};

const drawInterpolatedGlyph = (
  canvas: SkCanvas,
  node: SceneGraph.InterpolatedGlyph,
  context: DrawContext,
): void => {
  const { interpolatedGlyph: glyph, amount, style } = node;
  const { font } = glyph.fontData;
  const { path: path1 } = font.getGlyph(glyph.glyphID1);
  const { path: path2 } = font.getGlyph(glyph.glyphID2);
  drawOutline(
    canvas,
    skiaPathFromFontPath(OpenType.lerpPath(path1, path2, amount)),
    style.fill ?? context.color,
    getStrokeInFontUnits(glyph, font),
    [node.x + getStroke(glyph) / 2, node.y, glyph.size / font.head.unitsPerEm],
    glyph.pending,
  );
};

const drawPlaceholder = (
  canvas: SkCanvas,
  node: SceneGraph.Rect,
  state: NonNullable<SceneGraph.Rect['placeholder']>,
  context: DrawContext,
): void => {
  const colors = context.placeholderColors;
  const r = Math.min(2, node.width / 8);
  const box = Skia.RRectXY(
    Skia.XYWHRect(node.x, node.y, node.width, node.height),
    r,
    r,
  );
  if (context.placeholders === 'solid') {
    if (state === 'idle') {
      canvas.drawRRect(box, makePaint(colors.solidBackground));
    }
    return;
  }
  if (state === 'active') {
    canvas.drawRRect(box, makePaint(colors.activeBackground));
  }
  canvas.drawRRect(
    box,
    makePaint(
      state === 'active' ? colors.activeBorderColor : colors.borderColor,
      { width: PLACEHOLDER_BORDER_WIDTH, dashed: true },
    ),
  );
};

const drawRect = (
  canvas: SkCanvas,
  node: SceneGraph.Rect,
  context: DrawContext,
): void => {
  const fill = node.style.fill ?? node.fill ?? context.color;
  const stroke = node.style.stroke;
  const box = Skia.XYWHRect(node.x, node.y, node.width, node.height);
  if (!isNone(fill)) {
    canvas.drawRect(box, makePaint(fill));
  }
  if (stroke !== undefined && !isNone(stroke)) {
    canvas.drawRect(box, makePaint(stroke, { width: 1 }));
  }
};

const drawGroup = (
  canvas: SkCanvas,
  node: SceneGraph.Group,
  context: DrawContext,
): void => {
  const childContext = node.style.stroke
    ? { ...context, color: node.style.stroke }
    : context;
  saveLayer(canvas, node.pending);
  canvas.translate(node.x, node.y);
  for (const child of node.children) {
    drawNode(canvas, child, childContext);
  }
  canvas.restore();
};

const drawNode = (
  canvas: SkCanvas,
  node: SceneGraph.Node,
  context: DrawContext,
): void => {
  switch (node.type) {
    case 'char':
      return drawGlyph(canvas, node, context);
    case 'interpolated':
      return drawInterpolatedGlyph(canvas, node, context);
    case 'group':
      return drawGroup(canvas, node, context);
    case 'line':
      canvas.drawLine(
        node.x1,
        node.y1,
        node.x2,
        node.y2,
        makePaint(node.style.stroke || context.color, {
          width: node.thickness,
          cap: StrokeCap.Butt,
        }),
      );
      return;
    case 'rect':
      return node.placeholder
        ? drawPlaceholder(canvas, node, node.placeholder, context)
        : drawRect(canvas, node, context);
    default:
      throw new UnreachableCaseError(node);
  }
};

/**
 * Draws a scene on a canvas, with the top-left corner of the drawing at the
 * canvas's origin, and leaves the canvas's state (its transform and clip) as
 * it found it. The drawing is `SceneGraph.getSceneSize(scene)` in size.
 *
 * Use it to draw math as part of a drawing of your own, recorded with Skia's
 * canvas calls: for example, a diagram's background, then each of its math
 * labels, translated to its place, all in one picture recorder's canvas. That's
 * much quicker than a `drawScene` element for each label. The canvas can also
 * be one that `drawSceneToPicture` doesn't make, such as a test's, which
 * writes down each call.
 *
 * @param canvas The canvas to draw on.
 * @param scene The scene to draw.
 * @param options How to draw it.
 */
export const drawSceneOnCanvas = (
  canvas: SkCanvas,
  scene: SceneGraph.Scene,
  options: DrawSceneOptions = {},
): void => {
  const context = getSceneDrawContext(options);
  const { width, height } = SceneGraph.getSceneSize(scene);
  const { x: padding, y: yAdjust } = SceneGraph.getSceneOffset(scene);
  paints = new Map();
  try {
    if (options.highlight !== undefined) {
      canvas.drawRect(
        Skia.XYWHRect(0, 0, width, height),
        makePaint(options.highlight),
      );
    }
    canvas.save();
    canvas.translate(padding, yAdjust);
    // The selection layer is empty when nothing is selected and there's no
    // cursor to draw.
    if (scene.selection.children.length > 0) {
      drawGroup(canvas, scene.selection, context);
    }
    drawGroup(canvas, scene.content, context);
    canvas.restore();
    // As in the SVG renderer, the hitboxes aren't moved down by yAdjust.
    if (options.showHitboxes) {
      canvas.save();
      canvas.translate(padding, 0);
      drawGroup(canvas, scene.hitboxes, context);
      canvas.restore();
    }
  } finally {
    for (const paint of paints.values()) {
      paint.dispose?.();
    }
    paints = null;
  }
};

/**
 * Records a scene as a picture, which a Skia `Picture` element draws.
 * `drawScene` draws one, and `MathEditor` and its loupe draw the one
 * `useScenePicture` keeps.
 *
 * The caller owns the picture and must dispose of it, with `dispose()`, once
 * nothing draws it any more: on the web a picture lives in CanvasKit's memory,
 * which isn't garbage collected, and on iOS and Android it's freed only when
 * its JavaScript object is collected. Dispose of a replaced picture a frame
 * after the new one is drawn, not at once, as `useScenePicture` does, since a
 * canvas may still be drawing it. In a component, `useScenePicture` does all
 * of this.
 *
 * @param scene The scene to draw.
 * @param options How to draw it.
 * @returns The picture, `SceneGraph.getSceneSize(scene)` in size, with the
 *   drawing's top-left corner at (0, 0).
 */
export const drawSceneToPicture = (
  scene: SceneGraph.Scene,
  options: DrawSceneOptions = {},
): SkPicture => {
  const recorder = Skia.PictureRecorder();
  // Without bounds, so that nothing drawn past the scene's edges, such as a
  // hitbox, is cut off.
  const canvas = recorder.beginRecording();
  drawSceneOnCanvas(canvas, scene, options);
  const picture = recorder.finishRecordingAsPicture();
  recorder.dispose();
  return picture;
};
