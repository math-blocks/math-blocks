// Glyphs from TrueType outlines (`glyf`, `loca` and `hmtx`), in the same
// shape the CFF parser gives. See
// https://github.com/math-blocks/math-blocks/issues/783.
import type { Glyph } from './tables/cff-types';
import { outlineToPath, parseGlyphData, resolveOutline } from './tables/glyf';
import type { GlyphData, Outline } from './tables/glyf';
import type { HmtxTable } from './tables/hmtx';

export type TrueTypeGlyphs = {
  /** Returns a glyph's decoded data, before any components are resolved. */
  readonly getGlyphData: (glyphID: number) => GlyphData;
  /** Returns a glyph as a Path, with its advance width from `hmtx`. */
  readonly getGlyph: (glyphID: number) => Glyph;
};

/**
 * Returns the horizontal shift that puts a glyph's left phantom point at
 * x = 0. The left phantom point is at xMin - lsb, which is 0 in nearly every
 * font; renderers such as FreeType and HarfBuzz move the outline by this
 * amount when it isn't.
 */
const getShift = (data: GlyphData, leftSideBearing: number): number =>
  data.kind === 'empty' ? 0 : leftSideBearing - data.xMin;

const shiftOutline = (outline: Outline, dx: number): Outline =>
  dx === 0
    ? outline
    : {
        endPtsOfContours: outline.endPtsOfContours,
        points: outline.points.map((point) => ({ ...point, x: point.x + dx })),
      };

/**
 * Reads glyphs from a `glyf` table (as a DataView), the offsets `loca`
 * gives, and `hmtx`. Glyphs are decoded the first time they're asked for and
 * then kept.
 */
export const createTrueTypeGlyphs = (
  glyf: DataView,
  loca: readonly number[],
  hmtx: HmtxTable,
): TrueTypeGlyphs => {
  const numGlyphs = loca.length - 1;
  const dataCache = new Map<number, GlyphData>();
  const glyphCache = new Map<number, Glyph>();
  // Resolved outlines, shared between glyphs that use the same components.
  const outlineCache = new Map<number, Outline>();

  const getGlyphData = (glyphID: number): GlyphData => {
    if (!Number.isInteger(glyphID) || glyphID < 0 || glyphID >= numGlyphs) {
      throw new Error(`Glyph ${glyphID} is out of range`);
    }
    let data = dataCache.get(glyphID);
    if (!data) {
      const start = loca[glyphID];
      const end = loca[glyphID + 1];
      if (end > glyf.byteLength) {
        throw new Error(`Glyph ${glyphID} extends past the end of glyf`);
      }
      data = parseGlyphData(glyf, start, end - start);
      dataCache.set(glyphID, data);
    }
    return data;
  };

  const getGlyph = (glyphID: number): Glyph => {
    let glyph = glyphCache.get(glyphID);
    if (!glyph) {
      const data = getGlyphData(glyphID);
      const { advanceWidth, leftSideBearing } = hmtx.getMetrics(glyphID);
      const outline = shiftOutline(
        resolveOutline(getGlyphData, glyphID, outlineCache),
        getShift(data, leftSideBearing),
      );
      glyph = {
        path: outlineToPath(outline),
        metrics: { advance: advanceWidth },
        // TrueType fonts keep glyph names in `post`, which isn't read.
        name: '',
      };
      glyphCache.set(glyphID, glyph);
    }
    return glyph;
  };

  return { getGlyphData, getGlyph };
};
