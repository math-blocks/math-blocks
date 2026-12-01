import fs from 'fs';
import path from 'path';
import { Blob } from 'buffer';

import { getFontData, parse } from '@math-blocks/opentype';
import type { Font, Path } from '@math-blocks/opentype';
import type { Mutable } from 'utility-types';

import { MathStyle, RenderMode } from '../enums';
import { layoutAssembly } from '../glyph-assembly';
import * as Layout from '../layout';
import { chooseAccentVariant } from '../typesetters/accent';
import { getAdvanceChange, layoutVariedAssembly } from '../varied-measurements';

import type { AssemblyLayout, GlyphAssembly } from '../glyph-assembly';
import { pictureGridToSvg } from './glyph-grid-svg';
import type { Picture } from './glyph-grid-svg';
import type { Context, HBox } from '../types';

const ASSETS = path.join(__dirname, '../../../../assets');
const load = async (file: string): Promise<Font> =>
  parse(new Blob([fs.readFileSync(path.join(ASSETS, file))]));

// Pennstander Math's default location is Thin and upright, where its MATH
// numbers describe its glyphs. Black is its heaviest. Heavier, its accents
// get wider and its delimiters' parts change height: the "(" extender is 649
// units tall at Thin and 571 at Black, and the bottom of "{" grows downwards
// past its origin.
const THIN = { wght: 100, MWGT: 0, MLNT: 0 };
const BLACK = { wght: 900, MWGT: 0, MLNT: 0 };

let pennstander: Font;
let stix: Font;

beforeAll(async () => {
  pennstander = await load('PennstanderMathVF.ttf');
  stix = await load('STIX2Math.otf');
});

const assemblyOf = (font: Font, char: string): GlyphAssembly => {
  const assembly = font.math.variants.getVertGlyphConstruction(
    font.getGlyphID(char),
  )?.glyphAssembly;
  if (!assembly) {
    throw new Error(`${char} has no assembly`);
  }
  return assembly;
};

describe('getAdvanceChange', () => {
  test('is 0 for a static font and at the default location', () => {
    expect(getAdvanceChange(stix, stix.getGlyphID('̂'))).toBe(0);
    const thin = pennstander.atLocation(THIN);
    expect(getAdvanceChange(thin, thin.getGlyphID('̂'))).toBe(0);
  });

  test("is how much wider a glyph's advance is than at the default location", () => {
    // The hat's second size variant is 1,394 units wide at Thin and 1,589 at
    // Black.
    const black = pennstander.atLocation(BLACK);
    const variant =
      black.math.variants.getHorizGlyphConstruction(black.getGlyphID('̂'))
        ?.mathGlyphVariantRecords[1].variantGlyph ?? -1;
    expect(getAdvanceChange(black, variant)).toBeCloseTo(1589 - 1394, 0);
  });
});

