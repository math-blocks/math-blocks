import { types, builders } from '@math-blocks/semantic';

import { containsIdentifier } from '../../solve-linear/solve-linear';
import { StepKind, type DraftStep } from '../../types';

export const powerRule = (
  differentiate: (node: types.Node) => DraftStep | void,
  node: types.Pow,
  variable: string,
): DraftStep | void => {
  // The power rule needs a constant exponent: x^x isn't supported.
  if (
    node.base.type === 'Identifier' &&
    node.base.name === variable &&
    !containsIdentifier(node.exp, variable)
  ) {
    return {
      kind: StepKind.PowerRule,
      before: node,
      after: builders.mul(
        [
          node.exp,
          builders.pow(
            node.base,
            builders.add([node.exp, builders.neg(builders.number('1'), true)]),
          ),
        ],
        true,
      ),
      substeps: [],
    };
  }
  // The chain rule for a power of something other than the variable, such as
  // (2x + 1)^3: d/dx u^n = n·u′·u^(n−1). The exponent must be constant, as in
  // the power rule. u′ goes before the power so that its coefficient and
  // variables are written at the front, e.g. 10x(x^2 + 1)^4.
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
      after: builders.mul(
        [
          node.exp,
          step.after,
          builders.pow(
            node.base,
            builders.add([node.exp, builders.neg(builders.number('1'), true)]),
          ),
        ],
        true,
      ),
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
