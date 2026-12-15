import type * as Semantic from '@math-blocks/semantic';

import { choice, repeat } from './combinators';
import { andThen, mapNode } from './trace';
import type { Branch, Context, Strategy, Trace } from './types';

type Node = Semantic.types.Node;

// Where a child sits in its parent: `node[key]`, or `node[key][index]` when
// `key` holds an array of children.
type ChildSlot = {
  readonly key: string;
  readonly index?: number;
};

// The children of `node`, in the order `Semantic.util.traverse` visits them:
// each property that holds a node, or an array of nodes, in property order.
// As in `traverse`, every array property is assumed to hold nodes.
const childSlotsOf = (node: Node): readonly ChildSlot[] => {
  const slots: ChildSlot[] = [];
  for (const [key, value] of Object.entries(node) as [string, unknown][]) {
    if (Array.isArray(value)) {
      for (let index = 0; index < value.length; index++) {
        slots.push({ key, index });
      }
    } else if (
      (value as Node | null | undefined)?.hasOwnProperty('type') ??
      false
    ) {
      slots.push({ key });
    }
  }
  return slots;
};

const getChild = (node: Node, slot: ChildSlot): Node => {
  const value = (node as unknown as Record<string, unknown>)[slot.key];
  return slot.index === undefined
    ? (value as Node)
    : (value as readonly Node[])[slot.index];
};

/**
 * The children of `node`, in the order the traversals visit them (the same
 * order as `Semantic.util.traverse`).
 *
 * @param node A node.
 * @returns Its children.
 */
export const childrenOf = (node: Node): readonly Node[] =>
  childSlotsOf(node).map((slot) => getChild(node, slot));

// `node` with the child at `slot` replaced by `child`.
const setChild = (node: Node, slot: ChildSlot, child: Node): Node => {
  const record = node as unknown as Record<string, unknown>;
  if (slot.index === undefined) {
    return { ...node, [slot.key]: child };
  }
  const children = [...(record[slot.key] as readonly Node[])];
  children[slot.index] = child;
  return { ...node, [slot.key]: children };
};

// The context for the children of `node`: its own path plus `node`.
const childContext = (node: Node, context: Context): Context => ({
  path: [...context.path, node],
});

/**
 * Applies `strategy` at every node, children before parents, and rebuilds
 * the expression around the results. Fails if `strategy` fails at any node,
 * so wrap it in `tryS` (or use a strategy that always succeeds) to leave
 * some nodes alone. This is Stratego's `bottomup`.
 *
 * Children are visited in property order, the same order as
 * `Semantic.util.traverse`. A node's children are each rewritten in full
 * before `strategy` runs at the node, and `strategy` sees the node with its
 * rewritten children.
 *
 * The `path` given to `strategy` at a node holds its ancestors as they were
 * before this traversal started rewriting them, the same `path` that
 * `simplify()` passes to transforms today. New children that `strategy`
 * creates at a node aren't visited by this traversal.
 */
export const bottomup =
  (strategy: Strategy): Strategy =>
  (node, context) => {
    const slots = childSlotsOf(node);
    const inner = childContext(node, context);
    // Rewrites the children from `slots[i]` on, then applies `strategy`.
    const from =
      (i: number) =>
      (current: Node): Trace => {
        if (i === slots.length) {
          return strategy(current, context);
        }
        const slot = slots[i];
        return andThen(
          mapNode(bottomup(strategy)(getChild(current, slot), inner), (child) =>
            setChild(current, slot, child),
          ),
          from(i + 1),
        );
      };
    return from(0)(node);
  };

/**
 * Applies `strategy` to the first child it applies to, in property order,
 * and rebuilds `node` around the result. Fails if it applies to none. This
 * is Stratego's `one`, with left-biased choice between children.
 */
const one =
  (strategy: Strategy): Strategy =>
  (node, context) =>
    choice(
      ...childSlotsOf(node).map(
        (slot): Strategy =>
          (current) =>
            mapNode(
              strategy(getChild(current, slot), childContext(current, context)),
              (child) => setChild(current, slot, child),
            ),
      ),
    )(node, context);

/**
 * Applies `strategy` once, at the first node where it applies, searching
 * bottom-up: within a node, its children's subtrees are searched (in
 * property order) before the node itself. Fails if `strategy` applies
 * nowhere. This is Stratego's `oncebu`.
 *
 * The node it applies at has no descendant where `strategy` applies, so
 * repeating it gives leftmost-innermost rewriting (see `innermost`).
 */
export const oncebu = (strategy: Strategy): Strategy =>
  function* (node, context): Generator<Branch> {
    yield* choice(one(oncebu(strategy)), strategy)(node, context);
  };