describe('layoutVariedAssembly', () => {
  test('is layoutAssembly for a static font and at the default location', () => {
    const assembly = assemblyOf(stix, '(');
    const { minConnectorOverlap } = stix.math.variants;
    expect(layoutVariedAssembly(assembly, stix, 5000)).toEqual(
      layoutAssembly(assembly, minConnectorOverlap, 5000),
    );
    const thin = pennstander.atLocation(THIN);
    const parens = assemblyOf(thin, '(');
    expect(layoutVariedAssembly(parens, thin, 20000)).toEqual(
      layoutAssembly(parens, minConnectorOverlap, 20000),
    );
  });

  // How far the outline of each part reaches past the next part's outline:
  // how much the joint between them really overlaps.
  const inkOverlaps = (font: Font, layout: AssemblyLayout): number[] => {
    const ink = layout.glyphIDs.map((glyphID, i) => {
      const metrics = font.getGlyphMetrics(glyphID);
      const top = layout.offsets[i] + metrics.bearingY;
      return { top, bottom: top - metrics.height };
    });
    return ink.slice(1).map((part, i) => ink[i].top - part.bottom);
  };

  // At the default location, MATH's numbers don't always match the outlines
  // exactly: a part's outline can start a little below its origin, or end a
  // little short of its full advance. This is how much more each joint's
  // outlines overlap than MATH says, by the glyph IDs of the parts that meet
  // there.
  const designedExtraOverlap = (
    assembly: GlyphAssembly,
  ): Map<string, number> => {
    const thin = pennstander.atLocation(THIN);
    const extra = new Map<string, number>();
    for (const below of assembly.partRecords) {
      for (const above of assembly.partRecords) {
        const b = thin.getGlyphMetrics(below.glyphID);
        const a = thin.getGlyphMetrics(above.glyphID);
        extra.set(
          `${below.glyphID}-${above.glyphID}`,
          b.bearingY - below.fullAdvance - (a.bearingY - a.height),
        );
      }
    }
    return extra;
  };

  test.each([
    ['Regular', { wght: 400 }],
    ['Black', BLACK],
    ['Black, slanted', { wght: 900, MWGT: 0, MLNT: -15 }],
  ])(
    'overlaps every joint at %s by as much as at the default location',
    (_, location) => {
      const font = pennstander.atLocation(location);
      const { minConnectorOverlap } = font.math.variants;
      for (const char of ['(', '{', '[', '|', '∫']) {
        const assembly = assemblyOf(font, char);
        const extra = designedExtraOverlap(assembly);
        for (const target of [12000, 20000]) {
          const layout = layoutVariedAssembly(assembly, font, target);
          inkOverlaps(font, layout).forEach((overlap, i) => {
            const joint = `${layout.glyphIDs[i]}-${layout.glyphIDs[i + 1]}`;
            const least = minConnectorOverlap + (extra.get(joint) ?? 0);
            // Up to a unit of rounding in the outlines.
            expect(
              overlap,
              `${char} at ${target} units, joint ${joint}`,
            ).toBeGreaterThanOrEqual(least - 1);
          });
          expect(layout.height).toBeGreaterThanOrEqual(target - 1e-6);
        }
      }
    },
  );

  test("leaves joints overlapping too little at Black with MATH's own numbers", () => {
    // What layoutVariedAssembly prevents: the "(" extender is laid out as if
    // it were 649 units tall when it's 571.
    const font = pennstander.atLocation(BLACK);
    const layout = layoutAssembly(
      assemblyOf(font, '('),
      font.math.variants.minConnectorOverlap,
      20000,
    );
    expect(Math.min(...inkOverlaps(font, layout))).toBeLessThan(
      font.math.variants.minConnectorOverlap / 2,
    );
  });
});

describe('makeDelimiter in a variable font', () => {
  test('builds an assembly whose joints overlap at Black', () => {
    const font = pennstander.atLocation(BLACK);
    const context: Context = {
      fontData: getFontData(font, 'Pennstander'),
      baseFontSize: 60,
      mathStyle: MathStyle.Display,
      cramped: false,
      renderMode: RenderMode.Static,
      operators: [],
    };
    const box: Mutable<HBox> = Layout.makeStaticHBox([], context);
    box.height = 400;
    box.depth = 300;
    const paren = Layout.makeDelimiter(
      '(',
      box,
      { value: 'both', strict: true },
      context,
    );
    if (paren.type !== 'VBox') {
      throw new Error('expected an assembly');
    }
    // The parts are listed from the top down, separated by kerns that bring
    // each one's top up into the bottom of the part above it.
    const kerns = paren.content.flatMap((node) =>
      node.type === 'Kern' ? [node.size] : [],
    );
    expect(kerns.length).toBeGreaterThan(2);
    const scale = Layout.fontSizeForContext(context) / font.head.unitsPerEm;
    // Laid out with MATH's own numbers, the extenders overlap by about a
    // third of MinConnectorOverlap.
    const least = (font.math.variants.minConnectorOverlap * scale) / 2;
    for (const kern of kerns) {
      expect(-kern).toBeGreaterThanOrEqual(least);
    }
  });
});

describe('chooseAccentVariant in a variable font', () => {
  test("doesn't pick a variant wider than its base at Black", () => {
    const black = pennstander.atLocation(BLACK);
    const hat = black.getGlyphID('̂');
    const variants =
      black.math.variants.getHorizGlyphConstruction(hat)
        ?.mathGlyphVariantRecords ?? [];
    // At a font size of one unit per em, a base 1,450 units wide: wider than
    // the second variant's MATH measurement (1,314), but narrower than that
    // variant really is at Black (1,509).
    const fontSize = black.head.unitsPerEm;
    expect(chooseAccentVariant(black, hat, variants, 1450, fontSize)).toBe(
      variants[0].variantGlyph,
    );
    // At Thin, where MATH's numbers are right, the second variant fits.
    const thin = pennstander.atLocation(THIN);
    expect(chooseAccentVariant(thin, hat, variants, 1450, fontSize)).toBe(
      variants[1].variantGlyph,
    );
  });
});

