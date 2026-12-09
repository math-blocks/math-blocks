import type * as Semantic from '@math-blocks/semantic';

import type { DraftStep } from '../types';

type Node = Semantic.types.Node;

/**
 * Where in the expression a rule or strategy is being applied.
 */
export type Context = {
  /**
   * The ancestors of the node being rewritten, root first, not including
   * the node itself. `path[path.length - 1]` is the parent.
   *
   * This matches the `path` argument that `simplify()` passes to transforms
   * today, which `distribute` and `simplifyMul` use to look at the parent.
   */
  readonly path: readonly Node[];
};

/**
 * What a rule is for:
 *
 * - 'simplify': makes the expression simpler, e.g. `x + 0 -> x` or
 *   `2 \cdot 3 -> 6`.  It never makes the expression bigger by `weight`
 *   (see `weight.ts`).  A property test checks this on random expressions.
 * - 'expand': makes the expression bigger on purpose, so that a later rule
 *   can simplify it, e.g. `2(x + 1) -> 2x + 2`.
 * - 'transform': neither, e.g. rewriting an expression in another form.
 */
export type RulePurpose = 'simplify' | 'expand' | 'transform';

/**
 * A named local rewrite.
 *
 * A rule looks only at the node it is given (and, through `context.path`, at
 * that node's ancestors). It either fails or produces one or more `Step`s.
 * Each step's `before` is the node and its `after` is the replacement.
 *
 * Rules don't decide where or when they're applied; strategies do.
 */
export type Rule = {
  /** Stable identifier, e.g. 'drop-add-identity'. */
  readonly id: string;

  /** What the rule is for.  See `RulePurpose`. */
  readonly purpose: RulePurpose;

  /**
   * Every way this rule can rewrite `node`, most preferred first. Yielding
   * nothing means the rule fails at this node.
   *
   * Most rules yield at most one step. Pattern rules can yield one per
   * match. The result is iterated lazily, so a rule should be written as a
   * generator (or otherwise compute later alternatives only on demand).
   */
  readonly apply: (node: Node, context: Context) => Iterable<DraftStep>;
};

/**
 * The strategy has finished. `node` is what the node the strategy was applied
 * to became (see `StepBranch.node`).
 */
export type DoneBranch = {
  readonly type: 'done';
  readonly node: Node;
};

/**
 * The strategy takes `step` next.
 */
export type StepBranch = {
  readonly type: 'step';

  /** The step taken. Its `before` and `after` are the rewritten subterm. */
  readonly step: DraftStep;

  /**
   * The ancestors of `step.before`, root first. This includes the
   * `context.path` the strategy was started with.
   */
  readonly path: readonly Node[];

  /**
   * The node the strategy was applied to, as it is after this step.
   *
   * This is not the top-level expression when the strategy was applied to a
   * subterm (`context.path` is non-empty). A strategy only sees the node it
   * is given, so the traversal combinator that applied it at a subterm is
   * responsible for rebuilding the enclosing expression around this node.
   */
  readonly node: Node;

  /**
   * What the strategy can do after this step. Called on demand, so nothing
   * past this step is computed until someone asks for it.
   *
   * The returned trace can be empty: this step was allowed, but the
   * strategy can't finish after it (a dead end). See `run`.
   */
  readonly next: () => Trace;

  /**
   * Marks the steps that the strategy ranks equally. Step branches of one
   * trace that share a `tieGroup` object are equally preferred, whatever
   * order they come in, so the tutoring services break the tie between them
   * with criteria of their own (see `services/next-steps.ts`). A branch
   * without one is ranked by its place in the trace alone.
   *
   * `fromRule` gives every step of one rule application the same group,
   * since a rule's matches are equally good ways to apply it, and
   * `unordered` gives one group to every step of its strategies.
   */
  readonly tieGroup?: object;
};

export type Branch = DoneBranch | StepBranch;

/**
 * The alternatives a strategy has from one point, most preferred first.
 *
 * Together with each `StepBranch.next`, a trace describes a lazy tree of
 * every derivation the strategy allows. An empty trace means the strategy
 * failed (or, after a step, hit a dead end).
 *
 * A trace may only be iterable once (generators are), so consumers that
 * need to look at the alternatives more than once must buffer them.
 */
export type Trace = Iterable<Branch>;

/**
 * Controls where and when rules are applied, and records the steps it takes.
 *
 * Applying a strategy to a node returns a `Trace` rather than a single
 * result, so callers can either follow the preferred derivation (`run`) or
 * enumerate the candidate next steps (the first `StepBranch`es of the trace).
 */
export type Strategy = (node: Node, context: Context) => Trace;

/**
 * One complete derivation: the steps taken, in order, and what the node the
 * strategy was applied to became.
 *
 * This isn't called `Solution` because:
 * - `Solution` (in `../types.ts`) is already the public result of
 *   `solveProblem`. This type is the internal result of running one strategy.
 * - "Derivation" is the term-rewriting name for a sequence of rewrite steps
 *   from a starting term to a result. The Ideas tutoring framework uses it the
 *   same way.
 * - Not every derivation solves something. A strategy may only simplify an
 *   expression, or be one small part of a larger strategy, such as a single
 *   phase or rule. And enumerating a strategy's alternatives gives many
 *   derivations from the same starting point.
 *
 * Services such as `solveProblem` can turn a `Derivation` into a `Solution`.
 */
export type Derivation = {
  readonly steps: readonly DraftStep[];
  readonly node: Node;
};
