import * as Semantic from '@math-blocks/semantic';

import { mul, rest } from '../../rewrite/pattern';
import { rule } from '../../rewrite/rule';
import { StepKind } from '../../types';
import { isNegative, isNegativeLeadingFactor } from '../util';

const { NodeType } = Semantic;

/**
 * The factors of `node` with their signs removed.  A product inside a
 * negation is split into its factors, e.g. `-(0.5x) -> [0.5, x]`, so that
 * `(-2)(-0.5x)` becomes `2 * 0.5 * x`, which the other rules can simplify
 * to `x`, rather than `2(0.5x)`, which they can't.
 */
const unsignedFactors = (
  node: Semantic.types.Node,
  inNeg: boolean,
): Semantic.types.Node[] => {
  if (node.type === NodeType.Neg) {
    return unsignedFactors(node.arg, true);
  }
  if (inNeg && node.type === NodeType.Mul) {
    return node.args.flatMap((arg) => unsignedFactors(arg, true));
  }
  return [node];
};

/**
 * Moves the signs of a product's factors to the front and drops factors of
 * one, e.g. `(a)(b)(-c) -> -abc`, `(-a)(-b) -> ab` and `1x -> x`.
 *
 * A negated factor that's itself a product is split into its factors, e.g.
 * `(-2)(-0.5x) -> 2*0.5*x`, so that the other rules can multiply the numbers
 * together. A nested product, `2(0.5x)`, is left alone by every rule. The
 * split adds factors, which counts as a change even when no sign moves.
 *
 * This rule should be tried before the other rules for products, so that
 * they don't have to handle as many cases.
 *
 * It leaves alone a product whose only negative factor is the first one and
 * that has no factors of one, e.g. `(-3.5)(x)`, which is how a negative
 * coefficient is usually parsed. Moving the sign out, to `-(3.5x)`, would
 * print the same, `-3.5x`, so the step wouldn't change how the math is
 * written. For a product like `(-2)(3)` it would, to `-(2)(3)`, but that
 * isn't any simpler. The other rules for products handle a negative first
 * factor.
 *
 * It leaves alone a product with a sum as a factor, and one with a zero
 * factor, which `mul-by-zero-is-zero` handles, so that `0 * -1` becomes `0`,
 * not `-0`.
 */
export const simplifyMul = rule({
  id: 'simplify-mul',
  purpose: 'simplify',
  kind: StepKind.SimplifyMultiplication,
  match: mul(rest('factors')),
  condition: ({ factors }) =>
    // This seems like a weird exception to have on this rule.
    !factors.some((f) => f.type === NodeType.Add),
  replace: ({ factors }, { node }) => {
    const unsigned = factors.flatMap((f) => unsignedFactors(f, false));

    const zero = Semantic.builders.number('0');
    if (unsigned.some((f) => Semantic.util.deepEquals(zero, f))) {
      return undefined;
    }

    const one = Semantic.builders.number('1');
    const newFactors = unsigned.filter(
      (f) => !Semantic.util.deepEquals(one, f),
    );

    // A lone negative first factor stays where it is, so it doesn't count
    // as a change.
    const droppedOnes = newFactors.length < unsigned.length;
    const changed =
      droppedOnes ||
      newFactors.length > factors.length ||
      (factors.some((f) => f.type === NodeType.Neg) &&
        !isNegativeLeadingFactor(factors));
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
