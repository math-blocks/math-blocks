// The parser half of scripts/check-font.py: runs parse() from
// @math-blocks/opentype on a font file and reports every glyph it can't read.
// See https://github.com/math-blocks/math-blocks/issues/809.
//
// It checks the glyph of every code point in glyph-groups.json, plus the size
// variants and assembly parts of that glyph's vertical and horizontal
// constructions in the MATH table, looked up with the parser's own cmap and
// MATH code. run-parser-check.mjs loads this file through Vite, so it imports
// the package's source, not a build of it.

import { parse, glyphGroups, GlyphNotFoundError } from '@math-blocks/opentype';
import type { Font } from '@math-blocks/opentype';

// How a checked glyph was reached from a group code point.
export type GlyphRole =
  | 'base'
  | 'vertical variant'
  | 'vertical assembly part'
  | 'horizontal variant'
  | 'horizontal assembly part';

export type ParserError = {
  // The group code point the failing glyph or lookup was reached from.
  readonly codePoint: number;
  readonly group: string;
  // The glyph that failed, or null when looking up a MATH construction failed.
  readonly glyphID: number | null;
  readonly role:
    | GlyphRole
    | 'vertical construction'
    | 'horizontal construction';
  readonly error: string;
};

export type ParserCheckResult = {
  // Set when parse() itself threw, so no glyph could be checked.
  readonly fontError: string | null;
  // The number of distinct glyphs that were read.
  readonly checkedGlyphs: number;
  // Group code points the parser's cmap has no glyph for. check-font.py
  // compares these with fontTools' cmap.
  readonly notInCmap: readonly number[];
  readonly errors: readonly ParserError[];
};

const describe = (e: unknown): string =>
  e instanceof Error ? `${e.name}: ${e.message}` : String(e);

/**
 * Parses `data`, a font file, and reads every glyph math-blocks may need from
 * it. Never throws: a font that parse() rejects is reported in `fontError`.
 */
export const checkFont = async (
  data: ArrayBuffer,
): Promise<ParserCheckResult> => {
  let font: Font;
  try {
    font = await parse(data);
  } catch (e) {
    return {
      fontError: describe(e),
      checkedGlyphs: 0,
      notInCmap: [],
      errors: [],
    };
  }

  const errors: ParserError[] = [];
  const notInCmap: number[] = [];
  // Each glyph is read once. Its errors are reported against the first code
  // point it was reached from.
  const checked = new Set<number>();

  const checkGlyph = (
    glyphID: number,
    codePoint: number,
    group: string,
    role: GlyphRole,
  ): void => {
    if (checked.has(glyphID)) {
      return;
    }
    checked.add(glyphID);
    try {
      font.getGlyph(glyphID);
      // Walks the whole outline, as the typesetter does.
      font.getGlyphMetrics(glyphID);
    } catch (e) {
      errors.push({ codePoint, group, glyphID, role, error: describe(e) });
    }
  };

  for (const group of glyphGroups) {
    for (const codePoint of group.codePoints) {
      let glyphID: number;
      try {
        glyphID = font.getGlyphID(String.fromCodePoint(codePoint));
      } catch (e) {
        if (e instanceof GlyphNotFoundError) {
          notInCmap.push(codePoint);
        } else {
          errors.push({
            codePoint,
            group: group.name,
            glyphID: null,
            role: 'base',
            error: describe(e),
          });
        }
        continue;
      }
      checkGlyph(glyphID, codePoint, group.name, 'base');

      for (const direction of ['vertical', 'horizontal'] as const) {
        let construction;
        try {
          construction =
            direction === 'vertical'
              ? font.math.variants.getVertGlyphConstruction(glyphID)
              : font.math.variants.getHorizGlyphConstruction(glyphID);
        } catch (e) {
          errors.push({
            codePoint,
            group: group.name,
            glyphID: null,
            role: `${direction} construction`,
            error: describe(e),
          });
          continue;
        }
        if (!construction) {
          continue;
        }
        for (const variant of construction.mathGlyphVariantRecords) {
          checkGlyph(
            variant.variantGlyph,
            codePoint,
            group.name,
            `${direction} variant`,
          );
        }
        for (const part of construction.glyphAssembly?.partRecords ?? []) {
          checkGlyph(
            part.glyphID,
            codePoint,
            group.name,
            `${direction} assembly part`,
          );
        }
      }
    }
  }

  return { fontError: null, checkedGlyphs: checked.size, notInCmap, errors };
};
