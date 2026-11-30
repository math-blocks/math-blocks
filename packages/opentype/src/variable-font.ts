// Variable fonts: their axes and named instances, the location they're drawn
// at when no location is given, and the font at any other location. parse()
// imports this module only for fonts with an `fvar` table, so apps that only
// load static fonts don't download it.
import type { ByteSource } from './byte-source';
import { createVariableGlyphs } from './glyph-variations';
import type { VariableGlyphs } from './glyph-variations';
import { varyMathTable } from './math-variations';
import { parseAvar } from './tables/avar';
import type { Glyph } from './tables/cff-types';
import { parseFvar } from './tables/fvar';
import { parseGdef } from './tables/gdef';
import { parseGsub } from './tables/gsub';
import { parseGvar } from './tables/gvar';
import type { HmtxTable } from './tables/hmtx';
import type { MathTable } from './tables/math';
import type { GlyphConstruction, MathVariants } from './tables/math-types';
import type { NameTable } from './tables/name';
import type { TrueTypeGlyphs } from './truetype-glyphs';
import type {
  Font,
  FontNamedInstance,
  FontVariationAxis,
  GlyphMetrics,
} from './types';
import { getGlyphMetrics, LOCATION_CACHE_SIZE } from './util';
import { normalizeAxisValue, normalizeCoordinates } from './variations';

/** What parse() has read from a variable font, at its default location. */
export type VariableFontSource = {
  /** The fields that are the same at every location. */
  readonly base: Pick<Font, 'cff' | 'familyName' | 'head' | 'hhea'>;
  readonly math: MathTable;
  /** Maps a character to its glyph through `cmap`, before `rvrn`. */
  readonly getGlyphID: (char: string) => number;
  /** Returns a glyph at the font's default location. */
  readonly getGlyph: (glyphID: number) => Glyph;
  /** The decoded TrueType glyphs, which `gvar` varies. Null for CFF. */
  readonly trueType: { glyphs: TrueTypeGlyphs; hmtx: HmtxTable } | null;
  readonly name: NameTable | undefined;
  readonly findTable: (tag: string) => ByteSource | undefined;
};

type Location = Readonly<Record<string, number>>;

/**
 * Returns the location a variable font is drawn at when the caller gives
 * none: its named instance called "Regular" (the whole subfamily name, so
 * not "Regular Bold"); else, if it has a `wght` axis, the instance whose
 * weight is `weightClass` and whose other axes are nearest their defaults;
 * else the font's default location.
 */
export const pickDefaultLocation = (
  axes: readonly FontVariationAxis[],
  instances: readonly FontNamedInstance[],
  weightClass: number | undefined,
): Location => {
  const regular = instances.find(
    (instance) => instance.name?.trim().toLowerCase() === 'regular',
  );
  if (regular) {
    return regular.location;
  }
  if (axes.some((axis) => axis.tag === 'wght') && weightClass !== undefined) {
    // How far an instance's other axes are from their defaults, with each
    // axis's range scaled to -1…1 so that no axis counts for more.
    const distance = (instance: FontNamedInstance): number =>
      axes.reduce(
        (sum, axis) =>
          axis.tag === 'wght'
            ? sum
            : sum +
              Math.abs(normalizeAxisValue(axis, instance.location[axis.tag])),
        0,
      );
    let best: FontNamedInstance | undefined;
    for (const instance of instances) {
      if (
        instance.location.wght === weightClass &&
        (!best || distance(instance) < distance(best))
      ) {
        best = instance;
      }
    }
    if (best) {
      return best.location;
    }
  }
  return Object.fromEntries(axes.map((axis) => [axis.tag, axis.defaultValue]));
};

