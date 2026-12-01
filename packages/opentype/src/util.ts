import type { Glyph } from './tables/cff-types';
import type { Font, GlyphMetrics, FontData } from './types';

/**
 * How many locations a variable font keeps besides its Regular one, so that
 * asking for a recent location again is cheap, without keeping every
 * location a slider passes through.
 */
export const LOCATION_CACHE_SIZE = 8;

/** Up to `LOCATION_CACHE_SIZE` values, by location key. */
export type LocationCache<T> = {
  /**
   * Returns the value for `key`, made with `create` if it isn't kept, and
   * marks it the most recently used. The least recently used value goes
   * first when the cache is full.
   */
  readonly get: (key: string, create: () => T) => T;
};

export const createLocationCache = <T>(): LocationCache<T> => {
  const values = new Map<string, T>();
  return {
    get: (key, create) => {
      let value = values.get(key);
      if (value !== undefined) {
        values.delete(key);
      } else {
        value = create();
        if (values.size === LOCATION_CACHE_SIZE) {
          values.delete(values.keys().next().value as string);
        }
      }
      values.set(key, value);
      return value;
    },
  };
};

/** Whether two locations give every axis the same value. */
export const isSameLocation = (
  a: Readonly<Record<string, number>>,
  b: Readonly<Record<string, number>>,
): boolean => {
  const tags = Object.keys(a);
  return (
    tags.length === Object.keys(b).length &&
    tags.every((tag) => a[tag] === b[tag])
  );
};

export const getGlyphMetrics = (glyph: Glyph): GlyphMetrics => {
  const commands = glyph.path;
  const xCoords = [];
  const yCoords = [];
  for (let i = 0; i < commands.length; i += 1) {
    const cmd = commands[i];
    if (cmd.type !== 'Z') {
      xCoords.push(cmd.x);
      yCoords.push(cmd.y);
    }

    if (cmd.type === 'Q' || cmd.type === 'C') {
      xCoords.push(cmd.x1);
      yCoords.push(cmd.y1);
    }

    if (cmd.type === 'C') {
      xCoords.push(cmd.x2);
      yCoords.push(cmd.y2);
    }
  }

  let xMin = Math.min(...xCoords);
  let yMin = Math.min(...yCoords);
  let xMax = Math.max(...xCoords);
  let yMax = Math.max(...yCoords);

  xMin = isFinite(xMin) ? xMin : 0;
  yMin = isFinite(yMin) ? yMin : 0;
  xMax = isFinite(xMax) ? xMax : glyph.metrics.advance;
  yMax = isFinite(yMax) ? yMax : 0;

  const glyphMetrics: GlyphMetrics = {
    advance: glyph.metrics.advance,
    bearingX: xMin,
    bearingY: yMax, // invert the y-axis
    width: xMax - xMin,
    height: yMax - yMin,
  };

  return glyphMetrics;
};

export const getFontData = (font: Font, fontFamily: string): FontData => {
  return { font, fontFamily };
};
