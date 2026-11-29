// The glyph substitution table, read only as far as math-blocks needs:
// single substitutions for one feature at a time, and the feature variations
// that variable fonts use to swap in other glyph designs over part of an
// axis range (the `rvrn` feature). See
// https://learn.microsoft.com/en-us/typography/opentype/spec/gsub and
// https://learn.microsoft.com/en-us/typography/opentype/spec/chapter2#featurevariations-table.
import type { ByteSource } from '../byte-source';

/** One axis-range condition: true when `min <= coords[axisIndex] <= max`. */
export type Condition = {
  readonly axisIndex: number;
  /** Normalized coordinates, after `avar`. */
  readonly min: number;
  readonly max: number;
};

/**
 * One record of a font's feature variations: if all its conditions hold, the
 * features listed in `substitutions` use other lookups.
 */
export type FeatureVariation = {
  /**
   * Null if the set uses a condition format other than an axis range, which
   * makes the whole set false, as the spec requires.
   */
  readonly conditions: readonly Condition[] | null;
  /** Feature index → the lookup indices that replace that feature's own. */
  readonly substitutions: ReadonlyMap<number, readonly number[]>;
};

type Feature = {
  readonly tag: string;
  readonly lookupIndices: readonly number[];
};

export type GsubTable = {
  /**
   * The feature variations, in the font's order. The first record whose
   * conditions all hold is the one that applies.
   */
  readonly featureVariations: readonly FeatureVariation[];
  /**
   * Returns the index of the feature variation record that applies at the
   * given normalized coordinates (in `fvar` axis order), or -1 if none does.
   */
  readonly findFeatureVariation: (coords: readonly number[]) => number;
  /**
   * Returns the single substitutions of every feature with this tag in the
   * math script's default language system (or the default script's, if the
   * font has no math script), as a map from each glyph ID to the glyph that
   * replaces it. Lookups apply in lookup-list order, each to the result of
   * the ones before, so the map gives each glyph's final substitute.
   *
   * Features are first replaced as the feature variation at `coords`
   * (normalized, in `fvar` axis order) says. Leaving `coords` out means the
   * default location, where a feature variation can still apply. Lookups of
   * types other than single substitution are skipped.
   */
  readonly getSingleSubstitutions: (
    featureTag: string,
    coords?: readonly number[],
  ) => ReadonlyMap<number, number>;
  /**
   * Returns the glyph that replaces `glyphID` under this feature at
   * `coords`, as `getSingleSubstitutions` describes, or `glyphID` itself if
   * nothing replaces it.
   */
  readonly substitute: (
    featureTag: string,
    glyphID: number,
    coords?: readonly number[],
  ) => number;
};

const SINGLE_SUBSTITUTION = 1;
const EXTENSION_SUBSTITUTION = 7;
const NO_REQUIRED_FEATURE = 0xffff;

const readTag = (view: DataView, offset: number): string =>
  String.fromCharCode(
    view.getUint8(offset),
    view.getUint8(offset + 1),
    view.getUint8(offset + 2),
    view.getUint8(offset + 3),
  );

const f2dot14 = (view: DataView, offset: number): number =>
  view.getInt16(offset) / 16384;

/** Reads a Coverage table: the glyph IDs it covers, in coverage order. */
export const readCoverage = (view: DataView, offset: number): number[] => {
  const format = view.getUint16(offset);
  const glyphs: number[] = [];
  if (format === 1) {
    const count = view.getUint16(offset + 2);
    for (let i = 0; i < count; i++) {
      glyphs.push(view.getUint16(offset + 4 + i * 2));
    }
  } else if (format === 2) {
    const rangeCount = view.getUint16(offset + 2);
    for (let i = 0; i < rangeCount; i++) {
      const record = offset + 4 + i * 6;
      const start = view.getUint16(record);
      const end = view.getUint16(record + 2);
      // Ranges are in coverage order, so the start coverage index isn't
      // needed to list the glyphs.
      for (let glyphID = start; glyphID <= end; glyphID++) {
        glyphs.push(glyphID);
      }
    }
  } else {
    throw new Error(`Unsupported Coverage format ${format}`);
  }
  return glyphs;
};

/**
 * Reads a single substitution subtable (lookup type 1) into `into`. Format 1
 * adds a delta to each covered glyph ID, modulo 65536; format 2 lists a
 * substitute for each.
 */
