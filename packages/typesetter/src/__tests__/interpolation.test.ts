import fs from 'fs';
import path from 'path';
import { Blob } from 'buffer';

import { getFontData, parse } from '@math-blocks/opentype';
import type { Font } from '@math-blocks/opentype';

import {
  canInterpolate,
  fontSizeForContext,
  makeDelimiter,
  ruleThickness,
  vsize,
} from '../layout';
import { MathStyle, RenderMode } from '../enums';
import type { Context, HBox } from '../types';

const loadContext = async (file: string): Promise<Context> => {
  const buffer = fs.readFileSync(
    path.join(__dirname, '../../../../assets', file),
  );
  const font = await parse(new Blob([buffer]));
  return {
    fontData: getFontData(font, file),
    baseFontSize: 60,
    mathStyle: MathStyle.Display,
    cramped: false,
    renderMode: RenderMode.Static,
    operators: [],
  };
};

// A character's base glyph followed by its vertical size variants.
const sizeVariants = (font: Font, char: string): number[] =>
  (
    font.math.variants.getVertGlyphConstruction(font.getGlyphID(char))
      ?.mathGlyphVariantRecords ?? []
  ).map((record) => record.variantGlyph);

describe('canInterpolate', () => {
  test.each(['texgyretermes-math.otf', 'texgyrebonum-math.otf'])(
    "rejects %s's [ size variants whose outlines start at different corners",
    async (file) => {
      const context = await loadContext(file);
      const [base, , , , , , largest] = sizeVariants(
        context.fontData.font,
        '[',
      );
      // bracketleft starts at the bottom of the bracket, bracketleft.v6 at
      // the top, with the same commands.
      expect(canInterpolate(context, base, largest)).toBe(false);
    },
  );

  test("rejects TeX Gyre Termes Math's [ variants that start one corner apart", async () => {
    const context = await loadContext('texgyretermes-math.otf');
    const variants = sizeVariants(context.fontData.font, '[');
    // bracketleft.v3 starts at a corner of the bottom serif and goes left;
    // bracketleft.v4 starts at the next corner and goes up.
    expect(canInterpolate(context, variants[3], variants[4])).toBe(false);
  });

  test('blends variants whose outlines go the same way', async () => {
    const context = await loadContext('texgyretermes-math.otf');
    const { font } = context.fontData;
    const brackets = sizeVariants(font, '[');
    // Both start at the top of the bracket.
    expect(canInterpolate(context, brackets[1], brackets[2])).toBe(true);
    // Every ] starts at the bottom right.
    const right = sizeVariants(font, ']');
    expect(canInterpolate(context, right[0], right[right.length - 1])).toBe(
      true,
    );
  });

  test('blends a glyph with itself', async () => {
    const context = await loadContext('STIX2Math.otf');
    const paren = context.fontData.font.getGlyphID('(');
    expect(canInterpolate(context, paren, paren)).toBe(true);
  });

  test('rejects glyphs with different commands', async () => {
    const context = await loadContext('STIX2Math.otf');
    const { font } = context.fontData;
    expect(
      canInterpolate(context, font.getGlyphID('('), font.getGlyphID('x')),
    ).toBe(false);
  });
});

describe('makeDelimiter', () => {
  // Pennstander Math's surd size variants have TrueType outlines that
  // decompose into different numbers of segments, so they can't be blended
  // and makeDelimiter has to pick one.
  test('picks a surd that reaches the radical rule when it cannot blend', async () => {
    const context = await loadContext('PennstanderMathVF.ttf');
    const { font } = context.fontData;
    const surds = sizeVariants(font, '\u221A');
    expect(canInterpolate(context, surds[0], surds[surds.length - 1])).toBe(
      false,
    );

    const { constants } = font.math;
    const fontSize = fontSizeForContext(context);
    const gap = fontSize * constants.radicalVerticalGap;
    const thickness = ruleThickness(constants.radicalRuleThickness, context);

    for (let height = 20; height <= 120; height += 10) {
      const radicand: HBox = {
        type: 'HBox',
        width: 30,
        height,
        depth: 10,
        shift: 0,
        content: { type: 'static', nodes: [] },
        fontSize,
        style: {},
      };
      const surd = makeDelimiter(
        '\u221A',
        radicand,
        { value: 'sum', strict: true, radical: true },
        context,
      );
      // The surd's top lines up with the rule, so it has to be as tall as
      // the radicand, the gap above it and the rule, or its foot floats.
      expect(vsize(surd)).toBeGreaterThan(height + 10 + gap + thickness);
    }
  });
});
