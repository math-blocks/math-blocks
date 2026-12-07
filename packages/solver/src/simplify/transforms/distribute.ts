import * as Semantic from '@math-blocks/semantic';

import { cloneNode } from '../../node-utils';
import { choice, guard, named, seq, tryS } from '../../rewrite/combinators';
import { add, mul, neg, rest, bind } from '../../rewrite/pattern';
import { rule } from '../../rewrite/rule';
import { fromRule, toRule } from '../../rewrite/trace';
import { atArg, atTerm } from '../../rewrite/traversals';
import type { Rule, Strategy } from '../../rewrite/types';
import { StepKind, type NodeLink } from '../../types';
import { multiplyMonomials } from '../util';

const { NodeType } = Semantic;

type Node = Semantic.types.Node;

/** `-(a + b) -> -1(a + b)` */
const negationIsMultiplyingByNegativeOne = rule({
  id: 'negation-is-multiplying-by-negative-one',
  purpose: 'transform',
  kind: StepKind.NegationIsMultiplyingByNegativeOne,
  message: 'negation is the same as multiplying by negative one',
  match: neg(add(rest('terms'))),
  replace: (_bindings, { node }) =>
    Semantic.builders.mul(
      [Semantic.builders.number('-1'), (node as Semantic.types.Neg).arg],
      true,
    ),
});

/** `a - b -> a + -b`, for one term of a sum. */
const subtractionIsAddingInverse = rule({
  id: 'subtraction-is-adding-inverse',
  purpose: 'transform',
  kind: StepKind.SubtractionIsAddingInverse,
  message: 'subtraction is the same as adding the inverse',
  match: neg(bind('arg'), { subtraction: true }),
  replace: neg(bind('arg')),
});

/** `a + -b -> a - b`, for one term of a sum. */
const addingInverseIsSubtraction = rule({
  id: 'adding-inverse-is-subtraction',
  purpose: 'transform',
  kind: StepKind.AddingInverseIsSubtraction,
  message: 'adding the inverse is the same as subtraction',
  match: neg(bind('arg'), { subtraction: false }),
  replace: neg(bind('arg'), { subtraction: true }),
});

/**
 * Multiplies each term of `terms` by its own copy of `factor`, so that no
 * two nodes in the result share an id. Each term keeps its id, and is linked
 * to itself so that it gets a colour of its own, like the factor's copies.
 *
 * @param terms The terms of the sum.
 * @param factor The factor to multiply each term by.
 * @param factorFirst Whether the factor goes before each term.
 * @returns The new sum and the step's links.
 */
const multiplyTerms = (
  terms: readonly Node[],
  factor: Node,
  factorFirst: boolean,
): { readonly after: Node; readonly links: readonly NodeLink[] } => {
  const links: NodeLink[] = [];
  const after = Semantic.builders.add(
    terms.map((term) => {
      links.push([term.id, term.id]);
      const copy = cloneNode(factor, links);
      return Semantic.builders.mul(
        factorFirst ? [copy, term] : [term, copy],
        true,
      );
    }),
  );
  return { after, links };
};

/** `(a + b)c -> ac + bc` */
const multiplyEachTermLeft = rule({
  id: 'multiply-each-term-left',
  purpose: 'expand',
  kind: StepKind.MultiplyEachTerm,
  message: 'multiply each term',
  match: mul(add(rest('terms')), bind('factor')),
  replace: ({ terms, factor }) => ({
    ...multiplyTerms(terms, factor, false),
    substeps: [],
  }),
});

/** `a(b + c) -> ab + ac` */
const multiplyEachTermRight = rule({
  id: 'multiply-each-term-right',
  purpose: 'expand',
  kind: StepKind.MultiplyEachTerm,
  message: 'multiply each term',
  match: mul(bind('factor'), add(rest('terms'))),
  replace: ({ terms, factor }) => ({
    ...multiplyTerms(terms, factor, true),
    substeps: [],
  }),
});

const isNeg = (node: Node): boolean => node.type === NodeType.Neg;

// The product of `a` and `b`, or `undefined` if it's written the same way as
// `node`, so that no step changes nothing.
const productOf = (a: Node, b: Node, node: Node): Node | undefined => {
  const after = multiplyMonomials(a, b);
  return Semantic.util.deepEquals(node, after) ? undefined : after;
};

/** `(-2x)(-3y) -> 6xy` */
const multiplyingTwoNegatives = rule({
  id: 'multiplying-two-negatives',
  purpose: 'simplify',
  kind: StepKind.MultiplyingTwoNegativesIsPositive,
  message: 'multiplying two negatives is a positive',
  match: mul(bind('a'), bind('b')),
  condition: ({ a, b }) => isNeg(a) && isNeg(b),
  replace: ({ a, b }, { node }) => productOf(a, b, node),
});

/** `(-2x)(3y) -> -6xy` */
const multiplyingNegativeByPositive = rule({
  id: 'multiplying-negative-by-positive',
  purpose: 'simplify',
  kind: StepKind.MultiplyingNegativeByPositiveIsNegative,
  message: 'multiplying a negative by a positive is negative',
  match: mul(bind('a'), bind('b')),
  condition: ({ a, b }) => isNeg(a) !== isNeg(b),
  replace: ({ a, b }, { node }) => productOf(a, b, node),
});

