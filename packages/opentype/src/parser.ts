import { fromArrayBuffer } from './byte-source';
import type { ByteSource } from './byte-source';

import { GlyphNotFoundError } from './errors';

import { parseCFF } from './tables/cff';
import { parseCmap } from './tables/cmap';
import { parseMATH } from './tables/math';
import { parseHead } from './tables/head';
import { parseHhea } from './tables/hhea';
import { parseHmtx } from './tables/hmtx';
import { parseLoca } from './tables/loca';
import { parseMaxp } from './tables/maxp';
import { parseName } from './tables/name';
import type { HmtxTable } from './tables/hmtx';
import { createTrueTypeGlyphs } from './truetype-glyphs';
import type { TrueTypeGlyphs } from './truetype-glyphs';

import { getGlyphMetrics } from './util';
import { isWoff, woffToSfnt } from './woff';

import type { Glyph } from './tables/cff-types';
import type { Font, GlyphMetrics, TableRecord, TableDirectory } from './types';

const parseTag = (view: DataView, offset = 0): string => {
  return [
    view.getUint8(offset + 0),
    view.getUint8(offset + 1),
    view.getUint8(offset + 2),
    view.getUint8(offset + 3),
  ]
    .map((x) => String.fromCharCode(x))
    .join('');
};

const parseTableRecords = async (
  blob: ByteSource,
  offset: number,
  numTables: number,
): Promise<Record<string, TableRecord>> => {
  const RECORD_SIZE = 4 + 4 + 4 + 4;

  const buffer = await blob
    .slice(offset, offset + numTables * RECORD_SIZE)
    .arrayBuffer();
  const view = new DataView(buffer);

  const result: Record<string, TableRecord> = {};

  for (let i = 0; i < numTables; i++) {
    const offset = i * RECORD_SIZE;
    const tag = parseTag(view, offset);

    result[tag] = {
      tableTag: parseTag(view, offset),
      checksum: view.getUint32(offset + 4),
      offset: view.getUint32(offset + 8),
      length: view.getUint32(offset + 12),
    };
  }

  return result;
};

export const parseDirectory = async (
  blob: ByteSource,
): Promise<TableDirectory> => {
  const byteCount = 4 + 8;

  const buffer = await blob.slice(0, byteCount).arrayBuffer();
  const view = new DataView(buffer);

  const numTables = view.getUint16(4);

  const dir: TableDirectory = {
    sfntVersion: parseTag(view), // tag, 4 bytes
    numTables: numTables, // uint16
    searchRange: view.getUint16(6),
    entrySelector: view.getUint16(8),
    rangeShift: view.getUint16(10),
    tableRecords: await parseTableRecords(blob, 12, numTables),
  };

  return dir;
};

// Returns the sfnt data to parse. A WOFF file is decompressed into the sfnt
// file it was made from; anything else is returned as is.
const toSfnt = async (blob: ByteSource): Promise<ByteSource> => {
  if (!isWoff(await blob.slice(0, 4).arrayBuffer())) {
    return blob;
  }
  return fromArrayBuffer(await woffToSfnt(await blob.arrayBuffer()));
};

/**
 * Parses an OpenType font with a MATH table and either CFF or TrueType
 * (`glyf`) outlines. `data` is the font file, as raw OpenType (.otf or .ttf)
 * or WOFF 1.0 (.woff): a Blob, or an ArrayBuffer.
 *
 * A variable font is returned at its Regular instance (see `Font.location`),
 * and `atLocation` gives it at any other location.
 *
 * WOFF tables are decompressed with `DecompressionStream`, which browsers and
 * Node 18+ provide, or with fflate where it's missing, as on Hermes, the
 * engine React Native runs on.
 */
