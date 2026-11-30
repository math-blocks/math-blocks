import { GlyphGroupNotLoadedError, GlyphNotFoundError } from './errors';
import { glyphGroups, getGlyphGroup } from './glyph-groups';

import type { Font, GlyphMetrics } from './types';
import { createLocationCache, isSameLocation } from './util';
import type { LocationCache } from './util';
import type { Glyph } from './tables/cff-types';
import type { GlyphConstruction, MathVariants } from './tables/math-types';

/**
 * A Font made from the font subsets that have been loaded so far (see
 * `glyphGroups`). It can be used anywhere a Font is expected.
 *
 * Each group gets a fixed slot, its index in `glyphGroups`, and the glyph IDs
 * this font returns are `slot * GLYPH_ID_STRIDE + the glyph's ID in that
 * group's subset`. Because the slot doesn't depend on which groups are loaded
 * or in what order, a glyph ID stays valid after more groups are added.
 */
export type CombinedFont = Font & {
  /** The names of the loaded groups, in `glyphGroups` order. */
  readonly loadedGroups: readonly string[];
  /**
   * Returns a new CombinedFont that also contains the given group's subset.
   * This font is left unchanged.
   */
  readonly withGroup: (name: string, font: Font) => CombinedFont;
};

// OpenType glyph IDs are 16-bit, so local IDs are always below this.
export const GLYPH_ID_STRIDE = 0x10000;

const slotByName = new Map(glyphGroups.map((group, i) => [group.name, i]));

const checkCompatible = (name: string, font: Font, base: Font): void => {
  // Mixing subsets of different fonts would mix their metrics and MATH data.
  if (font.familyName !== base.familyName) {
    throw new Error(
      `Can't add "${name}" from "${font.familyName}" to a ` +
        `combined font made from "${base.familyName}"`,
    );
  }
  if (font.head.unitsPerEm !== base.head.unitsPerEm) {
    throw new Error(
      `"${name}" has ${font.head.unitsPerEm} units per em, but the base ` +
        `font has ${base.head.unitsPerEm}`,
    );
  }
};

// The combined font that combineFonts or withGroup made, and the fonts moved
// from it to other locations.
type Family = {
  readonly root: CombinedFont;
  readonly cache: LocationCache<CombinedFont>;
};