export const readSingleSubstitution = (
  view: DataView,
  offset: number,
  into: Map<number, number>,
): void => {
  const format = view.getUint16(offset);
  const coverage = readCoverage(view, offset + view.getUint16(offset + 2));
  if (format === 1) {
    const delta = view.getInt16(offset + 4);
    for (const glyphID of coverage) {
      into.set(glyphID, (glyphID + delta + 65536) % 65536);
    }
  } else if (format === 2) {
    const count = view.getUint16(offset + 4);
    coverage.forEach((glyphID, i) => {
      if (i < count) {
        into.set(glyphID, view.getUint16(offset + 6 + i * 2));
      }
    });
  } else {
    throw new Error(`Unsupported single substitution format ${format}`);
  }
};

const readFeature = (view: DataView, offset: number): readonly number[] => {
  // The first field is FeatureParams, which no feature read here uses.
  const count = view.getUint16(offset + 2);
  const lookupIndices: number[] = [];
  for (let i = 0; i < count; i++) {
    lookupIndices.push(view.getUint16(offset + 4 + i * 2));
  }
  return lookupIndices;
};

const readFeatureList = (view: DataView, offset: number): Feature[] => {
  const count = view.getUint16(offset);
  const features: Feature[] = [];
  for (let i = 0; i < count; i++) {
    const record = offset + 2 + i * 6;
    features.push({
      tag: readTag(view, record),
      lookupIndices: readFeature(view, offset + view.getUint16(record + 4)),
    });
  }
  return features;
};

// The feature indices of the math script's default language system, or the
// default script's if there's no math script. Undefined if the font has
// neither, in which case every feature counts.
const readLanguageSystemFeatures = (
  view: DataView,
  offset: number,
): readonly number[] | undefined => {
  const count = view.getUint16(offset);
  const scripts = new Map<string, number>();
  for (let i = 0; i < count; i++) {
    const record = offset + 2 + i * 6;
    scripts.set(readTag(view, record), offset + view.getUint16(record + 4));
  }
  const script = scripts.get('math') ?? scripts.get('DFLT');
  if (script === undefined) {
    return undefined;
  }
  const defaultLangSysOffset = view.getUint16(script);
  if (defaultLangSysOffset === 0) {
    return undefined;
  }
  const langSys = script + defaultLangSysOffset;
  // The first field is LookupOrder, which is reserved.
  const required = view.getUint16(langSys + 2);
  const featureCount = view.getUint16(langSys + 4);
  const indices: number[] = required === NO_REQUIRED_FEATURE ? [] : [required];
  for (let i = 0; i < featureCount; i++) {
    indices.push(view.getUint16(langSys + 6 + i * 2));
  }
  return indices;
};

const readFeatureVariations = (
  view: DataView,
  offset: number,
): FeatureVariation[] => {
  const majorVersion = view.getUint16(offset);
  if (majorVersion !== 1) {
    throw new Error(`Unsupported FeatureVariations version ${majorVersion}`);
  }
  const count = view.getUint32(offset + 4);
  const records: FeatureVariation[] = [];
  for (let i = 0; i < count; i++) {
    const record = offset + 8 + i * 8;
    // Either offset may be 0: no condition set means the record always
    // applies, and no substitution table means it substitutes nothing.
    const conditionSetOffset = view.getUint32(record);
    const substitutionOffset = view.getUint32(record + 4);
    const conditionSet = offset + conditionSetOffset;
    const substitution = offset + substitutionOffset;

    let conditions: Condition[] | null = [];
    const conditionCount =
      conditionSetOffset === 0 ? 0 : view.getUint16(conditionSet);
    for (let c = 0; c < conditionCount; c++) {
      const condition = conditionSet + view.getUint32(conditionSet + 2 + c * 4);
      if (view.getUint16(condition) !== 1) {
        conditions = null;
        break;
      }
      conditions.push({
        axisIndex: view.getUint16(condition + 2),
        min: f2dot14(view, condition + 4),
        max: f2dot14(view, condition + 6),
      });
    }

    const substitutions = new Map<number, readonly number[]>();
    const substitutionCount =
      substitutionOffset === 0 ? 0 : view.getUint16(substitution + 4);
    for (let s = 0; s < substitutionCount; s++) {
      const entry = substitution + 6 + s * 6;
      substitutions.set(
        view.getUint16(entry),
        readFeature(view, substitution + view.getUint32(entry + 2)),
      );
    }
    records.push({ conditions, substitutions });
  }
  return records;
};

/** True if every condition holds at `coords`; an empty set always holds. */
const conditionsHold = (
  conditions: readonly Condition[] | null,
  coords: readonly number[],
): boolean =>
  conditions?.every(({ axisIndex, min, max }) => {
    const coord = coords[axisIndex] ?? 0;
    return min <= coord && coord <= max;
  }) ?? false;

