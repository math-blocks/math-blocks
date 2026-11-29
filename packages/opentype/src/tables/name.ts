// The naming table. Only enough is read to find the font's family name. See
// https://learn.microsoft.com/en-us/typography/opentype/spec/name.
import type { ByteSource } from '../byte-source';

export type NameTable = {
  /**
   * Returns the English name with this ID, or undefined if there isn't one.
   * It prefers a Windows Unicode record, then any Windows Unicode record,
   * then a Macintosh Roman one.
   */
  readonly getName: (nameID: number) => string | undefined;
};

const PLATFORM_MACINTOSH = 1;
const PLATFORM_WINDOWS = 3;
const WINDOWS_UNICODE_BMP = 1;
const WINDOWS_UNICODE_FULL = 10;
const WINDOWS_ENGLISH_US = 0x409;

type NameRecord = {
  readonly platformID: number;
  readonly encodingID: number;
  readonly languageID: number;
  readonly nameID: number;
  readonly length: number;
  readonly offset: number;
};

export const parseName = async (blob: ByteSource): Promise<NameTable> => {
  const view = new DataView(await blob.arrayBuffer());
  const count = view.getUint16(2);
  const storageOffset = view.getUint16(4);

  const records: NameRecord[] = [];
  for (let i = 0; i < count; i++) {
    const offset = 6 + i * 12;
    records.push({
      platformID: view.getUint16(offset),
      encodingID: view.getUint16(offset + 2),
      languageID: view.getUint16(offset + 4),
      nameID: view.getUint16(offset + 6),
      length: view.getUint16(offset + 8),
      offset: view.getUint16(offset + 10),
    });
  }

  const decode = (record: NameRecord): string => {
    const start = storageOffset + record.offset;
    if (record.platformID === PLATFORM_WINDOWS) {
      // UTF-16BE.
      const codeUnits: number[] = [];
      for (let i = 0; i + 1 < record.length; i += 2) {
        codeUnits.push(view.getUint16(start + i));
      }
      return String.fromCharCode(...codeUnits);
    }
    // Macintosh Roman matches ASCII, which covers family names in practice.
    let result = '';
    for (let i = 0; i < record.length; i++) {
      result += String.fromCharCode(view.getUint8(start + i));
    }
    return result;
  };

  const isWindowsUnicode = (record: NameRecord): boolean =>
    record.platformID === PLATFORM_WINDOWS &&
    (record.encodingID === WINDOWS_UNICODE_BMP ||
      record.encodingID === WINDOWS_UNICODE_FULL);

  return {
    getName: (nameID: number): string | undefined => {
      // A record whose string runs past the end of the table is treated as
      // missing, so a damaged name doesn't stop the font from loading.
      const candidates = records.filter(
        (record) =>
          record.nameID === nameID &&
          storageOffset + record.offset + record.length <= view.byteLength,
      );
      const record =
        candidates.find(
          (r) => isWindowsUnicode(r) && r.languageID === WINDOWS_ENGLISH_US,
        ) ??
        candidates.find(isWindowsUnicode) ??
        candidates.find(
          (r) =>
            r.platformID === PLATFORM_MACINTOSH &&
            r.encodingID === 0 &&
            r.languageID === 0,
        );
      return record && decode(record);
    },
  };
};
