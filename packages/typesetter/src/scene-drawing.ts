// Helpers for renderers that draw a scene, such as the SVG renderer in
// @math-blocks/react and the Skia renderer in @math-blocks/react-native. They
// only do arithmetic on the scene, so each renderer draws the same thing.

import { lerpPath } from '@math-blocks/opentype';
import type { Font, FontData, Path } from '@math-blocks/opentype';

import type {
  Node,
  Glyph,
  InterpolatedGlyph,
  Rect,
  Scene,
} from './scene-graph';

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
 * Where and how big to draw a glyph's outline. See {@link getGlyphPlacement}.
 */
export type GlyphPlacement = {
  /**
   * Where the outline's origin goes in the scene. A stroked outline is drawn
   * half the stroke to the right of the glyph's position, where the
   * typesetter made room for it, so `x` includes that.
   */
  readonly x: number;
  readonly y: number;
  /**
   * How much to scale the outline, which is in font units, to the glyph's
   * size. Outlines point y up, so a renderer flips them: it scales by
   * (`scale`, `-scale`).
   */
  readonly scale: number;
  /**
   * The width of the stroke around the outline, in font units, since the
   * stroke is scaled with the outline. 0 when the outline is only filled.
   */
  readonly strokeWidth: number;
  /** Whether the glyph is pending, which renderers draw at half opacity. */
  readonly pending: boolean;
};

/**
 * Where and how big to draw the outline of a glyph or an interpolated glyph.
 * The outline is glyph `node.glyph.glyphID` in its font for a glyph, and
 * {@link getInterpolatedGlyphPath} for an interpolated glyph. A glyph the
 * font couldn't provide is drawn with {@link getPlaceholderGlyphGeometry}
 * instead.
 */
export const getGlyphPlacement = (
  node: Glyph | InterpolatedGlyph,
): GlyphPlacement => {
  const glyph = node.type === 'char' ? node.glyph : node.interpolatedGlyph;
  const { font } = glyph.fontData;
  return {
    x: node.x + getStroke(glyph) / 2,
    y: node.y,
    scale: glyph.size / font.head.unitsPerEm,
    strokeWidth: getStrokeInFontUnits(glyph, font),
    pending: glyph.pending ?? false,
  };
};

/**
 * The outline of an interpolated glyph, between its two glyphs by its
 * `amount`, in font units. Both glyphs are in the same font.
 */
export const getInterpolatedGlyphPath = (node: InterpolatedGlyph): Path => {
  const { interpolatedGlyph: glyph, amount } = node;
  const { font } = glyph.fontData;
  return lerpPath(
    font.getGlyph(glyph.glyphID1).path,
    font.getGlyph(glyph.glyphID2).path,
    amount,
  );
};

/**
 * Makes a cache of glyph outlines converted to a renderer's own path type,
 * such as an SVG path string or a Skia path. A font's outlines never change,
 * so each glyph's is converted once per font, the first time it's asked for,
 * and the same path is returned after that.
 *
 * @param convert Converts an outline, in font units, to the renderer's path.
 * @returns A function that gets the path of glyph `glyphID` in `font`.
 */
export const makeGlyphPathCache = <P>(
  convert: (path: Path) => P,
): ((font: Font, glyphID: number) => P) => {
  const cache = new WeakMap<Font, Map<number, P>>();
  return (font, glyphID) => {
    let paths = cache.get(font);
    if (!paths) {
      paths = new Map();
      cache.set(font, paths);
    }
    let path = paths.get(glyphID);
    if (path === undefined) {
      path = convert(font.getGlyph(glyphID).path);
      paths.set(glyphID, path);
    }
    return path;
  };
};

/**
 * The rounded box that a placeholder in an empty row is drawn as (see the
 * context's `emptyRowPlaceholders`): a rect node whose `placeholder` is set.
 */
export type PlaceholderBox = {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  /** The radius of its corners. */
  readonly radius: number;
};

/**
 * The box to draw for the placeholder in an empty row, from its rect node.
 * The corners are rounded less on a narrow box, so that a small placeholder,
 * e.g. in a subscript, still looks like a box.
 */
export const getPlaceholderBox = (node: Rect): PlaceholderBox => ({
  x: node.x,
  y: node.y,
  width: node.width,
  height: node.height,
  radius: Math.min(2, node.width / 8),
});

/** The width of a dashed placeholder's outline, in pixels. */
export const PLACEHOLDER_BORDER_WIDTH = 1.5;

/**
 * The dash pattern of a dashed placeholder's outline, in pixels: a dash's
 * length, then the gap's.
 */
export const PLACEHOLDER_DASH: readonly [number, number] = [3, 2];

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
