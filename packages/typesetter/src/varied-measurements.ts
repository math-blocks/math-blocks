// Some MATH fields are plain numbers that can't vary: a size variant's
// advanceMeasurement and an assembly part's fullAdvance. They describe the
// glyphs at the font's default location, but in a variable font drawn
// anywhere else the glyphs change size. Pennstander Math's accents get wider
// with its weight, for example, and its delimiters' parts change height and
// grow past their origins. So at other locations these numbers are corrected
// by how far each glyph's outline has moved from where it is at the default
// location.
import type { Font } from '@math-blocks/opentype';

import { layoutAssembly } from './glyph-assembly';

import type { AssemblyLayout, GlyphAssembly } from './glyph-assembly';

/** Whether a font is drawn where its MATH numbers describe its glyphs. */
const isAtDefaultLocation = (font: Font): boolean =>
  font.variationAxes.every(
    (axis) => font.location[axis.tag] === axis.defaultValue,
  );

// The font at its default location, where the MATH numbers were measured.
const defaultFonts = new WeakMap<Font, Font>();
const getDefaultFont = (font: Font): Font => {
  let defaultFont = defaultFonts.get(font);
  if (!defaultFont) {
    defaultFont = font.atLocation(
      Object.fromEntries(
        font.variationAxes.map((axis) => [axis.tag, axis.defaultValue]),
      ),
    );
    defaultFonts.set(font, defaultFont);
  }
  return defaultFont;
};

/**
 * Returns how much wider `glyphID`'s advance is at `font`'s location than at
 * its default location: 0 for static fonts and at the default location.
 */
export const getAdvanceChange = (font: Font, glyphID: number): number =>
  isAtDefaultLocation(font)
    ? 0
    : font.getGlyphMetrics(glyphID).advance -
      getDefaultFont(font).getGlyphMetrics(glyphID).advance;

// How far up the bottom and top of a glyph's outline have moved from where
// they are at the default location.
type VerticalChange = { readonly bottom: number; readonly top: number };

const getVerticalChange = (font: Font, glyphID: number): VerticalChange => {
  const metrics = font.getGlyphMetrics(glyphID);
  const original = getDefaultFont(font).getGlyphMetrics(glyphID);
  return {
    bottom:
      metrics.bearingY - metrics.height - (original.bearingY - original.height),
    top: metrics.bearingY - original.bearingY,
  };
};

/**
 * Works out how to build a vertical glyph assembly, like `layoutAssembly`,
 * at `font`'s location.
 *
 * MATH places each part by its full advance, which describes its outline at
 * the default location. Elsewhere each part's full advance grows by as much
 * as its outline has, and the part moves down by as much as the bottom of its
 * outline has moved up, so that every joint overlaps as much as it does at
 * the default location.
 */
export const layoutVariedAssembly = (
  assembly: GlyphAssembly,
  font: Font,
  target: number,
): AssemblyLayout => {
  const { minConnectorOverlap } = font.math.variants;
  if (isAtDefaultLocation(font)) {
    return layoutAssembly(assembly, minConnectorOverlap, target);
  }

  const changes = new Map(
    assembly.partRecords.map((part) => [
      part.glyphID,
      getVerticalChange(font, part.glyphID),
    ]),
  );
  const change = (glyphID: number): VerticalChange =>
    changes.get(glyphID) ?? { bottom: 0, top: 0 };

  const layout = layoutAssembly(
    {
      ...assembly,
      partRecords: assembly.partRecords.map((part) => {
        const { bottom, top } = change(part.glyphID);
        const fullAdvance = part.fullAdvance + top - bottom;
        return {
          ...part,
          fullAdvance,
          startConnectorLength: Math.min(
            part.startConnectorLength,
            fullAdvance,
          ),
          endConnectorLength: Math.min(part.endConnectorLength, fullAdvance),
        };
      }),
    },
    minConnectorOverlap,
    target,
  );

  // Offsets are measured from the bottom part's origin, which moves too.
  const shifts = layout.glyphIDs.map((glyphID) => change(glyphID).bottom);
  return {
    ...layout,
    offsets: layout.offsets.map((offset, i) => offset - shifts[i] + shifts[0]),
  };
};