export const parseGsub = async (blob: ByteSource): Promise<GsubTable> => {
  const view = new DataView(await blob.arrayBuffer());
  const majorVersion = view.getUint16(0);
  const minorVersion = view.getUint16(2);
  if (majorVersion !== 1 || minorVersion > 1) {
    throw new Error(`Unsupported GSUB version ${majorVersion}.${minorVersion}`);
  }
  const languageSystemFeatures = readLanguageSystemFeatures(
    view,
    view.getUint16(4),
  );
  const features = readFeatureList(view, view.getUint16(6));
  const lookupList = view.getUint16(8);
  const featureVariationsOffset = minorVersion === 1 ? view.getUint32(10) : 0;
  const featureVariations =
    featureVariationsOffset === 0
      ? []
      : readFeatureVariations(view, featureVariationsOffset);

  // Each lookup's single substitutions, read on first use. Null for lookups
  // of other types.
  const lookupCache = new Map<number, ReadonlyMap<number, number> | null>();
  const getLookup = (index: number): ReadonlyMap<number, number> | null => {
    const cached = lookupCache.get(index);
    if (cached !== undefined) {
      return cached;
    }
    const lookup = lookupList + view.getUint16(lookupList + 2 + index * 2);
    const lookupType = view.getUint16(lookup);
    const subTableCount = view.getUint16(lookup + 4);
    let mapping: Map<number, number> | null = null;
    for (let i = 0; i < subTableCount; i++) {
      let subTable = lookup + view.getUint16(lookup + 6 + i * 2);
      let type = lookupType;
      if (type === EXTENSION_SUBSTITUTION) {
        type = view.getUint16(subTable + 2);
        subTable += view.getUint32(subTable + 4);
      }
      if (type !== SINGLE_SUBSTITUTION) {
        continue;
      }
      mapping ??= new Map();
      // Within a lookup, the first subtable that covers a glyph is the one
      // that applies, so later subtables don't override earlier ones.
      const subMapping = new Map<number, number>();
      readSingleSubstitution(view, subTable, subMapping);
      for (const [from, to] of subMapping) {
        if (!mapping.has(from)) {
          mapping.set(from, to);
        }
      }
    }
    lookupCache.set(index, mapping);
    return mapping;
  };

  const findFeatureVariation = (coords: readonly number[]): number =>
    featureVariations.findIndex(({ conditions }) =>
      conditionsHold(conditions, coords),
    );

  // Results by feature tag and feature variation record (-1 for none):
  // within one record, the substitutions don't depend on the coordinates.
  const substitutionCache = new Map<string, ReadonlyMap<number, number>>();

  const getSingleSubstitutions = (
    featureTag: string,
    coords: readonly number[] = [],
  ): ReadonlyMap<number, number> => {
    const variationIndex = findFeatureVariation(coords);
    const key = `${featureTag} ${variationIndex}`;
    const cached = substitutionCache.get(key);
    if (cached) {
      return cached;
    }
    const replaced =
      variationIndex === -1
        ? undefined
        : featureVariations[variationIndex].substitutions;
    const featureIndices =
      languageSystemFeatures ?? features.map((_, index) => index);
    const lookupIndices = new Set<number>();
    for (const featureIndex of featureIndices) {
      const feature = features[featureIndex];
      if (feature?.tag !== featureTag) {
        continue;
      }
      for (const lookupIndex of replaced?.get(featureIndex) ??
        feature.lookupIndices) {
        lookupIndices.add(lookupIndex);
      }
    }

    // Compose the lookups in lookup-list order: each applies to the glyph
    // that the ones before it produced.
    const result = new Map<number, number>();
    for (const lookupIndex of [...lookupIndices].sort((a, b) => a - b)) {
      const lookup = getLookup(lookupIndex);
      if (!lookup) {
        continue;
      }
      for (const [from, to] of result) {
        const next = lookup.get(to);
        if (next !== undefined) {
          result.set(from, next);
        }
      }
      for (const [from, to] of lookup) {
        if (!result.has(from)) {
          result.set(from, to);
        }
      }
    }
    substitutionCache.set(key, result);
    return result;
  };

  return {
    featureVariations,
    findFeatureVariation,
    getSingleSubstitutions,
    substitute: (featureTag, glyphID, coords) =>
      getSingleSubstitutions(featureTag, coords).get(glyphID) ?? glyphID,
  };
};
