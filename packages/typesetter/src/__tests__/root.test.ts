import fs from 'fs';
import path from 'path';
import { Blob } from 'buffer';

import * as Editor from '@math-blocks/editor';
import { getFontData, parse } from '@math-blocks/opentype';
import type { Mutable } from 'utility-types';

import * as Layout from '../layout';
import { typesetRoot } from '../typesetters/root';
import { degreeClearance } from '../typesetters/root-clearance';
import { MathStyle, RadicalDegreeAlgorithm, RenderMode } from '../enums';

import type { FontData } from '@math-blocks/opentype';
import type { Context, HBox, Node } from '../types';

const b = Editor.builders;

let fontData: FontData;
let lmFontData: FontData;

const loadFont = async (file: string, name: string): Promise<FontData> => {
  const fontPath = path.join(__dirname, '../../../../assets', file);
  const font = await parse(new Blob([fs.readFileSync(fontPath)]));
  return getFontData(font, name);
};

beforeAll(async () => {
  fontData = await loadFont('STIX2Math.otf', 'STIX2');
  lmFontData = await loadFont('latinmodern-math.otf', 'LatinModern');
});

const makeContext = (
  radicalDegreeAlgorithm?: RadicalDegreeAlgorithm,
  font: FontData = fontData,
): Context =>
  ({
    fontData: font,
    baseFontSize: 64,
    mathStyle: MathStyle.Display,
    cramped: false,
    renderMode: RenderMode.Static,
    operators: [],
    radicalDegreeAlgorithm,
  }) satisfies Context;

// An empty box with the given dimensions.
const makeBox = (
  width: number,
  height: number,
  depth: number,
  context: Context,
): HBox => {
  const box: Mutable<HBox> = Layout.makeStaticHBox([], context);
  box.width = width;
  box.height = height;
  box.depth = depth;
  return box;
};

const contentOf = (box: HBox): readonly Node[] => {
  if (box.content.type !== 'static') {
    throw new Error('Expected static content');
  }
  return box.content.nodes;
};

