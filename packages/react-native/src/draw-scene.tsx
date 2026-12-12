import * as React from 'react';
import {
  DashPathEffect,
  Group,
  Line,
  Paint,
  Path,
  Rect,
  RoundedRect,
  Skia,
  vec,
} from '@shopify/react-native-skia';
import type { SkPath, Transforms3d } from '@shopify/react-native-skia';

import { UnreachableCaseError } from '@math-blocks/core';
import * as OpenType from '@math-blocks/opentype';
import { SceneGraph } from '@math-blocks/typesetter';

// A Skia port of SceneRenderer in @math-blocks/react. It draws the same scene
// graph, layer by layer, with Skia's declarative components instead of SVG
// elements. The arithmetic is shared with the SVG renderer through the
// helpers in SceneGraph, so both draw the same thing. On the web, Skia draws
// with CanvasKit into a <canvas>; on iOS and Android it draws with the native
// Skia module, from the same code.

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

// The SVG renderer uses CSS `opacity` on an element or group, which
// composites it as a whole. A Skia layer does the same, so where a glyph's
// stroke overlaps its fill, or the parts of an assembly overlap, they aren't
// drawn darker.
const PENDING_LAYER = <Paint opacity={0.5} />;

// The width of a dashed placeholder's outline, as in the SVG renderer.
export const PLACEHOLDER_BORDER_WIDTH = 1.5;

const isNone = (color: string | undefined): boolean => color === 'none';

const { getStroke, getStrokeInFontUnits } = SceneGraph;

// Glyph outlines are in font units with y pointing up; this places one at
// (x, y) in the scene, scaled to its size.
const glyphTransform = (x: number, y: number, scale: number): Transforms3d => [
  { translateX: x },
  { translateY: y },
  { scaleX: scale },
  { scaleY: -scale },
];

// Draws an outline filled with `color`, and stroked in the same color when the
// glyph has a stroke. `strokeWidth` is in the outline's own units, since the
// stroke is scaled with the outline.
const drawOutline = (
  path: SkPath,
  color: string,
  strokeWidth: number,
  transform: Transforms3d,
  pending: boolean | undefined,
  key: string,
): React.ReactElement => (
  <Group
    key={key}
    transform={transform}
    layer={pending ? PENDING_LAYER : undefined}
  >
    <Path path={path} color={color} />
    {strokeWidth > 0 && (
      <Path
        path={path}
        color={color}
        style="stroke"
        strokeWidth={strokeWidth}
        strokeJoin="round"
      />
    )}
  </Group>
);

// Draws a glyph the font couldn't provide as a rounded box with a "?" in it.
const drawPlaceholderGlyph = (
  node: SceneGraph.Glyph,
  { box, mark }: SceneGraph.PlaceholderGlyphGeometry,
  key: string,
  context: DrawContext,
): React.ReactElement => {
  const { glyph, style } = node;
  const color = style.fill ?? context.color;
  return (
    <Group key={key} layer={glyph.pending ? PENDING_LAYER : undefined}>
      <RoundedRect
        x={box.x}
        y={box.y}
        width={box.width}
        height={box.height}
        r={box.radius}
        color={color}
        style="stroke"
        strokeWidth={box.strokeWidth}
      />
      {drawOutline(
        getPath(glyph.fontData.font, mark.glyphID),
        color,
        mark.strokeWidth,
        glyphTransform(mark.x, mark.y, mark.scale),
        false,
        'mark',
      )}
    </Group>
  );
};

const drawGlyph = (
  node: SceneGraph.Glyph,
  key: string,
  context: DrawContext,
): React.ReactElement => {
  const placeholder = SceneGraph.getPlaceholderGlyphGeometry(node);
  if (placeholder) {
    return drawPlaceholderGlyph(node, placeholder, key, context);
  }
  const { x, y, glyph, style } = node;
  const { font } = glyph.fontData;
  const scale = glyph.size / font.head.unitsPerEm;
  // A stroked outline is drawn half the stroke to the right, where the
  // typesetter made room for it.
  const stroke = getStroke(glyph);
  return drawOutline(
    getPath(font, glyph.glyphID),
    style.fill ?? context.color,
    getStrokeInFontUnits(glyph, font),
    glyphTransform(x + stroke / 2, y, scale),
    glyph.pending,
    key,
  );
};

const drawInterpolatedGlyph = (
  node: SceneGraph.InterpolatedGlyph,
  key: string,
  context: DrawContext,
): React.ReactElement => {
  const { x, y, interpolatedGlyph, amount, style } = node;
  // Both glyphs have the same font and size.
  const { font } = interpolatedGlyph.fontData;
  const scale = interpolatedGlyph.size / font.head.unitsPerEm;
  const { path: path1 } = font.getGlyph(interpolatedGlyph.glyphID1);
  const { path: path2 } = font.getGlyph(interpolatedGlyph.glyphID2);
  const stroke = getStroke(interpolatedGlyph);
  // The outline changes with `amount`, so it isn't cached.
  return drawOutline(
    skiaPathFromFontPath(OpenType.lerpPath(path1, path2, amount)),
    style.fill ?? context.color,
    getStrokeInFontUnits(interpolatedGlyph, font),
    glyphTransform(x + stroke / 2, y, scale),
    interpolatedGlyph.pending,
    key,
  );
};