/**
 * Returns `math` with the glyphs of its size variants and assembly parts
 * replaced by their substitutes, if any. The font's glyph IDs already come
 * from `cmap` through the same substitutions, so the MATH data the
 * typesetter looks up for a glyph is the substitute's.
 *
 * A substitute without a top accent attachment of its own gets its original
 * glyph's instead. At its default location, Somerville Math's `rvrn` swaps
 * K, k and 𝐽 for designs that have none, though the originals do, so accents
 * over them would otherwise get the default placement. (HarfBuzz uses only
 * the substitute's.) If several glyphs are swapped for the same one, the
 * lowest glyph ID's attachment is used.
 */
export const substituteMathGlyphs = (
  math: MathTable,
  substitutions: ReadonlyMap<number, number>,
): MathTable => {
  if (substitutions.size === 0) {
    return math;
  }
  const substitute = (glyphID: number): number =>
    substitutions.get(glyphID) ?? glyphID;
  // The glyph each substitute replaces: the lowest, if there are several.
  const originals = new Map<number, number>();
  for (const [original, swapped] of substitutions) {
    const current = originals.get(swapped);
    if (current === undefined || original < current) {
      originals.set(swapped, original);
    }
  }
  const memoize = (
    get: (glyphID: number) => GlyphConstruction | null,
  ): ((glyphID: number) => GlyphConstruction | null) => {
    const cache = new Map<number, GlyphConstruction | null>();
    return (glyphID) => {
      if (!cache.has(glyphID)) {
        const construction = get(glyphID);
        cache.set(
          glyphID,
          construction && {
            mathGlyphVariantRecords: construction.mathGlyphVariantRecords.map(
              (record) => ({
                ...record,
                variantGlyph: substitute(record.variantGlyph),
              }),
            ),
            glyphAssembly: construction.glyphAssembly && {
              ...construction.glyphAssembly,
              partRecords: construction.glyphAssembly.partRecords.map(
                (part) => ({ ...part, glyphID: substitute(part.glyphID) }),
              ),
            },
          },
        );
      }
      return cache.get(glyphID) as GlyphConstruction | null;
    };
  };
  const variants: MathVariants = {
    ...math.variants,
    getVertGlyphConstruction: memoize(math.variants.getVertGlyphConstruction),
    getHorizGlyphConstruction: memoize(math.variants.getHorizGlyphConstruction),
  };
  const { glyphInfo } = math;
  return {
    ...math,
    glyphInfo: {
      ...glyphInfo,
      getTopAccentAttachment: (glyphID) => {
        const original = originals.get(glyphID);
        return (
          glyphInfo.getTopAccentAttachment(glyphID) ??
          (original === undefined
            ? undefined
            : glyphInfo.getTopAccentAttachment(original))
        );
      },
    },
    variants,
  };
};

// OS/2's usWeightClass, a uint16 at offset 4.
const readWeightClass = async (
  blob: ByteSource | undefined,
): Promise<number | undefined> => {
  if (!blob) {
    return undefined;
  }
  const view = new DataView(await blob.arrayBuffer());
  return view.byteLength >= 6 ? view.getUint16(4) : undefined;
};

/**
 * Returns a variable font at its Regular instance (see `pickDefaultLocation`),
 * from which `atLocation` reaches every other location.
 */
