// The horizontal metrics table: each glyph's advance width and left side
// bearing. TrueType outlines don't carry advance widths, so fonts with them
// (#783) take their advances from here. See
// https://learn.microsoft.com/en-us/typography/opentype/spec/hmtx.
import type { ByteSource } from '../byte-source';

export type HorizontalMetrics = {
  readonly advanceWidth: number;
  readonly leftSideBearing: number;
};

export type HmtxTable = {
  /**
   * Returns a glyph's advance width and left side bearing, in font units.
   * Throws for a glyph ID that's out of range.
   */
  readonly getMetrics: (glyphID: number) => HorizontalMetrics;
};

/**
 * Parses `hmtx`. It has `numberOfHMetrics` (from `hhea`) pairs of advance
 * width and left side bearing, then a left side bearing for each of the
 * remaining glyphs, up to `numGlyphs` (from `maxp`). Those remaining glyphs
 * share the last advance width, which is how monospaced runs, such as the
 * end of a font's glyph list, are stored compactly.
 */
export const parseHmtx = async (
  blob: ByteSource,
  numberOfHMetrics: number,
  numGlyphs: number,
): Promise<HmtxTable> => {
  if (numberOfHMetrics < 1 || numberOfHMetrics > numGlyphs) {
    throw new Error(
      `Invalid hmtx: numberOfHMetrics is ${numberOfHMetrics} for ${numGlyphs} glyphs`,
    );
  }
  const view = new DataView(await blob.arrayBuffer());
  // 4 bytes per advance width and left side bearing, then 2 per remaining
  // left side bearing.
  const size = numberOfHMetrics * 4 + (numGlyphs - numberOfHMetrics) * 2;
  if (view.byteLength < size) {
    throw new Error(
      `Invalid hmtx: table is truncated (${view.byteLength} bytes, needs ${size})`,
    );
  }
  const lastAdvance = view.getUint16((numberOfHMetrics - 1) * 4);

  return {
    getMetrics: (glyphID: number): HorizontalMetrics => {
      if (!Number.isInteger(glyphID) || glyphID < 0 || glyphID >= numGlyphs) {
        throw new Error(`Glyph ${glyphID} is out of range`);
      }
      if (glyphID < numberOfHMetrics) {
        return {
          advanceWidth: view.getUint16(glyphID * 4),
          leftSideBearing: view.getInt16(glyphID * 4 + 2),
        };
      }
      return {
        advanceWidth: lastAdvance,
        leftSideBearing: view.getInt16(
          numberOfHMetrics * 4 + (glyphID - numberOfHMetrics) * 2,
        ),
      };
    },
  };
};
