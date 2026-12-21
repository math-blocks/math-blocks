import type * as Semantic from '@math-blocks/semantic';

import { rootContext } from '../rewrite/trace';
import type { Context, StepBranch, Strategy } from '../rewrite/types';

import { preferredStepOf } from './next-steps';

type Node = Semantic.types.Node;

/**
 * A step of a worked solution: the step, where it is, and the whole
 * expression after it.
 */
export type SolutionStep = Pick<StepBranch, 'step' | 'path' | 'node'>;

/** The steps of a worked solution, in order, and where they end up. */
export type WorkedSolution = {
  readonly steps: readonly SolutionStep[];
  readonly node: Node;
};

/**
 * Works `node` out with `strategy` by taking the preferred next step (see
 * `preferredStepOf`) again and again, following the strategy from where each
 * step leaves it, until the strategy finishes. `node` can be any expression
 * a student has reached, not only the original problem.
 *
 * At each point, a step the strategy offers before finishing is taken if it
 * leads somewhere. If the strategy prefers to finish, or every step it
 * offers is a dead end, the solution ends there.
 *
 * Checking each step for dead ends follows the rest of the strategy from it,
 * so this takes time quadratic in the number of steps. Tutoring problems
 * are short enough for that not to matter.
 *
 * @param node The expression or relation to start from.
 * @param strategy The strategy, such as `getSimplifyStepsStrategy()` or
 *   `solveLinearStrategy(ident)`.
 * @param context Where `node` is, if it's part of a larger expression.
 * @returns The worked solution, which has no steps if there's nothing to do,
 *   or `undefined` if the strategy can't finish from `node`.
 */
export const workedSolution = (
  node: Node,
  strategy: Strategy,
  context: Context = rootContext(),
): WorkedSolution | undefined => {
  const steps: SolutionStep[] = [];
  let trace = strategy(node, context);
  for (;;) {
    // Traces can only be read once, and this needs the branches twice.
    const branches = [...trace];
    const doneIndex = branches.findIndex((branch) => branch.type === 'done');
    // The steps the strategy offers before it would rather finish.
    const preferred = preferredStepOf(
      doneIndex === -1 ? branches : branches.slice(0, doneIndex),
    );
    if (preferred) {
      const { step, path, node: after } = preferred;
      steps.push({ step, path, node: after });
      trace = preferred.next();
    } else {
      const done = branches[doneIndex];
      return done?.type === 'done' ? { steps, node: done.node } : undefined;
    }
  }
};
