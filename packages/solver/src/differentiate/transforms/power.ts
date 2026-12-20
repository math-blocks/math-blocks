import { types, builders } from '@math-blocks/semantic';

import { containsIdentifier } from '../../solve-linear/solve-linear';
import { StepKind, type DraftStep } from '../../types';
import { productOf } from './order';
import { isTrigFunction } from './trig';

export const powerRule = (
  differentiate: (node: types.Node) => DraftStep | void,
  node: types.Pow,
  variable: string,
): DraftStep | void => {
  // u^(n−1), for both the power rule and the chain rule.
  const lowered = builders.pow(
    node.base,
    builders.add([node.exp, builders.neg(builders.number('1'), true)]),
  );
  // The power rule needs a constant exponent: x^x isn't supported.
  if (
    node.base.type === 'Identifier' &&
    node.base.name === variable &&
    !containsIdentifier(node.exp, variable)
  ) {
    return {
      kind: StepKind.PowerRule,
      before: node,
      after: builders.mul([node.exp, lowered], true),
      substeps: [],
    };
  }
  // The chain rule for a power of something other than the variable, such as
  // (2x + 1)^3: d/dx u^n = n·u′·u^(n−1). The exponent must be constant, as in
  // the power rule. u′ goes before the power so that its coefficient and
  // variables are written at the front, e.g. 10x(x^2 + 1)^4. For a power of a
  // trig function, students write u′ after it instead, e.g.
  // 2\sin x \cos x for \sin^2 x.
  if (
    containsIdentifier(node.base, variable) &&
    !containsIdentifier(node.exp, variable)
  ) {
    const step = differentiate(node.base);
    if (!step) {
      return;
    }
    return {
      kind: StepKind.ChainRule,
      before: node,
      after: isTrigFunction(node.base)
        ? productOf([node.exp, lowered, step.after])
        : builders.mul([node.exp, step.after, lowered], true),
      substeps: [step],
    };
  }
  // Euler's number, as an `E` node. A variable named `e` is like any other
  // constant base, which isn't supported yet.
  if (node.base.type === 'E') {
    const step = differentiate(node.exp); // chain rule
    if (!step) {
      return;
    }
    return {
      kind: StepKind.ChainRule,
      before: node,
      after: builders.mul([step.after, node], true),
      substeps: [step],
    };
  }
};
