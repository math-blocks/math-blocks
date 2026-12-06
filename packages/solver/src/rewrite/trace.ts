import type * as Semantic from '@math-blocks/semantic';

import type { DraftStep } from '../types';

import type {
  Branch,
  Context,
  Derivation,
  Rule,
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
export function* bind(
  trace: Trace,
  next: (node: Node) => Trace,
): Generator<Branch> {
  for (const branch of trace) {
    if (branch.type === 'done') {
      yield* next(branch.node);
    } else {
      yield { ...branch, next: () => bind(branch.next(), next) };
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
 * A strategy that applies `rule` at the node it's given and then finishes.
 * It has one alternative for each step the rule yields, in the same order.
 */
export const fromRule = (rule: Rule): Strategy =>
  function* (node, context): Generator<StepBranch> {
    for (const step of rule.apply(node, context)) {
      yield {
        type: 'step',
        step,
        path: context.path,
        node: step.after,
        next: () => done(step.after),
      };
    }
  };

// `steps` holds the steps taken so far on the current path. It's shared
// across the recursion so that building the result is linear in its length.
const firstDerivation = (
  trace: Trace,
  steps: DraftStep[],
): Derivation | undefined => {
  for (const branch of trace) {
    if (branch.type === 'done') {
      return { steps, node: branch.node };
    }
    steps.push(branch.step);
    const result = firstDerivation(branch.next(), steps);
    if (result) {
      return result;
    }
    // This step leads to a dead end, so try the next alternative.
    steps.pop();
  }
  return undefined;
};

function* allDerivations(
  trace: Trace,
  steps: DraftStep[],
): Generator<Derivation> {
  for (const branch of trace) {
    if (branch.type === 'done') {
      // Copy, because `steps` keeps changing as the search continues.
      yield { steps: [...steps], node: branch.node };
    } else {
      steps.push(branch.step);
      yield* allDerivations(branch.next(), steps);
      steps.pop();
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
  allDerivations(trace, []);

/**
 * Returns the preferred derivation in `trace`: the first alternative at every
 * point, backtracking past dead ends. Returns `undefined` if no alternative
 * finishes.
 *
 * Use this when you already have a trace, for example to check whether a
 * step's continuation (`branch.next()`) can finish. Only the branches needed
 * to find the derivation are computed.
 */
export const firstDerivationOf = (trace: Trace): Derivation | undefined =>
  firstDerivation(trace, []);

/**
 * Applies `strategy` to `node` and returns its preferred derivation (see
 * `firstDerivationOf`). Returns `undefined` if the strategy fails.
 */
export const run = (
  strategy: Strategy,
  node: Node,
  context: Context = rootContext(),
): Derivation | undefined => firstDerivationOf(strategy(node, context));
