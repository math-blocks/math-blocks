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
  match: neg(bind('arg'), { subtraction: true }),
  replace: neg(bind('arg')),
});

/** `a + -b -> a - b`, for one term of a sum. */
const addingInverseIsSubtraction = rule({
  id: 'adding-inverse-is-subtraction',
  purpose: 'transform',
  kind: StepKind.AddingInverseIsSubtraction,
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
 * @param inBefore Whether a node of `factor` is in the step's `before`, so
 *   that its copies are linked to it. A product built to group several
 *   factors into one isn't.
 * @returns The new sum and the step's links.
 */
const multiplyTerms = (
  terms: readonly Node[],
  factor: Node,
  factorFirst: boolean,
  inBefore: (original: Node) => boolean = () => true,
): { readonly after: Node; readonly links: readonly NodeLink[] } => {
  const links: NodeLink[] = [];
  const after = Semantic.builders.add(
    terms.map((term) => {
      links.push([term.id, term.id]);
      const copy = cloneNode(factor, links, inBefore);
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
  match: mul(bind('factor'), add(rest('terms'))),
  replace: ({ terms, factor }) => ({
    ...multiplyTerms(terms, factor, true),
    substeps: [],
  }),
});

const isSum = (node: Node): boolean => node.type === NodeType.Add;

// Whether `factor` can be a factor of a tidy product other than its number:
// not a number, a fraction, a negation or a product, all of which the other
// rules for products rewrite first.
const isMonomialFactor = (factor: Node): boolean =>
  !Semantic.util.isRational(factor) &&
  factor.type !== NodeType.Div &&
  factor.type !== NodeType.Neg &&
  factor.type !== NodeType.Mul;

/**
 * Whether the other rules for products have nothing left to tidy in a
 * product of three or more factors: no number except the first factor, no
 * fraction, negation or product, and no repeated factor. The rules below leave other products
 * alone until they are tidy, because `multiplyMonomials` and
 * `collect-like-terms` expect a monomial's number to come first.
 *
 * @param factors The product's factors.
 * @returns Whether the product is tidy.
 */
const isTidyProduct = (factors: readonly Node[]): boolean =>
  factors.every(
    (factor, i) =>
      (i === 0
        ? Semantic.util.isRational(factor) || isMonomialFactor(factor)
        : isMonomialFactor(factor)) &&
      !factors
        .slice(i + 1)
        .some((other) => Semantic.util.deepEquals(factor, other)),
  );

// Whether `node`'s factors include the same factor twice, such as `xx`.
const hasRepeatedFactor = (node: Node): boolean => {
  const factors = Semantic.util.getFactors(
    node.type === NodeType.Neg ? node.arg : node,
  );
  return factors.some((factor, i) =>
    factors
      .slice(i + 1)
      .some((other) => Semantic.util.deepEquals(factor, other)),
  );
};

/**
 * Whether a sum is ready to be distributed over: none of its terms repeats
 * a factor. A term like `xx` is written as `x^2` first, so that
 * `6(xx - 3x - 10)` becomes `6(x^2 - 3x - 10)` before the 6 is distributed,
 * rather than `6xx - 18x - 60`.
 *
 * @param node A factor of a product.
 * @returns Whether it's a sum that's ready, or isn't a sum.
 */
const isTidySum = (node: Node): boolean =>
  !isSum(node) || !Semantic.util.getTerms(node).some(hasRepeatedFactor);

/**
 * `ab(c + d) -> (ab)c + (ab)d`, for a product of three or more factors, one
 * of which is a sum: the other factors are multiplied by each term together,
 * as one factor, so that the next substeps can multiply each new term out.
 */
const multiplyEachTermByFactors = rule({
  id: 'multiply-each-term-by-factors',
  purpose: 'expand',
  kind: StepKind.MultiplyEachTerm,
  match: mul(rest('before'), add(rest('terms')), rest('after')),
  condition: ({ before, after }, { node }) =>
    before.length + after.length >= 2 &&
    ![...before, ...after].some(isSum) &&
    isTidyProduct((node as Semantic.types.Mul).args),
  replace: ({ before, terms, after }) => {
    const factor = Semantic.builders.mul([...before, ...after], true);
    return {
      ...multiplyTerms(
        terms,
        factor,
        before.length > 0,
        (original) => original !== factor,
      ),
      substeps: [],
    };
  },
});

/**
 * `(a + b)(c + d)e -> (a(c + d) + b(c + d))e`: in a product of three or
 * more factors, two or more of which are sums, multiplies each term of the
 * first sum by the factor after it. The rest of the product is left alone
 * until the new sum has been expanded.
 */
const multiplyEachTermInProduct = rule({
  id: 'multiply-each-term-in-product',
  purpose: 'expand',
  kind: StepKind.MultiplyEachTerm,
  match: mul(rest('factors')),
  condition: ({ factors }) => firstOfSums(factors) !== -1,
  replace: ({ factors }) => {
    const index = firstOfSums(factors);
    const { after, links } = multiplyTerms(
      (factors[index] as Semantic.types.Add).args,
      factors[index + 1],
      false,
    );
    return {
      after: Semantic.builders.mul(
        [...factors.slice(0, index), after, ...factors.slice(index + 2)],
        true,
      ),
      links,
      substeps: [],
    };
  },
});

/**
 * Where `multiplyEachTermInProduct` starts in a product with these
 * factors: the first sum, if there are three or more factors, two or more
 * of them are sums and the product is tidy (see `isTidyProduct`), otherwise
 * -1.
 */
const firstOfSums = (factors: readonly Node[]): number =>
  factors.length > 2 &&
  factors.filter(isSum).length >= 2 &&
  isTidyProduct(factors) &&
  factors.every(isTidySum)
    ? factors.findIndex(isSum)
    : -1;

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
  match: mul(bind('a'), bind('b')),
  condition: ({ a, b }) => isNeg(a) && isNeg(b),
  replace: ({ a, b }, { node }) => productOf(a, b, node),
});

/** `(-2x)(3y) -> -6xy` */
const multiplyingNegativeByPositive = rule({
  id: 'multiplying-negative-by-positive',
  purpose: 'simplify',
  kind: StepKind.MultiplyingNegativeByPositiveIsNegative,
  match: mul(bind('a'), bind('b')),
  condition: ({ a, b }) => isNeg(a) !== isNeg(b),
  replace: ({ a, b }, { node }) => productOf(a, b, node),
});

/** `(2x)(3y) -> 6xy` */
const multiplyingMonomials = rule({
  id: 'multiply-monomials',
  purpose: 'simplify',
  kind: StepKind.MultiplyMonomials,
  match: mul(bind('a'), bind('b')),
  condition: ({ a, b }) => !isNeg(a) && !isNeg(b),
  replace: ({ a, b }, { node }) => productOf(a, b, node),
});

const multiplyProduct: Strategy = choice(
  fromRule(multiplyingTwoNegatives),
  fromRule(multiplyingNegativeByPositive),
  fromRule(multiplyingMonomials),
);

// Whether `term` can be distributed: a negated sum, a product of two factors
// one of which is a sum, or a product of more factors exactly one of which
// is a sum. A product of more factors with two or more sums is expanded one
// pair at a time instead (see `multiplySumsInProduct`).
const canDistribute = (term: Node): boolean => {
  if (term.type === NodeType.Neg) {
    return term.arg.type === NodeType.Add && isTidySum(term.arg);
  }
  if (term.type !== NodeType.Mul || !term.args.every(isTidySum)) {
    return false;
  }
  const sums = term.args.filter(isSum).length;
  return term.args.length === 2
    ? sums > 0
    : sums === 1 && isTidyProduct(term.args);
};

// The terms of the sum in the product `node`: the first factor that's a sum.
const sumFactorIndex = (node: Node): number =>
  node.type === NodeType.Mul ? node.args.findIndex(isSum) : 1;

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
        choice(
          fromRule(multiplyEachTermLeft),
          fromRule(multiplyEachTermRight),
          fromRule(multiplyEachTermByFactors),
        ),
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
      : named(StepKind.Distribute, distributeTerm(index), {
          // E.g. `a(a + b) -> aa + ab` only multiplies each term.
          inlineSingleSubstep: true,
        })(node, context);
  },
);

