import type { ByteSource } from '../byte-source';

import type {
  MathValueRecord,
  MathConstants,
  MathKern,
  MathKernInfo,
  MathVariants,
  GlyphPartRecord,
  GlyphAssembly,
  GlyphConstruction,
  GlyphVariantRecord,
} from './math-types';

// Offset16 fields for optional subtables are NULL (0) when the subtable is
// missing. Offset 0 would be the start of the table that holds the offset, so
// it must not be followed.
const NULL_OFFSET = 0;

// A Device table's deltaFormat when it's really a VariationIndex table.
const VARIATION_INDEX_FORMAT = 0x8000;

/**
 * Reads the MathValueRecord at `offset` in `view`. `tableStart` is where the
 * table that holds the record starts in `view`, since the record's
 * deviceOffset is relative to it.
 *
 * If the device offset points to a VariationIndex table, the record keeps its
 * indices into `GDEF`'s item variation store. A classic Device table, which
 * adjusts values for particular pixel sizes, is ignored, as is one that runs
 * past the end of `view` or has the index that means "no variation".
 */
const readMathValueRecord = (
  view: DataView,
  offset: number,
  tableStart: number,
): MathValueRecord => {
  const value = view.getInt16(offset); // FWORD
  const deviceOffset = view.getUint16(offset + 2); // Offset16
  if (deviceOffset === NULL_OFFSET) {
    return { value, deviceOffset };
  }
  const device = tableStart + deviceOffset;
  if (
    device + 6 > view.byteLength ||
    view.getUint16(device + 4) !== VARIATION_INDEX_FORMAT
  ) {
    return { value, deviceOffset };
  }
  const outer = view.getUint16(device);
  const inner = view.getUint16(device + 2);
  if (outer === 0xffff && inner === 0xffff) {
    return { value, deviceOffset };
  }
  return { value, deviceOffset, variationIndex: { outer, inner } };
};

/** The MathConstants fields that are MathValueRecords, in table order. */
export const MATH_VALUE_CONSTANTS = [
  'mathLeading',
  'axisHeight',
  'accentBaseHeight',
  'flattenedAccentBaseHeight',
  'subscriptShiftDown',
  'subscriptTopMax',
  'subscriptBaselineDropMin',
  'superscriptShiftUp',
  'superscriptShiftUpCramped',
  'superscriptBottomMin',
  'superscriptBaselineDropMax',
  'subSuperscriptGapMin',
  'superscriptBottomMaxWithSubscript',
  'spaceAfterScript',
  'upperLimitGapMin',
  'upperLimitBaselineRiseMin',
  'lowerLimitGapMin',
  'lowerLimitBaselineDropMin',
  'stackTopShiftUp',
  'stackTopDisplayStyleShiftUp',
  'stackBottomShiftDown',
  'stackBottomDisplayStyleShiftDown',
  'stackGapMin',
  'stackDisplayStyleGapMin',
  'stretchStackTopShiftUp',
  'stretchStackBottomShiftDown',
  'stretchStackGapAboveMin',
  'stretchStackGapBelowMin',
  'fractionNumeratorShiftUp',
  'fractionNumeratorDisplayStyleShiftUp',
  'fractionDenominatorShiftDown',
  'fractionDenominatorDisplayStyleShiftDown',
  'fractionNumeratorGapMin',
  'fractionNumDisplayStyleGapMin',
  'fractionRuleThickness',
  'fractionDenominatorGapMin',
  'fractionDenomDisplayStyleGapMin',
  'skewedFractionHorizontalGap',
  'skewedFractionVerticalGap',
  'overbarVerticalGap',
  'overbarRuleThickness',
  'overbarExtraAscender',
  'underbarVerticalGap',
  'underbarRuleThickness',
  'underbarExtraDescender',
  'radicalVerticalGap',
  'radicalDisplayStyleVerticalGap',
  'radicalRuleThickness',
  'radicalExtraAscender',
  'radicalKernBeforeDegree',
  'radicalKernAfterDegree',
] as const;

export type MathValueConstantName = (typeof MATH_VALUE_CONSTANTS)[number];

export type MathConstantRecords = Readonly<
  Record<MathValueConstantName, MathValueRecord>
>;

