// The glyph definition table. Only its item variation store is read: in a
// variable math font, MATH values vary through it. See
// https://learn.microsoft.com/en-us/typography/opentype/spec/gdef and
// https://github.com/harfbuzz/boring-expansion-spec/blob/main/iso_docs/WG03-OFF-2026-corrections.md
// (section 8), which says that MATH values' VariationIndex tables refer to
// it.
import type { ByteSource } from '../byte-source';
import { parseItemVariationStore } from './item-variation-store';
import type { ItemVariationStore } from './item-variation-store';

export type GdefTable = {
  readonly majorVersion: number;
  readonly minorVersion: number;
  /** Null before version 1.3, or when the font has none. */
  readonly itemVariationStore: ItemVariationStore | null;
};

// Version 1.3's header: the version, four Offset16s, the Offset16 to the
// mark glyph sets (added in 1.2), then the Offset32 to the item variation
// store.
const ITEM_VAR_STORE_OFFSET = 14;
const HEADER_SIZE_1_3 = ITEM_VAR_STORE_OFFSET + 4;

export const parseGdef = async (blob: ByteSource): Promise<GdefTable> => {
  const view = new DataView(await blob.arrayBuffer());
  if (view.byteLength < 4) {
    throw new Error('Invalid GDEF: table is truncated');
  }
  const majorVersion = view.getUint16(0);
  const minorVersion = view.getUint16(2);
  if (majorVersion !== 1) {
    throw new Error(`Unsupported GDEF version ${majorVersion}.${minorVersion}`);
  }
  if (minorVersion < 3) {
    return { majorVersion, minorVersion, itemVariationStore: null };
  }
  if (view.byteLength < HEADER_SIZE_1_3) {
    throw new Error('Invalid GDEF: table is truncated');
  }
  const offset = view.getUint32(ITEM_VAR_STORE_OFFSET);
  return {
    majorVersion,
    minorVersion,
    itemVariationStore: offset ? parseItemVariationStore(view, offset) : null,
  };
};
