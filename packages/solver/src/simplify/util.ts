import * as Semantic from '@math-blocks/semantic';

import { StepKind, type DraftStep } from '../types';

const { NodeType } = Semantic;

// TODO: backport the change to @math-blocks/semantic
// We want three checks:
// - is it negative
// - is it subtraction
// - is it negative and not subtraction
export const isNegative = (node: Semantic.types.Node): boolean => {
  if (node.type === NodeType.Neg) {
    return !isNegative(node.arg);
  }
  if (node.type === NodeType.Mul) {
    let count = 0;
    for (const factor of node.args) {
      if (isNegative(factor)) {
        count++;
      }
    }
    return count % 2 === 1;
  }
  return false;
};

export const simplifyMul = (
  node: Semantic.types.Mul, // restrict this to 2 factors
  steps?: DraftStep[],
): Semantic.types.Node => {
  const [a, b] = node.args;

  // if a and b are monomials
  const aFactors =
    a.type === NodeType.Neg
      ? Semantic.util.getFactors(a.arg)
      : Semantic.util.getFactors(a);
  const bFactors =
    b.type === NodeType.Neg
      ? Semantic.util.getFactors(b.arg)
      : Semantic.util.getFactors(b);

  const resultIsNeg = (a.type === NodeType.Neg) !== (b.type === NodeType.Neg);

  let after: Semantic.types.Node;

  if (
    Semantic.util.isNumber(aFactors[0]) &&
    Semantic.util.isNumber(bFactors[0])
  ) {
    const aCoeff = aFactors[0];
    const bCoeff = bFactors[0];
    // TODO: make the number builder handle fractions or evalNode to everything
    // for us.
    const coeff = Semantic.builders.number(
      Semantic.util
        .evalNode(Semantic.builders.mul([aCoeff, bCoeff]))
        .toString(),
    );
    const product = Semantic.builders.mul(
      [coeff, ...aFactors.slice(1), ...bFactors.slice(1)],
      true,
    );
    after = resultIsNeg ? Semantic.builders.neg(product) : product;
  } else if (Semantic.util.isNumber(aFactors[0])) {
    const coeff = aFactors[0];
    const product = Semantic.builders.mul(
      [coeff, ...aFactors.slice(1), ...bFactors],
      true,
    );
    after = resultIsNeg ? Semantic.builders.neg(product) : product;
  } else if (Semantic.util.isNumber(bFactors[0])) {
    const coeff = bFactors[0];
    const product = Semantic.builders.mul(
      [coeff, ...aFactors, ...bFactors.slice(1)],
      true,
    );
    after = resultIsNeg ? Semantic.builders.neg(product) : product;
  } else {
    const product = Semantic.builders.mul([...aFactors, ...bFactors], true);
    after = resultIsNeg ? Semantic.builders.neg(product) : product;
  }

  const factors =
    after.type === NodeType.Neg
      ? Semantic.util.getFactors(after.arg)
      : Semantic.util.getFactors(after);

  if (Semantic.util.isNumber(factors[0])) {
    const coeff = factors[0];
    if (Semantic.util.deepEquals(coeff, Semantic.builders.number('1'))) {
      const product = Semantic.builders.mul(factors.slice(1), true);
      after = resultIsNeg ? Semantic.builders.neg(product) : product;
    }
  }

  // Don't include steps that don't change anything
  if (Semantic.util.deepEquals(node, after)) {
    return node;
  }

  const common = { before: node, after, substeps: [] } as const;
  if (a.type === NodeType.Neg && b.type === NodeType.Neg) {
    steps?.push({
      kind: StepKind.MultiplyingTwoNegativesIsPositive,
      message: 'multiplying two negatives is a positive',
      ...common,
    });
  } else if (resultIsNeg) {
    steps?.push({
      kind: StepKind.MultiplyingNegativeByPositiveIsNegative,
      message: 'multiplying a negative by a positive is negative',
      ...common,
    });
  } else {
    steps?.push({
      kind: StepKind.MultiplyMonomials,
      message: 'multiply monomials',
      ...common,
    });
  }

  return after;
};

/**
 * @param node A node.
 * @returns Whether `node` is zero, written as `0` or as a negation of zero
 *   such as `-0` or `--0`.
 */
export const isZero = (node: Semantic.types.Node): boolean =>
  (node.type === Semantic.NodeType.Number && node.value === '0') ||
  (node.type === Semantic.NodeType.Neg && isZero(node.arg));
