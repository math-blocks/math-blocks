import type * as Semantic from '@math-blocks/semantic';

import { seq, tryS } from '../../rewrite/combinators';
import { firstDerivationOf } from '../../rewrite/trace';
import { atArg } from '../../rewrite/traversals';
import type { Branch, Strategy } from '../../rewrite/types';
import { getSimplifyStrategy } from '../../simplify/simplify';
import { StepKind, type DraftStep } from '../../types';

type Node = Semantic.types.Node;

/**
 * `strategy`, with each of its steps relabelled as `kind` and `message`.
 *
 * @param kind The new kind.
 * @param message The new message, which must go with `kind`.
 * @param strategy A strategy.
 * @returns The strategy.
 */
const relabel = (
  kind: StepKind,
  message: string,
  strategy: Strategy,
): Strategy =>
  function* (node, context): Generator<Branch> {
    for (const branch of strategy(node, context)) {
      yield branch.type === 'step'
        ? { ...branch, step: { ...branch.step, kind, message } as DraftStep }
        : branch;
    }
  };

/**
 * Applies `left` to the left side of a relation and `right` to its right
 * side, and records what they did as one step:
 *
 * - If both sides changed, a step of kind `both` whose substeps are the step
 *   on each side.
 * - If only one side changed, that side's step, with the whole relation as
 *   its `before` and `after`. Its substeps are the substeps of that side's
 *   step.
 *
 * Fails if neither side changed. `left` and `right` each take at most one
 * step, such as a step from `named`. Only their first derivation is used, so
 * a later strategy that fails doesn't make them run again to try another.
 *
 * @param both The kind and message of a step that changed both sides.
 * @param left The strategy for the left side.
 * @param right The strategy for the right side.
 * @returns The strategy.
 */
export const onBothSides = (
  both: { readonly kind: StepKind; readonly message: string },
  left: Strategy,
  right: Strategy,
): Strategy =>
  function* (node, context): Generator<Branch> {
    const sides = seq(tryS(atArg(0, left)), tryS(atArg(1, right)));
    const derivation = firstDerivationOf(sides(node, context));
    // The first derivation applies each side's strategy where it can, so if
    // it has no steps, neither side changed.
    if (derivation && derivation.steps.length > 0) {
      const { steps, node: after } = derivation;
      // `links` is left out, so `finishStep` composes them from the
      // substeps.
      const step = (
        steps.length === 1
          ? { ...steps[0], before: node, after, substeps: steps[0].substeps }
          : { ...both, before: node, after, substeps: steps }
      ) as DraftStep;
      yield {
        type: 'step',
        step,
        path: context.path,
        node: after,
        next: () => [{ type: 'done', node: after }],
      };
    }
  };

// Built on first use, like `getSimplifyStrategy`'s own strategy, because
// simplify.ts and the simplify rules import each other, so the rules may not
// be defined yet when this module loads.
let simplifyBothSidesStrategy: Strategy | undefined;

/**
 * Simplifies each side of a relation, as a step of kind `SimplifyBothSides`
 * with a step for each side, or a step for the one side that changed. Fails
 * if neither side can be simplified.
 */
export const simplifyBothSides: Strategy = (node, context) => {
  simplifyBothSidesStrategy ??= onBothSides(
    { kind: StepKind.SimplifyBothSides, message: 'simplify both sides' },
    relabel(
      StepKind.SimplifyLeftHandSide,
      'simplify the left hand side',
      getSimplifyStrategy(),
    ),
    relabel(
      StepKind.SimplifyRightHandSide,
      'simplify the right hand side',
      getSimplifyStrategy(),
    ),
  );
  return simplifyBothSidesStrategy(node, context);
};

/**
 * `simplifyBothSides` for a single relation, outside a strategy.
 *
 * @param before The relation.
 * @returns The step, or nothing if neither side can be simplified.
 */
export const simplifyBothSidesStep = (before: Node): DraftStep | void => {
  for (const branch of simplifyBothSides(before, { path: [] })) {
    if (branch.type === 'step') {
      return branch.step;
    }
  }
};
