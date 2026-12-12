// Helpers for renderers that draw a scene, such as the SVG renderer in
// @math-blocks/react and the Skia renderer in @math-blocks/react-native. They
// only do arithmetic on the scene, so each renderer draws the same thing.

import type { Font, FontData } from '@math-blocks/opentype';

import type { Node, Glyph, Scene } from './scene-graph';

/**
 * The width of the cursor, in pixels. A renderer leaves half of it as padding
 * on either side of the scene, so that a cursor at the start or end isn't cut
 * off.
 */
export const CURSOR_WIDTH = 2;

/**
 * Where the scene's origin is in what a renderer draws, in pixels from its
 * top-left corner. Add it to a position in the scene, such as `scene.cursor`,
 * to get its position in the drawing.
 */
export const getSceneOffset = (
  scene: Scene,
): { readonly x: number; readonly y: number } => {
  const { bounds } = scene.content;
  return {
    // The drawing starts half a cursor's width to the left of the scene, so
    // that a cursor at its start isn't cut off.
    x: CURSOR_WIDTH / 2,
    y: scene.height - (bounds.depth + bounds.height),
  };
};

/**
 * Where the math's baseline is in what a renderer draws, in pixels from its
 * top: the line that a letter such as "x" sits on, and that text next to the
 * math should sit on too. Below it is the math's depth, `height - baseline`,
 * where descenders and the bottom of a fraction go.
 */
export const getSceneBaseline = (scene: Scene): number =>
  // The content layer's origin is on the baseline.
  getSceneOffset(scene).y + scene.content.y;

/**
 * The size of what a renderer draws for the scene, in pixels: the scene with
 * room for the cursor at either end.
 */
export const getSceneSize = (
  scene: Scene,
): { readonly width: number; readonly height: number } => ({
  width: scene.width + CURSOR_WIDTH,
  height: scene.height,
});

/**
 * The size of what a renderer draws for the scene, and where the math's
 * baseline is in it, in pixels: {@link getSceneSize} and
 * {@link getSceneBaseline} in one call.
 */
export const getSceneMetrics = (
  scene: Scene,
): {
  readonly width: number;
  readonly height: number;
  readonly baseline: number;
} => ({ ...getSceneSize(scene), baseline: getSceneBaseline(scene) });

type Stroked = {
  readonly strokeWidth?: number;
  readonly size: number;
};

/**
 * The width of the stroke around a glyph's outline in the scene's units
 * (pixels). The typesetter has already made room for it; see the context's
 * `glyphStrokeWidth`. A stroked outline is drawn half of this to the right of
 * the glyph's position.
 */
export const getStroke = (glyph: Stroked): number =>
  (glyph.strokeWidth ?? 0) * glyph.size;

/**
 * The width of the stroke around a glyph's outline in font units, the units
 * the outline is drawn in before it's scaled to the glyph's size. It's worked
 * out from the em fraction rather than by dividing the stroke in pixels by the
 * scale, which would give widths like 14.999999999999998.
 */
export const getStrokeInFontUnits = (
  glyph: { readonly strokeWidth?: number },
  font: Font,
): number => (glyph.strokeWidth ?? 0) * font.head.unitsPerEm;

/**
 * Where to draw a glyph the font couldn't provide, which is drawn as a rounded
 * box with a "?" in it. See {@link getPlaceholderGlyphGeometry}.
 */
export type PlaceholderGlyphGeometry = {
  /**
   * The box's outline, in scene units. It's stroked, not filled, with
   * `strokeWidth`, so that its outside edge matches the glyph's metrics.
   */
  readonly box: {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
    readonly radius: number;
    readonly strokeWidth: number;
  };
  /**
   * The "?" in the box: the outline of glyph `glyphID`, in font units, scaled
   * by `scale` and flipped vertically, with its origin at (`x`, `y`) in the
   * scene. When `strokeWidth`, in font units, isn't 0, the outline is stroked
   * as well as filled.
   */
  readonly mark: {
    readonly glyphID: number;
    readonly x: number;
    readonly y: number;
    readonly scale: number;
    readonly strokeWidth: number;
  };
};

// How big the "?" is, compared to the glyph it stands in for.
const MARK_SIZE = 0.7;

/**
 * Where to draw the box and the "?" for a glyph the font couldn't provide:
 * a glyph node whose `glyph.placeholder` is set. Returns null for any other
 * glyph.
 */
