import * as Semantic from '@math-blocks/semantic';

import { isNegative } from '../util';

import { StepKind, type DraftStep, type NodeId } from '../../types';

const { NodeType } = Semantic;

// The factors of a fraction's numerator or denominator, leaving out its sign.
const getUnsignedFactors = (
  node: Semantic.types.Node,
): readonly Semantic.types.Node[] =>
  Semantic.util.getFactors(node.type === NodeType.Neg ? node.arg : node);

/**
 * The factors that cancel when reducing the fraction `node` (see
 * `StepKind.ReduceFraction`'s `cancelled`): each factor of the numerator that
 * the denominator has too, e.g. the `3`s in `3x/3`, paired with the
 * denominator's factor. Each factor is in at most one pair, so `xx/x` pairs
 * only the first `x` of the numerator. `node` may be a negative fraction.
 */
export const cancelledFactors = (
  node: Semantic.types.Node,
): (readonly [NodeId, NodeId])[] => {
  const div = node.type === NodeType.Neg ? node.arg : node;
  if (div.type !== NodeType.Div) {
    return [];
  }
  const pairs: (readonly [NodeId, NodeId])[] = [];
  let unpaired = getUnsignedFactors(div.args[1]);
  for (const factor of getUnsignedFactors(div.args[0])) {
    const index = unpaired.findIndex((other) =>
      Semantic.util.deepEquals(factor, other),
    );
    if (index !== -1) {
      pairs.push([factor.id, unpaired[index].id]);
      unpaired = [...unpaired.slice(0, index), ...unpaired.slice(index + 1)];
    }
  }
  return pairs;
};

// TODO:
// - powers
// - negative factors
export function reduceFraction(node: Semantic.types.Node): DraftStep | void {
  if (node.type !== NodeType.Div) {
    return undefined;
  }

  // `1/b` can't be reduced, unless the denominator is negative (`1/-b` is
  // `-1/b`) or is 1 itself (`1/1` is `1`).
  if (
    Semantic.util.deepEquals(node.args[0], Semantic.builders.number('1')) &&
    !isNegative(node.args[1]) &&
    !Semantic.util.deepEquals(node.args[1], Semantic.builders.number('1'))
  ) {
    return;
  }

  let numFactors = getUnsignedFactors(node.args[0]);
  let denFactors = getUnsignedFactors(node.args[1]);

  const resultIsNegative =
    isNegative(node.args[0]) !== isNegative(node.args[1]);

  const commonFactors = Semantic.util.intersection(numFactors, denFactors);

  numFactors = Semantic.util.difference(numFactors, commonFactors);
  denFactors = Semantic.util.difference(denFactors, commonFactors);

  // TODO: extract numeric factors from numerator and denominator and reduce them

  const numNums = numFactors.filter(Semantic.util.isNumber);
  const denNums = denFactors.filter(Semantic.util.isNumber);
  const numVars = numFactors.filter((node) => !Semantic.util.isNumber(node));
  const denVars = denFactors.filter((node) => !Semantic.util.isNumber(node));

  const numCoeff = Semantic.util.evalNode(Semantic.builders.mul(numNums, true));
  const denCoeff = Semantic.util.evalNode(Semantic.builders.mul(denNums, true));

  const coeff = numCoeff.div(denCoeff);

  const num =
    coeff.n !== 1
      ? Semantic.builders.mul(
          [Semantic.builders.number(coeff.n.toString()), ...numVars],
          true,
        )
      : Semantic.builders.mul(numVars, true);
  const den =
    coeff.d !== 1
      ? Semantic.builders.mul(
          [Semantic.builders.number(coeff.d.toString()), ...denVars],
          true,
        )
      : Semantic.builders.mul(denVars, true);

  let after: Semantic.types.Node;
  if (Semantic.util.deepEquals(den, Semantic.builders.number('1'))) {
    // a / 1 -> a
    after = num;
  } else if (commonFactors.length === 0 && coeff.equals(1)) {
    // If there were no common factors then we weren't able to reduce anything.
    return;
  } else {
    // a / b
    after = Semantic.builders.div(num, den);
  }

  // `0/-b` is 0, not -0.
  if (
    resultIsNegative &&
    !Semantic.util.deepEquals(after, Semantic.builders.number('0'))
  ) {
    after = Semantic.builders.neg(after);
  }

  // Avoid infinite loops.
  if (Semantic.util.deepEquals(node, after)) {
    return;
  }

  return {
    kind: StepKind.ReduceFraction,
    message: 'reduce fraction',
    before: node,
    after,
    substeps: [],
    cancelled: cancelledFactors(node),
  };
}
