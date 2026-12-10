// Loads the fonts for the tests from the subsets in @math-blocks/fonts, read
// from disk since there's no bundler to load them as URLs here.
import fs from 'fs';
import path from 'path';

import {
  getFontData,
  glyphGroups,
  loadFontSubsets,
} from '@math-blocks/opentype';
import type { FontData } from '@math-blocks/opentype';

const readSubset =
  (subset: string) =>
  async (group: string): Promise<ArrayBuffer> => {
    const file = fs.readFileSync(
      path.join(__dirname, '../../../fonts/subsets', subset, `${group}.woff`),
    );
    const buffer = new ArrayBuffer(file.byteLength);
    new Uint8Array(buffer).set(file);
    return buffer;
  };

const cache = new Map<string, Promise<FontData>>();

const load = (
  subset: string,
  family: string,
  groups: readonly string[],
): Promise<FontData> => {
  const key = `${subset}:${groups.join(',')}`;
  let fontData = cache.get(key);
  if (!fontData) {
    fontData = loadFontSubsets([...groups], readSubset(subset)).then((font) =>
      getFontData(font, family),
    );
    cache.set(key, fontData);
  }
  return fontData;
};

const allGroups = glyphGroups.map((group) => group.name);

/** STIX Two Math, with every glyph group. */
export const loadStix = (): Promise<FontData> =>
  load('stix-two-math', 'STIX2', allGroups);

/** Latin Modern Math, with every glyph group. */
export const loadLatinModern = (): Promise<FontData> =>
  load('latin-modern-math', 'LM-Math', allGroups);

/**
 * Only the base subset of STIX Two Math, so characters in other groups, such
 * as Greek letters, are drawn as placeholders.
 */
export const loadStixBaseOnly = (): Promise<FontData> =>
  load('stix-two-math', 'STIX2', []);
