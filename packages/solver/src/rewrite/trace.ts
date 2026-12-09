import type * as Semantic from '@math-blocks/semantic';

import type { DraftStep } from '../types';

import { chargeStep, checkSize } from './budget';

import type {
  Branch,
  Context,
  Derivation,
  Rule,
  RulePurpose,
  StepBranch,
  Strategy,
  Trace,
} from './types';

type Node = Semantic.types.Node;

/**
 * A context for applying a strategy to the root of an expression.
 *
 * Returns a new object on every call, so no caller can change a context that
 * another caller is using.
 */
export const rootContext = (): Context => ({ path: [] });

/** A trace that finishes at `node` without taking any steps. */
export const done = (node: Node): Trace => [{ type: 'done', node }];

/** A trace with no alternatives: the strategy failed. */
export const fail = (): Trace => [];

/**
 * Continues every derivation in `trace` with `next`, starting from the node
 * that derivation finished at. Steps are passed through as they're read, and
 * `next` only runs when a derivation's `done` branch is reached.
 */
export function* andThen(
  trace: Trace,
  next: (node: Node) => Trace,
): Generator<Branch> {
  for (const branch of trace) {
    if (branch.type === 'done') {
      yield* next(branch.node);
    } else {
      yield { ...branch, next: () => andThen(branch.next(), next) };
    }
  }
}

/**
 * Replaces the `node` of every branch in `trace`, at every depth, with
 * `f(node)`. Traversals use this to rebuild the enclosing expression around
 * a subterm that a strategy rewrote. Each step and its `path` are unchanged.
 */
export function* mapNode(
  trace: Trace,
  f: (node: Node) => Node,
): Generator<Branch> {
  for (const branch of trace) {
    if (branch.type === 'done') {
      yield { type: 'done', node: f(branch.node) };
    } else {
      yield {
        ...branch,
        node: f(branch.node),
        next: () => mapNode(branch.next(), f),
      };
    }
  }
}

/**
 * A rule that takes the first step of each alternative of `strategy`. Use it
 * for a strategy whose steps each finish it, such as one from `named`, so
 * that the strategy can be used where a rule is expected.
 *
 * @param id The rule's id.
 * @param purpose What the rule is for.
 * @param strategy The strategy.
 * @returns The rule.
 */
export const toRule = (
  id: string,
  purpose: RulePurpose,
  strategy: Strategy,
): Rule => ({
  id,
  purpose,
  *apply(node, context) {
    for (const branch of strategy(node, context)) {
      if (branch.type === 'step') {
        yield branch.step;
      }
    }
  },
});

/**
 * A strategy that applies `rule` at the node it's given and then finishes.
 * It has one alternative for each step the rule yields, in the same order.
 */
export const fromRule =
  (rule: Rule): Strategy =>
  (node, context) => {
    const steps = rule.apply(node, context);
    // Most rules don't apply at most nodes. A rule that says so with an
    // empty array fails here without starting a generator.
    return Array.isArray(steps) && steps.length === 0
      ? fail()
      : stepBranches(steps, context);
  };

// The branches of a rule's steps, as `fromRule` reports them. Each step is
// charged to the budget when it's reported.
// The steps of one application share a tie group: a rule's matches are
// equally good ways to apply it.
function* stepBranches(
  steps: Iterable<DraftStep>,
  context: Context,
): Generator<StepBranch> {
  const tieGroup = {};
  for (const step of steps) {
    chargeStep();
    yield {
      type: 'step',
      step,
      path: context.path,
      node: step.after,
      next: () => done(step.after),
      tieGroup,
    };
  }
}

/**
 * Walks the tree of derivations in `trace` depth-first, preferred
 * alternatives first, and yields each complete one.
 *
 * The walk keeps its own stack of open traces, one per step taken, instead
 * of recursing, so following a derivation uses the same amount of the call
 * stack however many steps it has.
 *
 * @param trace The alternatives to start from.
 * @returns A generator of the complete derivations, preferred first.
 */
function* allDerivations(trace: Trace): Generator<Derivation> {
  // The steps taken on the current path. `traces[i]` holds the alternatives
  // after `steps[i - 1]`, so there's always one more trace than steps.
  const steps: DraftStep[] = [];
  const traces: Iterator<Branch>[] = [trace[Symbol.iterator]()];
  try {
    while (traces.length > 0) {
      const result = traces[traces.length - 1].next();
      if (result.done === true) {
        // No alternatives left here, so go back to before the last step and
        // try its next alternative.
        traces.pop();
        steps.pop();
      } else if (result.value.type === 'done') {
        // Copy, because `steps` keeps changing as the search continues.
        yield { steps: [...steps], node: result.value.node };
      } else {
        checkSize(result.value.node);
        steps.push(result.value.step);
        traces.push(result.value.next()[Symbol.iterator]());
      }
    }
  } finally {
    // If the caller stops reading early, close the traces that are still
    // open, innermost first, as nested `for...of` loops would.
    while (traces.length > 0) {
      traces.pop()?.return?.();
    }
  }
}

/**
 * Lazily yields every complete derivation in `trace`, preferred first,
 * skipping dead ends. The first one yielded is `firstDerivationOf(trace)`.
 *
 * Only the branches needed for the derivations that are read are computed.
 * A trace can have very many derivations (or infinitely many), so read only
 * as many as you need.
 */
export const derivationsOf = (trace: Trace): Iterable<Derivation> =>
  allDerivations(trace);

/**
 * Returns the preferred derivation in `trace`: the first alternative at every
 * point, backtracking past dead ends. Returns `undefined` if no alternative
 * finishes.
 *
 * Use this when you already have a trace, for example to check whether a
 * step's continuation (`branch.next()`) can finish. Only the branches needed
 * to find the derivation are computed.
 */
export const firstDerivationOf = (trace: Trace): Derivation | undefined => {
  for (const derivation of allDerivations(trace)) {
    return derivation;
  }
  return undefined;
};

/**
 * Applies `strategy` to `node` and returns its preferred derivation (see
 * `firstDerivationOf`). Returns `undefined` if the strategy fails.
 *
 * @param strategy The strategy to apply.
 * @param node The expression to apply it to.
 * @param context Where `node` is, if it's part of a larger expression.
 * @returns The preferred derivation, or `undefined`.
 * @throws {OutOfBudgetError} If `node` or an expression the strategy
 *   produces breaks the active budget's limits (see `checkSize`).
 */
export const run = (
  strategy: Strategy,
  node: Node,
  context: Context = rootContext(),
): Derivation | undefined => {
  // Check the input as well as each step's result: traversals recurse once
  // per level, so a deep input would overflow the stack before the first
  // step.
  checkSize(node);
  return firstDerivationOf(strategy(node, context));
};
