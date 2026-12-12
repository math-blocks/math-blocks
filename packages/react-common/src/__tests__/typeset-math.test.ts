import fs from 'fs';
import path from 'path';

import {
  getFontData,
  glyphGroups,
  loadFontSubsets,
} from '@math-blocks/opentype';
import type { FontData } from '@math-blocks/opentype';
import * as Tex from '@math-blocks/tex';
import * as Typesetter from '@math-blocks/typesetter';

import { typesetMath } from '../typeset-math';

// STIX Two Math, read from the subsets in @math-blocks/fonts, with the given
// glyph groups.
const loadStix = async (groups: readonly string[]): Promise<FontData> => {
  const font = await loadFontSubsets([...groups], async (group) => {
    const file = fs.readFileSync(
      path.join(
        __dirname,
        '../../../fonts/subsets/stix-two-math',
        `${group}.woff`,
      ),
    );
    const buffer = new ArrayBuffer(file.byteLength);
    new Uint8Array(buffer).set(file);
    return buffer;
  });
  return getFontData(font, 'STIX2');
};

let stix: FontData;
let stixBaseOnly: FontData;
beforeAll(async () => {
  stix = await loadStix(glyphGroups.map((group) => group.name));
  stixBaseOnly = await loadStix([]);
});

// What MathView typesets with its defaults.
const mathViewContext = (fontData: FontData): Typesetter.Context => ({
  fontData,
  baseFontSize: 64,
  mathStyle: Typesetter.MathStyle.Display,
  cramped: false,
  renderMode: Typesetter.RenderMode.Static,
  emptyRowPlaceholders: false,
  operators: Tex.operators,
});

describe('typesetMath', () => {
  test('typesets with MathView’s defaults', () => {
    const math = Tex.parse('\\frac{1}{2}+x^2');
    const { scene } = typesetMath(math, { fontData: stix });
    expect(scene).toEqual(
      Typesetter.typeset(math, mathViewContext(stix), {
        showCursor: false,
        showActivePlaceholder: false,
      }),
    );
  });

  test('passes its options to the typesetter', () => {
    const math = Tex.parse('\\frac{}{y}+\\sin x');
    const selection = {
      anchor: { path: [], offset: 0 },
      focus: { path: [], offset: 2 },
    };
    const { scene } = typesetMath(math, {
      fontData: stix,
      fontSize: 30,
      mathStyle: Typesetter.MathStyle.Text,
      renderMode: Typesetter.RenderMode.Dynamic,
      radicalDegreeAlgorithm: Typesetter.RadicalDegreeAlgorithm.MathML,
      glyphStrokeWidth: 0.02,
      fontVariations: { wght: 600 },
      emptyRowPlaceholders: true,
      selection,
      selectionColor: 'pink',
    });
    expect(scene).toEqual(
      Typesetter.typeset(
        math,
        {
          ...mathViewContext(stix),
          baseFontSize: 30,
          mathStyle: Typesetter.MathStyle.Text,
          renderMode: Typesetter.RenderMode.Dynamic,
          radicalDegreeAlgorithm: Typesetter.RadicalDegreeAlgorithm.MathML,
          glyphStrokeWidth: 0.02,
          fontVariations: { wght: 600 },
          emptyRowPlaceholders: true,
          selection,
        },
        {
          showCursor: false,
          showActivePlaceholder: false,
          selectionColor: 'pink',
        },
      ),
    );
  });

  test('returns the size and baseline of the drawing', () => {
    const { scene, width, height, baseline } = typesetMath(
      Tex.parse('\\frac{1}{y}'),
      { fontData: stix },
    );
    expect({ width, height }).toEqual(
      Typesetter.SceneGraph.getSceneSize(scene),
    );
    expect(baseline).toEqual(Typesetter.SceneGraph.getSceneBaseline(scene));
  });

  test('returns the characters the font can’t draw, once each', () => {
    const { missingGlyphs } = typesetMath(Tex.parse('\\theta+\\theta+1'), {
      fontData: stixBaseOnly,
    });
    expect([...missingGlyphs.values()]).toEqual([['θ', 'trig-geometry']]);
  });

  test('returns no missing characters when the font has them all', () => {
    const { missingGlyphs } = typesetMath(Tex.parse('\\theta'), {
      fontData: stix,
    });
    expect(missingGlyphs.size).toBe(0);
  });
});