// The MathValueRecords start after 4 int16/uint16 values.
const FIRST_MATH_VALUE_OFFSET = 8;

// The size of the MathConstants table: 4 int16/uint16 values, 51
// MathValueRecords and 1 int16.
const MATH_CONSTANTS_SIZE =
  FIRST_MATH_VALUE_OFFSET + MATH_VALUE_CONSTANTS.length * 4 + 2;

/**
 * Builds MathConstants, in ems, from the table's plain fields and its
 * MathValueRecords, whose values are in design units.
 */
export const toMathConstants = (
  plain: Pick<
    MathConstants,
    | 'scriptPercentScaleDown'
    | 'scriptScriptPercentScaleDown'
    | 'delimitedSubFormulaMinHeight'
    | 'displayOperatorMinHeight'
    | 'radicalDegreeBottomRaisePercent'
  >,
  records: MathConstantRecords,
  unitsPerEm: number,
): MathConstants => {
  const values = Object.fromEntries(
    MATH_VALUE_CONSTANTS.map((name) => [
      name,
      records[name].value / unitsPerEm,
    ]),
  ) as Record<MathValueConstantName, number>;
  return { ...plain, ...values };
};

const parseConstants = async (
  blob: ByteSource,
  start: number,
  unitsPerEm: number,
): Promise<{ constants: MathConstants; records: MathConstantRecords }> => {
  // The view runs to the end of the MATH table, not just MathConstants'
  // fixed size, because the device tables its records point to come after
  // it.
  const view = new DataView(await blob.slice(start, blob.size).arrayBuffer());
  if (view.byteLength < MATH_CONSTANTS_SIZE) {
    throw new Error('Invalid MATH: MathConstants is truncated');
  }

  const records = Object.fromEntries(
    MATH_VALUE_CONSTANTS.map((name, i) => [
      name,
      readMathValueRecord(view, FIRST_MATH_VALUE_OFFSET + i * 4, 0),
    ]),
  ) as Record<MathValueConstantName, MathValueRecord>;

  const plain = {
    scriptPercentScaleDown: view.getInt16(0), // int16
    scriptScriptPercentScaleDown: view.getInt16(2), // int16
    delimitedSubFormulaMinHeight: view.getUint16(4) / unitsPerEm, // UFWORD
    displayOperatorMinHeight: view.getUint16(6) / unitsPerEm, // UFWORD
    radicalDegreeBottomRaisePercent: view.getInt16(MATH_CONSTANTS_SIZE - 2), // int16
  };

  return { constants: toMathConstants(plain, records, unitsPerEm), records };
};

// Parses the Coverage table at `base + offset` in `blob`, or returns an empty
// coverage, which covers no glyphs, if `offset` is NULL. Fonts with no glyphs
// for a Coverage table may write a NULL offset instead of an empty table.
const parseOptionalCoverageTable = async (
  blob: ByteSource,
  base: number,
  offset: number,
): Promise<number[]> => {
  if (offset === NULL_OFFSET) {
    return [];
  }
  return parseCovergeTable(blob, base + offset);
};

const parseCovergeTable = async (
  blob: ByteSource,
  offset: number,
): Promise<number[]> => {
  const buffer = await blob.slice(offset, offset + 4).arrayBuffer();
  const view = new DataView(buffer);

  const coverageFormat = view.getUint16(0);
  const glyphIDs: number[] = [];

  if (coverageFormat === 1) {
    const glyphCount = view.getUint16(2);

    const glyphArrayBuffer = await blob
      .slice(offset + 4, offset + 4 + glyphCount * 2)
      .arrayBuffer();
    const glyphArrayView = new DataView(glyphArrayBuffer);

    for (let i = 0; i < glyphCount; i++) {
      glyphIDs[i] = glyphArrayView.getUint16(i * 2);
    }
  } else if (coverageFormat === 2) {
    const rangeCount = view.getUint16(2);

    const rangeRecordsBuffer = await blob
      .slice(offset + 4, offset + 4 + rangeCount * 6)
      .arrayBuffer();
    const rangeRecordsView = new DataView(rangeRecordsBuffer);

    for (let i = 0; i < rangeCount; i++) {
      const startGlyphID = rangeRecordsView.getUint16(i * 6 + 0);
      const endGlyphID = rangeRecordsView.getUint16(i * 6 + 2);
      const startCoverageIndex = rangeRecordsView.getUint16(i * 6 + 4);

      for (
        let gid = startGlyphID, index = startCoverageIndex;
        gid <= endGlyphID;
        gid++, index++
      ) {
        glyphIDs[index] = gid;
      }
    }
  } else {
    throw new Error(`Invalid coverageFormat = ${coverageFormat}`);
  }

  return glyphIDs;
};

