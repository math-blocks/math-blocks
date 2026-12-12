import * as React from 'react';

export type MissingGlyphCallback = (
  char: string,
  group: string | undefined,
) => void;

/**
 * The characters the typesetter found missing from the font while laying out
 * some math, each with the glyph group it's in, keyed so that each is in it
 * once. {@link addMissingGlyph} fills it in.
 */
export type MissingGlyphs = Map<string, readonly [string, string | undefined]>;

/**
 * Adds a character the typesetter reports missing to `recorded`.
 *
 * @param recorded The map to add it to. It's changed in place.
 * @param char The missing character.
 * @param group The glyph group the character is in, if it's in one.
 */
export const addMissingGlyph = (
  recorded: MissingGlyphs,
  char: string,
  group: string | undefined,
): void => {
  recorded.set(`${char}\u0000${group ?? ''}`, [char, group]);
};

/**
 * Calls `onMissingGlyph`, from an effect after render, with each character in
 * `recorded`, the characters missing from the math as it was last typeset.
 * It's called again only when the set of missing characters changes, for
 * example after a new character is typed, so setting state in it can't cause
 * a render loop.
 *
 * @param recorded The missing characters, keyed as {@link addMissingGlyph}
 *   keys them.
 * @param onMissingGlyph The app's callback. Nothing is reported without one.
 */
export const useReportMissingGlyphs = (
  recorded: ReadonlyMap<string, readonly [string, string | undefined]>,
  onMissingGlyph: MissingGlyphCallback | undefined,
): void => {
  const lastReported = React.useRef('');
  React.useEffect(() => {
    if (!onMissingGlyph) {
      return;
    }
    const key = [...recorded.keys()].sort().join('\u0001');
    if (key === lastReported.current) {
      return;
    }
    lastReported.current = key;
    for (const [char, group] of recorded.values()) {
      onMissingGlyph(char, group);
    }
  });
};

/**
 * Connects the typesetter's reports of missing characters to a component's
 * `onMissingGlyph` prop. There are two callbacks:
 *
 * - The one this returns, `recordMissingGlyph`, goes in the typesetting
 *   context. The typesetter calls it during render, and all it does is record
 *   the character.
 * - `onMissingGlyph`, the app's callback, is called by
 *   {@link useReportMissingGlyphs} with what was recorded.
 *
 * The callback this returns is new on each render, since it records into a
 * map for that render. A component that typesets only when its math changes,
 * in a `useMemo`, records with {@link addMissingGlyph} into a map made with
 * the scene instead, and reports it with {@link useReportMissingGlyphs}.
 *
 * @param onMissingGlyph The app's callback, if it has one.
 * @returns The callback for the typesetting context, or undefined when
 *   there's no `onMissingGlyph`.
 */
export const useMissingGlyphs = (
  onMissingGlyph: MissingGlyphCallback | undefined,
): MissingGlyphCallback | undefined => {
  // Filled in by recordMissingGlyph during this render, read by the effect
  // after it.
  const recorded: MissingGlyphs = new Map();
  useReportMissingGlyphs(recorded, onMissingGlyph);
  const recordMissingGlyph: MissingGlyphCallback = (char, group) => {
    addMissingGlyph(recorded, char, group);
  };
  return onMissingGlyph ? recordMissingGlyph : undefined;
};
