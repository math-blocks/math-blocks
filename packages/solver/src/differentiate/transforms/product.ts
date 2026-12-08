import { types, builders, util } from '@math-blocks/semantic';

import { StepKind, type DraftStep } from '../../types';

export const productRule = (
  differentiate: (node: types.Node) => DraftStep | void,
  node: types.Mul,
): DraftStep | void => {
  const factors = util.getFactors(node);

  const numFactors = factors.filter(util.isNumber);
  const varFactors = factors.filter((node) => !util.isNumber(node));

  if (numFactors.length > 0) {
    const step = differentiate(builders.mul(varFactors, true));
    if (!step) {
      return;
    }
    const sol = builders.mul(
      [...numFactors, ...util.getFactors(step.after)],
      true,
    );
    return {
      kind: StepKind.Differentiate,
      message: 'differentiate',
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

    const sol = builders.add([
      builders.mul(
        [leftStep.after, right].filter(
          (node) => !util.deepEquals(node, builders.number('1')),
        ),
        true,
      ),
      builders.mul(
        [left, rightStep.after].filter(
          (node) => !util.deepEquals(node, builders.number('1')),
        ),
        true,
      ),
    ]);

    return {
      kind: StepKind.ProductRule,
      message: 'product rule',
      before: node,
      after: sol,
      substeps: [leftStep, rightStep],
    };
  }
};
