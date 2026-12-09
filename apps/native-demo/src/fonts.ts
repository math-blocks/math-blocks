import * as React from 'react';
import { Asset } from 'expo-asset';
import { fetch } from 'expo/fetch';

import {
  getFontData,
  glyphGroups,
  loadFontSubsets,
} from '@math-blocks/opentype';
import type { FontData } from '@math-blocks/opentype';
import { fonts } from '@math-blocks/fonts';
import type { FontFolder, MathFont } from '@math-blocks/fonts';

import { installDecompressionStream } from './decompression-stream';
import { FONT_ASSETS } from './font-assets.generated';

installDecompressionStream();

export const FONTS: readonly MathFont[] = fonts;

const ALL_GROUPS = glyphGroups.map((group) => group.name);

// Fetches a subset from where Expo serves its asset: the Metro dev server
// while developing, in Expo Go or a browser. expo/fetch is used because React
// Native's own fetch can't always return an ArrayBuffer.
const loadSubset = async (
  folder: FontFolder,
  group: string,
): Promise<ArrayBuffer> => {
  const module = FONT_ASSETS[`${folder}/${group}`];
  if (module === undefined) {
    throw new Error(`Not found in packages/fonts/subsets/${folder}/`);
  }
  const { uri } = Asset.fromModule(module);
  const response = await fetch(uri);
  if (!response.ok) {
    throw new Error(`Couldn't fetch ${uri}: ${response.status}`);
  }
  return response.arrayBuffer();
};

const cache = new Map<FontFolder, Promise<FontData>>();

const loadFont = (folder: FontFolder): Promise<FontData> => {
  let fontData = cache.get(folder);
  if (!fontData) {
    fontData = loadFontSubsets(ALL_GROUPS, (group) =>
      loadSubset(folder, group),
    ).then(
      (font) => getFontData(font, folder),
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
 * Returns the font's data once it's loaded, and null until then. If it fails
 * to load, this throws the error while rendering, so it isn't missed.
 */
export const useFont = (folder: FontFolder): FontData | null => {
  const [loaded, setLoaded] = React.useState<{
    readonly folder: FontFolder;
    readonly fontData: FontData;
  } | null>(null);
  const [error, setError] = React.useState<Error | null>(null);
  React.useEffect(() => {
    let cancelled = false;
    loadFont(folder).then(
      (fontData) => {
        if (!cancelled) {
          setLoaded({ folder, fontData });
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
  return loaded?.folder === folder ? loaded.fontData : null;
};
