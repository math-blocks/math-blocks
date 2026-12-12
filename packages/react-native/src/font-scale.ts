import { useWindowDimensions } from 'react-native';

/**
 * The props that let math follow the system text size (Dynamic Type on iOS,
 * the font scale on Android), the same as on React Native's `Text`.
 */
export type FontScalingProps = {
  /**
   * Whether the math grows and shrinks with the system text size, as `Text`
   * does. Defaults to true.
   */
  readonly allowFontScaling?: boolean;
  /**
   * The most the system text size may scale the math by, e.g. 1.5, as on
   * `Text`. Leave it out, or pass 0, for no limit.
   */
  readonly maxFontSizeMultiplier?: number;
};

/**
 * What to multiply a font size by for the system's `fontScale`, following
 * `allowFontScaling` and `maxFontSizeMultiplier` as `Text` does. Only a
 * `maxFontSizeMultiplier` of 1 or more limits it.
 */
export const getFontScale = (
  fontScale: number,
  { allowFontScaling = true, maxFontSizeMultiplier }: FontScalingProps,
): number => {
  if (!allowFontScaling) {
    return 1;
  }
  if (maxFontSizeMultiplier !== undefined && maxFontSizeMultiplier >= 1) {
    return Math.min(fontScale, maxFontSizeMultiplier);
  }
  return fontScale;
};

/**
 * `getFontScale` for the window's current `fontScale`. It renders again when
 * the user changes their text size.
 */
export const useFontScale = (props: FontScalingProps): number =>
  getFontScale(useWindowDimensions().fontScale, props);