/**
 * Expands the first two factors of a product with two or more sums among
 * three or more factors, as one step, with small steps like
 * `distributeTerm`'s:
 *
 * 1. subtraction is the same as adding the inverse, for each subtraction in
 *    the first sum
 * 2. multiply each term of the first sum by the factor after it
 * 3. multiply out each new term
 * 4. adding the inverse is the same as subtraction, for each new term after
 *    the first
 *
 * For example, `(x + 1)(x + 2)(x + 3) -> (x(x + 2) + (x + 2))(x + 3)`. The
 * new sum is a factor of the product, not a term of a sum, so the next steps
 * expand and tidy it before the rest of the product is multiplied out.
 */
const multiplySumsInProduct: Strategy = guard(
  (node) =>
    node.type === NodeType.Mul &&
    firstOfSums(node.args) !== -1 &&
    Semantic.util.isNumeric(node),
  (node, context) => {
    const index = firstOfSums((node as Semantic.types.Mul).args);
    const newTerms = termCount((node as Semantic.types.Mul).args[index]);
    const newIndices = Array.from({ length: newTerms }, (_, i) => i);
    return named(
      StepKind.Distribute,
      seq(
        atArg(index, eachTerm(tryS(fromRule(subtractionIsAddingInverse)))),
        fromRule(multiplyEachTermInProduct),
        ...newIndices.map((i) =>
          atArg(index, atTerm(i, tryS(multiplyProduct), { splice: false })),
        ),
        ...newIndices
          .filter((i) => i > 0)
          .map((i) =>
            atArg(index, atTerm(i, tryS(fromRule(addingInverseIsSubtraction)))),
          ),
      ),
      { inlineSingleSubstep: true },
    )(node, context);
  },
);

/**
 * Distributes `a(b + c + ...)` to `ab + ac + ...`, also for `-(a + b)`,
 * `(a + b)c` and products of more factors such as `2x(x + 1)`. A product or
 * negation that is a term of a sum is left to the sum, so that the new terms
 * become terms of that sum. A product of three or more factors with two or
 * more sums, such as `2(x + 1)(x + 3)`, has its first sum multiplied by the
 * factor after it first.
 *
 * The step's substeps come from the small rules in this module (see
 * `distributeTerm` and `multiplySumsInProduct`).
 */
export const distribute: Rule = toRule(
  'distribute',
  'expand',
  choice(distributeStrategy, multiplySumsInProduct),
);
