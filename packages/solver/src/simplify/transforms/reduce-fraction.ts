import * as Semantic from '@math-blocks/semantic';

import { toDecimal, usesDecimals } from '../eval-number';
import { isNegative } from '../util';

import { StepKind, type DraftStep } from '../../types';

const { NodeType } = Semantic;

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

  let numFactors: readonly Semantic.types.Node[] =
    node.args[0].type === NodeType.Neg
      ? Semantic.util.getFactors(node.args[0].arg)
      : Semantic.util.getFactors(node.args[0]);
  let denFactors: readonly Semantic.types.Node[] =
    node.args[1].type === NodeType.Neg
      ? Semantic.util.getFactors(node.args[1].arg)
      : Semantic.util.getFactors(node.args[1]);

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

  // A fraction of decimals whose quotient ends is written as a decimal, e.g.
  // `\frac{x}{2.5} -> 0.4x`, not `\frac{2x}{5}`.
  const decimal =
    denVars.length === 0 && coeff.d !== 1 && usesDecimals(node)
      ? toDecimal(Number(coeff.n), Number(coeff.d))
      : undefined;

  let after: Semantic.types.Node;
  if (decimal !== undefined) {
    after = Semantic.builders.mul(
      [Semantic.builders.number(decimal), ...numVars],
      true,
    );
  } else if (Semantic.util.deepEquals(den, Semantic.builders.number('1'))) {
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
    before: node,
    after,
    substeps: [],
  };
}
