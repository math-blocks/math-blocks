import * as React from 'react';

import type * as Editor from '@math-blocks/editor';
import {
  typesetMath,
  useFontData,
  useReportMissingGlyphs,
} from '@math-blocks/react-common';
import type {
  MissingGlyphCallback,
  TypesetMathResult,
} from '@math-blocks/react-common';
import type * as Typesetter from '@math-blocks/typesetter';

import { useFontScale } from './font-scale';
import type { FontScalingProps } from './font-scale';
import type { EmptyRowPlaceholders } from './draw-scene-to-picture';

/**
 * How {@link useMathScene} typesets math: the props of `MathView` that change
 * the scene rather than how it's drawn.
 */
export type MathSceneOptions = FontScalingProps & {
  /**
   * The font size, in pixels, at the default system text size. Defaults to
   * 64. It's scaled by the system text size, as `Text`'s is, unless
   * `allowFontScaling` is false.
   */
  readonly fontSize?: number;
  /** Defaults to display style. */
  readonly mathStyle?: Typesetter.MathStyle;
  /** Defaults to `RenderMode.Static`. */
  readonly renderMode?: Typesetter.RenderMode;
  readonly radicalDegreeAlgorithm?: Typesetter.RadicalDegreeAlgorithm;
  /**
   * The width of a stroke drawn around each glyph's outline in its own color,
   * as a fraction of the em, to make thin fonts such as Latin Modern Math look
   * bolder. The layout makes room for the stroke and thickens rules to match.
   * Defaults to 0, no stroke.
   */
  readonly glyphStrokeWidth?: number;
  /**
   * Where to draw a variable font, by axis tag, e.g. `{ wght: 600 }`. Axes it
   * leaves out take the font's default (its Regular instance). Static fonts
   * and unknown axes ignore it.
   */
  readonly fontVariations?: Readonly<Record<string, number>>;
  /**
   * How to draw empty rows, such as the numerator of `\frac{}{2}`. Defaults to
   * `'none'`, which leaves them blank, as most rendered math is complete. The
   * top-level row never gets one. Pass the same value to `drawScene`'s
   * `placeholders` (unless it's `'none'`) to draw them that way.
   */
  readonly emptyRowPlaceholders?: EmptyRowPlaceholders;
  /** Puts this selection in the scene. */
  readonly selection?: Editor.Selection;
  /** The color to highlight the selection with. Defaults to light blue. */
  readonly selectionColor?: string;
  /**
   * Called, after rendering, for each character the font can't draw (for
   * example because its glyph group isn't loaded), which is drawn as a
   * placeholder instead. `group` is set when the character's glyph group isn't
   * loaded. It's called again only when the set of missing characters changes.
   */
  readonly onMissingGlyph?: MissingGlyphCallback;
};

// The selection color when the selectionColor option is left out: the light
// blue of a text selection.
const DEFAULT_SELECTION_COLOR = '#b4d5fe';

// A key that's the same for two objects with the same axes and values, so
// that font variations written out in a component's props, a new object on
// each render, don't typeset the math again.
const variationsKey = (
  variations: Readonly<Record<string, number>> | undefined,
): string =>
  variations
    ? JSON.stringify(
        Object.entries(variations).sort(([a], [b]) => (a < b ? -1 : 1)),
      )
    : '';

/**
 * Typesets `math` the way `MathView` does, for drawing it some other way, such
 * as labels in a Skia drawing of your own with `drawScene` or
 * `drawSceneOnCanvas`. `MathView` uses it, so the two always match.
 *
 * It reads the font from `FontDataContext` in `@math-blocks/react-common`,
 * scales the font size by the system text size, and reports missing
 * characters to `onMissingGlyph` after render. The math is typeset again only
 * when `math` or one of the options' values changes.
 *
 * @param math The math to typeset.
 * @param options How to typeset it.
 * @returns The scene and its size, `SceneGraph.getSceneSize(scene)`, and the
 *   characters the font can't draw.
 */
export const useMathScene = (
  math: Editor.types.CharRow,
  options: MathSceneOptions = {},
): TypesetMathResult => {
  const fontData = useFontData('useMathScene');
  const fontSize = (options.fontSize ?? 64) * useFontScale(options);
  const {
    mathStyle,
    renderMode,
    radicalDegreeAlgorithm,
    glyphStrokeWidth,
    fontVariations,
    emptyRowPlaceholders = 'none',
    selection,
    selectionColor = DEFAULT_SELECTION_COLOR,
  } = options;
  const variations = variationsKey(fontVariations);
  const result = React.useMemo(
    () =>
      typesetMath(math, {
        fontData,
        fontSize,
        mathStyle,
        renderMode,
        radicalDegreeAlgorithm,
        glyphStrokeWidth,
        fontVariations,
        emptyRowPlaceholders: emptyRowPlaceholders !== 'none',
        selection,
        selectionColor,
      }),
    // fontVariations is compared by its values, through `variations`.
    // oxlint-disable-next-line react/exhaustive-deps
    [
      math,
      fontData,
      fontSize,
      mathStyle,
      renderMode,
      radicalDegreeAlgorithm,
      glyphStrokeWidth,
      variations,
      emptyRowPlaceholders,
      selection,
      selectionColor,
    ],
  );
  useReportMissingGlyphs(result.missingGlyphs, options.onMissingGlyph);
  return result;
};
