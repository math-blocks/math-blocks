import * as Semantic from '@math-blocks/semantic';

import { hasActiveBudget, isGaveUp, withBudget } from '../rewrite/budget';
import { choice, guard, named, repeat } from '../rewrite/combinators';
import { run } from '../rewrite/trace';
import { oncebu, oncebuSkippingFailures } from '../rewrite/traversals';
import type { Context, Strategy } from '../rewrite/types';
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
 * How many steps `simplifyStrategy` takes at most by default. `simplify`
 * itself has no cap: a budget bounds it instead (see `rewrite/budget.ts`).
 * This is for running the strategy directly, without a budget, as tests do.
 * No test input needs more than 42 steps.
 */
export const MAX_STEPS_WITHOUT_BUDGET = 100;

/**
 * What simplify's rules read from a node's context, as a string, so that
 * each step can skip the subtrees where no rule applied in the last step
 * (see `oncebuSkippingFailures`). Two rules look at a node's ancestors:
 *
 * - `distribute` leaves a product or a negation whose parent is a sum to the
 *   sum.
 * - `expand-pow` leaves a power alone anywhere inside a fraction.
 *
 * So the parent's type and whether any ancestor is a fraction are all that
 * matter. A rule that reads more of `context.path` has to be added here, or
 * a step can miss a node where it applies. The test "skipping subtrees where
 * no rule applied doesn't change the output" in `simplify.test.ts` checks
 * this on the test inputs and random expressions.
 *
 * @param _node The node the context is for. The key doesn't depend on it.
 * @param context The node's context.
 * @returns The key.
 */
export const simplifyContextKey = (
  _node: Semantic.types.Node,
  context: Context,
): string => {
  const { path } = context;
  const parent = path.length > 0 ? path[path.length - 1].type : '';
  const inFraction = path.some(
    (ancestor) => ancestor.type === Semantic.NodeType.Div,
  );
  return `${parent}:${inFraction}`;
};

/**
 * Builds the steps of `simplify()` as a strategy that takes one step at a
 * time, without grouping them:
 *
 *   repeat(choice(oncebu(phased rules), oncebu(deferred phase)))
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
 * Its first steps are the steps a student could take next, which is what
 * the tutoring services in `../services` need. `simplifyStrategy` groups
 * them into one step.
 *
 * @param phases The phases to try at each node, first to last.
 * @param attached Tidy rules to apply as part of each step of the other
 *   rules. See `TidyTiming`.
 * @param max The most steps to take.
 * @param skipFailures Whether each step skips the subtrees where no rule
 *   applied in an earlier step (see `simplifyContextKey`). It doesn't change
 *   the steps, only how long they take to find. Tests turn it off to check
 *   that.
 * @returns The strategy.
 */
export const simplifyStepsStrategy = (
  phases: readonly SimplifyPhase[],
  attached: readonly SimplifyRule[] = [],
  max: number = MAX_STEPS_WITHOUT_BUDGET,
  skipFailures: boolean = true,
): Strategy => {
  // One step at the first numeric node where one of `ps` applies.
  const oneStep = (ps: readonly SimplifyPhase[]): Strategy => {
    const atNode = guard(
      // TODO: get rid of this check so that we can simplify other
      // types of expressions, e.g. logic expressions.
      Semantic.util.isNumeric,
      phasedRules(ps, attached),
    );
    return skipFailures
      ? oncebuSkippingFailures(atNode, simplifyContextKey)
      : oncebu(atNode);
  };
  return repeat(
    choice(
      oneStep(phases.filter((phase) => !phase.deferred)),
      oneStep(phases.filter((phase) => phase.deferred)),
    ),
    { max },
  );
};

/**
 * Builds `simplify()` as a strategy: the steps of `simplifyStepsStrategy`,
 * grouped into one step of kind `SimplifyExpression`.
 *
 * @param phases The phases to try at each node, first to last.
 * @param attached Tidy rules to apply as part of each step of the other
 *   rules. See `TidyTiming`.
 * @param max The most steps to take.
 * @param skipFailures Whether each step skips the subtrees where no rule
 *   applied in an earlier step. See `simplifyStepsStrategy`.
 * @returns The strategy.
 */
