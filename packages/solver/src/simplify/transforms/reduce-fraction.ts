import * as Semantic from '@math-blocks/semantic';

import { toDecimal, usesDecimals } from '../eval-number';
import { isNegative } from '../util';

import { nonZero } from '../../restrictions';
import { StepKind, type DraftStep } from '../../types';

const { NodeType } = Semantic;

const unsign = (node: Semantic.types.Node): Semantic.types.Node =>
  node.type === NodeType.Neg && !node.subtraction ? unsign(node.arg) : node;

const unsignedFactors = (
  node: Semantic.types.Node,
): readonly Semantic.types.Node[] =>
  Semantic.util.getFactors(unsign(node)).map(unsign);

// TODO:
// - powers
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

  // The signs of the factors are counted in `resultIsNegative`, so the
  // factors themselves are compared without them, e.g. `(-a)(b)` and `ab`
  // have the same factors.
  let numFactors = unsignedFactors(node.args[0]);
  let denFactors = unsignedFactors(node.args[1]);

  const resultIsNegative =
    isNegative(node.args[0]) !== isNegative(node.args[1]);

  const commonFactors = Semantic.util.intersection(numFactors, denFactors);

  numFactors = Semantic.util.difference(numFactors, commonFactors);
  denFactors = Semantic.util.difference(denFactors, commonFactors);

  // TODO: extract numeric factors from numerator and denominator and reduce them

  const numNums = numFactors.filter(Semantic.util.isRational);
  const denNums = denFactors.filter(Semantic.util.isRational);
  const numVars = numFactors.filter((node) => !Semantic.util.isRational(node));
  const denVars = denFactors.filter((node) => !Semantic.util.isRational(node));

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
  } else if (
    commonFactors.length === 0 &&
    coeff.equals(1) &&
    !resultIsNegative
  ) {
    // If there were no common factors then we weren't able to reduce anything.
    // A negative fraction still has its sign moved in front, e.g.
    // `\frac{-1}{x^2} -> -\frac{1}{x^2}`, as reducing one does.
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

  // Cancelling a factor drops the points where it's zero or undefined from
  // the domain,
  // unless the factor is still in the denominator.
  const left = nonZero(denVars);
  const restrictions = nonZero(commonFactors).filter(
    (r) => !left.some((l) => Semantic.util.deepEquals(l, r)),
  );

  return {
    kind: StepKind.ReduceFraction,
    before: node,
    after,
    substeps: [],
    ...(restrictions.length > 0 ? { restrictions } : {}),
  };
}
