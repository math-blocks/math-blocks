import { UnreachableCaseError } from '@math-blocks/core';
import * as Editor from '@math-blocks/editor';
import type { Mutable } from 'utility-types';

import * as Layout from '../layout';
import { MathStyle, RadicalDegreeAlgorithm, RenderMode } from '../enums';
import { degreeClearance } from './root-clearance';

import type { Context, HBox, Kern } from '../types';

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

  const fontSize = Layout.fontSizeForContext(context);

  // Give an empty radicand some width, so the rule has something to cover.
  // It's in ems, 30px at the default font size of 64px, so it's the same at
  // every font size. A radicand with content is as wide as its content, so
  // the rule ends where the content does. With placeholders, an empty radicand
  // is as wide as its placeholder, and the rule covers that.
  if (node.children[1].children.length === 0 && !context.emptyRowPlaceholders) {
    radicand.width = Math.max(radicand.width, (30 / 64) * fontSize);
  }

  const thresholdOptions = {
    value: 'sum' as const,
    strict: true,
    radical: true,
  };

  const surd = Layout.makeStaticHBox(
    [Layout.makeDelimiter('\u221A', radicand, thresholdOptions, context)],
    context,
  ) as Mutable<HBox>;

  const { constants } = context.fontData.font.math;
  const thickness = Layout.ruleThickness(
    constants.radicalRuleThickness,
    context,
  );
  // Add extra space at the end of the radicand
  const endPadding = fontSize * constants.radicalRuleThickness;
  const stroke = Layout.makeHRule(thickness, radicand.width + endPadding);

  // The gap between the radicand and the rule. The surd is at least as tall
  // as the radicand, the minimum gap and the rule together, and exactly that
  // tall when its size variants can be interpolated. When they can't, or when
  // the radicand is shorter than the smallest variant, the surd is taller than
  // it needs to be, and the excess goes into the gap and below the radicand.
  //
  // A glyph stroke adds its width to the surd, the radicand and the rule, so
  // add it back once to keep the gap the same with and without a stroke.
  const minGap = fontSize * constants.radicalVerticalGap;
  const excess = Math.max(
    0,
    Layout.vsize(surd) -
      (radicand.height + radicand.depth + minGap + thickness) +
      Layout.glyphStrokeForContext(context),
  );
  const gap =
    context.renderMode === RenderMode.Dynamic
      ? // In dynamic mode, the radicand is padded to the cursor's height and
        // depth, so its bottom is about as deep as a descender, whether or not
        // it has one. Put all of the excess in the gap so the bottom of the
        // surd lines up with the bottom of the radicand. Nested roots then all
        // end at the same depth, and typing a letter with a descender doesn't
        // move the surd.
        minGap + excess
      : // In static mode, split the excess evenly between the gap and the
        // space below the radicand, as TeX does (The TeXbook, Appendix G,
        // Rule 11) and MathML Core does
        // (https://w3c.github.io/mathml-core/#radicals-msqrt-mroot).
        minGap + excess / 2;

  const radicalWithRule = Layout.makeVBox(
    radicand.width,
    radicand,
    [Layout.makeKern(gap), stroke],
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

    const degreeBottomRaisePercent =
      constants.radicalDegreeBottomRaisePercent / 100;

    // OpenType follows TeX and is the default. MathML follows MathML Core.
    const algorithm =
      context.radicalDegreeAlgorithm ?? RadicalDegreeAlgorithm.OpenType;

    let beforeDegreeKern: Kern;
    switch (algorithm) {
      case RadicalDegreeAlgorithm.OpenType: {
        // Plain TeX's \root macro, as quoted in Ulrik Vieth's "OpenType Math
        // Illuminated", which maps its hard-coded values to the OpenType
        // constants:
        //
        //   \dimen@=\ht\z@ \advance\dimen@-\dp\z@
        //   \mkern5mu\raise.6\dimen@\copy\rootbox \mkern-10mu\box\z@
        //
        // \z@ is the whole radical box (surd, rule and radicand). The
        // degree's baseline is raised from the baseline by
        // RadicalDegreeBottomRaisePercent of the box's height minus its
        // depth, so the deeper the radicand, the lower the degree sits on the
        // surd.
        //
        // NOTE: This places the degree's baseline, not its bottom, so it
        // doesn't account for an index with a descender, but neither does TeX.
        const boxHeight = Math.max(
          Layout.getHeight(surd),
          radicalWithRule.height,
        );
        const boxDepth = Math.max(Layout.getDepth(surd), radicalWithRule.depth);
        degree.shift = -degreeBottomRaisePercent * (boxHeight - boxDepth);
        // \mkern5mu before the degree, i.e. RadicalKernBeforeDegree, but don't
        // let the degree stick out past the start of the root.
        beforeDegreeKern = Layout.makeKern(
          Math.max(
            fontSize * constants.radicalKernBeforeDegree,
            -afterDegreeKern.size - degree.width,
          ),
        );
        break;
      }
      case RadicalDegreeAlgorithm.MathML: {
        // MathML Core: raise the degree's baseline from the surd's bottom by
        // RadicalDegreeBottomRaisePercent of the surd's height plus depth.
        // https://w3c.github.io/mathml-core/#root-with-index
        degree.shift =
          shift + surd.depth - degreeBottomRaisePercent * Layout.vsize(surd);
        beforeDegreeKern = Layout.makeKern(
          Math.max(0, -afterDegreeKern.size - degree.width),
        );
        break;
      }
      default:
        throw new UnreachableCaseError(algorithm);
    }

    // The raise above can leave the degree's ink overlapping the surd's,
    // mostly on small surds: for example the tick on STIX Two Math's surd, or
    // the diagonal of Latin Modern Math's under a wide degree like "123".
    // Raise the degree just enough to leave half a rule thickness between it
    // and the surd's outline beneath it. Degrees that already clear the surd,
    // as on most large surds, don't move, and nothing moves horizontally.
    const clearance = degreeClearance(
      degree,
      beforeDegreeKern.size,
      degree.shift,
      surd,
      beforeDegreeKern.size + degree.width + afterDegreeKern.size,
      surd.shift,
      thickness / 2,
    );
    degree.shift -= clearance;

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