const parseGlyphAssembly = (view: DataView, offset: number): GlyphAssembly => {
  // The italics correction's device offset is relative to the GlyphAssembly.
  const italicsCorrection = readMathValueRecord(view, offset, offset);
  const partCount = view.getUint16(offset + 4);
  const partSize = 5 * 2; // 5 * sizeof(uint16)

  const partRecords: GlyphPartRecord[] = [];
  for (let i = 0; i < partCount; i++) {
    partRecords.push({
      glyphID: view.getUint16(offset + 6 + i * partSize + 0),
      startConnectorLength: view.getUint16(offset + 6 + i * partSize + 2),
      endConnectorLength: view.getUint16(offset + 6 + i * partSize + 4),
      fullAdvance: view.getUint16(offset + 6 + i * partSize + 6),
      partsFlags: view.getUint16(offset + 6 + i * partSize + 8),
    });
  }

  return {
    italicsCorrection,
    partRecords,
  };
};

const parseGlyphConstruction = (
  view: DataView,
  offset: number,
): GlyphConstruction => {
  const glyphAssemblyOffset = view.getUint16(offset + 0);
  const variantCount = view.getUint16(offset + 2);
  const recordSize = 4; // sizeof(uint16) + sizeof(UFWORD)

  const mathGlyphVariantRecords: GlyphVariantRecord[] = [];
  for (let i = 0; i < variantCount; i++) {
    mathGlyphVariantRecords.push({
      variantGlyph: view.getUint16(offset + 4 + i * recordSize + 0),
      advanceMeasurement: view.getUint16(offset + 4 + i * recordSize + 2),
    });
  }

  const glyphAssembly = glyphAssemblyOffset
    ? parseGlyphAssembly(view, offset + glyphAssemblyOffset)
    : null;

  return {
    glyphAssembly,
    mathGlyphVariantRecords,
  };
};

export type MathGlyphInfo = {
  readonly isExtendedShape: (glyphID: number) => boolean;
  readonly getItalicCorrection: (
    glyphID: number,
  ) => MathValueRecord | undefined;
  /**
   * The horizontal position, in design units from the glyph's origin, that
   * an accent over the glyph should be centred on.
   */
  readonly getTopAccentAttachment: (
    glyphID: number,
  ) => MathValueRecord | undefined;
  readonly getKernInfo: (glyphID: number) => MathKernInfo | undefined;
};

const emptyMathGlyphInfo: MathGlyphInfo = {
  isExtendedShape: () => false,
  getItalicCorrection: () => undefined,
  getTopAccentAttachment: () => undefined,
  getKernInfo: () => undefined,
};

// Reads a table of a Coverage offset, a count, then one MathValueRecord per
// covered glyph: MathItalicsCorrectionInfo and MathTopAccentAttachment.
const parseGlyphValueTable = async (
  blob: ByteSource,
  view: DataView,
  tableOffset: number,
): Promise<(glyphID: number) => MathValueRecord | undefined> => {
  // With no table, no glyph has a value.
  if (tableOffset === NULL_OFFSET) {
    return () => undefined;
  }
  const coverage = await parseOptionalCoverageTable(
    blob,
    tableOffset,
    view.getUint16(tableOffset),
  );
  return (glyphID) => {
    const index = coverage.indexOf(glyphID);
    if (index === -1) {
      return undefined;
    }
    return readMathValueRecord(view, tableOffset + 4 + index * 4, tableOffset);
  };
};

