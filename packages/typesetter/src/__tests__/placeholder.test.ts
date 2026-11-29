// A character the font can't draw is drawn as a placeholder box, centred on
// the math axis.
import fs from 'fs';
import path from 'path';
import { Blob } from 'buffer';

import { getFontData, parse } from '@math-blocks/opentype';

import * as Layout from '../layout';
import { MathStyle, RenderMode } from '../enums';

import type { FontData } from '@math-blocks/opentype';
import type { Context } from '../types';

const ASSETS = path.join(__dirname, '../../../../assets');

const loadFontData = async (file: string): Promise<FontData> =>
  getFontData(
    await parse(new Blob([fs.readFileSync(path.join(ASSETS, file))])),
    file,
  );

const makeContext = (
  fontData: FontData,
  mathStyle = MathStyle.Display,
  glyphStrokeWidth?: number,
): Context => ({
  fontData,
  baseFontSize: 64,
  mathStyle,
  cramped: false,
  renderMode: RenderMode.Static,
  operators: [],
  glyphStrokeWidth,
});

describe('placeholder glyphs', () => {
  const fonts = ['STIX2Math.otf', 'latinmodern-math.otf'];

  describe.each(fonts)('%s', (file) => {
    let fontData: FontData;

    beforeAll(async () => {
      fontData = await loadFontData(file);
    });

    // The placeholder's middle, measured up from the baseline, and the math
    // axis, in layout units.
    const middleAndAxis = (
      context: Context,
    ): { readonly middle: number; readonly axis: number } => {
      const glyph = Layout.makePlaceholderGlyph('θ', context);
      return {
        middle: (Layout.getHeight(glyph) - Layout.getDepth(glyph)) / 2,
        axis: Layout.getConstantValue(
          fontData.font.math.constants.axisHeight,
          context,
        ),
      };
    };

    test.each([MathStyle.Display, MathStyle.Script, MathStyle.ScriptScript])(
      'is centred on the math axis (math style %s)',
      (mathStyle) => {
        const { middle, axis } = middleAndAxis(
          makeContext(fontData, mathStyle),
        );
        // The metrics are rounded to whole font units.
        const unit = 64 / fontData.font.head.unitsPerEm;
        expect(Math.abs(middle - axis)).toBeLessThanOrEqual(unit);
      },
    );

    test('stays centred on the math axis with a glyph stroke', () => {
      const { middle, axis } = middleAndAxis(
        makeContext(fontData, MathStyle.Display, 0.02),
      );
      const unit = 64 / fontData.font.head.unitsPerEm;
      expect(Math.abs(middle - axis)).toBeLessThanOrEqual(unit);
    });

    test('is about as tall as a capital letter', () => {
      const context = makeContext(fontData);
      const glyph = Layout.makePlaceholderGlyph('θ', context);
      const capital = Layout.makeGlyph(
        'H',
        fontData.font.getGlyphID('H'),
        context,
      );
      expect(Layout.vsize(glyph)).toBeCloseTo(Layout.getHeight(capital), 0);
    });
  });
});
