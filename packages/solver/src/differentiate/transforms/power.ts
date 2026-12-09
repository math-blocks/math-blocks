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
