// Helpers shared by the font subset tests. See
// https://github.com/math-blocks/math-blocks/issues/696.
import fs from 'fs';
import path from 'path';
import { Blob } from 'buffer';

import { fonts } from '@math-blocks/fonts';

import { fromArrayBuffer } from './byte-source';
import type { ByteSource } from './byte-source';
import { createVariableGlyphs } from './glyph-variations';
import type { VariableGlyphs } from './glyph-variations';
import { parse, parseDirectory } from './parser';
import { parseGvar } from './tables/gvar';
import { parseHhea } from './tables/hhea';
import { parseHmtx } from './tables/hmtx';
import { parseLoca } from './tables/loca';
import { parseMaxp } from './tables/maxp';
import { createTrueTypeGlyphs } from './truetype-glyphs';
import type { TrueTypeGlyphs } from './truetype-glyphs';
import type { Font, GlyphMetrics } from './types';
import type { Path } from './tables/cff-types';
import type { GlyphConstruction } from './tables/math-types';

/** The source fonts. */
export const ASSETS = path.join(__dirname, '../../../assets');

/** The font subsets, which @math-blocks/fonts ships. */
export const SUBSETS = path.join(__dirname, '../../fonts/subsets');

// Each font's source file in assets/ and its folder in SUBSETS, from the
// list of fonts in @math-blocks/fonts.
export const FONTS: readonly {
  readonly source: string;
  readonly subset: string;
}[] = fonts.map((font) => ({ source: font.source, subset: font.folder }));

/** Parses a font file, given its path relative to assets/. */
export const loadFont = async (
  ...segments: readonly string[]
): Promise<Font> => {
  const buffer = fs.readFileSync(path.join(ASSETS, ...segments));
  return parse(new Blob([buffer]));
};

/** Reads a file in assets/ as an ArrayBuffer of its own. */
export const readAsset = (file: string): ArrayBuffer => {
  const buffer = fs.readFileSync(path.join(ASSETS, file));
  return buffer.buffer.slice(
    buffer.byteOffset,
    buffer.byteOffset + buffer.length,
  );
};

// Returns a copy of a font with its table directory record for `tag`
// changed by `change`, which gets the record's offset in the copy.
const withRecord = (
  buffer: ArrayBuffer,
  tag: string,
  change: (bytes: Uint8Array, view: DataView, at: number) => void,
): ArrayBuffer => {
  const copy = buffer.slice(0);
  const bytes = new Uint8Array(copy);
  const view = new DataView(copy);
  const numTables = view.getUint16(4);
  for (let i = 0; i < numTables; i++) {
    const at = 12 + i * 16;
    if (String.fromCharCode(...bytes.slice(at, at + 4)) === tag) {
      change(bytes, view, at);
    }
  }
  return copy;
};

/**
 * Returns a copy of a font with a table renamed to 'xxxx' in its table
 * directory, so the parser doesn't find it.
 */
export const withoutTable = (buffer: ArrayBuffer, tag: string): ArrayBuffer =>
  withRecord(buffer, tag, (bytes, _, at) => {
    bytes.set([0x78, 0x78, 0x78, 0x78], at);
  });

/**
 * Returns a copy of a font with `table` appended and its table directory
 * record for `tag` pointing at it, in place of the font's own table.
 */
export const withTable = (
  buffer: ArrayBuffer,
  tag: string,
  table: ArrayBuffer,
): ArrayBuffer => {
  const joined = new Uint8Array(buffer.byteLength + table.byteLength);
  joined.set(new Uint8Array(buffer));
  joined.set(new Uint8Array(table), buffer.byteLength);
  return withRecord(joined.buffer, tag, (_, view, at) => {
    view.setUint32(at + 8, buffer.byteLength);
    view.setUint32(at + 12, table.byteLength);
  });
};

/** Returns a copy of a font whose table directory gives a table this length. */
export const withTableLength = (
  buffer: ArrayBuffer,
  tag: string,
  length: number,
): ArrayBuffer =>
  withRecord(buffer, tag, (_, view, at) => {
    view.setUint32(at + 12, length);
  });

/**
 * Returns a variable font at its default location, where every axis is at
 * its `fvar` default, rather than at the Regular instance `parse()` gives.
 */
export const atDefaultLocation = (font: Font): Font =>
  font.atLocation(
    Object.fromEntries(
      font.variationAxes.map((axis) => [axis.tag, axis.defaultValue]),
    ),
  );

/**
 * Reads a variable font with TrueType outlines in assets/, by file name, as
 * its default glyphs and its glyphs varied with `gvar`.
 */