/** `(2x)(3y) -> 6xy` */
const multiplyingMonomials = rule({
  id: 'multiply-monomials',
  purpose: 'simplify',
  kind: StepKind.MultiplyMonomials,
  message: 'multiply monomials',
  match: mul(bind('a'), bind('b')),
  condition: ({ a, b }) => !isNeg(a) && !isNeg(b),
  replace: ({ a, b }, { node }) => productOf(a, b, node),
});

const multiplyProduct: Strategy = choice(
  fromRule(multiplyingTwoNegatives),
  fromRule(multiplyingNegativeByPositive),
  fromRule(multiplyingMonomials),
);

// Whether `term` can be distributed: a negated sum, or a product of two
// factors one of which is a sum.
const canDistribute = (term: Node): boolean => {
  if (term.type === NodeType.Neg) {
    return term.arg.type === NodeType.Add;
  }
  return (
    term.type === NodeType.Mul &&
    term.args.length === 2 &&
    term.args.some((arg) => arg.type === NodeType.Add)
  );
};

// The terms of the sum in the product `node`, the left factor if it's a sum,
// otherwise the right one.
const sumFactorIndex = (node: Node): number =>
  node.type === NodeType.Mul && node.args[0].type === NodeType.Add ? 0 : 1;

const termCount = (node: Node): number => Semantic.util.getTerms(node).length;

/**
 * Applies `strategy` to each term of a sum, left to right.
 *
 * @param strategy The strategy, which must keep each term a single term.
 * @returns The strategy.
 */
const eachTerm =
  (strategy: Strategy): Strategy =>
  (node, context) =>
    seq(...Semantic.util.getTerms(node).map((_, i) => atTerm(i, strategy)))(
      node,
      context,
    );

/**
 * Distributes term `index` of the node, as a sequence of small steps:
 *
 * 1. negation is the same as multiplying by negative one, for `-(a + b)`
 * 2. subtraction is the same as adding the inverse, for each subtraction in
 *    the sum being distributed over
 * 3. multiply each term, which splices the new terms into the sum
 * 4. multiply out each new term, e.g. `(-1)(-b) -> b`
 * 5. adding the inverse is the same as subtraction, for each new term after
 *    the first term of the whole sum
 *
 * @param index The term to distribute. It must be one that `canDistribute`.
 * @returns The strategy.
 */
const distributeTerm =
  (index: number): Strategy =>
  (node, context) => {
    const term = Semantic.util.getTerms(node)[index];
    const negated = term.type === NodeType.Neg;
    // After step 1, `-(a + b)` is `-1(a + b)`, with the sum on the right.
    const sumIndex = negated ? 1 : sumFactorIndex(term);
    const sum = negated
      ? term.arg
      : (term as Semantic.types.Mul).args[sumIndex];
    const newTerms = termCount(sum);
    const newIndices = Array.from({ length: newTerms }, (_, i) => index + i);
    return seq(
      negated
        ? atTerm(index, fromRule(negationIsMultiplyingByNegativeOne))
        : seq(),
      atTerm(
        index,
        atArg(sumIndex, eachTerm(tryS(fromRule(subtractionIsAddingInverse)))),
      ),
      atTerm(
        index,
        choice(fromRule(multiplyEachTermLeft), fromRule(multiplyEachTermRight)),
      ),
      // A product that becomes a sum, such as `1(1 + x) -> 1 + x`, stays one
      // term, so the new terms keep their places.
      ...newIndices.map((i) =>
        atTerm(i, tryS(multiplyProduct), { splice: false }),
      ),
      ...newIndices
        .filter((i) => i > 0)
        .map((i) => atTerm(i, tryS(fromRule(addingInverseIsSubtraction)))),
    )(node, context);
  };

/**
 * Distributes the first term of the node that can be distributed, as one
 * step whose substeps are the small steps of `distributeTerm`.
 */
const distributeStrategy: Strategy = guard(
  (node, context) => {
    // Checking for a term to distribute first is cheaper than `isNumeric`,
    // which walks the whole expression, and most nodes have none.
    if (
      !Semantic.util.getTerms(node).some(canDistribute) ||
      !Semantic.util.isNumeric(node)
    ) {
      return false;
    }
    // The parent handles the distribution in this case to ensure that
    // 1 + 2(x + 1) -> 1 + 2x + 2 instead of 1 + (2x + 2).  Drop parens
    // would eliminate the parentheses but it's not normally how a human
    // would show their work.
    const parent = context.path[context.path.length - 1];
    return !(
      (node.type === NodeType.Mul || node.type === NodeType.Neg) &&
      parent?.type === NodeType.Add
    );
  },
  (node, context) => {
    // Only distribute one term at a time.
    const index = Semantic.util.getTerms(node).findIndex(canDistribute);
    return index === -1
      ? []
      : named(
          StepKind.Distribute,
          'distribute',
          distributeTerm(index),
        )(node, context);
  },
);

/**
 * Distributes `a(b + c + ...)` to `ab + ac + ...`, also for `-(a + b)` and
 * `(a + b)c`. A product or negation that is a term of a sum is left to the
 * sum, so that the new terms become terms of that sum.
 *
 * The step's substeps come from the small rules in this module (see
 * `distributeTerm`).
 */
export const distribute: Rule = toRule(
  'distribute',
  'expand',
  distributeStrategy,
);
