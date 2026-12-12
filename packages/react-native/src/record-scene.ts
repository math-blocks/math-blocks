import * as React from 'react';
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

import {
  PLACEHOLDER_BORDER_WIDTH,
  getPath,
  getSceneDrawContext,
  skiaPathFromFontPath,
} from './draw-scene';
import type { DrawContext, DrawSceneOptions } from './draw-scene';

// drawScene's drawing, made with Skia's canvas calls rather than its React
// elements. The editor draws math again each time the cursor or selection
// moves, and the loupe draws it as the finger moves: a picture recorded with
// these calls takes a fraction of the time that rendering drawScene's
// elements, and drawing them, does on a phone. The PNG snapshots in
// draw-scene.test.tsx check that both draw exactly the same.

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
 * Records what `drawScene(scene, options)` draws as a picture, with canvas
 * calls, which is much quicker than rendering drawScene's elements.
 *
 * @param scene The scene to draw.
 * @param options How to draw it, as for `drawScene`.
 * @returns The picture, `SceneGraph.getSceneSize(scene)` in size, with the
 *   drawing's top-left corner at (0, 0).
 */
export const recordScene = (
  scene: SceneGraph.Scene,
  options: DrawSceneOptions = {},
): SkPicture => {
  const { width, height } = SceneGraph.getSceneSize(scene);
  const { x: padding, y: yAdjust } = SceneGraph.getSceneOffset(scene);
  paints = new Map();
  try {
    return record(scene, options, width, height, padding, yAdjust);
  } finally {
    for (const paint of paints.values()) {
      paint.dispose?.();
    }
    paints = null;
  }
};

const record = (
  scene: SceneGraph.Scene,
  options: DrawSceneOptions,
  width: number,
  height: number,
  padding: number,
  yAdjust: number,
): SkPicture => {
  const context = getSceneDrawContext(options);
  const recorder = Skia.PictureRecorder();
  // Without bounds, as drawAsPicture records, so that nothing drawn past
  // the scene's edges, such as a hitbox, is cut off.
  const canvas = recorder.beginRecording();
  if (options.highlight !== undefined) {
    canvas.drawRect(
      Skia.XYWHRect(0, 0, width, height),
      makePaint(options.highlight),
    );
  }
  canvas.save();
  canvas.translate(padding, yAdjust);
  if (scene.selection.children.length > 0) {
    drawGroup(canvas, scene.selection, context);
  }
  drawGroup(canvas, scene.content, context);
  canvas.restore();
  if (options.showHitboxes) {
    canvas.save();
    canvas.translate(padding, 0);
    drawGroup(canvas, scene.hitboxes, context);
    canvas.restore();
  }
  const picture = recorder.finishRecordingAsPicture();
  recorder.dispose();
  return picture;
};

/**
 * Records `scene` with {@link recordScene} each time it or `options` change,
 * and disposes of each picture once it's been replaced and nothing draws it
 * any more.
 *
 * On the web, a picture lives in CanvasKit's memory, which isn't garbage
 * collected, so a picture that isn't disposed of is never freed. On iOS and
 * Android it's freed once its JavaScript object is collected, which may be
 * long after it's replaced. An editor makes a new picture on each edit and
 * each move of the cursor, so either way the old ones would pile up.
 *
 * A picture is disposed of a frame after it's replaced, or after the
 * component unmounts, rather than at once: by then the canvases that drew it,
 * the editor's and the loupe's, have drawn the new one.
 *
 * @param scene The scene to draw.
 * @param options How to draw it, as for `drawScene`.
 * @returns The picture of the scene, the same one until `scene` or `options`
 *   changes.
 */
export const useRecordedScene = (
  scene: SceneGraph.Scene,
  options: DrawSceneOptions,
): SkPicture => {
  const picture = React.useMemo(
    () => recordScene(scene, options),
    [scene, options],
  );
  React.useEffect(
    () => () => {
      requestAnimationFrame(() => picture.dispose?.());
    },
    [picture],
  );
  return picture;
};