export const createVariableFont = async (
  source: VariableFontSource,
): Promise<Font> => {
  const { base, findTable, name } = source;
  const optional = async <T>(
    tag: string,
    parse: (blob: ByteSource) => Promise<T>,
  ): Promise<T | null> => {
    const blob = findTable(tag);
    return blob ? parse(blob) : null;
  };

  const fvar = await parseFvar(findTable('fvar') as ByteSource);
  const avar = await optional('avar', parseAvar);
  const gvar = await optional('gvar', parseGvar);
  const gdef = await optional('GDEF', parseGdef);
  const gsub = await optional('GSUB', parseGsub);
  const weightClass = await readWeightClass(findTable('OS/2'));

  const variable: VariableGlyphs | null =
    gvar && source.trueType
      ? createVariableGlyphs(
          source.trueType.glyphs.getGlyphData,
          source.trueType.hmtx,
          gvar,
        )
      : null;
  const store = gdef?.itemVariationStore ?? null;

  const variationAxes: FontVariationAxis[] = fvar.axes.map((axis) => ({
    tag: axis.tag,
    name: name?.getName(axis.axisNameID) ?? axis.tag,
    minValue: axis.minValue,
    defaultValue: axis.defaultValue,
    maxValue: axis.maxValue,
    hidden: axis.hidden,
  }));
  const namedInstances: FontNamedInstance[] = fvar.instances.map(
    (instance) => ({
      name: name?.getName(instance.subfamilyNameID) ?? null,
      location: Object.fromEntries(
        fvar.axes.map((axis, i) => [axis.tag, instance.coordinates[i]]),
      ),
    }),
  );

  // Every axis's value: the given one if it's a number, else the default
  // location's, clamped to the axis's range.
  const resolve = (location: Location, fallback: Location): Location =>
    Object.fromEntries(
      fvar.axes.map((axis) => {
        const given = location[axis.tag];
        const value = Number.isFinite(given) ? given : fallback[axis.tag];
        return [
          axis.tag,
          Math.min(Math.max(value, axis.minValue), axis.maxValue),
        ];
      }),
    );
  const keyOf = (location: Location): string =>
    fvar.axes.map((axis) => location[axis.tag]).join(',');

  const defaultLocation = resolve(
    {},
    pickDefaultLocation(variationAxes, namedInstances, weightClass),
  );
  const defaultKey = keyOf(defaultLocation);
  const cache = new Map<string, Font>();

  const create = (location: Location): Font => {
    const coords = normalizeCoordinates(fvar, avar, location);
    const atDefault = coords.every((coord) => coord === 0);
    // rvrn can swap glyphs even at the default location.
    const substitutions = gsub
      ? gsub.getSingleSubstitutions('rvrn', coords)
      : new Map<number, number>();

    let getGlyph = source.getGlyph;
    if (variable && !atDefault) {
      const glyphCache = new Map<number, Glyph>();
      getGlyph = (glyphID) => {
        let glyph = glyphCache.get(glyphID);
        if (!glyph) {
          glyph = variable.getGlyph(glyphID, coords);
          glyphCache.set(glyphID, glyph);
        }
        return glyph;
      };
    }
    const metricsCache = new Map<number, GlyphMetrics>();

    const varied = store
      ? varyMathTable(source.math, store, coords, base.head.unitsPerEm)
      : source.math;

    return {
      ...base,
      math: substituteMathGlyphs(varied, substitutions),
      variationAxes,
      namedInstances,
      location,
      atLocation,
      getGlyph,
      getGlyphID: (char) => {
        const glyphID = source.getGlyphID(char);
        return substitutions.get(glyphID) ?? glyphID;
      },
      getGlyphMetrics: (glyphID) => {
        let metrics = metricsCache.get(glyphID);
        if (!metrics) {
          metrics = getGlyphMetrics(getGlyph(glyphID));
          metricsCache.set(glyphID, metrics);
        }
        return metrics;
      },
    };
  };

  // The Regular font is always kept; up to LOCATION_CACHE_SIZE others are
  // kept too, the least recently used going first. (create() only stores
  // atLocation, so it can run before the function below is reached.)
  const defaultFont = create(defaultLocation);
  function atLocation(location: Location): Font {
    const resolved = resolve(location, defaultLocation);
    const key = keyOf(resolved);
    if (key === defaultKey) {
      return defaultFont;
    }
    let font = cache.get(key);
    if (font) {
      cache.delete(key);
    } else {
      font = create(resolved);
      if (cache.size === LOCATION_CACHE_SIZE) {
        cache.delete(cache.keys().next().value as string);
      }
    }
    cache.set(key, font);
    return font;
  }
  return defaultFont;
};
