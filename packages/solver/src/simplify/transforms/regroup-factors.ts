import { types, builders, util, NodeType } from '@math-blocks/semantic';

import { mul, rest } from '../../rewrite/pattern';
import { rule } from '../../rewrite/rule';
import { StepKind } from '../../types';

const isProduct = (node: types.Node): node is types.Mul =>
  node.type === NodeType.Mul;

/**
 * Writes a product of products as one product, with the rational numbers
 * first, so that they can be multiplied together and the other factors
 * combined, e.g.
 * `(2x)(3x) -> (2)(3)xx` or `(2\sqrt{3})(5\sqrt{6}) -> (2)(5)\sqrt{3}\sqrt{6}`.
 *
 * It leaves products of numbers to `eval-mul`.
 */
export const regroupFactors = rule({
  id: 'regroup-factors',
  purpose: 'simplify',
  kind: StepKind.RegroupFactors,
  match: mul(rest('factors')),
  condition: ({ factors }, { node }) =>
    factors.some(isProduct) && !util.isRational(node),
  replace: (_bindings, { node }) => {
    const factors = util
      .getFactors(node)
      .flatMap((factor) => (isProduct(factor) ? factor.args : [factor]));
    return builders.mul(
      [
        ...factors.filter(util.isRational),
        ...factors.filter((factor) => !util.isRational(factor)),
      ],
      true,
    );
  },
});