const build = (
  parts: ReadonlyMap<number, Font>,
  parentFamily?: Family,
): CombinedFont => {
  const base = parts.get(0) as Font;

  const split = (glyphID: number): [Font, number, number] => {
    const slot = Math.floor(glyphID / GLYPH_ID_STRIDE);
    const part = parts.get(slot);
    if (!part) {
      const group = glyphGroups[slot]?.name ?? `slot ${slot}`;
      throw new Error(
        `Glyph ${glyphID} belongs to the "${group}" glyph group, which hasn't been loaded`,
      );
    }
    return [part, slot, glyphID % GLYPH_ID_STRIDE];
  };

  // Size variants and assembly parts are always in the same subset as the
  // character they belong to, so they share its slot.
  const translateConstruction = (
    construction: GlyphConstruction,
    offset: number,
  ): GlyphConstruction => ({
    mathGlyphVariantRecords: construction.mathGlyphVariantRecords.map(
      (record) => ({
        ...record,
        variantGlyph: record.variantGlyph + offset,
      }),
    ),
    glyphAssembly: construction.glyphAssembly && {
      ...construction.glyphAssembly,
      partRecords: construction.glyphAssembly.partRecords.map((part) => ({
        ...part,
        glyphID: part.glyphID + offset,
      })),
    },
  });

  // Memoized like the parser's, so the same glyph ID always returns the same
  // construction object.
  const memoizeConstruction = (
    get: (variants: MathVariants, localID: number) => GlyphConstruction | null,
  ): ((glyphID: number) => GlyphConstruction | null) => {
    const cache = new Map<number, GlyphConstruction | null>();
    return (glyphID) => {
      if (!cache.has(glyphID)) {
        const [part, slot, localID] = split(glyphID);
        const construction = get(part.math.variants, localID);
        cache.set(
          glyphID,
          construction &&
            translateConstruction(construction, slot * GLYPH_ID_STRIDE),
        );
      }
      return cache.get(glyphID) as GlyphConstruction | null;
    };
  };

  const loadedGroups = glyphGroups
    .filter((_, slot) => parts.has(slot))
    .map((group) => group.name);

  // This font at other locations, built from each subset at that location.
  // The fonts moved from one combined font share its family, so moving any
  // of them back to that font's location returns that font.
  const atLocation = (location: Readonly<Record<string, number>>): Font => {
    // Compare locations, not fonts: base.atLocation can build a new font for
    // base's own location once base has left its location cache.
    const resolved = base.atLocation(location).location;
    if (isSameLocation(resolved, base.location)) {
      return font;
    }
    if (isSameLocation(resolved, family.root.location)) {
      return family.root;
    }
    return family.cache.get(JSON.stringify(resolved), () =>
      build(
        new Map(
          [...parts].map(([slot, part]) => [slot, part.atLocation(location)]),
        ),
        family,
      ),
    );
  };

  const font: CombinedFont = {
    // The names, units per em, horizontal header and MATH constants are the
    // same in every subset of a font, so they come from the base subset.
    ...(base.cff && { cff: base.cff }),
    familyName: base.familyName,
    head: base.head,
    hhea: base.hhea,
    math: {
      constants: base.math.constants,
      constantRecords: base.math.constantRecords,
      variants: {
        ...base.math.variants,
        getVertGlyphConstruction: memoizeConstruction((variants, id) =>
          variants.getVertGlyphConstruction(id),
        ),
        getHorizGlyphConstruction: memoizeConstruction((variants, id) =>
          variants.getHorizGlyphConstruction(id),
        ),
      },
      glyphInfo: {
        isExtendedShape: (glyphID: number): boolean => {
          const [part, , localID] = split(glyphID);
          return part.math.glyphInfo.isExtendedShape(localID);
        },
        getItalicCorrection: (glyphID: number) => {
          const [part, , localID] = split(glyphID);
          return part.math.glyphInfo.getItalicCorrection(localID);
        },
        getTopAccentAttachment: (glyphID: number) => {
          const [part, , localID] = split(glyphID);
          return part.math.glyphInfo.getTopAccentAttachment(localID);
        },
        getKernInfo: (glyphID: number) => {
          const [part, , localID] = split(glyphID);
          return part.math.glyphInfo.getKernInfo(localID);
        },
      },
    },
    getGlyphID: (char: string): number => {
      const codePoint = char.codePointAt(0);
      const group =
        codePoint === undefined ? undefined : getGlyphGroup(codePoint);
      if (codePoint === undefined || !group) {
        throw new GlyphNotFoundError(codePoint);
      }
      const slot = slotByName.get(group.name) as number;
      const part = parts.get(slot);
      if (!part) {
        throw new GlyphGroupNotLoadedError(group.name, codePoint);
      }
      return slot * GLYPH_ID_STRIDE + part.getGlyphID(char);
    },
    getGlyph: (glyphID: number): Glyph => {
      const [part, , localID] = split(glyphID);
      return part.getGlyph(localID);
    },
    getGlyphMetrics: (glyphID: number): GlyphMetrics => {
      const [part, , localID] = split(glyphID);
      return part.getGlyphMetrics(localID);
    },
    variationAxes: base.variationAxes,
    namedInstances: base.namedInstances,
    location: base.location,
    atLocation,
    loadedGroups,
    withGroup: (name: string, part: Font): CombinedFont => {
      const slot = slotByName.get(name);
      if (slot === undefined) {
        throw new Error(`Unknown glyph group "${name}"`);
      }
      checkCompatible(name, part, base);
      const next = new Map(parts);
      // At this font's location, so that every subset matches.
      next.set(slot, part.atLocation(base.location));
      return build(next);
    },
  };
  const family: Family = parentFamily ?? {
    root: font,
    cache: createLocationCache(),
  };
  return font;
};

/**
 * Combines font subsets into one CombinedFont. `fonts` maps group names (see
 * `glyphGroups`) to the parsed subset for that group, and must include the
 * "base" group. More groups can be added later with `withGroup`.
 *
 * @example
 * const font = combineFonts({ base: await parse(baseBlob) });
 * font.getGlyphID('x'); // works
 * font.getGlyphID('∫'); // throws GlyphGroupNotLoadedError (group "calculus")
 * const font2 = font.withGroup('calculus', await parse(calculusBlob));
 * font2.getGlyphID('∫'); // works
 */
export const combineFonts = (
  fonts: Readonly<Record<string, Font>>,
): CombinedFont => {
  const base = fonts[glyphGroups[0].name];
  if (!base) {
    throw new Error(
      `combineFonts needs the "${glyphGroups[0].name}" glyph group`,
    );
  }
  let font = build(new Map([[0, base]]));
  for (const [name, part] of Object.entries(fonts)) {
    if (name !== glyphGroups[0].name) {
      font = font.withGroup(name, part);
    }
  }
  return font;
};
