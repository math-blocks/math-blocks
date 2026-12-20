import { builders, types, util } from '@math-blocks/semantic';

import { isTrigFunction } from './trig';

type Node = types.Node;

/**
 * Whether `node` is a trig function, or a power of one, such as `\sin x` or
 * `\sec^2 x`.
 */
const isFunctionFactor = (node: Node): boolean =>
  isTrigFunction(node) ||
  (node.type === 'Power' && isTrigFunction(node.base)) ||
  (node.type === 'Neg' && isFunctionFactor(node.arg));

/**
 * The product of `factors` in the order a student writes them: numbers, then
 * anything else, then trig functions, e.g. `2x \sin x` rather than
 * `(\sin x)(2x)`.  A factor that's an implicit product, such as the `2x` of
 * a chain rule, is split into its factors, and a factor of 1 is left out.
 * The signs of negative factors are taken out to the front, e.g.
 * `-x\csc x \cot x` rather than `(-\csc x \cot x)(x)`.  A product with no
 * trig function in it is left as it is.
 */
export const productOf = (factors: readonly Node[]): Node => {
  let negative = false;
  const unsigned = (node: Node): Node => {
    if (node.type === 'Neg' && !node.subtraction) {
      negative = !negative;
      return unsigned(node.arg);
    }
    return node;
  };
  const split = (node: Node): readonly Node[] =>
    node.type === 'Mul' && node.implicit ? node.args : [node];
  const flat = factors
    .flatMap(split)
    .map(unsigned)
    .flatMap(split)
    .filter((node) => !(node.type === 'Number' && node.value === '1'));
  if (!flat.some(isFunctionFactor)) {
    return builders.mul(factors, true);
  }
  const rank = (node: Node): number =>
    util.isNumber(node) ? 0 : isFunctionFactor(node) ? 2 : 1;
  const ordered = flat
    .map((node, index) => ({ node, index }))
    .sort((a, b) => rank(a.node) - rank(b.node) || a.index - b.index)
    .map(({ node }) => node);
  const product = builders.mul(ordered, true);
  return negative ? builders.neg(product) : product;
};

/**
 * The sum of `terms`, with a negative term after the first written as a
 * subtraction, e.g. `\cos x - x\sin x`.
 */
export const sumOf = (terms: readonly Node[]): Node =>
  builders.add(
    terms.map((term, index) =>
      index > 0 && term.type === 'Neg' && !term.subtraction
        ? builders.neg(term.arg, true)
        : term,
    ),
  );
