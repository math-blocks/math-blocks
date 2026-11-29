// The maximum profile table. Only its glyph count is read: `hmtx` and `loca`
// need it to know how many entries they have. See
// https://learn.microsoft.com/en-us/typography/opentype/spec/maxp.
import type { ByteSource } from '../byte-source';

export type MaxpTable = {
  /** 0x00005000 (version 0.5) for CFF fonts, 0x00010000 (1.0) for TrueType. */
  readonly version: number;
  readonly numGlyphs: number;
};

export const parseMaxp = async (blob: ByteSource): Promise<MaxpTable> => {
  const view = new DataView(await blob.arrayBuffer());
  // Version 0.5 is 6 bytes: the version and the glyph count.
  if (view.byteLength < 6) {
    throw new Error('Invalid maxp: table is truncated');
  }
  const version = view.getUint32(0);
  if (version !== 0x00005000 && version !== 0x00010000) {
    throw new Error(`Unsupported maxp version 0x${version.toString(16)}`);
  }
  return { version, numGlyphs: view.getUint16(4) };
};