/**
 * `oncebu(strategy)`, but it remembers each subtree where `strategy` applied
 * nowhere and skips that subtree when it meets it again. When `oncebu` is
 * repeated, as in `repeat(oncebu(strategy))`, each step only rebuilds the
 * nodes on the path from the root to the node it rewrote, and the subtrees
 * beside that path are the same objects as before. So after the first
 * search, a search costs about as much as that path instead of the whole
 * expression.
 *
 * This is only the same as `oncebu(strategy)` if:
 *
 * - Nodes aren't changed in place, so that a subtree that's the same object
 *   is the same expression.
 * - Whether `strategy` applies anywhere in a subtree depends only on the
 *   subtree and on `contextKey` of its root's context. Within the subtree,
 *   the contexts are made from that context and the subtree itself, so
 *   `contextKey` has to capture what `strategy` reads from `context.path`
 *   at every node in the subtree, not just at its root.
 * - `strategy` fails by yielding nothing, not by throwing, and gives the
 *   same answer every time. Running out of budget throws, so it doesn't
 *   leave a subtree remembered as failed.
 *
 * The remembered subtrees are held weakly, keyed by node, so each strategy
 * that this returns keeps its own record for as long as the nodes live, and
 * reuses it across runs.
 *
 * @param strategy The strategy to apply once.
 * @param contextKey Sums up what `strategy` reads from a context, so that
 *   two contexts with the same key give the same result in every subtree.
 * @returns The strategy.
 */
export const oncebuSkippingFailures = (
  strategy: Strategy,
  contextKey: (node: Node, context: Context) => string,
): Strategy => {
  // The context keys under which each subtree had nowhere `strategy`
  // applies.
  const failedIn = new WeakMap<Node, Set<string>>();
  const search: Strategy = function* (node, context): Generator<Branch> {
    const key = contextKey(node, context);
    const failed = failedIn.get(node);
    if (failed?.has(key) === true) {
      return;
    }
    let applied = false;
    for (const branch of choice(one(search), strategy)(node, context)) {
      applied = true;
      yield branch;
    }
    // A search that threw, or that the caller stopped after a branch, never
    // gets here.
    if (!applied) {
      if (failed === undefined) {
        failedIn.set(node, new Set([key]));
      } else {
        failed.add(key);
      }
    }
  };
  return search;
};

/**
 * Applies `strategy` once, at the first node where it applies, searching
 * top-down: a node is tried before its children, and the children's
 * subtrees are searched in property order. Fails if `strategy` applies
 * nowhere. This is Stratego's `oncetd`.
 */
export const oncetd = (strategy: Strategy): Strategy =>
  function* (node, context): Generator<Branch> {
    yield* choice(strategy, one(oncetd(strategy)))(node, context);
  };

/**
 * Rewrites with `strategy` until it applies nowhere, or until it has been
 * applied `max` times, always at the leftmost-innermost node where it
 * applies. Always succeeds.
 *
 * This is `repeat(oncebu(strategy), { max })`. Stratego defines `innermost`
 * as `bottomup(try(s; innermost(s)))`, which reaches the same normal form
 * when `strategy` is confluent but can take the steps in a different order.
 * One step at a time is what the tutoring services need, and the cap stops
 * rules that loop.
 */
export const innermost = (
  strategy: Strategy,
  options: { readonly max: number },
): Strategy => repeat(oncebu(strategy), options);

/**
 * Applies `strategy` to argument `index` of `node`, such as one factor of a
 * product, and rebuilds `node` around the result. Fails if `node` has no
 * such argument or `strategy` fails there.
 *
 * @param index Which argument, from 0.
 * @param strategy The strategy to apply to it.
 * @returns The strategy.
 */
export const atArg =
  (index: number, strategy: Strategy): Strategy =>
  (node, context) => {
    const args = (node as { readonly args?: unknown }).args;
    if (!Array.isArray(args) || index < 0 || index >= args.length) {
      return [];
    }
    const slot: ChildSlot = { key: 'args', index };
    return mapNode(
      strategy(getChild(node, slot), childContext(node, context)),
      (child) => setChild(node, slot, child),
    );
  };

// `sum` with its term at `index` replaced by `term`. A sum takes the place of
// that term, as `applyStep` does, so `a + b` with `b` replaced by `c + d` is
// `a + c + d`, not `a + (c + d)`.
const spliceTerm = (sum: Node, index: number, term: Node): Node => {
  if (sum.type !== 'Add') {
    return term;
  }
  const terms = term.type === 'Add' ? term.args : [term];
  return {
    ...sum,
    args: [
      ...sum.args.slice(0, index),
      ...terms,
      ...sum.args.slice(index + 1),
    ] as unknown as Semantic.types.Add['args'],
  };
};

/**
 * Applies `strategy` to term `index` of `node`, as `Semantic.util.getTerms`
 * lists them: an argument of a sum, or `node` itself, as term 0, if it isn't
 * a sum. A sum that the term becomes is spliced into `node`'s terms, the way
 * `applyStep` applies a step that rewrites a term to a sum, unless `splice`
 * is `false`.
 *
 * @param index Which term, from 0.
 * @param strategy The strategy to apply to it.
 * @param options `splice`: whether a sum that the term becomes is spliced
 *   into `node`'s terms (the default) or kept as one term.
 * @returns The strategy. It fails if there's no such term or `strategy`
 *   fails there.
 */
export const atTerm =
  (
    index: number,
    strategy: Strategy,
    options: { readonly splice?: boolean } = {},
  ): Strategy =>
  (node, context) => {
    if (node.type !== 'Add') {
      return index === 0 ? strategy(node, context) : [];
    }
    if (index < 0 || index >= node.args.length) {
      return [];
    }
    return mapNode(
      strategy(node.args[index], childContext(node, context)),
      (term) =>
        // A term that's left as it is stays as it is, even if it's a sum.
        term === node.args[index]
          ? node
          : options.splice === false
            ? setChild(node, { key: 'args', index }, term)
            : spliceTerm(node, index, term),
    );
  };