export const simplifyStrategy = (
  phases: readonly SimplifyPhase[],
  attached: readonly SimplifyRule[] = [],
  max: number = MAX_STEPS_WITHOUT_BUDGET,
  skipFailures: boolean = true,
): Strategy =>
  named(
    StepKind.SimplifyExpression,
    simplifyStepsStrategy(phases, attached, max, skipFailures),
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
/**
 * `simplify()` as a strategy: it takes one step, of kind
 * `SimplifyExpression`, with each simplification as a substep, or finishes
 * without a step if there's nothing to simplify. It has no step cap of its
 * own, so run it within a budget.
 *
 * @returns The strategy.
 */
export const getSimplifyStrategy = (): Strategy => {
  defaultStrategy ??= named(
    StepKind.SimplifyExpression,
    getSimplifyStepsStrategy(),
  );
  return defaultStrategy;
};

let defaultStepsStrategy: Strategy | undefined;
/**
 * The steps of `simplify()` as a strategy, ungrouped: each step it takes is
 * one simplification, such as collecting like terms. Its first steps are the
 * steps a student could take next. It has no step cap of its own, so run it
 * within a budget, or read only as many steps as you need.
 *
 * @returns The strategy.
 */
export const getSimplifyStepsStrategy = (): Strategy => {
  // The budget bounds it, so it has no step cap of its own.
  defaultStepsStrategy ??= simplifyStepsStrategy(
    simplifyPhases(),
    [],
    Number.MAX_SAFE_INTEGER,
  );
  return defaultStepsStrategy;
};

let keepRationalExpressionsStrategy: Strategy | undefined;
/**
 * `simplifyKeepingRationalExpressions()` as a strategy: `getSimplifyStrategy()`
 * with `distribute-div` only splitting fractions whose denominator is a
 * number.
 *
 * @returns The strategy.
 */
const getKeepRationalExpressionsStrategy = (): Strategy => {
  keepRationalExpressionsStrategy ??= simplifyStrategy(
    simplifyPhases().map((phase) => ({
      ...phase,
      rules: phase.rules.map((rule): SimplifyRule =>
        rule.id === 'distribute-div'
          ? {
              ...rule,
              apply: (node, context) =>
                node.type === Semantic.NodeType.Div &&
                Semantic.util.isNumber(node.args[1])
                  ? rule.apply(node, context)
                  : [],
            }
          : rule,
      ),
    })),
    [],
    Number.MAX_SAFE_INTEGER,
  );
  return keepRationalExpressionsStrategy;
};

/**
 * Runs `strategy`, a version of `simplify`, on `node` within the active
 * budget, or a budget of its own outside a solve.
 *
 * @param strategy The strategy to run.
 * @param node The expression to simplify.
 * @returns The strategy's step, or nothing if it took none.
 * @throws If it's called outside a solve and runs out of budget.
 */
const runSimplify = (
  strategy: Strategy,
  node: Semantic.types.Node,
): DraftStep | void => {
  // `named` groups all the steps into one, or takes no step if there were
  // none.
  const simplifyNode = (): DraftStep | void => run(strategy, node)?.steps[0];
  if (hasActiveBudget()) {
    return simplifyNode();
  }
  const result = withBudget(undefined, simplifyNode);
  if (isGaveUp(result)) {
    throw new Error(`simplify gave up: it ran out of ${result.reason}`);
  }
  return result;
};

/**
 * Simplifies `node`, within the active budget (see `rewrite/budget.ts`).
 * Called outside a solve, such as from a test, it gets a budget of its own
 * with the default limits.
 *
 * @param node The expression to simplify.
 * @returns One step with each simplification as a substep, or nothing if
 *   there's nothing to simplify.
 * @throws If it's called outside a solve and runs out of budget, since there
 *   is no caller to return a `GaveUp` result to. Within a solve, running out
 *   ends the solve, which returns `GaveUp`.
 */
// TODO: Make simplify configurable so that we can get different behaviours.
// For instance, someetimes we might not want to allow evaluation of expressions.
export function simplify(node: Semantic.types.Node): DraftStep | void {
  return runSimplify(getSimplifyStrategy(), node);
}

/**
 * Simplifies `node` like `simplify`, but keeps each rational expression, a
 * fraction with a variable in its denominator, as one fraction: it doesn't
 * split its numerator's terms into a fraction each. A fraction over a number
 * still splits, as in `\frac{2x + 4}{2} -> x + 2`. So the quotient rule's
 * `\frac{2x(x - 1) - x^2}{(x - 1)^2}` becomes `\frac{x^2 - 2x}{(x - 1)^2}`,
 * not `\frac{x^2}{(x - 1)^2} - \frac{2x}{(x - 1)^2}`.
 *
 * @param node The expression to simplify.
 * @returns One step with each simplification as a substep, or nothing if
 *   there's nothing to simplify.
 * @throws If it's called outside a solve and runs out of budget.
 */
export function simplifyKeepingRationalExpressions(
  node: Semantic.types.Node,
): DraftStep | void {
  return runSimplify(getKeepRationalExpressionsStrategy(), node);
}
