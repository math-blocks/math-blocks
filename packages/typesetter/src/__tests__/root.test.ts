import fs from 'fs';
import path from 'path';
import { Blob } from 'buffer';

import * as Editor from '@math-blocks/editor';
import { getFontData, parse } from '@math-blocks/opentype';
import type { Mutable } from 'utility-types';

import * as Layout from '../layout';
import { typesetRoot } from '../typesetters/root';
import { MathStyle, RadicalDegreeAlgorithm, RenderMode } from '../enums';

import type { FontData } from '@math-blocks/opentype';
import type { Context, HBox, Node } from '../types';

const b = Editor.builders;

let fontData: FontData;

beforeAll(async () => {
  const fontPath = path.join(__dirname, '../../../../assets/STIX2Math.otf');
  const font = await parse(new Blob([fs.readFileSync(fontPath)]));
  fontData = getFontData(font, 'STIX2');
});

const makeContext = (radicalDegreeAlgorithm?: RadicalDegreeAlgorithm) =>
  ({
    fontData,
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
});
