import * as React from 'react';

import { glyphGroups } from '@math-blocks/opentype';
import type { FontData } from '@math-blocks/opentype';
import { fonts } from '@math-blocks/fonts';
import type { FontFolder, MathFont } from '@math-blocks/fonts';
import latinModernMath from '@math-blocks/fonts/native/latin-modern-math';
import pennstanderMath from '@math-blocks/fonts/native/pennstander-math';
import stixTwoMath from '@math-blocks/fonts/native/stix-two-math';
import texGyreBonumMath from '@math-blocks/fonts/native/tex-gyre-bonum-math';
import texGyrePagellaMath from '@math-blocks/fonts/native/tex-gyre-pagella-math';
import texGyreScholaMath from '@math-blocks/fonts/native/tex-gyre-schola-math';
import texGyreTermesMath from '@math-blocks/fonts/native/tex-gyre-termes-math';
import { loadMathFont } from '@math-blocks/react-native/expo';
import type { FontSubsetAssets } from '@math-blocks/react-native/expo';

// Metro bundles every font imported here, so the demo can switch between
// them. An app would import only the font it uses.
const SUBSETS: Readonly<Record<FontFolder, FontSubsetAssets>> = {
  'latin-modern-math': latinModernMath,
  'pennstander-math': pennstanderMath,
  'stix-two-math': stixTwoMath,
  'tex-gyre-bonum-math': texGyreBonumMath,
  'tex-gyre-pagella-math': texGyrePagellaMath,
  'tex-gyre-schola-math': texGyreScholaMath,
  'tex-gyre-termes-math': texGyreTermesMath,
};

export const FONTS: readonly MathFont[] = fonts.filter(
  (font) => font.folder in SUBSETS,
);

const ALL_GROUPS = glyphGroups.map((group) => group.name);

const cache = new Map<FontFolder, Promise<FontData>>();

const loadFont = (folder: FontFolder): Promise<FontData> => {
  let fontData = cache.get(folder);
  if (!fontData) {
    fontData = loadMathFont(SUBSETS[folder], ALL_GROUPS).catch(
      (error: unknown) => {
        // Forget the failure, so the next attempt fetches the font again.
        cache.delete(folder);
        throw error;
      },
    );
    cache.set(folder, fontData);
  }
  return fontData;
};

/**
 * Returns the font's data once it's loaded. While another font loads, it
 * returns the last one, so that the page and its editors stay as they are;
 * it's null only until the first font loads. If a font fails to load, this
 * throws the error while rendering, so it isn't missed.
 */
export const useFont = (folder: FontFolder): FontData | null => {
  const [loaded, setLoaded] = React.useState<{
    readonly fontData: FontData;
  } | null>(null);
  const [error, setError] = React.useState<Error | null>(null);
  React.useEffect(() => {
    let cancelled = false;
    loadFont(folder).then(
      (fontData) => {
        if (!cancelled) {
          setLoaded({ fontData });
        }
      },
      (error: unknown) => {
        if (!cancelled) {
          setError(error instanceof Error ? error : new Error(String(error)));
        }
      },
    );
    return () => {
      cancelled = true;
    };
  }, [folder]);
  if (error !== null) {
    throw error;
  }
  return loaded?.fontData ?? null;
};
