import * as Semantic from '@math-blocks/semantic';

import { mul, rest } from '../../rewrite/pattern';
import { rule } from '../../rewrite/rule';
import { StepKind, type DraftStep } from '../../types';
import { isNegative } from '../util';

const { NodeType } = Semantic;

type Node = Semantic.types.Node;

const one = Semantic.builders.number('1');
const zero = Semantic.builders.number('0');

const unsign = (factor: Node): Node =>
  factor.type === NodeType.Neg ? factor.arg : factor;

/**
 * Pairs up the negative factors from the left. When there's an odd number of
 * them, the last one is left over.
 *
 * @param negatives The indices of the negative factors, in order.
 * @returns The pairs and the index left over, if any.
 */
const pairNegatives = (
  negatives: readonly number[],
): {
  readonly pairs: readonly (readonly [number, number])[];
  readonly leftOver: number | undefined;
} => {
  const pairs: [number, number][] = [];
  for (let i = 0; i + 1 < negatives.length; i += 2) {
    pairs.push([negatives[i], negatives[i + 1]]);
  }
  const leftOver =
    negatives.length % 2 === 1 ? negatives[negatives.length - 1] : undefined;
  return { pairs, leftOver };
};

/**
 * The steps from `node` to `after`: multiply each pair of negative factors,
 * then multiply the negative left over, if any, by the rest, then drop the
 * factors of one. Leaves them out (returns `[]`) when a factor's sign isn't
 * just a `Neg` around it, such as `-(-a)`, since then the steps wouldn't
 * add up to `after`.
 */
const substepsOf = (
  node: Semantic.types.Mul,
  after: Node,
): readonly DraftStep[] => {
  const factors = node.args;
  if (factors.some((f) => isNegative(f) !== (f.type === NodeType.Neg))) {
    return [];
  }
  const negatives = factors
    .map((f, i) => (f.type === NodeType.Neg ? i : -1))
    .filter((i) => i >= 0);
  const { pairs, leftOver } = pairNegatives(negatives);

  const steps: DraftStep[] = [];
  let current: Node = node;
  const currentFactors = [...factors];
  for (const [i, j] of pairs) {
    currentFactors[i] = unsign(currentFactors[i]);
    currentFactors[j] = unsign(currentFactors[j]);
    const next = Semantic.builders.mul([...currentFactors], node.implicit);
    steps.push({
      kind: StepKind.MultiplyingTwoNegativesIsPositive,
      message: 'multiplying two negatives is a positive',
      before: current,
      after: next,
      substeps: [],
    });
    current = next;
  }

  const hasOnes = factors.some((f) => Semantic.util.deepEquals(one, unsign(f)));

  if (leftOver !== undefined) {
    currentFactors[leftOver] = unsign(currentFactors[leftOver]);
    const next = hasOnes
      ? Semantic.builders.neg(
          Semantic.builders.mul([...currentFactors], node.implicit),
          false,
        )
      : after;
    steps.push({
      kind: StepKind.MultiplyingNegativeByPositiveIsNegative,
      message: 'multiplying a negative by a positive is negative',
      before: current,
      after: next,
      substeps: [],
    });
    current = next;
  }

  if (hasOnes) {
    steps.push({
      kind: StepKind.DropMultiplyingByOne,
      message: 'drop multiplying by one',
      before: current,
      after,
      substeps: [],
    });
  } else if (steps.length > 0) {
    // Without ones to drop, the last step ends at `after` itself.
    const last = steps[steps.length - 1];
    steps[steps.length - 1] = { ...last, after };
  }

  return steps;
};

/**
 * Moves the signs of a product's factors to the front and drops factors of
 * one, e.g. `(a)(b)(-c) -> -abc`, `(-a)(-b) -> ab` and `1x -> x`.
 *
 * Its substeps multiply each pair of negative factors, then the negative
 * left over by the rest, then drop the factors of one, e.g.
 * `(-a)(-b)(-c)(1) -> (a)(b)(-c)(1) -> -(a)(b)(c)(1) -> -abc`.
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
    const unsigned = factors.map(unsign);

    if (unsigned.some((f) => Semantic.util.deepEquals(zero, f))) {
      return undefined;
    }

    const newFactors = unsigned.filter(
      (f) => !Semantic.util.deepEquals(one, f),
    );

    const changed =
      factors.some((f) => f.type === NodeType.Neg) ||
      newFactors.length < unsigned.length;
    if (!changed) {
      return undefined;
    }

    const product = node as Semantic.types.Mul;
    const newProd = Semantic.builders.mul(newFactors, product.implicit);
    const after = isNegative(node)
      ? Semantic.builders.neg(newProd, false)
      : newProd;
    return { after, substeps: substepsOf(product, after) };
  },
});