const drawLine = (
  node: SceneGraph.Line,
  key: string,
  context: DrawContext,
): React.ReactElement => (
  <Line
    key={key}
    p1={vec(node.x1, node.y1)}
    p2={vec(node.x2, node.y2)}
    color={node.style.stroke || context.color}
    style="stroke"
    strokeWidth={node.thickness}
    strokeCap="butt"
  />
);

// The placeholder in an empty row.
const drawPlaceholder = (
  node: SceneGraph.Rect,
  state: NonNullable<SceneGraph.Rect['placeholder']>,
  key: string,
  context: DrawContext,
): React.ReactElement | null => {
  const colors = context.placeholderColors;
  const box = {
    x: node.x,
    y: node.y,
    width: node.width,
    height: node.height,
    r: Math.min(2, node.width / 8),
  };
  if (context.placeholders === 'solid') {
    // The solid placeholder disappears in the row the cursor is in, leaving
    // only the cursor.
    return state === 'idle' ? (
      <RoundedRect key={key} {...box} color={colors.solidBackground} />
    ) : null;
  }
  return (
    <Group key={key}>
      {state === 'active' && (
        <RoundedRect {...box} color={colors.activeBackground} />
      )}
      <RoundedRect
        {...box}
        color={
          state === 'active' ? colors.activeBorderColor : colors.borderColor
        }
        style="stroke"
        strokeWidth={PLACEHOLDER_BORDER_WIDTH}
      >
        <DashPathEffect intervals={[3, 2]} />
      </RoundedRect>
    </Group>
  );
};

// A rect is filled with its style's fill (which the hitboxes set to 'none'),
// then its own `fill`, then the color around it, as the SVG renderer's CSS
// style, `fill` attribute and inherited currentColor would. Only a style can
// give it an outline.
const drawRect = (
  node: SceneGraph.Rect,
  key: string,
  context: DrawContext,
): React.ReactElement => {
  const fill = node.style.fill ?? node.fill ?? context.color;
  const stroke = node.style.stroke;
  const box = { x: node.x, y: node.y, width: node.width, height: node.height };
  return (
    <Group key={key}>
      {!isNone(fill) && <Rect {...box} color={fill} />}
      {stroke !== undefined && !isNone(stroke) && (
        <Rect {...box} color={stroke} style="stroke" strokeWidth={1} />
      )}
    </Group>
  );
};

const drawGroup = (
  node: SceneGraph.Group,
  key: string,
  context: DrawContext,
): React.ReactElement => {
  // In SVG a group's stroke is set as its CSS `color`, which its children's
  // `currentColor` picks up. A pending group, such as a delimiter built from a
  // glyph assembly, is dimmed as a whole, so its parts' overlaps don't look
  // darker.
  const childContext = node.style.stroke
    ? { ...context, color: node.style.stroke }
    : context;
  return (
    <Group
      key={key}
      transform={[{ translateX: node.x }, { translateY: node.y }]}
      layer={node.pending ? PENDING_LAYER : undefined}
    >
      {node.children.map((child, i) =>
        drawNode(child, child.key || `${i}`, childContext),
      )}
    </Group>
  );
};

const drawNode = (
  node: SceneGraph.Node,
  key: string,
  context: DrawContext,
): React.ReactElement | null => {
  switch (node.type) {
    case 'char':
      return drawGlyph(node, key, context);
    case 'interpolated':
      return drawInterpolatedGlyph(node, key, context);
    case 'group':
      return drawGroup(node, key, context);
    case 'line':
      return drawLine(node, key, context);
    case 'rect':
      return node.placeholder
        ? drawPlaceholder(node, node.placeholder, key, context)
        : drawRect(node, key, context);
    default:
      throw new UnreachableCaseError(node);
  }
};

/** Options for {@link drawScene}. */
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

/**
 * Returns the Skia elements that draw `scene`, with the top-left corner of the
 * drawing at (0, 0). The drawing is `SceneGraph.getSceneSize(scene)` in size.
 *
 * `MathRenderer` draws them in a `Canvas`. They can also be drawn off screen,
 * for example into a picture with Skia's `drawAsPicture`, to draw math as part
 * of something else.
 */
export const drawScene = (
  scene: SceneGraph.Scene,
  options: DrawSceneOptions = {},
): React.ReactElement => {
  const { showHitboxes, highlight } = options;
  const { width, height } = SceneGraph.getSceneSize(scene);
  const { x: padding, y: yAdjust } = SceneGraph.getSceneOffset(scene);
  const context = getSceneDrawContext(options);

  return (
    <Group>
      {highlight !== undefined && (
        <Rect x={0} y={0} width={width} height={height} color={highlight} />
      )}
      <Group transform={[{ translateX: padding }, { translateY: yAdjust }]}>
        {/* The selection layer is empty when nothing is selected and there's
            no cursor to draw. */}
        {scene.selection.children.length > 0 &&
          drawGroup(scene.selection, 'selection', context)}
        {drawGroup(scene.content, 'content', context)}
      </Group>
      {/* As in the SVG renderer, the hitboxes aren't moved down by yAdjust. */}
      {showHitboxes && (
        <Group transform={[{ translateX: padding }]}>
          {drawGroup(scene.hitboxes, 'hitboxes', context)}
        </Group>
      )}
    </Group>
  );
};
