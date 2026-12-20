import { types, builders, util } from '@math-blocks/semantic';

import { StepKind, type DraftStep } from '../../types';
import { productOf, sumOf } from './order';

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

  // u′v − uv′.  When uv′ is negative, as in the `-\sin x` of `\cos x`′,
  // students write `+` rather than `− −`.
  const subtracted = productOf([num, denStep.after]);
  const after = builders.div(
    sumOf([
      productOf([numStep.after, den]),
      subtracted.type === 'Neg'
        ? subtracted.arg
        : builders.neg(subtracted, true),
    ]),
    builders.pow(den, builders.number('2')),
  );

  return {
    kind: StepKind.QuotientRule,
    before: node,
    after: after,
    substeps: [numStep, denStep],
  };
};
