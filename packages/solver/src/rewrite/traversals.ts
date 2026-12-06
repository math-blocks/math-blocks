import type * as Semantic from '@math-blocks/semantic';

import { choice, repeat } from './combinators';
import { bind, mapNode } from './trace';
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
        return bind(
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
