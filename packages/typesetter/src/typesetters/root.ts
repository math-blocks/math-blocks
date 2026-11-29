import * as Editor from '@math-blocks/editor';
import type { Mutable } from 'utility-types';

import * as Layout from '../layout';
import { MathStyle } from '../enums';

import type { Context, HBox } from '../types';

export const typesetRoot = (
  typesetChild: (index: number, context: Context) => HBox | null,
  node: Editor.types.CharRoot,
  context: Context,
): HBox => {
  const degreeContext = {
    ...context,
    // It doesn't matter what the mathStyle is of the parent, we
    // always use ScriptScript for root indicies.
    mathStyle: MathStyle.ScriptScript,
  };
  // Annotate rather than assert: tsgolint's no-unnecessary-type-assertion
  // ignores `readonly`, so it reports `as Mutable<HBox>` as unnecessary.
  const degree: Mutable<HBox> | null = typesetChild(0, degreeContext);
  const radicand: Mutable<HBox> | null = typesetChild(1, context);

  if (!radicand) {
    throw new Error('Radicand must be defined');
  }

  const multiplier = Layout.multiplierForContext(context);

  // Give the radicand a minimal width in case it's empty
  radicand.width = Math.max(radicand.width, 30 * multiplier);

  const thresholdOptions = {
    value: 'sum' as const,
    strict: true,
  };

  const surd = Layout.makeStaticHBox(
    [Layout.makeDelimiter('\u221A', radicand, thresholdOptions, context)],
    context,
  ) as Mutable<HBox>;

  const fontSize = Layout.fontSizeForContext(context);
  const { constants } = context.fontData.font.math;
  const thickness = fontSize * constants.radicalRuleThickness;
  const endPadding = thickness; // Add extra space at the end of the radicand
  const stroke = Layout.makeHRule(thickness, radicand.width + endPadding);

  const radicalWithRule = Layout.makeVBox(
    radicand.width,
    radicand,
    [Layout.makeKern(6), stroke],
    [],
    context,
  );

  // Compute the shift to align the top of the surd with the radical rule
  const shift = surd.height - radicalWithRule.height;

  surd.shift = shift;

  let root;
  if (degree) {
    const afterDegreeKern = Layout.makeKern(
      fontSize * constants.radicalKernAfterDegree,
    );

    // TODO: take into account constants.radicalKernBeforeDegree
    const beforeDegreeKern = Layout.makeKern(
      Math.max(0, -afterDegreeKern.size - degree.width),
    );

    // Raise the bottom of the degree above the bottom of the surd by
    // `radicalDegreeBottomRaisePercent` of the surd's height plus depth. The
    // OpenType spec defines the constant "in proportion to the height
    // (ascender + descender) of the radical sign", and MathML Core and TeX
    // measure it from the bottom of the radical in the same way.
    // https://w3c.github.io/mathml-core/#root-with-index
    //
    // NOTE: This places the degree's baseline, not its bottom, so it doesn't
    // account for an index with a large descender, but neither does TeX's
    // layout algorithm. Most of the time the index is a single number or `n`,
    // neither of which have a descender.
    //
    // `context.radicalDegreeAlgorithm` used to pick between this and measuring
    // from the surd's baseline by a percentage of its height, which put the
    // degree too high. Both of its values now use this layout.
    const degreeBottomRaisePercent =
      constants.radicalDegreeBottomRaisePercent / 100;

    degree.shift =
      shift + // match shift of surdHBox
      surd.depth - // align the index to the bottom of surdHBox
      degreeBottomRaisePercent * Layout.vsize(surd);

    root = Layout.makeStaticHBox(
      [beforeDegreeKern, degree, afterDegreeKern, surd, radicalWithRule],
      context,
    ) as Mutable<HBox>;
  } else {
    root = Layout.makeStaticHBox(
      [surd, radicalWithRule],
      context,
    ) as Mutable<HBox>;
  }

  root.width += endPadding;

  root.id = node.id;
  root.style = node.style;

  return root;
};