export const getPlaceholderGlyphGeometry = (
  node: Glyph,
): PlaceholderGlyphGeometry | null => {
  const { x, y, glyph } = node;
  const { placeholder } = glyph;
  if (!placeholder) {
    return null;
  }
  const { font } = glyph.fontData;
  const scale = glyph.size / font.head.unitsPerEm;
  // The box's outline, which a glyph stroke thickens. The "?" gets the glyph
  // stroke too.
  const ruleWidth = glyph.size * font.math.constants.fractionRuleThickness;
  const glyphStroke = getStroke(glyph);

  // The box, inset by half its outline so that the outside edge matches the
  // metrics. A glyph stroke grows the metrics by half the stroke on each side
  // and the box is drawn half the stroke to the right, as other glyphs are, so
  // the box inside the outline is the same size either way.
  const left =
    x + glyphStroke / 2 + placeholder.bearingX * scale + ruleWidth / 2;
  const top = y - placeholder.bearingY * scale + ruleWidth / 2;
  const width = placeholder.width * scale - ruleWidth;
  const height = placeholder.height * scale - ruleWidth;

  // The "?", scaled down and centred in the box.
  const mark = font.getGlyphMetrics(glyph.glyphID);
  const markScale = scale * MARK_SIZE;

  return {
    box: {
      x: left,
      y: top,
      width,
      height,
      radius: width * 0.2,
      strokeWidth: ruleWidth + glyphStroke,
    },
    mark: {
      glyphID: glyph.glyphID,
      x: left + width / 2 - (mark.bearingX + mark.width / 2) * markScale,
      y: top + height / 2 + (mark.bearingY - mark.height / 2) * markScale,
      scale: markScale,
      // The stroke is scaled down with the mark, so it's widened to match
      // the stroke on the glyphs around it.
      strokeWidth: getStrokeInFontUnits(glyph, font) / MARK_SIZE,
    },
  };
};

/**
 * Calls `callback` once for each distinct glyph, by font and glyph ID, drawn
 * by `nodes` and their descendants, in the order they're first drawn. A
 * renderer can use it to build each outline once, such as the SVG renderer's
 * glyph definitions.
 *
 * Glyphs drawn as a placeholder box are skipped, since they draw their own
 * "?" (see {@link getPlaceholderGlyphGeometry}), and so are interpolated
 * glyphs, whose outline changes each frame.
 */
export const forEachGlyph = (
  nodes: readonly Node[],
  callback: (fontData: FontData, glyphID: number) => void,
): void => {
  const seen = new Map<Font, Set<number>>();

  const visit = (node: Node): void => {
    switch (node.type) {
      case 'char': {
        const { glyph } = node;
        if (glyph.placeholder) {
          return;
        }
        const { font } = glyph.fontData;
        let ids = seen.get(font);
        if (!ids) {
          ids = new Set();
          seen.set(font, ids);
        }
        if (!ids.has(glyph.glyphID)) {
          ids.add(glyph.glyphID);
          callback(glyph.fontData, glyph.glyphID);
        }
        return;
      }
      case 'group':
        node.children.forEach(visit);
        return;
      default:
        return;
    }
  };

  nodes.forEach(visit);
};

/**
 * The colors of the placeholders in empty rows (see the context's
 * `emptyRowPlaceholders`).
 */
export type PlaceholderColors = {
  /** The dashed outline of an empty row. */
  readonly borderColor: string;
  /** The dashed outline of the empty row the cursor is in. */
  readonly activeBorderColor: string;
  /** The fill of the dashed empty row the cursor is in. */
  readonly activeBackground: string;
  /** The fill of a solid empty row. */
  readonly solidBackground: string;
};

/**
 * The default colors of the placeholders in empty rows, for the light and
 * dark color schemes.
 */
export const PLACEHOLDER_COLORS: {
  readonly light: PlaceholderColors;
  readonly dark: PlaceholderColors;
} = {
  light: {
    borderColor: '#9a9fa8',
    activeBorderColor: '#2f6fdf',
    activeBackground: '#eaf1fd',
    solidBackground: '#cfcfcf',
  },
  dark: {
    borderColor: '#80858e',
    activeBorderColor: '#7c9cf0',
    activeBackground: 'rgba(124, 156, 240, 0.18)',
    solidBackground: '#4a4a47',
  },
};
