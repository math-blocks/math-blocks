import * as React from 'react';
import {
  Canvas,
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
import { StyleSheet } from 'react-native';
import type { StyleProp, ViewStyle } from 'react-native';

import { UnreachableCaseError } from '@math-blocks/core';
import type { SceneGraph } from '@math-blocks/typesetter';
import type * as OpenType from '@math-blocks/opentype';

import { lerpPath } from './lerp';

// A Skia port of SceneRenderer in @math-blocks/react. It draws the same scene
// graph, layer by layer, with Skia's declarative components instead of SVG
// elements. On the web, Skia draws with CanvasKit into a <canvas>; on iOS and
// Android it draws with the native Skia module, from the same code.

const skiaPathFromFontPath = (path: OpenType.Path): SkPath => {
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

const getPath = (font: OpenType.Font, glyphID: number): SkPath => {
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

/** How empty rows are drawn; see EmptyRowPlaceholders in @math-blocks/react. */
export type EmptyRowPlaceholders = 'dashed' | 'solid' | 'none';

type Colors = {
  readonly placeholderBorder: string;
  readonly placeholderActiveBackground: string;
  readonly placeholderActiveBorder: string;
  readonly placeholderSolidBackground: string;
};

// SVG reads these from CSS custom properties. React Native has no CSS, so the
// defaults from scene-renderer.module.css are passed in as plain colors.
const DEFAULT_COLORS: Colors = {
  placeholderBorder: '#9a9fa8',
  placeholderActiveBackground: '#eaf1fd',
  placeholderActiveBorder: '#2f6fdf',
  placeholderSolidBackground: '#cfcfcf',
};

type DrawContext = {
  // The color that SVG's `currentColor` resolves to: the renderer's color,
  // or the color of the nearest group that sets one.
  readonly color: string;
  readonly placeholders: Exclude<EmptyRowPlaceholders, 'none'>;
  readonly colors: Colors;
};

// The SVG renderer uses CSS `opacity` on an element or group, which
// composites it as a whole. A Skia layer does the same, so where a glyph's
// stroke overlaps its fill, or the parts of an assembly overlap, they aren't
// drawn darker.
const PENDING_LAYER = <Paint opacity={0.5} />;

const isNone = (color: string | undefined): boolean => color === 'none';

const getStroke = (glyph: {
  readonly strokeWidth?: number;
  readonly size: number;
}): number => (glyph.strokeWidth ?? 0) * glyph.size;

const getStrokeInFontUnits = (
  glyph: { readonly strokeWidth?: number },
  font: OpenType.Font,
): number => (glyph.strokeWidth ?? 0) * font.head.unitsPerEm;

// Glyph outlines are in font units with y pointing up; this places one at
// (x, y) in the scene, scaled to its size.
const glyphTransform = (x: number, y: number, scale: number): Transforms3d => [
  { translateX: x },
  { translateY: y },
  { scaleX: scale },
  { scaleY: -scale },
];

// Draws an outline filled with `color`, and stroked in the same color when the
// glyph has a stroke. `strokeWidth` is in the outline's own units.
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

const drawPlaceholderGlyph = (
  node: SceneGraph.Glyph,
  placeholder: OpenType.GlyphMetrics,
  key: string,
  context: DrawContext,
): React.ReactElement => {
  const { x, y, glyph, style } = node;
  const { font } = glyph.fontData;
  const color = style.fill ?? context.color;
  const scale = glyph.size / font.head.unitsPerEm;
  const ruleWidth = glyph.size * font.math.constants.fractionRuleThickness;
  const glyphStroke = getStroke(glyph);
  const strokeWidth = ruleWidth + glyphStroke;

  const left =
    x + glyphStroke / 2 + placeholder.bearingX * scale + ruleWidth / 2;
  const top = y - placeholder.bearingY * scale + ruleWidth / 2;
  const width = placeholder.width * scale - ruleWidth;
  const height = placeholder.height * scale - ruleWidth;

  const mark = font.getGlyphMetrics(glyph.glyphID);
  const MARK_SIZE = 0.7;
  const markScale = scale * MARK_SIZE;
  const markX = left + width / 2 - (mark.bearingX + mark.width / 2) * markScale;
  const markY =
    top + height / 2 + (mark.bearingY - mark.height / 2) * markScale;

  return (
    <Group key={key} layer={glyph.pending ? PENDING_LAYER : undefined}>
      <RoundedRect
        x={left}
        y={top}
        width={width}
        height={height}
        r={width * 0.2}
        color={color}
        style="stroke"
        strokeWidth={strokeWidth}
      />
      {drawOutline(
        getPath(font, glyph.glyphID),
        color,
        getStrokeInFontUnits(glyph, font) / MARK_SIZE,
        glyphTransform(markX, markY, markScale),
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
  const { x, y, glyph, style } = node;
  if (glyph.placeholder) {
    return drawPlaceholderGlyph(node, glyph.placeholder, key, context);
  }
  const { font } = glyph.fontData;
  const scale = glyph.size / font.head.unitsPerEm;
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
  const { font } = interpolatedGlyph.fontData;
  const scale = interpolatedGlyph.size / font.head.unitsPerEm;
  const { path: path1 } = font.getGlyph(interpolatedGlyph.glyphID1);
  const { path: path2 } = font.getGlyph(interpolatedGlyph.glyphID2);
  const stroke = getStroke(interpolatedGlyph);
  return drawOutline(
    skiaPathFromFontPath(lerpPath(path1, path2, amount)),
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

const drawPlaceholder = (
  node: SceneGraph.Rect,
  state: NonNullable<SceneGraph.Rect['placeholder']>,
  key: string,
  context: DrawContext,
): React.ReactElement | null => {
  const { colors } = context;
  const r = Math.min(2, node.width / 8);
  const box = { x: node.x, y: node.y, width: node.width, height: node.height };
  if (context.placeholders === 'solid') {
    // The solid placeholder disappears in the row the cursor is in, leaving
    // only the cursor.
    return state === 'idle' ? (
      <RoundedRect
        key={key}
        {...box}
        r={r}
        color={colors.placeholderSolidBackground}
      />
    ) : null;
  }
  return (
    <Group key={key}>
      {state === 'active' && (
        <RoundedRect
          {...box}
          r={r}
          color={colors.placeholderActiveBackground}
        />
      )}
      <RoundedRect
        {...box}
        r={r}
        color={
          state === 'active'
            ? colors.placeholderActiveBorder
            : colors.placeholderBorder
        }
        style="stroke"
        strokeWidth={1.5}
      >
        <DashPathEffect intervals={[3, 2]} />
      </RoundedRect>
    </Group>
  );
};

// A rect's fill comes from its own `fill`, then its style's (which the
// hitboxes set to 'none'), then the color around it, as SVG's default fill
// of currentColor would. Only a style can give it an outline.
const drawRect = (
  node: SceneGraph.Rect,
  key: string,
  context: DrawContext,
): React.ReactElement => {
  const fill = node.fill ?? node.style.fill ?? context.color;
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
  key: string | undefined,
  context: DrawContext,
): React.ReactElement => {
  // In SVG a group's stroke is set as its CSS `color`, which its children's
  // `currentColor` picks up.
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

const CURSOR_WIDTH = 2;

/** Where the scene's origin is in the canvas; see getSceneOffset in react. */
export const getSceneOffset = (
  scene: SceneGraph.Scene,
): { readonly x: number; readonly y: number } => {
  const { bounds } = scene.content;
  return {
    x: CURSOR_WIDTH / 2,
    y: scene.height - (bounds.depth + bounds.height),
  };
};

type DrawOptions = {
  // The color glyphs and rules are drawn in when the scene doesn't give one,
  // the role CSS `color` plays for the SVG renderer.
  readonly color?: string;
  readonly showHitboxes?: boolean;
  // A color to highlight the whole scene with.
  readonly highlight?: string;
  readonly placeholders?: Exclude<EmptyRowPlaceholders, 'none'>;
  readonly placeholderColors?: Partial<Colors>;
};

/** The size of what drawScene draws, which is the size SceneRenderer takes. */
export const getSceneSize = (
  scene: SceneGraph.Scene,
): { readonly width: number; readonly height: number } => ({
  width: scene.width + CURSOR_WIDTH,
  height: scene.height,
});

/**
 * Returns the Skia elements that draw `scene`, with its top-left corner at
 * (0, 0). SceneRenderer draws them in a Canvas; they can also be drawn off
 * screen, e.g. into an image with drawAsImage.
 */
export const drawScene = (
  scene: SceneGraph.Scene,
  options: DrawOptions = {},
): React.ReactElement => {
  const { color = 'black', showHitboxes, highlight, placeholders } = options;
  const { width, height } = getSceneSize(scene);
  const { x: padding, y: yAdjust } = getSceneOffset(scene);

  const context: DrawContext = {
    color,
    placeholders: placeholders ?? 'solid',
    colors: { ...DEFAULT_COLORS, ...options.placeholderColors },
  };

  return (
    <Group>
      {highlight !== undefined && (
        <Rect x={0} y={0} width={width} height={height} color={highlight} />
      )}
      <Group transform={[{ translateX: padding }, { translateY: yAdjust }]}>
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

type Props = DrawOptions & {
  readonly scene: SceneGraph.Scene;
  readonly style?: StyleProp<ViewStyle>;
  // The most room the scene may take up across. A wider scene is scaled down
  // to fit, which keeps it sharp, since Skia draws it as vector outlines.
  readonly maxWidth?: number;
};

export const SceneRenderer = (props: Props): React.ReactElement => {
  const { scene, style, maxWidth, ...options } = props;
  const size = getSceneSize(scene);
  const scale =
    maxWidth !== undefined && size.width > maxWidth
      ? Math.max(0, maxWidth) / size.width
      : 1;
  const width = size.width * scale;
  const height = size.height * scale;
  return (
    // Skia's web Canvas puts its style straight on a <div>, so it must be one
    // flat object, not an array.
    <Canvas style={StyleSheet.flatten([{ width, height }, style])}>
      <Group transform={[{ scale }]}>{drawScene(scene, options)}</Group>
    </Canvas>
  );
};
