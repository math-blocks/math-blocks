import type * as Semantic from '@math-blocks/semantic';

import { getChildren, getNodes } from '../node-utils';

/**
 * How big an expression is, for checking that rules tagged 'simplify' (see
 * `RulePurpose`) never make an expression bigger.  It has three parts, and
 * weights are compared part by part (see `compareWeights`):
 *
 * 1. How many times a variable appears.  Collecting like terms (`x + x ->
 *    2x`) and combining powers (`x \cdot x -> x^2`) both use the variable
 *    fewer times, even though they don't use fewer nodes.
 * 2. How many leaves (numbers, variables and constants) there are.
 *    Evaluating `2 \cdot 3 -> 6` uses fewer.
 * 3. How many nodes there are.  Dropping parentheses, `(x + 1) + 2 ->
 *    x + 1 + 2`, uses fewer.
 */
export type Weight = readonly [
  variables: number,
  leaves: number,
  nodes: number,
];

/**
 * @param node The expression to measure.
 * @returns How many variables, leaves and nodes `node` has, e.g. `[1, 2, 3]`
 *   for `x + 1`.
 */
export const weight = (node: Semantic.types.Node): Weight => {
  const nodes = getNodes(node);
  return [
    nodes.filter((n) => n.type === 'Identifier').length,
    nodes.filter((n) => getChildren(n).length === 0).length,
    nodes.length,
  ];
};

/**
 * Compares two weights part by part, so an earlier part outweighs every
 * later one.
 *
 * @param a The first weight.
 * @param b The second weight.
 * @returns A negative number if `a` is lighter than `b`, a positive number
 *   if it's heavier, and 0 if they're equal.
 */
export const compareWeights = (a: Weight, b: Weight): number => {
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) {
      return a[i] - b[i];
    }
  }
  return 0;
};
