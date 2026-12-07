import * as Semantic from '@math-blocks/semantic';

import { guard, named, repeat, tryS } from '../rewrite/combinators';
import { run } from '../rewrite/trace';
import { bottomup } from '../rewrite/traversals';
import type { Branch, Strategy } from '../rewrite/types';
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

// Like `strategy`, but fails when `strategy` would finish without taking a
// step. The outer loop below uses it to stop once a pass changes nothing.
const progress = (strategy: Strategy): Strategy =>
  function* (node, context): Generator<Branch> {
    for (const branch of strategy(node, context)) {
      if (branch.type === 'step') {
        yield branch;
      }
    }
  };

/**
 * Builds `simplify()` as a strategy:
 *
 *   named(repeat≤10(bottomup(repeat≤10(phased rules) at numeric nodes)))
 *
 * At each numeric node, on the way back up the tree, the first phase with a
 * rule that applies wins (see `phases.ts`), and the rules are tried again at
 * the same node up to 10 times. A rewritten node's new children aren't
 * simplified until the next pass. The outer loop repeats the pass up to 10
 * times, until a pass takes no steps.
 *
 * @param phases The phases to try at each node, first to last.
 * @param attached Tidy rules to apply as part of each step of the other
 *   rules. See `TidyTiming`.
 * @returns The strategy.
 */
export const simplifyStrategy = (
  phases: readonly SimplifyPhase[],
  attached: readonly SimplifyRule[] = [],
): Strategy =>
  named(
    StepKind.SimplifyExpression,
    'simplify expression',
    repeat(
      progress(
        bottomup(
          tryS(
            guard(
              // TODO: get rid of this check so that we can simplify other
              // types of expressions, e.g. logic expressions.
              Semantic.util.isNumeric,
              repeat(phasedRules(phases, attached), { max: 10 }),
            ),
          ),
        ),
      ),
      { max: 10 },
    ),
  );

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
let defaultStrategy: Strategy | undefined;
const getSimplifyStrategy = (): Strategy => {
  defaultStrategy ??= simplifyStrategy(simplifyPhases());
  return defaultStrategy;
};

// TODO: Make simplify configurable so that we can get different behaviours.
// For instance, someetimes we might not want to allow evaluation of expressions.
export function simplify(node: Semantic.types.Node): DraftStep | void {
  // `named` groups all the steps into one, or takes no step if there were
  // none.
  return run(getSimplifyStrategy(), node)?.steps[0];
}
