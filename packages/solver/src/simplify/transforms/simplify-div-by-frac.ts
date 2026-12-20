import * as Semantic from '@math-blocks/semantic';

import { div, bind } from '../../rewrite/pattern';
import { rule } from '../../rewrite/rule';
import { nonZero } from '../../restrictions';
import { StepKind } from '../../types';

/**
 * The reciprocal of a fraction, under any signs, and the fraction's
 * denominator, or `undefined` if `node` isn't a fraction.
 */
const getReciprocal = (
  node: Semantic.types.Node,
):
  | {
      readonly reciprocal: Semantic.types.Node;
      readonly denominator: Semantic.types.Node;
    }
  | undefined => {
  if (node.type === Semantic.NodeType.Neg) {
    const inner = getReciprocal(node.arg);
    return (
      inner && { ...inner, reciprocal: Semantic.builders.neg(inner.reciprocal) }
    );
  } else if (node.type === Semantic.NodeType.Div) {
    return {
      reciprocal: Semantic.builders.div(node.args[1], node.args[0]),
      denominator: node.args[1],
    };
  } else {
    return undefined;
  }
};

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
    const found = getReciprocal(denominator);
    return found
      ? {
          after: Semantic.builders.mul(
            [numerator, found.reciprocal],
            true /* implicit */,
          ),
          substeps: [],
          restrictions: nonZero([found.denominator]),
        }
      : undefined;
  },
});
