import * as Semantic from '@math-blocks/semantic';

import { div, mul, rest, bind } from '../../rewrite/pattern';
import { rule } from '../../rewrite/rule';
import { StepKind } from '../../types';

const { NodeType } = Semantic;

/**
 * `\frac{a}{b} \cdot c \cdot \frac{d}{e} -> \frac{acd}{be}`
 *
 * It multiplies every fraction in the product in one step.
 */
// TODO(#1230): Don't multiply (3/2)(n) to 3n/2
export const mulFraction = rule({
  id: 'mul-fraction',
  purpose: 'simplify',
  // TODO: customize the message depending on whether there are one or more
  // factors that are fractions.
  kind: StepKind.MultiplyFractions,
  message: 'multiply fraction(s)',
  match: mul(
    rest('before'),
    div(bind('numerator'), bind('denominator')),
    rest('after'),
  ),
  replace: (_bindings, { node }) => {
    const numFactors: Semantic.types.Node[] = [];
    const denFactors: Semantic.types.Node[] = [];
    for (const factor of Semantic.util.getFactors(node)) {
      if (factor.type === NodeType.Div) {
        const [num, den] = factor.args;
        numFactors.push(...Semantic.util.getFactors(num));
        denFactors.push(...Semantic.util.getFactors(den));
      } else {
        numFactors.push(factor);
      }
    }
    return Semantic.builders.div(
      Semantic.builders.mul(numFactors, true),
      Semantic.builders.mul(denFactors, true),
    );
  },
});