describe('typesetRoot', () => {
  // A radicand that goes well below the baseline, like one with a fraction.
  const typesetChild = (index: number, context: Context): HBox =>
    index === 0 ? makeBox(30, 20, 0, context) : makeBox(100, 60, 40, context);

  const node = b.root([b.char('3')], [b.char('x')]);

  test.each([RadicalDegreeAlgorithm.MathML])(
    'raises the bottom of the degree from the bottom of the surd by a percentage of its height plus depth (algorithm: %s)',
    (algorithm) => {
      const context = makeContext(algorithm);
      const root = typesetRoot(typesetChild, node, context);

      const [, degree, , surd] = contentOf(root) as HBox[];
      const surdHeight = Layout.getHeight(surd);
      const surdDepth = Layout.getDepth(surd);
      // Positive is above the baseline.
      const surdBottom = -surdDepth;
      const degreeBottom = -Layout.getDepth(degree);

      const percent =
        fontData.font.math.constants.radicalDegreeBottomRaisePercent / 100;
      expect(degreeBottom - surdBottom).toBeCloseTo(
        percent * (surdHeight + surdDepth),
      );
    },
  );

  test.each([undefined, RadicalDegreeAlgorithm.OpenType])(
    '%s raises the degree by a percentage of the radical box height minus depth, like plain TeX',
    (algorithm) => {
      const context = makeContext(algorithm);
      const root = typesetRoot(typesetChild, node, context);

      const [, degree, , surd, radicalWithRule] = contentOf(root) as HBox[];
      const boxHeight = Math.max(
        Layout.getHeight(surd),
        Layout.getHeight(radicalWithRule),
      );
      const boxDepth = Math.max(
        Layout.getDepth(surd),
        Layout.getDepth(radicalWithRule),
      );

      const percent =
        fontData.font.math.constants.radicalDegreeBottomRaisePercent / 100;
      // Positive is above the baseline.
      expect(-Layout.getDepth(degree)).toBeCloseTo(
        percent * (boxHeight - boxDepth),
      );
    },
  );

  describe('when the degree would overlap the surd', () => {
    // Typesets the degree and the radicand as real glyphs.
    const typesetGlyphs =
      (degree: string, radicand: string) =>
      (index: number, context: Context): HBox =>
        Layout.makeStaticHBox(
          [Layout.makeGlyphForChar(index === 0 ? degree : radicand, context)],
          context,
        );

    // Where the TeX layout puts the degree's baseline, measured up from the
    // baseline, before any raise to clear the surd.
    const texRaise = (root: HBox, font: FontData): number => {
      const [, , , surd, radicalWithRule] = contentOf(root) as HBox[];
      const percent =
        font.font.math.constants.radicalDegreeBottomRaisePercent / 100;
      return (
        percent *
        (Math.max(Layout.getHeight(surd), Layout.getHeight(radicalWithRule)) -
          Math.max(Layout.getDepth(surd), Layout.getDepth(radicalWithRule)))
      );
    };

    test('raises the degree until it clears the surd', () => {
      // The "n" lands on the tick on the left of STIX Two Math's surd.
      const context = makeContext();
      const root = typesetRoot(typesetGlyphs('n', 'x'), node, context);
      const [before, degree, after, surd] = contentOf(root) as HBox[];

      expect(-degree.shift).toBeGreaterThan(texRaise(root, fontData) + 1);

      // Nothing is left to clear.
      const thickness =
        Layout.fontSizeForContext(context) *
        fontData.font.math.constants.radicalRuleThickness;
      expect(
        degreeClearance(
          degree,
          Layout.getWidth(before),
          degree.shift,
          surd,
          Layout.getWidth(before) + degree.width + Layout.getWidth(after),
          surd.shift,
          thickness / 2,
        ),
      ).toBeCloseTo(0);
    });

    test('clears a surd built from a glyph assembly', () => {
      const context = makeContext();
      // A radicand much taller than STIX Two Math's largest surd.
      const typesetChild = (index: number, ctx: Context): HBox =>
        index === 0
          ? Layout.makeStaticHBox([Layout.makeGlyphForChar('n', ctx)], ctx)
          : makeBox(100, 200, 150, ctx);
      const root = typesetRoot(typesetChild, node, context);
      const [before, degree, after, surd] = contentOf(root) as HBox[];

      expect(contentOf(surd)[0].type).toBe('VBox');

      const thickness =
        Layout.fontSizeForContext(context) *
        fontData.font.math.constants.radicalRuleThickness;
      expect(
        degreeClearance(
          degree,
          Layout.getWidth(before),
          degree.shift,
          surd,
          Layout.getWidth(before) + degree.width + Layout.getWidth(after),
          surd.shift,
          thickness / 2,
        ),
      ).toBeCloseTo(0);
    });

    test.each([
      // The placeholder lands on the tick on the left of STIX Two Math's
      // surd, and sits clear of Latin Modern Math's.
      ['STIX Two Math', () => fontData, true],
      ['Latin Modern Math', () => lmFontData, false],
    ])(
      "raises an empty degree's placeholder until it clears the surd (%s)",
      (_, getFont, raised) => {
        const font = getFont();
        const context = {
          ...makeContext(undefined, font),
          emptyRowPlaceholders: true,
        };
        // An empty degree and radicand, typeset as rows with placeholders.
        const typesetChild = (index: number, ctx: Context): HBox =>
          Layout.makeStaticHBox([Layout.makeEmptyRowPlaceholder(ctx)], ctx);
        const root = typesetRoot(typesetChild, b.root([], []), context);
        const [before, degree, after, surd] = contentOf(root) as HBox[];

        const tex = texRaise(root, font);
        if (raised) {
          expect(-degree.shift).toBeGreaterThan(tex + 1);
        } else {
          expect(-degree.shift).toBeCloseTo(tex);
        }

        const thickness =
          Layout.fontSizeForContext(context) *
          font.font.math.constants.radicalRuleThickness;
        expect(
          degreeClearance(
            degree,
            Layout.getWidth(before),
            degree.shift,
            surd,
            Layout.getWidth(before) + degree.width + Layout.getWidth(after),
            surd.shift,
            thickness / 2,
          ),
        ).toBeCloseTo(0);
      },
    );

    test("doesn't move a degree that already clears the surd", () => {
      // The "n" sits clear of Latin Modern Math's surd.
      const context = makeContext(undefined, lmFontData);
      const root = typesetRoot(typesetGlyphs('n', 'x'), node, context);
      const [, degree] = contentOf(root) as HBox[];

      expect(-degree.shift).toBeCloseTo(texRaise(root, lmFontData));
    });
  });

  describe('the width of the radicand', () => {
    // The width of the box holding the radicand and the rule.
    const radicandWidth = (
      radicand: Editor.types.CharNode[],
      width: number,
      fontSize: number,
    ): number => {
      const context: Context = { ...makeContext(), baseFontSize: fontSize };
      const root = typesetRoot(
        (index) =>
          index === 1 ? makeBox(width, 0.7 * fontSize, 0, context) : null,
        b.root(null, radicand),
        context,
      );
      return (contentOf(root)[1] as HBox).width;
    };

    test.each([8, 16, 32, 64])(
      "is the radicand's own width when it's narrow, at font size %s",
      (fontSize) => {
        // As wide as a digit, half an em.
        const width = 0.5 * fontSize;
        expect(radicandWidth([b.char('1')], width, fontSize)).toBeCloseTo(
          width,
        );
      },
    );

    test.each([8, 16, 32, 64])(
      'is the same number of ems when the radicand is empty, at font size %s',
      (fontSize) => {
        expect(radicandWidth([], 0, fontSize) / fontSize).toBeCloseTo(30 / 64);
      },
    );
  });

  describe('the bottom of the surd', () => {
    const fonts = [
      ['STIX Two Math', () => fontData],
      ['Latin Modern Math', () => lmFontData],
    ] as const;

    // A root over a radicand `height` and `depth` ems tall, at `fontSize`.
    const typesetAt = (
      font: FontData,
      renderMode: RenderMode,
      fontSize: number,
      height: number,
      depth: number,
    ) => {
      const context: Context = {
        ...makeContext(undefined, font),
        baseFontSize: fontSize,
        renderMode,
      };
      const radicand = makeBox(
        fontSize,
        height * fontSize,
        depth * fontSize,
        context,
      );
      const root = typesetRoot(
        (index) => (index === 1 ? radicand : null),
        b.root(null, [b.char('1')]),
        context,
      );
      const [surd, radicalWithRule] = contentOf(root) as [HBox, Node];
      const { constants } = font.font.math;
      const excess =
        Layout.vsize(surd) -
        fontSize *
          (height +
            depth +
            constants.radicalVerticalGap +
            constants.radicalRuleThickness);
      return {
        // How far the bottom of the surd is below the baseline.
        bottom: surd.shift + surd.depth,
        excess,
        surd,
        radicalWithRule,
      };
    };

    describe.each([
      ['static', RenderMode.Static],
      ['dynamic', RenderMode.Dynamic],
    ])('in %s mode', (_modeName, renderMode) => {
      test.each(fonts)(
        'is in the same place at every font size (%s)',
        (_name, getFont) => {
          const at = (fontSize: number): number =>
            typesetAt(getFont(), renderMode, fontSize, 0.7, 0).bottom /
            fontSize;
          const expected = at(64);
          for (const fontSize of [8, 16, 32, 128]) {
            expect(at(fontSize)).toBeCloseTo(expected, 6);
          }
        },
      );

      test.each(fonts)(
        'has the rule at the top of the surd (%s)',
        (_name, getFont) => {
          const { surd, radicalWithRule } = typesetAt(
            getFont(),
            renderMode,
            64,
            0.7,
            0,
          );
          expect(Layout.getHeight(radicalWithRule)).toBeCloseTo(
            Layout.getHeight(surd),
          );
        },
      );
    });

    test.each(fonts)(
      'in static mode, splits the excess height of the surd evenly above and below the radicand (%s)',
      (_name, getFont) => {
        const { bottom, excess } = typesetAt(
          getFont(),
          RenderMode.Static,
          64,
          0.7,
          0,
        );
        expect(excess).toBeGreaterThan(0);
        expect(bottom).toBeCloseTo(excess / 2);
      },
    );

    test.each(fonts)(
      'in dynamic mode, puts the excess height of the surd above the radicand (%s)',
      (_name, getFont) => {
        // About as tall and deep as the cursor.
        const depth = 0.25;
        const { bottom, excess } = typesetAt(
          getFont(),
          RenderMode.Dynamic,
          64,
          0.75,
          depth,
        );
        expect(excess).toBeGreaterThan(0);
        expect(bottom).toBeCloseTo(depth * 64);
      },
    );
  });
});
