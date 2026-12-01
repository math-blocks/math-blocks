// Variable fonts: their axes and named instances, and the font at any
// location. parse() imports this module only for fonts with an `fvar` table,
// so apps that only load static fonts don't download it.
import type { ByteSource } from './byte-source';
import { createVariableGlyphs } from './glyph-variations';
import type { VariableGlyphs } from './glyph-variations';
import { parseAvar } from './tables/avar';
import type { Glyph } from './tables/cff-types';
import { parseFvar } from './tables/fvar';
import { parseGvar } from './tables/gvar';
import type { HmtxTable } from './tables/hmtx';
import type { MathTable } from './tables/math';
import type { NameTable } from './tables/name';
import type { TrueTypeGlyphs } from './truetype-glyphs';
import type {
  Font,
  FontNamedInstance,
  FontVariationAxis,
  GlyphMetrics,
} from './types';
import { getGlyphMetrics, LOCATION_CACHE_SIZE } from './util';
import { normalizeCoordinates } from './variations';

/** What parse() has read from a variable font, at its default location. */
export type VariableFontSource = {
  /** The fields that are the same at every location. */
  readonly base: Pick<Font, 'cff' | 'familyName' | 'head' | 'hhea'>;
  readonly math: MathTable;
  /** Maps a character to its glyph through `cmap`. */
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
 * Returns a variable font at its default location, from which `atLocation`
 * reaches every other location.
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

  const variable: VariableGlyphs | null =
    gvar && source.trueType
      ? createVariableGlyphs(
          source.trueType.glyphs.getGlyphData,
          source.trueType.hmtx,
          gvar,
        )
      : null;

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
    Object.fromEntries(fvar.axes.map((axis) => [axis.tag, axis.defaultValue])),
  );
  const defaultKey = keyOf(defaultLocation);
  const cache = new Map<string, Font>();

  const create = (location: Location): Font => {
    const coords = normalizeCoordinates(fvar, avar, location);
    const atDefault = coords.every((coord) => coord === 0);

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

    return {
      ...base,
      math: source.math,
      variationAxes,
      namedInstances,
      location,
      atLocation,
      getGlyph,
      getGlyphID: source.getGlyphID,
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

  // The default font is always kept; up to LOCATION_CACHE_SIZE others are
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
