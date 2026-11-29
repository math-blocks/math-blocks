// The index-to-location table: where each glyph's data starts in `glyf`. See
// https://learn.microsoft.com/en-us/typography/opentype/spec/loca.
import type { ByteSource } from '../byte-source';

/**
 * Parses `loca` into `numGlyphs + 1` offsets into `glyf`. Glyph i's data is
 * from offsets[i] to offsets[i + 1]; a glyph with no outline, such as a
 * space, has the same offset twice.
 *
 * `indexToLocFormat` comes from `head`: 0 means 16-bit offsets that are
 * stored halved, 1 means 32-bit offsets.
 */
export const parseLoca = async (
  blob: ByteSource,
  indexToLocFormat: number,
  numGlyphs: number,
): Promise<readonly number[]> => {
  const view = new DataView(await blob.arrayBuffer());
  const offsets: number[] = [];
  if (indexToLocFormat === 0) {
    for (let i = 0; i <= numGlyphs; i++) {
      offsets.push(view.getUint16(i * 2) * 2);
    }
  } else if (indexToLocFormat === 1) {
    for (let i = 0; i <= numGlyphs; i++) {
      offsets.push(view.getUint32(i * 4));
    }
  } else {
    throw new Error(`Invalid indexToLocFormat = ${indexToLocFormat}`);
  }
  for (let i = 0; i < numGlyphs; i++) {
    if (offsets[i + 1] < offsets[i]) {
      throw new Error(`Invalid loca: glyph ${i} ends before it starts`);
    }
  }
  return offsets;
};
