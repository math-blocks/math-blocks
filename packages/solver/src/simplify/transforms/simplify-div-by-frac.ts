import * as Semantic from '@math-blocks/semantic';

import { div, bind } from '../../rewrite/pattern';
import { rule } from '../../rewrite/rule';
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

/**
 * `\frac{a}{\frac{b}{c}} -> a(\frac{c}{b})`, also when the denominator is
 * a negated fraction.
 */
export const simplifyDivByFrac = rule({
  id: 'simplify-div-by-frac',
  purpose: 'simplify',
  kind: StepKind.DividingByFractionIsMultiplyingByReciprocal,
  message: 'dividing by a fraction is the same as multiplyin by the reciprocal',
  match: div(bind('numerator'), bind('denominator')),
  replace: ({ numerator, denominator }) => {
    const reciprocal = getReciprocal(denominator);
    return reciprocal
      ? Semantic.builders.mul([numerator, reciprocal], true /* implicit */)
      : undefined;
  },
});
