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

const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b));

// The one factor of `factors` that's a whole number greater than 1, with its
// value, or undefined if there isn't exactly one such factor.
const getWholeNumberFactor = (
  factors: readonly Semantic.types.Node[],
): { readonly node: Semantic.types.Number; readonly value: number } | void => {
  const numbers = factors.filter(Semantic.util.isNumber);
  if (numbers.length !== 1 || numbers[0].type !== NodeType.Number) {
    return undefined;
  }
  const value = Number(numbers[0].value);
  return Number.isInteger(value) && value > 1
    ? { node: numbers[0], value }
    : undefined;
};

/**
 * Writes the numerator and denominator of `node` with the whole number they
 * have in common as a factor of its own, so that it can be cancelled, e.g.
 * `6x/4 -> (2*3*x)/(2*2)`. A number that is that factor stays as it is, e.g.
 * the `2` in `6x/2 -> (2*3*x)/2`. Returns undefined when their numbers have no
 * common factor, or when it's already written out on both sides, as in
 * `3x/3`, or when the fraction is whole numbers that divide evenly, like
 * `4/2`.
 */
const writeCommonFactor = (
  node: Semantic.types.Div,
):
  | { readonly after: Semantic.types.Div; readonly factor: number }
  | undefined => {
  const sides = node.args.map((side) => ({
    side,
    factors: getUnsignedFactors(side),
  }));
  const [num, den] = sides;
  // Factors that are the same on both sides cancel as they are, so the
  // numbers to look at are the ones left over.
  const common = Semantic.util.intersection(num.factors, den.factors);
  const numNumber = getWholeNumberFactor(
    Semantic.util.difference(num.factors, common),
  );
  const denNumber = getWholeNumberFactor(
    Semantic.util.difference(den.factors, common),
  );
  if (!numNumber || !denNumber) {
    return undefined;
  }
  const factor = gcd(numNumber.value, denNumber.value);
  if (factor === 1) {
    return undefined;
  }
  // A division of whole numbers that comes out even, like `4/2`, is only
  // dividing them: writing it as `(2*2)/2` would be a step too many.
  const onlyNumbers = num.factors.length === 1 && den.factors.length === 1;
  if (onlyNumbers && factor === denNumber.value) {
    return undefined;
  }

  const write = (
    { side, factors }: (typeof sides)[number],
    number: { readonly node: Semantic.types.Number; readonly value: number },
  ): Semantic.types.Node => {
    if (number.value === factor) {
      return side;
    }
    const rest = Semantic.builders.number(String(number.value / factor));
    const product = Semantic.builders.mul(
      [
        Semantic.builders.number(String(factor)),
        ...factors.map((other) => (other === number.node ? rest : other)),
      ],
      false,
    );
    return side.type === NodeType.Neg ? { ...side, arg: product } : product;
  };

  return {
    after: {
      ...node,
      args: [write(num, numNumber), write(den, denNumber)],
    },
    factor,
  };
};

/**
 * `node` with the factors that its numerator and denominator have in common
 * left out, e.g. `(2*3*x)/(2*2) -> 3x/2`. The factors that are left keep
 * their nodes, so that only the ones that cancel change.
 */
const cancelCommonFactors = (node: Semantic.types.Div): Semantic.types.Node => {
  const numFactors = getUnsignedFactors(node.args[0]);
  const denFactors = getUnsignedFactors(node.args[1]);
  const common = Semantic.util.intersection(numFactors, denFactors);
  const product = (factors: readonly Semantic.types.Node[]) =>
    factors.length === 0
      ? Semantic.builders.number('1')
      : Semantic.builders.mul(factors, true);
  const num = product(Semantic.util.difference(numFactors, common));
  const den = product(Semantic.util.difference(denFactors, common));
  const result = Semantic.util.deepEquals(den, Semantic.builders.number('1'))
    ? num
    : Semantic.builders.div(num, den);
  return isNegative(node.args[0]) !== isNegative(node.args[1])
    ? Semantic.builders.neg(result)
    : result;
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

  // When the numbers share a factor that isn't written out, e.g. the `2` in
  // `6x/4`, write it out first so that it can be cancelled.
  const written = writeCommonFactor(node);
  if (written) {
    const cancelled = cancelCommonFactors(written.after);
    return {
      kind: StepKind.ReduceFraction,
      message: 'reduce fraction',
      before: node,
      after: cancelled,
      substeps: [
        {
          kind: StepKind.WriteCommonFactor,
          message: 'write the common factor',
          before: node,
          after: written.after,
          substeps: [],
          factor: Semantic.builders.number(String(written.factor)),
        },
        {
          kind: StepKind.CancelCommonFactors,
          message: 'cancel the common factors',
          before: written.after,
          after: cancelled,
          substeps: [],
          cancelled: cancelledFactors(written.after),
        },
      ],
      cancelled: cancelledFactors(node),
    };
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
