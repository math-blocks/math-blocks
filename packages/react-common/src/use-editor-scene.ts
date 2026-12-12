import * as React from 'react';

import type * as Editor from '@math-blocks/editor';
import type { FontData } from '@math-blocks/opentype';
import * as Typesetter from '@math-blocks/typesetter';

import { typesetMath } from './typeset-math';
import type { TypesetMathResult } from './typeset-math';
import { useReportMissingGlyphs } from './use-missing-glyphs';
import type { MissingGlyphCallback } from './use-missing-glyphs';

/**
 * How {@link useEditorScene} typesets an editor's math: the props that
 * `MathEditor` in `@math-blocks/react` and in `@math-blocks/react-native`
 * share, and the values each platform works out for itself.
 */
export type EditorSceneOptions = {
  /** The font to typeset with. */
  readonly fontData: FontData;
  /**
   * The font size, in pixels, after any scaling for the system text size.
   * Defaults to 64.
   */
  readonly fontSize?: number;
  /** Typesets the math in text style, to sit in a line of text. */
  readonly inline?: boolean;
  /**
   * Defaults to `RenderMode.Dynamic`, which makes every row at least as tall
   * and deep as the cursor, so that typing doesn't change the math's size.
   */
  readonly renderMode?: Typesetter.RenderMode;
  readonly radicalDegreeAlgorithm?: Typesetter.RadicalDegreeAlgorithm;
  /**
   * The width of a stroke drawn around each glyph's outline, as a fraction of
   * the em. Defaults to 0, no stroke.
   */
  readonly glyphStrokeWidth?: number;
  /**
   * Where to draw a variable font, by axis tag, e.g. `{ wght: 600 }`. The web
   * editor passes these after combining the prop with CSS. Compared by value,
   * so a new object with the same axes doesn't typeset the math again.
   */
  readonly fontVariations?: Readonly<Record<string, number>>;
  /**
   * How the editor draws empty rows. Defaults to `'solid'`. Any value but
   * `'none'` puts placeholder boxes in the scene; the renderer draws them.
   */
  readonly emptyRowPlaceholders?: 'dashed' | 'solid' | 'none';
  /** Whether the editor has the focus. */
  readonly active: boolean;
  /** Whether the math can't be changed. Defaults to false. */
  readonly readonly?: boolean;
  /**
   * Whether to put the cursor in the scene. The web editor passes `active`,
   * since CSS blinks the cursor; the native one passes its blink state.
   */
  readonly showCursor: boolean;
  /** The color to highlight a selection with. */
  readonly selectionColor?: string;
  /**
   * Called, after rendering, for each character the font can't draw. It's
   * called again only when the set of missing characters changes.
   */
  readonly onMissingGlyph?: MissingGlyphCallback;
};

// A key that's the same for two objects with the same axes and values.
const variationsKey = (
  variations: Readonly<Record<string, number>> | undefined,
): string =>
  variations
    ? JSON.stringify(
        Object.entries(variations).sort(([a], [b]) => (a < b ? -1 : 1)),
      )
    : '';

/**
 * Typesets an editor's math, with its cursor or selection, the way both
 * `MathEditor`s do. It's built on {@link typesetMath} with the editor's
 * defaults: `RenderMode.Dynamic`, placeholders for empty rows, and the
 * active placeholder shown only while an editable editor has the focus.
 *
 * The math is typeset again only when the state or one of the options'
 * values changes, not on every render. Missing characters are reported to
 * `onMissingGlyph` after render.
 *
 * @param state The editor's state: its math and selection.
 * @param options The font, the shared props and the platform's own values.
 * @returns The scene, its size and baseline, and the missing characters.
 */
export const useEditorScene = (
  state: Editor.State,
  options: EditorSceneOptions,
): TypesetMathResult => {
  const {
    fontData,
    fontSize = 64,
    inline = false,
    renderMode = Typesetter.RenderMode.Dynamic,
    radicalDegreeAlgorithm,
    glyphStrokeWidth,
    fontVariations,
    emptyRowPlaceholders = 'solid',
    active,
    readonly = false,
    showCursor,
    selectionColor,
  } = options;
  // A read-only editor's rows can't be filled in, so none is shown as the
  // one to fill in next.
  const showActivePlaceholder = active && !readonly;
  const variations = variationsKey(fontVariations);
  const result = React.useMemo(
    () =>
      typesetMath(state.row, {
        fontData,
        fontSize,
        mathStyle: inline
          ? Typesetter.MathStyle.Text
          : Typesetter.MathStyle.Display,
        renderMode,
        radicalDegreeAlgorithm,
        glyphStrokeWidth,
        fontVariations,
        emptyRowPlaceholders: emptyRowPlaceholders !== 'none',
        selection: state.selection,
        showCursor,
        showActivePlaceholder,
        selectionColor,
      }),
    // fontVariations is compared by its values, through `variations`.
    // oxlint-disable-next-line react/exhaustive-deps
    [
      state.row,
      state.selection,
      fontData,
      fontSize,
      inline,
      renderMode,
      radicalDegreeAlgorithm,
      glyphStrokeWidth,
      variations,
      emptyRowPlaceholders,
      showCursor,
      showActivePlaceholder,
      selectionColor,
    ],
  );
  useReportMissingGlyphs(result.missingGlyphs, options.onMissingGlyph);
  return result;
};
