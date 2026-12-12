import * as React from 'react';
import { Canvas } from '@shopify/react-native-skia';
import { View } from 'react-native';
import type { StyleProp, ViewStyle } from 'react-native';

import type * as Editor from '@math-blocks/editor';
import { useFontData, useMissingGlyphs } from '@math-blocks/react-common';
import type { MissingGlyphCallback } from '@math-blocks/react-common';
import * as TeX from '@math-blocks/tex';
import * as Typesetter from '@math-blocks/typesetter';

import { drawScene } from './draw-scene';
import { useFontScale } from './font-scale';
import type { FontScalingProps } from './font-scale';
import type { EmptyRowPlaceholders } from './draw-scene';

/** The props of {@link MathRenderer}. */
export type MathRendererProps = FontScalingProps & {
  /** The math to draw. */
  readonly row: Editor.types.CharRow;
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
   * top-level row never gets one.
   */
  readonly emptyRowPlaceholders?: EmptyRowPlaceholders;
  /** Draws this selection. */
  readonly selection?: Editor.Selection;

  /** The color of the math. Defaults to black. */
  readonly color?: string;
  /** The color to highlight the selection with. Defaults to light blue. */
  readonly selectionColor?: string;
  /**
   * The colors of the placeholders in empty rows. Any left out are the light
   * color scheme's (see `SceneGraph.PLACEHOLDER_COLORS` in
   * `@math-blocks/typesetter`).
   */
  readonly placeholderColors?: Partial<Typesetter.SceneGraph.PlaceholderColors>;

  /** Draws the bounding box of each group and glyph. */
  readonly showHitboxes?: boolean;
  /**
   * Called, after rendering, for each character the font can't draw (for
   * example because its glyph group isn't loaded), which is drawn as a
   * placeholder instead. `group` is set when the character's glyph group isn't
   * loaded. It's called again only when the set of missing characters changes.
   */
  readonly onMissingGlyph?: MissingGlyphCallback;

  /**
   * Hides the math from screen readers, for example when it's decorative or
   * the app already provides its own accessible alternative.
   */
  readonly 'aria-hidden'?: boolean;
  /**
   * The style of the view the math is drawn in. Its size is the math's, so
   * leave out `width` and `height`.
   */
  readonly style?: StyleProp<ViewStyle>;
  readonly testID?: string;
};

// The selection color when the selectionColor prop is left out: the light
// blue of a text selection.
const DEFAULT_SELECTION_COLOR = '#b4d5fe';

/**
 * Typesets `row` and draws it with React Native Skia, in a view the size of
 * the math. It reads the font from `FontDataContext` in
 * `@math-blocks/react-common`.
 *
 * Screen readers read it as an image whose label is the math's TeX.
 *
 * It's the React Native counterpart of `MathRenderer` in `@math-blocks/react`,
 * without what needs the DOM: hidden MathML, selecting with a mouse or across
 * the page's text, and reading font settings from CSS.
 */
export const MathRenderer = (props: MathRendererProps): React.ReactElement => {
  const fontData = useFontData('MathRenderer');
  const recordMissingGlyph = useMissingGlyphs(props.onMissingGlyph);
  const {
    row,
    fontSize: unscaledFontSize = 64,
    mathStyle = Typesetter.MathStyle.Display,
    renderMode = Typesetter.RenderMode.Static,
    emptyRowPlaceholders = 'none',
    selectionColor = DEFAULT_SELECTION_COLOR,
  } = props;
  const fontSize = unscaledFontSize * useFontScale(props);

  // The typesetter reports missing glyphs while it runs, so it runs on every
  // render, as it does in the web MathRenderer, for useMissingGlyphs to see
  // them.
  const context: Typesetter.Context = {
    fontData,
    fontVariations: props.fontVariations,
    baseFontSize: fontSize,
    mathStyle,
    cramped: false,
    renderMode,
    radicalDegreeAlgorithm: props.radicalDegreeAlgorithm,
    glyphStrokeWidth: props.glyphStrokeWidth,
    selection: props.selection,
    emptyRowPlaceholders: emptyRowPlaceholders !== 'none',
    operators: TeX.operators,
    recordMissingGlyph,
  };
  const scene = Typesetter.typeset(row, context, {
    showActivePlaceholder: false,
    selectionColor,
  });
  const size = Typesetter.SceneGraph.getSceneSize(scene);

  const hidden = props['aria-hidden'] === true;
  const label = React.useMemo(
    () => (hidden ? undefined : TeX.print(row)),
    [hidden, row],
  );

  return (
    <View
      role={hidden ? undefined : 'img'}
      aria-label={label}
      aria-hidden={hidden ? true : undefined}
      // The view is only as big as the math.
      style={[props.style, size]}
      testID={props.testID}
    >
      {/* Skia's web Canvas puts its style straight on a <div>, so it must be
          one plain object, not an array or a StyleSheet ID. */}
      <Canvas style={size}>
        {drawScene(scene, {
          color: props.color,
          showHitboxes: props.showHitboxes,
          placeholders:
            emptyRowPlaceholders === 'none' ? undefined : emptyRowPlaceholders,
          placeholderColors: props.placeholderColors,
        })}
      </Canvas>
    </View>
  );
};
