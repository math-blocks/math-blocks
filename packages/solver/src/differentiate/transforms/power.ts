import { types, builders } from '@math-blocks/semantic';

import { StepKind, type DraftStep } from '../../types';

export const powerRule = (
  differentiate: (node: types.Node) => DraftStep | void,
  node: types.Pow,
  variable: string,
): DraftStep | void => {
  if (node.base.type === 'Identifier') {
    if (node.base.name === variable) {
      return {
        kind: StepKind.PowerRule,
        message: 'power rule',
        before: node,
        after: builders.mul(
          [
            node.exp,
            builders.pow(
              node.base,
              builders.add([
                node.exp,
                builders.neg(builders.number('1'), true),
              ]),
            ),
          ],
          true,
        ),
        substeps: [],
      };
    } else if (node.base.name === 'e') {
      const step = differentiate(node.exp); // chain rule
      if (!step) {
        return;
      }

      return {
        kind: StepKind.ChainRule,
        message: 'chain rule',
        before: node,
        after: builders.mul([step.after, node], true),
        substeps: [step],
      };
    } else {
      // treat the base as a constant
    }
  }
};