export const loadVariableGlyphs = async (
  file: string,
): Promise<{ glyphs: TrueTypeGlyphs; variable: VariableGlyphs }> => {
  const buffer = fs.readFileSync(path.join(ASSETS, file));
  const blob = fromArrayBuffer(
    buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.length),
  );
  const dir = await parseDirectory(blob);
  const table = (tag: string): ByteSource => {
    const record = dir.tableRecords[tag];
    return blob.slice(record.offset, record.offset + record.length);
  };
  const { numGlyphs } = await parseMaxp(table('maxp'));
  const hhea = await parseHhea(table('hhea'));
  const indexToLocFormat = new DataView(
    await table('head').arrayBuffer(),
  ).getInt16(50);
  const hmtx = await parseHmtx(table('hmtx'), hhea.numberOfHMetrics, numGlyphs);
  const glyphs = createTrueTypeGlyphs(
    new DataView(await table('glyf').arrayBuffer()),
    await parseLoca(table('loca'), indexToLocFormat, numGlyphs),
    hmtx,
  );
  return {
    glyphs,
    variable: createVariableGlyphs(
      glyphs.getGlyphData,
      hmtx,
      await parseGvar(table('gvar')),
    ),
  };
};

/** Parses a subset file, given its font's folder and file name. */
export const loadSubset = async (
  subset: string,
  file: string,
): Promise<Font> => {
  const buffer = fs.readFileSync(path.join(SUBSETS, subset, file));
  return parse(new Blob([buffer]));
};

// A static font's coordinates are rounded to whole units, and a variable
// font's varied ones aren't, so a coordinate can differ by up to a unit, and
// a width or height, the difference of two, by up to two.
export const METRICS_TOLERANCES = {
  advance: 1,
  bearingX: 1,
  bearingY: 1,
  width: 2,
  height: 2,
} as const;

/**
 * Returns the metrics on which a varied glyph differs from a static font's
 * glyph by more than rounding allows, as [name, tolerance] pairs.
 */
export const metricsDifferences = (
  actual: GlyphMetrics,
  expected: GlyphMetrics,
): [string, number][] =>
  Object.entries(METRICS_TOLERANCES).filter(
    ([key, tolerance]) =>
      Math.abs(
        actual[key as keyof typeof METRICS_TOLERANCES] -
          expected[key as keyof typeof METRICS_TOLERANCES],
      ) > tolerance,
  );

export const hex = (codePoint: number): string =>
  'U+' + codePoint.toString(16).toUpperCase().padStart(4, '0');

/** Returns the glyph ID for a code point, or null if the font can't map it. */
export const getGlyphID = (font: Font, codePoint: number): number | null => {
  try {
    return font.getGlyphID(String.fromCodePoint(codePoint));
  } catch {
    return null;
  }
};

/** Everything the typesetter can read about a glyph, without its ID. */
export type GlyphDescription = {
  readonly path: Path;
  readonly metrics: GlyphMetrics;
  readonly italicCorrection: number | undefined;
  readonly isExtendedShape: boolean;
};

export type ConstructionDescription = {
  readonly variants: readonly {
    readonly glyph: GlyphDescription;
    readonly advanceMeasurement: number;
  }[];
  readonly assembly: {
    readonly italicsCorrection: number;
    readonly parts: readonly {
      readonly glyph: GlyphDescription;
      readonly startConnectorLength: number;
      readonly endConnectorLength: number;
      readonly fullAdvance: number;
      readonly partsFlags: number;
    }[];
  } | null;
} | null;

export type CharacterDescription = {
  readonly codePoint: string;
  readonly glyph: GlyphDescription;
  readonly vertical: ConstructionDescription;
  readonly horizontal: ConstructionDescription;
};

export const describeGlyph = (
  font: Font,
  glyphID: number,
): GlyphDescription => ({
  path: font.getGlyph(glyphID).path,
  metrics: font.getGlyphMetrics(glyphID),
  // Only the value: the device table offset changes when the table shrinks.
  italicCorrection: font.math.glyphInfo.getItalicCorrection(glyphID)?.value,
  isExtendedShape: font.math.glyphInfo.isExtendedShape(glyphID),
});

const describeConstruction = (
  font: Font,
  construction: GlyphConstruction | null,
): ConstructionDescription => {
  if (!construction) {
    return null;
  }
  const { glyphAssembly, mathGlyphVariantRecords } = construction;
  return {
    variants: mathGlyphVariantRecords.map((record) => ({
      glyph: describeGlyph(font, record.variantGlyph),
      advanceMeasurement: record.advanceMeasurement,
    })),
    assembly: glyphAssembly && {
      italicsCorrection: glyphAssembly.italicsCorrection.value,
      parts: glyphAssembly.partRecords.map((part) => ({
        glyph: describeGlyph(font, part.glyphID),
        startConnectorLength: part.startConnectorLength,
        endConnectorLength: part.endConnectorLength,
        fullAdvance: part.fullAdvance,
        partsFlags: part.partsFlags,
      })),
    },
  };
};

/**
 * Describes everything the typesetter can read about a character in a font,
 * following glyph IDs to what they contain, so that the same character can be
 * compared across fonts that number their glyphs differently. The code point
 * is included so that a failure names the character.
 */
export const describeCharacter = (
  font: Font,
  codePoint: number,
): CharacterDescription => {
  const glyphID = font.getGlyphID(String.fromCodePoint(codePoint));
  return {
    codePoint: hex(codePoint),
    glyph: describeGlyph(font, glyphID),
    vertical: describeConstruction(
      font,
      font.math.variants.getVertGlyphConstruction(glyphID),
    ),
    horizontal: describeConstruction(
      font,
      font.math.variants.getHorizGlyphConstruction(glyphID),
    ),
  };
};
