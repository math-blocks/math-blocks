// The horizontal header table: font-wide horizontal metrics, and how many
// entries `hmtx` has. See
// https://learn.microsoft.com/en-us/typography/opentype/spec/hhea.
import type { ByteSource } from '../byte-source';

export type HheaTable = {
  readonly majorVersion: number;
  readonly minorVersion: number;
  /** The distance from the baseline to the top of the line, in font units. */
  readonly ascender: number;
  /**
   * The distance from the baseline to the bottom of the line, in font units.
   * It's negative for a descent below the baseline.
   */
  readonly descender: number;
  /** Extra space between lines, in font units. */
  readonly lineGap: number;
  readonly advanceWidthMax: number;
  readonly minLeftSideBearing: number;
  readonly minRightSideBearing: number;
  readonly xMaxExtent: number;
  readonly caretSlopeRise: number;
  readonly caretSlopeRun: number;
  readonly caretOffset: number;
  readonly metricDataFormat: number;
  /** The number of advance widths in `hmtx`. */
  readonly numberOfHMetrics: number;
};

// hhea's size, which every version so far shares.
const HHEA_SIZE = 36;

export const parseHhea = async (blob: ByteSource): Promise<HheaTable> => {
  const view = new DataView(await blob.arrayBuffer());
  if (view.byteLength < HHEA_SIZE) {
    throw new Error('Invalid hhea: table is truncated');
  }
  const majorVersion = view.getUint16(0);
  const minorVersion = view.getUint16(2);
  if (majorVersion !== 1) {
    throw new Error(`Unsupported hhea version ${majorVersion}.${minorVersion}`);
  }
  return {
    majorVersion,
    minorVersion,
    ascender: view.getInt16(4),
    descender: view.getInt16(6),
    lineGap: view.getInt16(8),
    advanceWidthMax: view.getUint16(10),
    minLeftSideBearing: view.getInt16(12),
    minRightSideBearing: view.getInt16(14),
    xMaxExtent: view.getInt16(16),
    caretSlopeRise: view.getInt16(18),
    caretSlopeRun: view.getInt16(20),
    caretOffset: view.getInt16(22),
    // 8 bytes reserved.
    metricDataFormat: view.getInt16(32),
    numberOfHMetrics: view.getUint16(34),
  };
};
