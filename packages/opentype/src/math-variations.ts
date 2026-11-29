// Applies a variable font's variations to its MATH values. Each varying
// MathValueRecord has a VariationIndex table whose indices pick a delta set
// in `GDEF`'s item variation store; the delta at the current location is
// added to the value in design units. See
// https://github.com/harfbuzz/boring-expansion-spec/blob/main/iso_docs/WG03-OFF-2026-corrections.md
// (section 8).
//
// Some MATH fields have no device offset, so the spec gives no way to vary
// them: MinConnectorOverlap, size variants' advance measurements, assembly
// parts' connector lengths and full advances, and the plain integer
// constants such as ScriptPercentScaleDown. They keep their stored values.
import type { ItemVariationStore } from './tables/item-variation-store';
import { getDelta } from './tables/item-variation-store';
import { MATH_VALUE_CONSTANTS, toMathConstants } from './tables/math';
import type {
  MathConstantRecords,
  MathGlyphInfo,
  MathTable,
  MathValueConstantName,
} from './tables/math';
import type {
  GlyphConstruction,
  MathKern,
  MathKernInfo,
  MathValueRecord,
  MathVariants,
} from './tables/math-types';

/**
 * Returns `math` at the given normalized coordinates (in `fvar` axis order;
 * see `normalizeCoordinates`), with each varying value's delta from `store`
 * added. Values stay unrounded, in design units, except `constants`, which
 * are in ems as usual. At the default location, where every coordinate is 0,
 * it returns `math` itself.
 */
export const varyMathTable = (
  math: MathTable,
  store: ItemVariationStore,
  coords: readonly number[],
  unitsPerEm: number,
): MathTable => {
  if (coords.every((coord) => coord === 0)) {
    return math;
  }

  const vary = (record: MathValueRecord): MathValueRecord => {
    if (!record.variationIndex) {
      return record;
    }
    const delta = getDelta(store, record.variationIndex, coords);
    return delta === 0 ? record : { ...record, value: record.value + delta };
  };
  const varyOptional = (
    record: MathValueRecord | undefined,
  ): MathValueRecord | undefined => record && vary(record);

  const constantRecords = Object.fromEntries(
    MATH_VALUE_CONSTANTS.map((name) => [
      name,
      vary(math.constantRecords[name]),
    ]),
  ) as Record<MathValueConstantName, MathValueRecord> as MathConstantRecords;

  const varyKern = (kern: MathKern | null): MathKern | null =>
    kern && {
      correctionHeights: kern.correctionHeights.map(vary),
      kernValues: kern.kernValues.map(vary),
    };
  const varyKernInfo = (
    info: MathKernInfo | undefined,
  ): MathKernInfo | undefined =>
    info && {
      topRight: varyKern(info.topRight),
      topLeft: varyKern(info.topLeft),
      bottomRight: varyKern(info.bottomRight),
      bottomLeft: varyKern(info.bottomLeft),
    };

  const kernCache = new Map<number, MathKernInfo | undefined>();
  const glyphInfo: MathGlyphInfo = {
    isExtendedShape: math.glyphInfo.isExtendedShape,
    getItalicCorrection: (glyphID) =>
      varyOptional(math.glyphInfo.getItalicCorrection(glyphID)),
    getTopAccentAttachment: (glyphID) =>
      varyOptional(math.glyphInfo.getTopAccentAttachment(glyphID)),
    getKernInfo: (glyphID) => {
      // Kerns are asked for per glyph while typesetting scripts, so keep
      // each glyph's varied kerns.
      if (!kernCache.has(glyphID)) {
        kernCache.set(
          glyphID,
          varyKernInfo(math.glyphInfo.getKernInfo(glyphID)),
        );
      }
      return kernCache.get(glyphID);
    },
  };

  // Only an assembly's italics correction can vary.
  const varyConstruction = (
    construction: GlyphConstruction | null,
  ): GlyphConstruction | null =>
    construction?.glyphAssembly
      ? {
          ...construction,
          glyphAssembly: {
            ...construction.glyphAssembly,
            italicsCorrection: vary(
              construction.glyphAssembly.italicsCorrection,
            ),
          },
        }
      : construction;
  const vertCache = new Map<number, GlyphConstruction | null>();
  const horizCache = new Map<number, GlyphConstruction | null>();
  const memoize =
    (
      cache: Map<number, GlyphConstruction | null>,
      get: (glyphID: number) => GlyphConstruction | null,
    ) =>
    (glyphID: number): GlyphConstruction | null => {
      if (!cache.has(glyphID)) {
        cache.set(glyphID, varyConstruction(get(glyphID)));
      }
      return cache.get(glyphID) ?? null;
    };
  const variants: MathVariants = {
    ...math.variants,
    getVertGlyphConstruction: memoize(
      vertCache,
      math.variants.getVertGlyphConstruction,
    ),
    getHorizGlyphConstruction: memoize(
      horizCache,
      math.variants.getHorizGlyphConstruction,
    ),
  };

  return {
    constants: toMathConstants(math.constants, constantRecords, unitsPerEm),
    constantRecords,
    variants,
    glyphInfo,
  };
};
