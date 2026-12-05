import type { HeaderTable } from './tables/head';
import type { HheaTable } from './tables/hhea';
import type { MathTable } from './tables/math';
import type { Glyph, TopDict } from './tables/cff-types';

export type TableRecord = {
  readonly tableTag: string; // 4 bytes
  readonly checksum: number; // uint32
  readonly offset: number; // uint32
  readonly length: number; // uint32
};

export type TableDirectory = {
  readonly sfntVersion: string; // 4 bytes
  readonly numTables: number; // uint16
  readonly searchRange: number; // uint16
  readonly entrySelector: number; // uint16
  readonly rangeShift: number; // uint16
  readonly tableRecords: Record<string, TableRecord>;
};

export type GlyphMetrics = {
  readonly advance: number;
  readonly bearingX: number;
  readonly bearingY: number;
  readonly width: number;
  readonly height: number;
};

/** One of a variable font's axes, such as weight (`wght`). */
export type FontVariationAxis = {
  /** The axis tag, e.g. "wght", "opsz", or a custom one such as "MWGT". */
  readonly tag: string;
  /** Its display name from the `name` table, or its tag if there isn't one. */
  readonly name: string;
  readonly minValue: number;
  /** The axis's value at the font's default location, as `fvar` gives it. */
  readonly defaultValue: number;
  readonly maxValue: number;
  /** True if the font asks for the axis not to be shown to users. */
  readonly hidden: boolean;
};

/** A named location in a variable font's design space, such as "Bold". */
export type FontNamedInstance = {
  /** Its subfamily name from the `name` table, or null if there isn't one. */
  readonly name: string | null;
  /** Its value for every axis, in user coordinates, by axis tag. */
  readonly location: Readonly<Record<string, number>>;
};

export type Font = {
  /**
   * The font's CFF name and top DICT. Only fonts with CFF outlines have
   * them; fonts with TrueType (`glyf`) outlines don't.
   */
  readonly cff?: {
    readonly name: string;
    readonly topDict: TopDict;
  };
  /**
   * The font's family name, from its `name` table (the typographic family
   * name if it has one), or else from its CFF top DICT. Every subset of a
   * font has the same one.
   */
  readonly familyName: string;
  readonly head: HeaderTable;
  /**
   * Font-wide horizontal metrics, such as the ascender and descender, in
   * font units.
   */
  readonly hhea: HheaTable;
  readonly math: MathTable;
  readonly getGlyphID: (char: string) => number;
  readonly getGlyph: (glyphID: number) => Glyph;
  readonly getGlyphMetrics: (glyphID: number) => GlyphMetrics;
  /** A variable font's axes, in `fvar` order. Empty for a static font. */
  readonly variationAxes: readonly FontVariationAxis[];
  /** A variable font's named instances, in `fvar` order. */
  readonly namedInstances: readonly FontNamedInstance[];
  /**
   * Where in a variable font's design space this font is drawn, as a value
   * for every axis in user coordinates, by axis tag. Empty for a static font.
   *
   * `parse()` returns a variable font at its Regular instance, not at the
   * font's default location: the named instance called "Regular", else the
   * one whose weight matches `OS/2`'s weight class, else the default
   * location.
   */
  readonly location: Readonly<Record<string, number>>;
  /**
   * A location is a point in a variable font's design space: a value for
   * each of its axes, by axis tag, such as `{ wght: 700, MLNT: -7.5 }`. The
   * values are user coordinates, in each axis's own units and range as
   * `variationAxes` lists them, not the normalized -1 to 1 coordinates that
   * the font's variation tables use. A named instance, such as "Bold", is a
   * location the font gives a name to (see `namedInstances`).
   *
   * Returns this font at a location given in user coordinates by axis tag,
   * e.g. `{ wght: 700 }`. Axes it leaves out take the Regular instance's
   * values (see `location`), values outside an axis's range are clamped to
   * it, and unknown tags are ignored. Every method of the result reflects the
   * location: glyph outlines and advances, `MATH` values, and the glyphs
   * that the font's `rvrn` feature swaps in over part of an axis's range.
   *
   * The most recent locations are kept, so asking for the same location
   * again returns the same font. A static font returns itself.
   */
  readonly atLocation: (location: Readonly<Record<string, number>>) => Font;
};

export type FontData = {
  readonly font: Font;
  readonly fontFamily: string; // e.g. "Comic Sans", "STIX2", etc.
};
