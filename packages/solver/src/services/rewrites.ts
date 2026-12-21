import * as Semantic from '@math-blocks/semantic';

import { applyStep } from '../apply';
import { childrenOf } from '../rewrite/traversals';
import type { Context } from '../rewrite/types';
import type { DraftStep } from '../types';

type Node = Semantic.types.Node;

/** A step that rewrites one node, such as a `DraftStep` or a `MistakeStep`. */
export type Rewriting = {
  readonly before: Node;
  readonly after: Node;
};

/** A step taken somewhere in an expression. */
export type Rewrite<S extends Rewriting> = {
  readonly step: S;
  /** The ancestors of `step.before`, root first. */
  readonly path: readonly Node[];
  /** The whole expression after the step. */
  readonly node: Node;
};

/**
 * `root` with `before`, one of its nodes (found by id), replaced by `after`.
 * A sum that replaces a term of a sum is spliced into it, as `applyStep`
 * does.
 *
 * @param root The whole expression.
 * @param before The node to replace.
 * @param after What it becomes.
 * @returns The whole expression after the replacement.
 */
export const replaceNode = (root: Node, before: Node, after: Node): Node =>
  // `applyStep` only reads `before` and `after`.
  applyStep(root, { before, after } as DraftStep);

/**
 * Every step `apply` can take at every numeric node or relation of `root`,
 * parents before children, left to right, with the whole expression after
 * each.
 *
 * A rule that throws at a node is treated as not applying there: diagnosis
 * tries every rule everywhere, including places `simplify` never would. A
 * step that can't be put back into `root` is skipped the same way.
 *
 * @param root The whole expression or relation.
 * @param apply Gives the steps that can be taken at a node, such as a rule's
 *   `apply`.
 * @returns The steps, lazily.
 */
export function* rewritesAnywhere<S extends Rewriting>(
  root: Node,
  apply: (node: Node, context: Context) => Iterable<S>,
): Generator<Rewrite<S>> {
  const visit = function* (
    node: Node,
    path: readonly Node[],
  ): Generator<Rewrite<S>> {
    if (
      Semantic.util.isNumeric(node) ||
      Semantic.util.isNumericRelation(node)
    ) {
      let steps: S[] = [];
      try {
        steps = [...apply(node, { path })];
      } catch {
        steps = [];
      }
      for (const step of steps) {
        let after: Node;
        try {
          after = replaceNode(root, step.before, step.after);
        } catch {
          continue;
        }
        yield { step, path, node: after };
      }
    }
    for (const child of childrenOf(node)) {
      yield* visit(child, [...path, node]);
    }
  };
  yield* visit(root, []);
}
