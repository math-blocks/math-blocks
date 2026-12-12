import type * as Editor from '@math-blocks/editor';
import type { FontData } from '@math-blocks/opentype';
import * as TeX from '@math-blocks/tex';
import * as Typesetter from '@math-blocks/typesetter';

import { addMissingGlyph } from './use-missing-glyphs';
import type { MissingGlyphs } from './use-missing-glyphs';

/** Options for {@link typesetMath}. */
export type TypesetMathOptions = {
  /** The font to typeset with. */
  readonly fontData: FontData;
  /**
   * The font size, in pixels, after any scaling for the system text size.
   * Defaults to 64, as `MathView`'s does.
   */
  readonly fontSize?: number;
  /** Defaults to display style. */
  readonly mathStyle?: Typesetter.MathStyle;
  /** Defaults to `RenderMode.Static`. */
  readonly renderMode?: Typesetter.RenderMode;
  readonly radicalDegreeAlgorithm?: Typesetter.RadicalDegreeAlgorithm;
  /**
   * The width of a stroke drawn around each glyph's outline, as a fraction of
   * the em. The layout makes room for it. Defaults to 0, no stroke.
   */
  readonly glyphStrokeWidth?: number;
  /**
   * Where to draw a variable font, by axis tag, e.g. `{ wght: 600 }`. Axes it
   * leaves out take the font's default.
   */
  readonly fontVariations?: Readonly<Record<string, number>>;
  /**
   * Whether empty rows, such as the numerator of `\frac{}{2}`, get a
   * placeholder box in the scene. Defaults to false. The top-level row never
   * gets one.
   */
  readonly emptyRowPlaceholders?: boolean;
  /** The selection to put in the scene, as a highlight or a cursor. */
  readonly selection?: Editor.Selection;
  /** Whether to put the cursor in the scene. Defaults to false. */
  readonly showCursor?: boolean;
  /**
   * Whether the placeholder of the empty row the cursor is in is drawn as
   * active. Defaults to false.
   */
  readonly showActivePlaceholder?: boolean;
  /** The color to highlight the selection with. */
  readonly selectionColor?: string;
};

/** What {@link typesetMath} returns. */
export type TypesetMathResult = {
  /** The typeset math, for a renderer to draw. */
  readonly scene: Typesetter.SceneGraph.Scene;
  /**
   * The width of the drawing, in pixels: `SceneGraph.getSceneSize(scene)`,
   * which leaves room for a cursor at either end.
   */
  readonly width: number;
  /** The height of the drawing, in pixels. */
  readonly height: number;
  /**
   * Where the math's baseline is, in pixels from the top of the drawing:
   * `SceneGraph.getSceneBaseline(scene)`. Line it up with the baseline of the
   * text next to it. The math's depth below it is `height - baseline`.
   */
  readonly baseline: number;
  /**
   * The characters the font can't draw, which are drawn as placeholders, keyed
   * as `addMissingGlyph` keys them. Report them after render with
   * `useReportMissingGlyphs`.
   */
  readonly missingGlyphs: MissingGlyphs;
};

/**
 * Typesets math the way `MathView` in `@math-blocks/react` and
 * `@math-blocks/react-native` does, with the same defaults, so that math drawn
 * some other way, such as labels in a diagram, matches it.
 *
 * It has no side effects, so it can run during render or in a `useMemo`. The
 * characters the font can't draw are returned, not reported.
 *
 * @param math The math to typeset.
 * @param options The font, the size and how to lay it out.
 * @returns The scene, its size and baseline, and the missing characters.
 */
export const typesetMath = (
  math: Editor.types.CharRow,
  options: TypesetMathOptions,
): TypesetMathResult => {
  const missingGlyphs: MissingGlyphs = new Map();
  const context: Typesetter.Context = {
    fontData: options.fontData,
    fontVariations: options.fontVariations,
    baseFontSize: options.fontSize ?? 64,
    mathStyle: options.mathStyle ?? Typesetter.MathStyle.Display,
    cramped: false,
    renderMode: options.renderMode ?? Typesetter.RenderMode.Static,
    radicalDegreeAlgorithm: options.radicalDegreeAlgorithm,
    glyphStrokeWidth: options.glyphStrokeWidth,
    selection: options.selection,
    emptyRowPlaceholders: options.emptyRowPlaceholders ?? false,
    operators: TeX.operators,
    recordMissingGlyph: (char, group) => {
      addMissingGlyph(missingGlyphs, char, group);
    },
  };
  const scene = Typesetter.typeset(math, context, {
    showCursor: options.showCursor ?? false,
    showActivePlaceholder: options.showActivePlaceholder ?? false,
    selectionColor: options.selectionColor,
  });
  const { width, height } = Typesetter.SceneGraph.getSceneSize(scene);
  const baseline = Typesetter.SceneGraph.getSceneBaseline(scene);
  return { scene, width, height, baseline, missingGlyphs };
};
