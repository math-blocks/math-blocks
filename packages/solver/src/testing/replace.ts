import * as Semantic from '@math-blocks/semantic';

import type { DraftStep } from '../types';

type Node = Semantic.types.Node;

/**
 * Replaces the node with `step.before`'s id by `step.after`.  Unlike
 * `applyStep`, it never splices a sum into its parent sum, so a later step
 * whose `before` is that sum can still find it.
 * TODO(#1255): use `applyStep` once it handles this.
 *
 * @param root The tree to search.  It isn't modified.
 * @param step The step to apply.
 * @returns A copy of `root` with the replacement made, or `undefined` if
 *   `root` has no node with `step.before`'s id.
 */
export const replaceNode = (root: Node, step: DraftStep): Node | undefined => {
  let found = false;
  const result = Semantic.util.traverse(root, {
    exit: (n) => {
      if (n.id === step.before.id) {
        found = true;
        return step.after;
      }
      return undefined;
    },
  });
  return found ? result : undefined;
};

/**
 * @param node The tree to describe.
 * @returns A string that's the same for two trees that differ only in node
 *   ids and source locations.
 */
export const treeKey = (node: Node): string =>
  JSON.stringify(node, (k, value: unknown) =>
    k === 'id' || k === 'loc' ? undefined : value,
  );
