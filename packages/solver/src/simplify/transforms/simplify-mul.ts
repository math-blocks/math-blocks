import * as Semantic from '@math-blocks/semantic';

import { mul, rest } from '../../rewrite/pattern';
import { rule } from '../../rewrite/rule';
import { StepKind } from '../../types';
import { isNegative } from '../util';

const { NodeType } = Semantic;

/**
 * Moves the signs of a product's factors to the front and drops factors of
 * one, e.g. `(a)(b)(-c) -> -abc`, `(-a)(-b) -> ab` and `1x -> x`.
 *
 * This rule should be tried before the other rules for products, so that
 * they don't have to handle as many cases.
 *
 * In specific situations where the negative is at the start and there's only
 * one negative we can and should elide the step.  The reason for eliding it
 * is that the resulting editor AST produced by editor-printer is the same for
 * both.
 * (-a)(b)(c) -> -abc (elide)
 * -(1 / 6) * 6 -> -(1 / 6 * 6) (elide)
 *
 * It leaves alone a product with a sum as a factor, and one with a zero
 * factor, which `mul-by-zero-is-zero` handles, so that `0 * -1` becomes `0`,
 * not `-0`.
 */
export const simplifyMul = rule({
  id: 'simplify-mul',
  purpose: 'simplify',
  kind: StepKind.SimplifyMultiplication,
  message: 'simplify multiplication',
  match: mul(rest('factors')),
  condition: ({ factors }) =>
    // This seems like a weird exception to have on this rule.
    !factors.some((f) => f.type === NodeType.Add),
  replace: ({ factors }, { node }) => {
    const unsigned = factors.map((f) => (f.type === NodeType.Neg ? f.arg : f));

    const zero = Semantic.builders.number('0');
    if (unsigned.some((f) => Semantic.util.deepEquals(zero, f))) {
      return undefined;
    }

    const one = Semantic.builders.number('1');
    const newFactors = unsigned.filter(
      (f) => !Semantic.util.deepEquals(one, f),
    );

    const changed =
      factors.some((f) => f.type === NodeType.Neg) ||
      newFactors.length < unsigned.length;
    if (!changed) {
      return undefined;
    }

    const newProd = Semantic.builders.mul(
      newFactors,
      (node as Semantic.types.Mul).implicit,
    );
    return isNegative(node) ? Semantic.builders.neg(newProd, false) : newProd;
  },
});
