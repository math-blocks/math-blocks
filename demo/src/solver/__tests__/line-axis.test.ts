import fs from 'fs';
import path from 'path';
import { Blob } from 'node:buffer';

import * as Editor from '@math-blocks/editor';
import * as Tex from '@math-blocks/tex';
import { getFontData, parse } from '@math-blocks/opentype';
import type { FontData } from '@math-blocks/opentype';

import { measureRowAxis } from '../line-axis';
import type { RowAxis } from '../line-axis';

let fontData: FontData;

beforeAll(async () => {
  const fontPath = path.join(__dirname, '../../../../assets/STIX2Math.otf');
  const font = await parse(new Blob([fs.readFileSync(fontPath)]));
  fontData = getFontData(font, 'STIX2');
});

// Measures an equation on each side of the middle of its `=`.
const measure = (tex: string): RowAxis => {
  const row = Tex.parse(tex);
  const equals = row.children.find(
    (child) => child.type === 'char' && child.value === '=',
  );
  if (!equals) {
    throw new Error(`${tex} has no =`);
  }
  return measureRowAxis(row, equals, fontData, 24);
};

describe('measureRowAxis', () => {
  test('measures each side from the middle of the relation symbol', () => {
    const short = measure('x=1');
    const long = measure('2x+3=1');

    // Same right side, different left sides.
    expect(long.right).toBeCloseTo(short.right);
    expect(long.left).toBeGreaterThan(short.left);
    expect(short.left).toBeGreaterThan(0);
  });

  test('a tall right side moves nothing on the left', () => {
    const flat = measure('x=2+y');
    const tall = measure('x=2+\\frac{\\frac{−9}{7}}{3}');

    expect(tall.left).toBeCloseTo(flat.left);
  });

  test('measures the part after the relation symbol and its space', () => {
    const short = measure('x=2+\\frac{1}{3}');
    const long = measure('2x+3=2+\\frac{1}{3}');

    expect(long.after).toBeCloseTo(short.after);
    // From the middle of the `=` to the end of the space after it.
    expect(short.right - short.after).toBeGreaterThan(0);
    expect(short.right - short.after).toBeLessThan(short.left);
  });

  test('fails when the row doesn’t draw the anchor', () => {
    const row = Tex.parse('x=1');

    expect(() =>
      measureRowAxis(row, Editor.builders.char('='), fontData, 24),
    ).toThrow();
  });
});
