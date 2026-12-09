import * as Semantic from '@math-blocks/semantic';

import { mul, rest } from '../../rewrite/pattern';
import { rule } from '../../rewrite/rule';
import { StepKind, type DraftStep } from '../../types';
import { isNegative, isNegativeLeadingFactor } from '../util';

const { NodeType } = Semantic;

type Node = Semantic.types.Node;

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
 * factors of one. A lone negative first factor gets no step of its own,
 * since moving its sign out doesn't change how the product is written.
 *
 * @param node The product.
 * @param after What `simplifyMul` rewrites it to.
 * @returns The steps, or none when a factor's sign isn't just a `Neg` around
 *   a factor that isn't a product, such as `-(-a)` or `-(0.5x)`, since then
 *   they wouldn't add up to `after`.
 */
const substepsOf = (
  node: Semantic.types.Mul,
  after: Node,
): readonly DraftStep[] => {
  const factors = node.args;
  if (
    factors.some(
      (f) =>
        isNegative(f) !== (f.type === NodeType.Neg) ||
        (f.type === NodeType.Neg && f.arg.type === NodeType.Mul),
    )
  ) {
    return [];
  }
  const negatives = factors
    .map((f, i) => (f.type === NodeType.Neg ? i : -1))
    .filter((i) => i >= 0);
  const { pairs, leftOver } = pairNegatives(negatives);
  const one = Semantic.builders.number('1');
  const hasOnes = factors.some((f) => Semantic.util.deepEquals(one, unsign(f)));

  // Each stage is a step's kind and what the product is after it. The last
  // stage ends at `after` itself, so the steps chain from `node` to `after`.
  const stages: { kind: StepKind; build: () => Node }[] = [];
  const currentFactors = [...factors];
  for (const [i, j] of pairs) {
    currentFactors[i] = unsign(currentFactors[i]);
    currentFactors[j] = unsign(currentFactors[j]);
    const snapshot = [...currentFactors];
    stages.push({
      kind: StepKind.MultiplyingTwoNegativesIsPositive,
      build: () => Semantic.builders.mul(snapshot, node.implicit),
    });
  }
  if (leftOver !== undefined && leftOver > 0) {
    currentFactors[leftOver] = unsign(currentFactors[leftOver]);
    const snapshot = [...currentFactors];
    stages.push({
      kind: StepKind.MultiplyingNegativeByPositiveIsNegative,
      build: () =>
        Semantic.builders.neg(
          Semantic.builders.mul(snapshot, node.implicit),
          false,
        ),
    });
  }
  if (hasOnes) {
    stages.push({ kind: StepKind.DropMultiplyingByOne, build: () => after });
  }

  const steps: DraftStep[] = [];
  let current: Node = node;
  stages.forEach((stage, index) => {
    const next = index === stages.length - 1 ? after : stage.build();
    // TypeScript can't check this assignment because the `Step` union has
    // too many members to match `kind` against. Every kind used here is a
    // plain step kind, with exactly these fields.
    steps.push({
      kind: stage.kind,
      before: current,
      after: next,
      substeps: [],
    } as unknown as DraftStep);
    current = next;
  });

  return steps;
};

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
 * Its substeps multiply each pair of negative factors, then the negative
 * left over by the rest, then drop the factors of one, e.g.
 * `(-a)(-b)(-c)(1) -> (a)(b)(-c)(1) -> -(a)(b)(c)(1) -> -abc`.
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
  // A product that only needs one change, such as `1x -> x`, gets that
  // change's step, e.g. "drop multiplying by one", instead of a "simplify
  // multiplication" step with one substep.
  inlineSingleSubstep: true,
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

    const product = node as Semantic.types.Mul;
    const newProd = Semantic.builders.mul(newFactors, product.implicit);
    const after = isNegative(node)
      ? Semantic.builders.neg(newProd, false)
      : newProd;
    return { after, substeps: substepsOf(product, after) };
  },
});
