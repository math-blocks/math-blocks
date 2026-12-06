import * as Semantic from '@math-blocks/semantic';

import { hasActiveBudget } from '../rewrite/budget';
import { choice, guard, named, repeat } from '../rewrite/combinators';
import { run } from '../rewrite/trace';
import { oncebu } from '../rewrite/traversals';
import type { Strategy } from '../rewrite/types';
import { StepKind, type DraftStep } from '../types';

import type { SimplifyRule } from './rules';
import {
  attachedTidyRules,
  type SimplifyPhase,
  phasedRules,
  simplifyPhases,
  type TidyTimings,
} from './phases';

// TODO:
// - negOfNegIsPos

/**
 * How many steps `simplify` takes at most when no budget is active, such as
 * when tests call it directly. Within a solve, the budget (see
 * `rewrite/budget.ts`) bounds it instead. No test input needs more than 42.
 */
export const MAX_STEPS_WITHOUT_BUDGET = 100;

/**
 * Builds `simplify()` as a strategy that takes one step at a time:
 *
 *   named(repeat(choice(oncebu(phased rules), oncebu(deferred phase))))
 *
 * Each step searches the expression bottom-up, children before parents, for
 * the first numeric node where a rule applies, and the first phase with a
 * rule that applies there wins (see `phases.ts`). After each step the
 * search starts again from the bottom, so a step that creates something to
 * tidy or evaluate further down is followed up straight away.
 *
 * Deferred tidy rules are only tried when no other rule applies anywhere in
 * the expression, so `(x + 1)(x + 3)` shows `xx + 4x + 3` before
 * `x^2 + 4x + 3`.
 *
 * @param phases The phases to try at each node, first to last.
 * @param attached Tidy rules to apply as part of each step of the other
 *   rules. See `TidyTiming`.
 * @param max The most steps to take.
 * @returns The strategy.
 */
export const simplifyStrategy = (
  phases: readonly SimplifyPhase[],
  attached: readonly SimplifyRule[] = [],
  max: number = MAX_STEPS_WITHOUT_BUDGET,
): Strategy => {
  // One step at the first numeric node where one of `ps` applies.
  const oneStep = (ps: readonly SimplifyPhase[]): Strategy =>
    oncebu(
      guard(
        // TODO: get rid of this check so that we can simplify other
        // types of expressions, e.g. logic expressions.
        Semantic.util.isNumeric,
        phasedRules(ps, attached),
      ),
    );
  return named(
    StepKind.SimplifyExpression,
    'simplify expression',
    repeat(
      choice(
        oneStep(phases.filter((phase) => !phase.deferred)),
        oneStep(phases.filter((phase) => phase.deferred)),
      ),
      { max },
    ),
  );
};

/**
 * `simplify()` as a strategy, with the tidy rules tidying at `timings`.
 *
 * @param timings When each tidy rule tidies. See `TidyTiming`.
 * @returns The strategy.
 */
export const simplifyWithTimings = (timings: TidyTimings): Strategy =>
  simplifyStrategy(simplifyPhases(timings), attachedTidyRules(timings));

// Built on first use because `rules.ts` imports `simplify` from this module
// (each rule passes it to its transform), so the rules may not be
// initialized yet when this module is evaluated.
let capped: Strategy | undefined;
let uncapped: Strategy | undefined;
const getSimplifyStrategy = (): Strategy => {
  if (hasActiveBudget()) {
    uncapped ??= simplifyStrategy(
      simplifyPhases(),
      [],
      Number.MAX_SAFE_INTEGER,
    );
    return uncapped;
  }
  capped ??= simplifyStrategy(simplifyPhases());
  return capped;
};

// TODO: Make simplify configurable so that we can get different behaviours.
// For instance, someetimes we might not want to allow evaluation of expressions.
export function simplify(node: Semantic.types.Node): DraftStep | void {
  // `named` groups all the steps into one, or takes no step if there were
  // none.
  return run(getSimplifyStrategy(), node)?.steps[0];
}