export const parse = async (data: ByteSource | ArrayBuffer): Promise<Font> => {
  // Checks for arrayBuffer() rather than using `instanceof ArrayBuffer`, which
  // fails for an ArrayBuffer from another realm (an iframe, a worker, or a
  // different test environment).
  const blob = await toSfnt(
    'arrayBuffer' in data && typeof data.arrayBuffer === 'function'
      ? data
      : fromArrayBuffer(data as ArrayBuffer),
  );
  const dir = await parseDirectory(blob);

  const findTable = (tag: string): ByteSource | undefined => {
    const record = dir.tableRecords[tag];
    return record && blob.slice(record.offset, record.offset + record.length);
  };
  const getTable = (tag: string): ByteSource => {
    const table = findTable(tag);
    if (!table) {
      throw new Error(`No TableRecord for '${tag}' table`);
    }
    return table;
  };

  const head = await parseHead(getTable('head'));
  const hhea = await parseHhea(getTable('hhea'));
  const glyphIndexMap = await parseCmap(getTable('cmap'));
  const math = await parseMATH(getTable('MATH'), head.unitsPerEm);
  const nameBlob = findTable('name');
  const name = nameBlob && (await parseName(nameBlob));

  let getGlyph: (glyphID: number) => Glyph;
  let cff: Font['cff'];
  let trueType: { glyphs: TrueTypeGlyphs; hmtx: HmtxTable } | null = null;
  const cffBlob = findTable('CFF ');
  const glyfBlob = findTable('glyf');
  if (cffBlob) {
    const cffTable = await parseCFF(cffBlob);
    getGlyph = cffTable.getGlyph;
    cff = { name: cffTable.name, topDict: cffTable.topDict };
  } else if (glyfBlob) {
    const { numGlyphs } = await parseMaxp(getTable('maxp'));
    const loca = await parseLoca(
      getTable('loca'),
      head.indexToLocFormat,
      numGlyphs,
    );
    const hmtx = await parseHmtx(
      getTable('hmtx'),
      hhea.numberOfHMetrics,
      numGlyphs,
    );
    const glyf = new DataView(await glyfBlob.arrayBuffer());
    const glyphs = createTrueTypeGlyphs(glyf, loca, hmtx);
    getGlyph = glyphs.getGlyph;
    trueType = { glyphs, hmtx };
  } else {
    throw new Error("No 'CFF ' or 'glyf' table, so the font has no outlines");
  }

  // The typographic family name (16) if there is one, else the family name
  // (1).
  const familyName =
    name?.getName(16) ?? name?.getName(1) ?? cff?.topDict.FamilyName ?? '';

  const base = { ...(cff && { cff }), familyName, head, hhea };
  const getGlyphID = (char: string): number => {
    const codePoint = char.codePointAt(0);
    if (!codePoint) {
      throw new Error(`Invalid char: ${char}`);
    }
    const glyphID = glyphIndexMap[codePoint];
    if (!glyphID) {
      throw new GlyphNotFoundError(codePoint);
    }
    return glyphID;
  };

  if (findTable('fvar')) {
    // Loaded only for variable fonts, so a bundler can leave the variable
    // font code out of apps that only use static ones.
    const { createVariableFont } = await import('./variable-font');
    return createVariableFont({
      base,
      math,
      getGlyphID,
      getGlyph,
      trueType,
      name,
      findTable,
    });
  }

  // The typesetter asks for the same glyphs' metrics many times per render,
  // and working them out means scanning the glyph's whole outline, so keep
  // them. getGlyph already caches the glyphs themselves.
  const metricsCache = new Map<number, GlyphMetrics>();

  const font: Font = {
    ...base,
    math,
    getGlyph,
    getGlyphID,
    variationAxes: [],
    namedInstances: [],
    location: {},
    atLocation: () => font,
    getGlyphMetrics: (gid: number): GlyphMetrics => {
      let metrics = metricsCache.get(gid);
      if (!metrics) {
        metrics = getGlyphMetrics(getGlyph(gid));
        metricsCache.set(gid, metrics);
      }
      return metrics;
    },
  };

  return font;
};