const parseMathKern = (
  view: DataView,
  offset: number,
  glyphID: number,
): MathKern => {
  // A count, then heightCount correction heights and heightCount + 1 kern
  // values, each a 4-byte MathValueRecord. This is read when layout first
  // asks for the glyph, so check it fits rather than throw a RangeError.
  const heightCount =
    offset + 2 <= view.byteLength ? view.getUint16(offset) : -1;
  if (
    heightCount === -1 ||
    offset + 2 + (2 * heightCount + 1) * 4 > view.byteLength
  ) {
    throw new Error(`Invalid MATH: MathKern for glyph ${glyphID} is truncated`);
  }
  const record = (i: number): MathValueRecord =>
    readMathValueRecord(view, offset + 2 + i * 4, offset);
  return {
    correctionHeights: Array.from({ length: heightCount }, (_, i) => record(i)),
    kernValues: Array.from({ length: heightCount + 1 }, (_, i) =>
      record(heightCount + i),
    ),
  };
};

const parseKernInfoTable = async (
  blob: ByteSource,
  view: DataView,
  tableOffset: number,
): Promise<(glyphID: number) => MathKernInfo | undefined> => {
  if (tableOffset === NULL_OFFSET) {
    return () => undefined;
  }
  const coverage = await parseOptionalCoverageTable(
    blob,
    tableOffset,
    view.getUint16(tableOffset),
  );
  const cache = new Map<number, MathKernInfo>();
  return (glyphID) => {
    const index = coverage.indexOf(glyphID);
    if (index === -1) {
      return undefined;
    }
    let info = cache.get(index);
    if (!info) {
      // Each MathKernInfoRecord has four Offset16s, relative to the
      // MathKernInfo table, in this order.
      const record = tableOffset + 4 + index * 8;
      const corner = (i: number): MathKern | null => {
        const kernOffset = view.getUint16(record + i * 2);
        return kernOffset === NULL_OFFSET
          ? null
          : parseMathKern(view, tableOffset + kernOffset, glyphID);
      };
      info = {
        topRight: corner(0),
        topLeft: corner(1),
        bottomRight: corner(2),
        bottomLeft: corner(3),
      };
      cache.set(index, info);
    }
    return info;
  };
};

const parseMathGlyphInfo = async (
  blob: ByteSource,
  start: number,
  end: number,
): Promise<MathGlyphInfo> => {
  const mathGlyphInfoBlob = blob.slice(start, end);
  const buffer = await mathGlyphInfoBlob.arrayBuffer();
  const view = new DataView(buffer);

  const mathItalicsCorrectionInfoOffset = view.getUint16(0);
  const mathTopAccentAttachmentOffset = view.getUint16(2);
  const extendedShapeCoverageOffset = view.getUint16(4);
  const mathKernInfoOffset = view.getUint16(6);

  const extendedShapeCoverage = await parseOptionalCoverageTable(
    mathGlyphInfoBlob,
    0,
    extendedShapeCoverageOffset,
  );

  return {
    isExtendedShape: (glyphID) => extendedShapeCoverage.indexOf(glyphID) !== -1,
    getItalicCorrection: await parseGlyphValueTable(
      mathGlyphInfoBlob,
      view,
      mathItalicsCorrectionInfoOffset,
    ),
    getTopAccentAttachment: await parseGlyphValueTable(
      mathGlyphInfoBlob,
      view,
      mathTopAccentAttachmentOffset,
    ),
    getKernInfo: await parseKernInfoTable(
      mathGlyphInfoBlob,
      view,
      mathKernInfoOffset,
    ),
  };
};

