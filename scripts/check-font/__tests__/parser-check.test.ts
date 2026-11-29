import fs from 'fs';
import path from 'path';

import { checkFont } from '../parser-check';

const read = (file: string): ArrayBuffer => {
  const buffer = fs.readFileSync(path.join(__dirname, '../../..', file));
  return buffer.buffer.slice(
    buffer.byteOffset,
    buffer.byteOffset + buffer.byteLength,
  );
};

describe('checkFont', () => {
  test('reads every glyph math-blocks uses from Latin Modern Math', async () => {
    const result = await checkFont(read('assets/latinmodern-math.otf'));

    expect(result.fontError).toBeNull();
    expect(result.errors).toEqual([]);
    // Unicode reserves U+1D455; the math-italic h is U+210E.
    expect(result.notInCmap).toEqual([0x1d455]);
    // The group glyphs plus their size variants and assembly parts.
    expect(result.checkedGlyphs).toBeGreaterThan(400);
  });

  test('reports a file parse() rejects instead of throwing', async () => {
    const result = await checkFont(new Uint8Array(64).buffer);

    expect(result.fontError).toEqual(expect.any(String));
    expect(result.checkedGlyphs).toBe(0);
    expect(result.errors).toEqual([]);
  });
});
