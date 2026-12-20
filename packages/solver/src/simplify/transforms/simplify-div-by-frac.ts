import * as Semantic from '@math-blocks/semantic';

import { div, bind } from '../../rewrite/pattern';
import { rule } from '../../rewrite/rule';
import { nonZero } from '../../restrictions';
import { StepKind } from '../../types';

const getReciprocal = (
  node: Semantic.types.Node,
): Semantic.types.Node | undefined => {
  if (node.type === Semantic.NodeType.Neg) {
    const reciprocal = getReciprocal(node.arg);
    return reciprocal ? Semantic.builders.neg(reciprocal) : undefined;
  } else if (node.type === Semantic.NodeType.Div) {
    return Semantic.builders.div(node.args[1], node.args[0]);
  } else {
    return undefined;
  }
};

// The denominator of a fraction, under any signs.
const getDenominator = (node: Semantic.types.Node): Semantic.types.Node =>
  node.type === Semantic.NodeType.Neg
    ? getDenominator(node.arg)
    : node.type === Semantic.NodeType.Div
      ? node.args[1]
      : Semantic.builders.number('1');

/**
 * `\frac{a}{\frac{b}{c}} -> a(\frac{c}{b})`, also when the denominator is
 * a negated fraction.  The step assumes `c \neq 0`, since `\frac{b}{c}` is
 * undefined there but `\frac{c}{b}` isn't.
 */
export const simplifyDivByFrac = rule({
  id: 'simplify-div-by-frac',
  purpose: 'simplify',
  kind: StepKind.DividingByFractionIsMultiplyingByReciprocal,
  match: div(bind('numerator'), bind('denominator')),
  replace: ({ numerator, denominator }) => {
    const reciprocal = getReciprocal(denominator);
    return reciprocal
      ? {
          after: Semantic.builders.mul(
            [numerator, reciprocal],
            true /* implicit */,
          ),
          substeps: [],
          restrictions: nonZero([getDenominator(denominator)]),
        }
      : undefined;
  },
});