const parseVariants = async (
  blob: ByteSource,
  start: number,
  end: number,
): Promise<MathVariants> => {
  const variantsBlob = blob.slice(start, end);
  const buffer = await variantsBlob.arrayBuffer();
  const view = new DataView(buffer);

  // These offsets are from the start of the MathVariants table
  const minConnectorOverlap = view.getUint16(0);
  const vertGlyphCoverageOffset = view.getUint16(2);
  const horizGlyphCoverageOffset = view.getUint16(4);
  const vertGlyphCount = view.getUint16(6);
  const horizGlyphCount = view.getUint16(8);

  // A font with no vertical (or horizontal) constructions may write a NULL
  // Coverage offset along with a count of 0.
  const vertGlyphCoverageTable = await parseOptionalCoverageTable(
    variantsBlob,
    0,
    vertGlyphCoverageOffset,
  );
  const horizGlyphCoverageTable = await parseOptionalCoverageTable(
    variantsBlob,
    0,
    horizGlyphCoverageOffset,
  );

  const vertGlyphConstructionDict: Record<number, GlyphConstruction> = {};
  const horizGlyphConstructionDict: Record<number, GlyphConstruction> = {};

  const variants: MathVariants = {
    minConnectorOverlap,
    vertGlyphCoverageOffset,
    horizGlyphCoverageOffset,
    vertGlyphCount,
    horizGlyphCount,
    getVertGlyphConstruction: (glyphID: number) => {
      const index = vertGlyphCoverageTable.indexOf(glyphID);
      if (index === -1) {
        return null;
      }

      if (vertGlyphConstructionDict[glyphID]) {
        return vertGlyphConstructionDict[glyphID];
      }

      // offset is from the start of the MathVariants Table
      const offset = view.getUint16(10 + index * 2);
      const construction = parseGlyphConstruction(view, offset);
      vertGlyphConstructionDict[glyphID] = construction;
      return construction;
    },
    getHorizGlyphConstruction: (glyphID: number) => {
      const index = horizGlyphCoverageTable.indexOf(glyphID);
      if (index === -1) {
        return null;
      }

      if (horizGlyphConstructionDict[glyphID]) {
        return horizGlyphConstructionDict[glyphID];
      }

      // offset is from the start of the MathVariants Table
      const offset = view.getUint16(10 + vertGlyphCount * 2 + index * 2);
      const construction = parseGlyphConstruction(view, offset);
      horizGlyphConstructionDict[glyphID] = construction;
      return construction;
    },
  };

  return variants;
};

const emptyMathVariants: MathVariants = {
  minConnectorOverlap: 0,
  vertGlyphCoverageOffset: NULL_OFFSET,
  horizGlyphCoverageOffset: NULL_OFFSET,
  vertGlyphCount: 0,
  horizGlyphCount: 0,
  getVertGlyphConstruction: () => null,
  getHorizGlyphConstruction: () => null,
};

export type MathTable = {
  /** In ems, at the font's default location. */
  readonly constants: MathConstants;
  /**
   * The constants that are MathValueRecords, in design units, with their
   * variation indices, for varying `constants` in a variable font.
   */
  readonly constantRecords: MathConstantRecords;
  readonly variants: MathVariants;
  readonly glyphInfo: MathGlyphInfo;
};

export const parseMATH = async (
  blob: ByteSource,
  unitsPerEm: number,
): Promise<MathTable> => {
  // TODO: check that tableRecord.tableTag === "MATH" before proceeding

  type MathHeader = {
    majorVersion: number; // uint16
    minorVersion: number; // uint16
    mathConstantsOffset: number; // uint16
    mathGlyphInfoOffset: number; // uint16
    mathVariantsOffset: number; // uint16
  };

  const headerByteCount = 5 * 2; // 5 * sizeof(uint16)

  const headerBuffer = await blob.slice(0, headerByteCount).arrayBuffer();
  const headerView = new DataView(headerBuffer);

  const header: MathHeader = {
    majorVersion: headerView.getUint16(0),
    minorVersion: headerView.getUint16(2),
    mathConstantsOffset: headerView.getUint16(4),
    mathGlyphInfoOffset: headerView.getUint16(6),
    mathVariantsOffset: headerView.getUint16(8),
  };

  const { constants, records } = await parseConstants(
    blob,
    header.mathConstantsOffset,
    unitsPerEm,
  );

  // The MathGlyphInfo subtables can be stored anywhere in the MATH table, not
  // only between the MathGlyphInfo and MathVariants offsets. For example,
  // fontTools may place them after MathVariants when it subsets a font.
  const glyphInfo =
    header.mathGlyphInfoOffset === NULL_OFFSET
      ? emptyMathGlyphInfo
      : await parseMathGlyphInfo(blob, header.mathGlyphInfoOffset, blob.size);

  const variants =
    header.mathVariantsOffset === NULL_OFFSET
      ? emptyMathVariants
      : await parseVariants(blob, header.mathVariantsOffset, blob.size);

  return {
    constants,
    constantRecords: records,
    variants,
    glyphInfo,
  };
};
