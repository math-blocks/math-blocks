import * as Semantic from '@math-blocks/semantic';

import type { DraftStep } from '../types';

import { andThen, derivationsOf, done, fail } from './trace';
import type { Branch, Context, Strategy, Trace } from './types';

type Node = Semantic.types.Node;

// Fields every step has. Some kinds of step also require extra fields, such
// as `numberOfSolutions` for `StepKind.SolveForVariable`.
type BaseStepField =
  | 'kind'
  | 'before'
  | 'after'
  | 'substeps'
  | 'links'
  | 'section'
  | 'inputs';

/**
 * The step kinds that need no fields beyond `kind`, `before`, `after` and
 * `substeps`. `named` only accepts these, because it can't supply
 * the extra fields that other kinds (such as `StepKind.SolveForVariable`)
 * require.
 */
export type PlainStepKind = {
  readonly [K in DraftStep['kind']]: Exclude<
    keyof Extract<DraftStep, { readonly kind: K }>,
    BaseStepField
  > extends never
    ? K
    : never;
}[DraftStep['kind']];

const plainStep = <K extends PlainStepKind>(
  kind: K,
  before: Node,
  after: Node,
  substeps: readonly DraftStep[],
): DraftStep =>
  // TypeScript can't check this assignment because the `Step` union has too
  // many members to match `kind` against. It's safe: every `PlainStepKind`
  // belongs to a variant with exactly these fields. `links` is left out, so
  // `finishStep` composes it from the substeps' links.
  ({ kind, before, after, substeps }) as unknown as DraftStep;

/**
 * The step to use in place of a step from `before` to `after` with
 * `substeps`, when that step would only wrap one substep that does the same
 * thing: the same `before` and `after`. Such a parent adds a level without
 * adding information, so a step that does only one thing shows that thing's
 * kind.
 *
 * @param before The node the parent step starts from.
 * @param after The node the parent step ends at.
 * @param substeps The parent step's substeps.
 * @returns The lone substep, or `undefined` if there's more than one substep
 *   or the only one goes between other nodes, such as one term of a sum.
 */
export const onlySubstep = (
  before: Node,
  after: Node,
  substeps: readonly DraftStep[],
): DraftStep | undefined => {
  if (substeps.length !== 1) {
    return undefined;
  }
  const [only] = substeps;
  return Semantic.util.deepEquals(only.before, before) &&
    Semantic.util.deepEquals(only.after, after)
    ? only
    : undefined;
};

/** Finishes at the node it's given without taking a step. Always succeeds. */
export const identity: Strategy = (node) => done(node);

/**
 * Applies each strategy in turn, each to the result of the one before. Fails
 * if any of them fails. `seq()` with no strategies is `identity`.
 *
 * The steps of an earlier strategy are reported before the later strategies
 * run, so a later failure shows up as a dead end after those steps rather
 * than as no alternatives (see "Dead ends" in the README). `run` backtracks
 * past it.
 */
export const seq = (...strategies: readonly Strategy[]): Strategy => {
  if (strategies.length === 0) {
    return identity;
  }
  const last = strategies[strategies.length - 1];
  return (node, context) =>
    strategies.slice(0, -1).reduceRight<(node: Node) => Trace>(
      (rest, strategy) => (n) => andThen(strategy(n, context), rest),
      // The last strategy's trace is used as it is. Continuing it with
      // `done` would wrap each of its steps' `next` in one more `andThen`, and
      // in a right-recursive strategy such as `repeat` those wrappers pile
      // up, one per step, until they overflow the call stack.
      (n) => last(n, context),
    )(node);
};

/**
 * Left-biased choice: uses the first strategy that has any alternatives at
 * this node, and only that one. `choice()` with no strategies always fails.
 *
 * A strategy counts as applicable if it can take a first step or finish
 * without a step. `choice` doesn't look further ahead, so it doesn't fall
 * back to a later strategy when the chosen one hits a dead end later on.
 * This matches the Ideas framework's left-biased choice. It differs from
 * Stratego's `<+` only for strategies such as `seq(a, b)` where `a` applies
 * but `b` then fails.
 */
export const choice = (...strategies: readonly Strategy[]): Strategy =>
  function* (node, context): Generator<Branch> {
    for (const strategy of strategies) {
      let applied = false;
      for (const branch of strategy(node, context)) {
        applied = true;
        yield branch;
      }
      if (applied) {
        return;
      }
    }
  };

/** Applies `strategy` if it's applicable, otherwise finishes unchanged. */
export const tryS = (strategy: Strategy): Strategy =>
  choice(strategy, identity);

/**
 * Applies `strategy` again and again, each time to the result of the last,
 * until it no longer applies or it has been applied `max` times. Always
 * succeeds: if `strategy` doesn't apply at all, this finishes unchanged.
 *
 * Stopping at `max` is silent, the same way the loops in `simplify()` stop
 * at 10 today.
 */
export const repeat = (
  strategy: Strategy,
  options: { readonly max: number },
): Strategy => {
  const { max } = options;
  if (!Number.isInteger(max) || max < 0) {
    throw new RangeError(
      `repeat: max must be a non-negative integer, got ${max}`,
    );
  }
  const repeatAtMost =
    (n: number): Strategy =>
    (node, context) =>
      n === 0
        ? done(node)
        : tryS(seq(strategy, repeatAtMost(n - 1)))(node, context);
  return repeatAtMost(max);
};

/** Options for `named`. */
export type NamedOptions = {
  /**
   * When a derivation has exactly one step, and that step goes from the
   * node to the derivation's result, use that step instead of grouping it
   * (see `onlySubstep`). Off by default.
   */
  readonly inlineSingleSubstep?: boolean;
};

/**
 * Groups the steps of each derivation of `strategy` into one step of `kind`.
 * The grouped steps become that step's `substeps`, and its `before` and
 * `after` are the node before and after the whole derivation. The step
 * leaves out `links`, so `finishStep` composes them from the substeps' links.
 *
 * There is one alternative for each complete derivation of `strategy`, in
 * the same order. A derivation with no steps finishes without a step, so
 * `named` never produces a step with no substeps. If `strategy` fails, so
 * does `named`.
 *
 * Each derivation of `strategy` is computed in full before its step is
 * reported, since the step's `after` depends on it.
 *
 * @param kind The kind of the grouping step.
 * @param strategy The strategy whose steps it groups.
 * @param options See `NamedOptions`.
 * @returns The strategy.
 */
export const named = <K extends PlainStepKind>(
  kind: K,
  strategy: Strategy,
  options: NamedOptions = {},
): Strategy =>
  function* (node, context): Generator<Branch> {
    for (const derivation of derivationsOf(strategy(node, context))) {
      if (derivation.steps.length === 0) {
        yield { type: 'done', node: derivation.node };
      } else {
        const after = derivation.node;
        const only = options.inlineSingleSubstep
          ? onlySubstep(node, after, derivation.steps)
          : undefined;
        yield {
          type: 'step',
          step: only ?? plainStep(kind, node, after, derivation.steps),
          path: context.path,
          node: after,
          next: () => done(after),
        };
      }
    }
  };

/**
 * Applies `strategy` only when `predicate` holds for the node (and its
 * context). Otherwise it fails.
 */
export const guard =
  (
    predicate: (node: Node, context: Context) => boolean,
    strategy: Strategy,
  ): Strategy =>
  (node, context) =>
    predicate(node, context) ? strategy(node, context) : fail();
