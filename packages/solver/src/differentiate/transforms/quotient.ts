import { types, builders, util } from '@math-blocks/semantic';

import { StepKind, type DraftStep } from '../../types';

export const quotientRule = (
  differentiate: (node: types.Node) => DraftStep | void,
  node: types.Div,
): DraftStep | void => {
  const [num, den] = node.args;

  if (util.isNumber(den)) {
    const step = differentiate(num);
    if (!step) {
      return;
    }

    return {
      kind: StepKind.Differentiate,
      message: 'differentiate',
      before: node,
      after: builders.div(step.after, den),
      substeps: [step],
    };
  }

  const numStep = differentiate(num);
  const denStep = differentiate(den);

  if (!numStep || !denStep) {
    return;
  }

  const after = builders.div(
    builders.add([
      builders.mul([numStep.after, den], true),
      builders.neg(builders.mul([num, denStep.after], true), true),
    ]),
    builders.pow(den, builders.number('2')),
  );

  return {
    kind: StepKind.QuotientRule,
    message: 'quotient rule',
    before: node,
    after: after,
    substeps: [numStep, denStep],
  };
};
