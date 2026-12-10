// Font loading for Expo apps. It's its own entry, @math-blocks/react-native/expo,
// because it imports expo-asset and expo/fetch, which are optional peer
// dependencies: Metro fails to bundle an import it can't resolve, so an app
// without Expo mustn't import them through the main entry.
import { Asset } from 'expo-asset';
import { fetch } from 'expo/fetch';

import { getFontData, loadFontSubsets } from '@math-blocks/opentype';
import type { FontData } from '@math-blocks/opentype';

/**
 * A font's subsets as Metro assets, keyed by glyph group: the default export
 * of a font's entry in `@math-blocks/fonts/native`, such as
 * `@math-blocks/fonts/native/stix-two-math`. Each value is an asset module ID,
 * which `Asset.fromModule` turns into a URI.
 *
 * Only `base` is required; a font needs a subset for each group it loads.
 */
export type FontSubsetAssets = {
  readonly base: number;
  readonly [group: string]: number;
};

// Fetches a subset from where Expo serves it: the Metro dev server while
// developing, in Expo Go or a browser, and the app's bundle in a release
// build. React Native's own fetch can't always return an ArrayBuffer, so this
// uses expo/fetch.
const loadSubset = async (
  subsets: FontSubsetAssets,
  group: string,
): Promise<ArrayBuffer> => {
  const module = subsets[group];
  if (module === undefined) {
    throw new Error('The font has no subset for this group');
  }
  const { uri } = Asset.fromModule(module);
  const response = await fetch(uri);
  if (!response.ok) {
    throw new Error(`Couldn't fetch ${uri}: ${response.status}`);
  }
  return response.arrayBuffer();
};

/**
 * Loads a math font in an Expo app from the subsets that
 * `@math-blocks/fonts/native` bundles as Metro assets, and returns the
 * `FontData` to pass to `FontDataContext.Provider`.
 *
 * The `base` subset is always loaded. `groups` lists the other glyph groups
 * to load, such as `'calculus'` (see `glyphGroups` in
 * `@math-blocks/opentype`). Characters in groups that aren't loaded are drawn
 * as placeholders.
 *
 * If a subset fails to load or parse, the promise rejects with an error that
 * names the subset.
 *
 * @example
 * import stixTwoMath from '@math-blocks/fonts/native/stix-two-math';
 * import { loadMathFont } from '@math-blocks/react-native/expo';
 *
 * const fontData = await loadMathFont(stixTwoMath, ['calculus']);
 */
export const loadMathFont = async (
  subsets: FontSubsetAssets,
  groups: readonly string[] = [],
): Promise<FontData> => {
  const font = await loadFontSubsets(groups, (group) =>
    loadSubset(subsets, group),
  );
  return getFontData(font, font.familyName);
};
