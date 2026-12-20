/**
 * Restrictions on a step's variables (see `Step.restrictions`): the points a
 * step drops from the domain, such as `x = 0` when `\frac{x}{x}` becomes `1`.
 */
import * as Semantic from '@math-blocks/semantic';

import { getNodes } from './node-utils';

type Node = Semantic.types.Node;
type Neq = Semantic.types.Neq;

const unwrap = (node: Node): Node =>
  node.type === Semantic.NodeType.Parens ||
  (node.type === Semantic.NodeType.Neg && !node.subtraction)
    ? unwrap(node.arg)
    : node;

/**
 * The value of a node made only of numbers, or `undefined` if it has a
 * variable or `evalNode` can't evaluate it, e.g. a power or a division by
 * zero.
 */
export const numericValue = (node: Node): number | undefined => {
  if (!Semantic.util.isRational(node)) {
    return undefined;
  }
  try {
    return Semantic.util.evalNode(node).valueOf();
  } catch {
    // E.g. a power, which `evalNode` can't evaluate yet.
    return undefined;
  }
};

/**
 * Factors that are zero exactly where `node` is zero or undefined, without
 * signs or parentheses: a product gives its factors, a fraction its
 * numerator's and its denominator's, and a power its base's.  So `-2x^3(y +
 * 1)` gives `x` and `y + 1`, and `\frac{x}{y}` gives `x` and `y`.  A
 * nonzero number gives none.
 */
const vanishingFactors = (node: Node): Node[] => {
  const inner = unwrap(node);
  const value = numericValue(inner);
  if (value !== undefined) {
    return value === 0 ? [inner] : [];
  }
  switch (inner.type) {
    case Semantic.NodeType.Mul:
      return inner.args.flatMap(vanishingFactors);
    case Semantic.NodeType.Div:
      return inner.args.flatMap(vanishingFactors);
    case Semantic.NodeType.Power:
      // `x^0` is 1 everywhere `x` is defined.
      return numericValue(inner.exp) === 0
        ? undefinedFactors(inner.base)
        : vanishingFactors(inner.base);
    default:
      return [inner, ...undefinedFactors(inner)];
  }
};

/**
 * Factors that are zero exactly where `node` is undefined: the
 * `vanishingFactors` of each denominator in it, and of each base raised to
 * a negative power.  So `x + \frac{1}{y - 1}` gives `y - 1`.
 */
const undefinedFactors = (node: Node): Node[] =>
  getNodes(node).flatMap((n): Node[] => {
    if (n.type === Semantic.NodeType.Div) {
      return vanishingFactors(n.args[1]);
    }
    if (n.type === Semantic.NodeType.Power) {
      const exp = numericValue(n.exp);
      return exp !== undefined && exp < 0 ? vanishingFactors(n.base) : [];
    }
    return [];
  });

const notZero = (factors: readonly Node[]): Neq[] =>
  dedupe(
    factors.map((factor) =>
      Semantic.builders.neq([factor, Semantic.builders.number('0')]),
    ),
  );

/** Leaves out restrictions that are the same as an earlier one. */
export const dedupe = (restrictions: readonly Neq[]): Neq[] =>
  restrictions.filter(
    (r, i) =>
      !restrictions
        .slice(0, i)
        .some((earlier) => Semantic.util.deepEquals(earlier, r)),
  );

/**
 * The restrictions that say each of `nodes` is defined and isn't zero,
 * written in terms of their factors: `2x^2` gives `x \neq 0`, `(x + 1)y`
 * gives `x + 1 \neq 0` and `y \neq 0`, and `\frac{x}{y}` gives `x \neq 0`
 * and `y \neq 0`.  A nonzero number gives none.  A step that cancels a
 * factor assumes this of it.
 *
 * @param nodes The expressions that must be defined and nonzero.
 * @returns One `NotEquals` for each distinct factor that can be zero.
 */
export const nonZero = (nodes: readonly Node[]): Neq[] =>
  notZero(nodes.flatMap(vanishingFactors));

/**
 * The restrictions that say each of `nodes` is defined: each of its
 * denominators isn't zero.  A step that drops a node, such as `0 \cdot
 * \frac{1}{x} -> 0`, assumes this of it.
 *
 * @param nodes The expressions that must be defined.
 * @returns One `NotEquals` for each distinct factor of a denominator.
 */
export const defined = (nodes: readonly Node[]): Neq[] =>
  notZero(nodes.flatMap(undefinedFactors));

/**
 * A step's own restrictions together with its substeps', without repeats,
 * or `undefined` if there are none.
 */
export const collectRestrictions = (
  own: readonly Neq[] | undefined,
  substeps: readonly { readonly restrictions?: readonly Neq[] }[],
): readonly Neq[] | undefined => {
  const all = dedupe([
    ...(own ?? []),
    ...substeps.flatMap((step) => step.restrictions ?? []),
  ]);
  return all.length > 0 ? all : undefined;
};
