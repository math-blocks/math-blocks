// FWORD - int16 that describes a quantity in font design units
// UFWORD - uint16 that describes a quantity in font design units
import type { DeltaSetIndex } from './item-variation-store';

export type MathValueRecord = {
  readonly value: number; // FWORD
  readonly deviceOffset: number; // Offset16
  /**
   * In a variable font, where the value's deltas are in `GDEF`'s item
   * variation store: the indices from the VariationIndex table that
   * `deviceOffset` points to. Missing when the value doesn't vary, or when
   * `deviceOffset` points to a classic Device table, which only adjusts
   * values for particular pixel sizes and is ignored.
   */
  readonly variationIndex?: DeltaSetIndex;
};

export type MathConstants = {
  readonly scriptPercentScaleDown: number; // int16
  readonly scriptScriptPercentScaleDown: number; // int16
  readonly delimitedSubFormulaMinHeight: number; // UFWORD
  readonly displayOperatorMinHeight: number; // UFWORD
  readonly mathLeading: number;
  readonly axisHeight: number;
  readonly accentBaseHeight: number;
  readonly flattenedAccentBaseHeight: number;
  readonly subscriptShiftDown: number;
  readonly subscriptTopMax: number;
  readonly subscriptBaselineDropMin: number;
  readonly superscriptShiftUp: number;
  readonly superscriptShiftUpCramped: number;
  readonly superscriptBottomMin: number;
  readonly superscriptBaselineDropMax: number;
  readonly subSuperscriptGapMin: number;
  readonly superscriptBottomMaxWithSubscript: number;
  readonly spaceAfterScript: number;
  readonly upperLimitGapMin: number;
  readonly upperLimitBaselineRiseMin: number;
  readonly lowerLimitGapMin: number;
  readonly lowerLimitBaselineDropMin: number;
  readonly stackTopShiftUp: number;
  readonly stackTopDisplayStyleShiftUp: number;
  readonly stackBottomShiftDown: number;
  readonly stackBottomDisplayStyleShiftDown: number;
  readonly stackGapMin: number;
  readonly stackDisplayStyleGapMin: number;
  readonly stretchStackTopShiftUp: number;
  readonly stretchStackBottomShiftDown: number;
  readonly stretchStackGapAboveMin: number;
  readonly stretchStackGapBelowMin: number;
  readonly fractionNumeratorShiftUp: number;
  readonly fractionNumeratorDisplayStyleShiftUp: number;
  readonly fractionDenominatorShiftDown: number;
  readonly fractionDenominatorDisplayStyleShiftDown: number;
  readonly fractionNumeratorGapMin: number;
  readonly fractionNumDisplayStyleGapMin: number;
  readonly fractionRuleThickness: number;
  readonly fractionDenominatorGapMin: number;
  readonly fractionDenomDisplayStyleGapMin: number;
  readonly skewedFractionHorizontalGap: number;
  readonly skewedFractionVerticalGap: number;
  readonly overbarVerticalGap: number;
  readonly overbarRuleThickness: number;
  readonly overbarExtraAscender: number;
  readonly underbarVerticalGap: number;
  readonly underbarRuleThickness: number;
  readonly underbarExtraDescender: number;
  readonly radicalVerticalGap: number;
  readonly radicalDisplayStyleVerticalGap: number;
  readonly radicalRuleThickness: number;
  readonly radicalExtraAscender: number;
  readonly radicalKernBeforeDegree: number;
  readonly radicalKernAfterDegree: number;
  readonly radicalDegreeBottomRaisePercent: number; // int16
};

export type GlyphVariantRecord = {
  readonly variantGlyph: number; // Glyph ID
  readonly advanceMeasurement: number; // UFWORD (uint16 in design units)
};

export type GlyphPartRecord = {
  readonly glyphID: number; // uint16
  readonly startConnectorLength: number; // UFWORD (uint16 in design units)
  readonly endConnectorLength: number; // UFWORD (uint16 in design units)
  readonly fullAdvance: number; // UFWORD (uint16 in design units)
  readonly partsFlags: number; // uint16
};

export type GlyphAssembly = {
  readonly italicsCorrection: MathValueRecord;
  readonly partRecords: readonly GlyphPartRecord[];
};

export type GlyphConstruction = {
  readonly glyphAssembly: GlyphAssembly | null;
  readonly mathGlyphVariantRecords: readonly GlyphVariantRecord[];
};

export type MathVariants = {
  readonly minConnectorOverlap: number; // UFWORD (uint16 in design units)
  readonly vertGlyphCoverageOffset: number; // Offset16 (uint16)
  readonly horizGlyphCoverageOffset: number; // Offset16 (uint16)
  readonly vertGlyphCount: number; // uint16
  readonly horizGlyphCount: number; // uint16
  readonly getVertGlyphConstruction: (
    glyphID: number,
  ) => GlyphConstruction | null;
  readonly getHorizGlyphConstruction: (
    glyphID: number,
  ) => GlyphConstruction | null;
};

/**
 * Kerning for one corner of a glyph. `kernValues` has one more entry than
 * `correctionHeights`: `kernValues[i]` applies below `correctionHeights[i]`
 * and above the height before it, and the last applies above the highest.
 */
export type MathKern = {
  readonly correctionHeights: readonly MathValueRecord[];
  readonly kernValues: readonly MathValueRecord[];
};

/** A glyph's kerning at each of its four corners, where the font gives it. */
export type MathKernInfo = {
  readonly topRight: MathKern | null;
  readonly topLeft: MathKern | null;
  readonly bottomRight: MathKern | null;
  readonly bottomLeft: MathKern | null;
};
