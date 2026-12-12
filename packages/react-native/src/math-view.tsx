import * as React from 'react';
import { Canvas } from '@shopify/react-native-skia';
import { View } from 'react-native';
import type { StyleProp, ViewStyle } from 'react-native';

import type * as Editor from '@math-blocks/editor';
import { useFontData } from '@math-blocks/react-common';
import * as TeX from '@math-blocks/tex';
import type * as Typesetter from '@math-blocks/typesetter';

import { drawScene } from './draw-scene';
import { useMathScene } from './use-math-scene';
import type { MathSceneOptions } from './use-math-scene';

/**
 * The size of a {@link MathView}'s math and where its baseline is, in
 * pixels, as `onLayoutMetrics` reports them.
 */
export type MathLayoutMetrics = {
  readonly width: number;
  readonly height: number;
  /**
   * The distance from the top of the view to the math's baseline, the line
   * that text next to it should sit on. The math's depth below it is
   * `height - baseline`.
   */
  readonly baseline: number;
};

/** The props of {@link MathView}. */
export type MathViewProps = MathSceneOptions & {
  /** The math to draw. */
  readonly math: Editor.types.CharRow;

  /** The color of the math. Defaults to black. */
  readonly color?: string;
  /**
   * The colors of the placeholders in empty rows. Any left out are the light
   * color scheme's (see `SceneGraph.PLACEHOLDER_COLORS` in
   * `@math-blocks/typesetter`).
   */
  readonly placeholderColors?: Partial<Typesetter.SceneGraph.PlaceholderColors>;

  /** Draws the bounding box of each group and glyph. */
  readonly showHitboxes?: boolean;
  /**
   * Called, after rendering, with the math's size and baseline, and again
   * each time one of them changes, so that a parent can line the math up with
   * text. See "Inline math in text" in the README.
   */
  readonly onLayoutMetrics?: (metrics: MathLayoutMetrics) => void;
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

/**
 * Typesets `math` and draws it with React Native Skia, in a view the size of
 * the math. It reads the font from `FontDataContext` in
 * `@math-blocks/react-common`.
 *
 * Screen readers read it as an image whose label is the math's TeX.
 *
 * It typesets the math with {@link useMathScene}, which a drawing of your own
 * can use to typeset math the same way.
 *
 * It's the React Native counterpart of `MathView` in `@math-blocks/react`,
 * without what needs the DOM: hidden MathML, selecting with a mouse or across
 * the page's text, and reading font settings from CSS.
 */
export const MathView = (props: MathViewProps): React.ReactElement => {
  // Checked here as well as in useMathScene, so that the error names
  // MathView.
  useFontData('MathView');
  const { math: row, emptyRowPlaceholders = 'none' } = props;
  const { scene, width, height, baseline } = useMathScene(row, props);
  const size = { width, height };

  const onLayoutMetrics = React.useRef(props.onLayoutMetrics);
  onLayoutMetrics.current = props.onLayoutMetrics;
  React.useEffect(() => {
    onLayoutMetrics.current?.({ width, height, baseline });
  }, [width, height, baseline]);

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
