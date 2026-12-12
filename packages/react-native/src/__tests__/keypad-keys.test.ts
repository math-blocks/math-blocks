import {
  LANDSCAPE_ROWS,
  NAVIGATION_KEYS,
  PALETTES,
  PORTRAIT_ROWS,
} from '../keypad-keys';

describe('PALETTES', () => {
  test.each(PALETTES.map((palette) => [palette.id, palette] as const))(
    '%s fits its rows in both layouts',
    (_id, palette) => {
      const { portrait, landscape } = palette;
      expect(portrait.keys.length).toBeLessThanOrEqual(
        PORTRAIT_ROWS * portrait.columns,
      );
      expect(landscape.keys.length).toBeLessThanOrEqual(
        LANDSCAPE_ROWS * landscape.columns,
      );
    },
  );

  test.each(PALETTES.map((palette) => [palette.id, palette] as const))(
    '%s has every upright key sideways too, and names each key once',
    (_id, palette) => {
      const names = (keys: typeof palette.portrait.keys): string[] =>
        keys.flatMap((key) => (key ? [key.name] : []));
      const portrait = names(palette.portrait.keys);
      const landscape = names(palette.landscape.keys);
      expect(new Set(portrait).size).toBe(portrait.length);
      expect(new Set(landscape).size).toBe(landscape.length);
      expect(landscape).toEqual(expect.arrayContaining(portrait));
      // Screen readers tell the keys apart by name, navigation keys too.
      const navigation = Object.values(NAVIGATION_KEYS).map((key) => key.name);
      expect(landscape.filter((name) => navigation.includes(name))).toEqual([]);
    },
  );
});
