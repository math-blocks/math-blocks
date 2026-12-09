import * as React from 'react';

import {
  getFontData,
  glyphGroups,
  loadFontSubsets,
} from '@math-blocks/opentype';
import type { FontData } from '@math-blocks/opentype';
import { fonts } from '@math-blocks/fonts';
import type { FontFolder, MathFont } from '@math-blocks/fonts';

// The URL of every WOFF subset in @math-blocks/fonts, keyed by
// "<folder>/<group>", as in the root demo's shared/fonts.ts.
const subsetUrls: Record<string, string> = Object.fromEntries(
  Object.entries(
    import.meta.glob<string>('../../../packages/fonts/subsets/*/*.woff', {
      query: '?url',
      import: 'default',
      eager: true,
    }),
  ).map(([path, url]) => [
    path.replace(/^.*\/subsets\/(.*)\.woff$/, '$1'),
    url,
  ]),
);

export const FONTS: readonly MathFont[] = fonts;

const ALL_GROUPS = glyphGroups.map((group) => group.name);

const cache = new Map<FontFolder, Promise<FontData>>();

const loadFont = (folder: FontFolder): Promise<FontData> => {
  let fontData = cache.get(folder);
  if (!fontData) {
    fontData = loadFontSubsets(ALL_GROUPS, async (group) => {
      const url = subsetUrls[`${folder}/${group}`];
      if (!url) {
        throw new Error(`Not found in packages/fonts/subsets/${folder}/`);
      }
      const response = await fetch(url);
      if (!response.ok) {
        throw new Error(`Couldn't fetch ${url}: ${response.status}`);
      }
      return response;
    }).then((font) => getFontData(font, folder));
    cache.set(folder, fontData);
  }
  return fontData;
};

/** Returns the font's data once it's loaded, and null until then. */
export const useFont = (folder: FontFolder): FontData | null => {
  const [loaded, setLoaded] = React.useState<{
    readonly folder: FontFolder;
    readonly fontData: FontData;
  } | null>(null);
  React.useEffect(() => {
    let cancelled = false;
    void loadFont(folder).then((fontData) => {
      if (!cancelled) {
        setLoaded({ folder, fontData });
      }
    });
    return () => {
      cancelled = true;
    };
  }, [folder]);
  return loaded?.folder === folder ? loaded.fontData : null;
};