// Pictures of what layoutVariedAssembly and chooseAccentVariant fix, as SVG
// files that GitHub shows as images.
describe('snapshots', () => {
  const headings = ['Thin (default)', "Black, MATH's numbers", 'Black'];
  const labelWidth = 2000;
  const fontSize = 300;

  // Each part is half transparent, so a joint's overlap shows as a dark band.
  // Red lines mark the target height: an assembly laid out with MATH's
  // numbers at Black overshoots it, and its joints overlap unevenly.
  test('delimiter assemblies', async () => {
    const thin = pennstander.atLocation(THIN);
    const black = pennstander.atLocation(BLACK);
    const { minConnectorOverlap } = black.math.variants;
    const picture = (
      font: Font,
      layout: AssemblyLayout,
      target: number,
    ): Picture => {
      // Where the ink starts, so that the guides frame the target height.
      const bottom =
        font.getGlyphMetrics(layout.glyphIDs[0]).bearingY -
        font.getGlyphMetrics(layout.glyphIDs[0]).height;
      return {
        paths: layout.glyphIDs.map((glyphID, i) => ({
          path: font.getGlyph(glyphID).path,
          x: 0,
          y: layout.offsets[i] - bottom,
        })),
        guides: [0, target],
      };
    };
    const rows = (
      [
        ['(', 12000],
        ['{', 6000],
        ['[', 6000],
        ['∫', 6000],
      ] as const
    ).map(([char, target]) => {
      const assembly = assemblyOf(black, char);
      return {
        label: char,
        pictures: [
          picture(thin, layoutVariedAssembly(assembly, thin, target), target),
          picture(
            black,
            layoutAssembly(assembly, minConnectorOverlap, target),
            target,
          ),
          picture(black, layoutVariedAssembly(assembly, black, target), target),
        ],
      };
    });
    await expect(
      pictureGridToSvg(headings, rows, { labelWidth, fontSize }),
    ).toMatchFileSnapshot('__snapshots__/varied-assemblies.svg');
  });

  // A bar as wide as the base, with the chosen hat centred over it. With
  // MATH's numbers at Black, the hat over a base 1,450 units wide is wider
  // than its base.
  test('accent variants', async () => {
    const thin = pennstander.atLocation(THIN);
    const black = pennstander.atLocation(BLACK);
    const { unitsPerEm } = black.head;
    const hat = black.getGlyphID('̂');
    const variants =
      black.math.variants.getHorizGlyphConstruction(hat)
        ?.mathGlyphVariantRecords ?? [];
    const picture = (font: Font, glyphID: number, width: number): Picture => {
      const bar: Path = [
        { type: 'M', x: 0, y: 0 },
        { type: 'L', x: width, y: 0 },
        { type: 'L', x: width, y: 100 },
        { type: 'L', x: 0, y: 100 },
        { type: 'Z' },
      ];
      const { advance } = font.getGlyphMetrics(glyphID);
      return {
        paths: [
          { path: bar, x: 0, y: 0 },
          {
            path: font.getGlyph(glyphID).path,
            x: (width - advance) / 2,
            y: -500,
          },
        ],
        guides: [],
      };
    };
    // Bases about as wide as the hat's second and third variants, where
    // MATH's numbers and the outlines at Black can disagree about which fits.
    const rows = [1100, 1450, 1900].map((width) => ({
      label: `base ${width}`,
      pictures: [
        picture(
          thin,
          chooseAccentVariant(thin, hat, variants, width, unitsPerEm),
          width,
        ),
        // At the default location, chooseAccentVariant uses MATH's own
        // numbers: the choice it made before it measured varied glyphs.
        picture(
          black,
          chooseAccentVariant(thin, hat, variants, width, unitsPerEm),
          width,
        ),
        picture(
          black,
          chooseAccentVariant(black, hat, variants, width, unitsPerEm),
          width,
        ),
      ],
    }));
    await expect(
      pictureGridToSvg(headings, rows, { labelWidth, fontSize }),
    ).toMatchFileSnapshot('__snapshots__/varied-accents.svg');
  });
});
