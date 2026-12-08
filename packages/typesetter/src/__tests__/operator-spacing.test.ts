// The space around binary operators and relations, such as `+` or `∈`.
import fs from 'fs';
import path from 'path';
import { Blob } from 'buffer';

import * as Editor from '@math-blocks/editor';
import { getFontData, parse } from '@math-blocks/opentype';

import { typeset } from '../typeset';
import { MathStyle, RenderMode } from '../enums';

import type { FontData } from '@math-blocks/opentype';
import type { Context } from '../types';

const b = Editor.builders;

const FONT_SIZE = 64;

let fontData: FontData;

beforeAll(async () => {
  const fontPath = path.join(__dirname, '../../../../assets/STIX2Math.otf');
  const font = await parse(new Blob([fs.readFileSync(fontPath)]));
  fontData = getFontData(font, 'STIX2');
});

const makeContext = (cramped: boolean): Context => ({
  fontData,
  baseFontSize: FONT_SIZE,
  mathStyle: MathStyle.Display,
  cramped,
  renderMode: RenderMode.Static,
  operators: [],
});

const width = (chars: string, cramped: boolean): number =>
  typeset(b.row([...chars].map((char) => b.char(char))), makeContext(cramped))
    .content.bounds.width;

describe('operator spacing', () => {
  it.each([
    '=',
    '÷', // ÷ \div
    '∈', // ∈ \in
    '∉', // ∉ \notin
    '∋', // ∋ \ni
    '⊂', // ⊂ \subset
    '⊃', // ⊃ \supset
    '⊆', // ⊆ \subseteq
    '⊇', // ⊇ \supseteq
    '≈', // ≈ \approx
    '≡', // ≡ \equiv
    '∼', // ∼ \sim
  ])('puts a quarter of an em on each side of %s', (op) => {
    // No operator gets padding in a cramped context, so this is the width of
    // the glyphs alone.
    const unpadded = width(`a${op}b`, true);
    expect(width(`a${op}b`, false) - unpadded).toBeCloseTo(FONT_SIZE / 2);
  });

  it('spaces the middle dot that * types the way it spaces \\cdot', () => {
    const padding = (op: string): number =>
      width(`a${op}b`, false) - width(`a${op}b`, true);

    expect(padding('\u00B7')).toBeCloseTo(FONT_SIZE / 2);
    expect(padding('\u00B7')).toBeCloseTo(padding('\u22C5'));
  });

  it('treats ∓ as unary at the start of a row, like ±', () => {
    expect(width('∓a', false)).toBeCloseTo(width('∓a', true));
    expect(width('a∓b', false) - width('a∓b', true)).toBeCloseTo(FONT_SIZE / 2);
  });
});
