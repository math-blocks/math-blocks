import { builders, types, util } from '@math-blocks/semantic';

import { StepKind, type DraftStep } from '../types';

import { powerRule } from './transforms/power';
import { productRule } from './transforms/product';
import { quotientRule } from './transforms/quotient';
import { isTrigFunction, trigRule } from './transforms/trig';
import { simplifyKeepingRationalExpressions } from '../simplify/simplify';
import { containsIdentifier } from '../solve-linear/solve-linear';
import { withoutRepeatedIds } from '../node-utils';

// A rule's step with no node in its `after` more than once.  The rules reuse
// the parts of the expression they differentiate, e.g. the product rule's
// `(uv)′ = u′v + uv′` has `u` and `v` in it twice, as well as any of their
// nodes that `u′` and `v′` reuse.
const uniqueIds = (step: DraftStep): DraftStep => ({
  ...step,
  after: withoutRepeatedIds(step.after),
});

/**
 * Differentiates `node` with respect to `variable`, treating every other
 * identifier as a constant, except `e`, which is Euler's number.
 */
export function differentiate(
  node: types.Node,
  variable = 'x',
): DraftStep | void {
  const substeps: DraftStep[] = [];
  const recurse = (arg: types.Node): DraftStep | void =>
    differentiate(arg, variable);

  // Anything without the variable in it is a constant.
  if (!containsIdentifier(node, variable)) {
    return {
      kind: StepKind.Differentiate,
      before: node,
      after: builders.number('0'),
      substeps: [],
    };
  }

  switch (node.type) {
    case 'Add': {
      const termSteps: DraftStep[] = [];
      for (const term of node.args) {
        const step = recurse(term);
        // A term it can't differentiate would be left out of the sum.
        if (!step) {
          return;
        }
        termSteps.push(step);
      }
      const after = builders.add(
        termSteps
          .map((step) => step.after)
          .filter((node) => !util.deepEquals(node, builders.number('0'))),
      );

      substeps.push({
        kind: StepKind.Differentiate,
        before: node,
        after,
        substeps: termSteps,
      });
      break;
    }
    case 'Power': {
      const step = powerRule(recurse, node, variable);
      if (step) {
        substeps.push(uniqueIds(step));
      }
      break;
    }
    case 'Mul': {
      const step = productRule(
        recurse,
        node,
        (factor) => !containsIdentifier(factor, variable),
      );
      if (step) {
        substeps.push(uniqueIds(step));
      }
      break;
    }
    case 'Div': {
      const step = quotientRule(recurse, node);
      if (step) {
        substeps.push(uniqueIds(step));
      }
      break;
    }
    case 'Identifier': {
      return {
        kind: StepKind.Differentiate,
        before: node,
        after: builders.number(node.name === variable ? '1' : '0'),
        substeps: [],
      };
    }
    case 'Neg': {
      const argStep = recurse(node.arg);
      if (!argStep) {
        return;
      }
      substeps.push({
        kind: StepKind.Differentiate,
        before: node,
        after: builders.neg(argStep.after),
        substeps: [argStep],
      });
      break;
    }
    default: {
      if (isTrigFunction(node)) {
        const step = trigRule(recurse, node, variable);
        if (step) {
          substeps.push(uniqueIds(step));
        }
        break;
      }
      if (util.isNumber(node)) {
        return {
          kind: StepKind.Differentiate,
          before: node,
          after: builders.number('0'),
          substeps: [],
        };
      }
    }
  }

  if (substeps.length === 0) {
    return;
  }

  let sol = substeps[substeps.length - 1].after;
  // Splitting a rational expression over its numerator's terms would leave
  // the quotient rule's answer as several fractions over the same
  // denominator. A fraction over a number still splits, so `\frac{3x^2 + 6x}{3}` is `x^2 + 2x`.
  const step = simplifyKeepingRationalExpressions(sol);
  if (step) {
    substeps.push(step);
    sol = step.after;
  }

  if (substeps.length > 0) {
    return {
      kind: StepKind.Differentiate,
      before: node,
      after: sol,
      substeps,
    };
  }
}
