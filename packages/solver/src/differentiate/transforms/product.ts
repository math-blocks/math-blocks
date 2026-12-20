import { types, builders, util } from '@math-blocks/semantic';

import { StepKind, type DraftStep } from '../../types';
import { productOf, sumOf } from './order';

export const productRule = (
  differentiate: (node: types.Node) => DraftStep | void,
  node: types.Mul,
  // Whether a factor is a constant, such as a number or a variable other than
  // the one to differentiate with respect to.
  isConstant: (node: types.Node) => boolean = util.isNumber,
): DraftStep | void => {
  const factors = util.getFactors(node);

  const numFactors = factors.filter(isConstant);
  const varFactors = factors.filter((node) => !isConstant(node));

  if (numFactors.length > 0) {
    const step = differentiate(builders.mul(varFactors, true));
    if (!step) {
      return;
    }
    // Numbers first and other constants last, e.g. `2xy` for `x^2 y`, so that
    // the numbers can be multiplied together.
    const sol = builders.mul(
      [
        ...numFactors.filter(util.isNumber),
        ...util.getFactors(step.after),
        ...numFactors.filter((factor) => !util.isNumber(factor)),
      ],
      true,
    );
    return {
      kind: StepKind.Differentiate,
      before: node,
      after: sol,
      substeps: [step],
    };
  }

  // TODO: handle more than two factors
  if (factors.length === 2) {
    const [left, right] = factors;

    const leftStep = differentiate(left);
    const rightStep = differentiate(right);

    if (!leftStep || !rightStep) {
      return;
    }

    const sol = sumOf([
      productOf(
        [leftStep.after, right].filter(
          (node) => !util.deepEquals(node, builders.number('1')),
        ),
      ),
      productOf(
        [left, rightStep.after].filter(
          (node) => !util.deepEquals(node, builders.number('1')),
        ),
      ),
    ]);

    return {
      kind: StepKind.ProductRule,
      before: node,
      after: sol,
      substeps: [leftStep, rightStep],
    };
  }
};
