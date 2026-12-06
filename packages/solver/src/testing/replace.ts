import * as Semantic from '@math-blocks/semantic';

import type { DraftStep } from '../types';

type Node = Semantic.types.Node;

/**
 * Replaces the node with `step.before`'s id by `step.after`, or returns
 * `undefined` if `root` has no such node.  Unlike `applyStep`, it never
 * splices a sum into its parent sum, so a later step whose `before` is that
 * sum can still find it.
 * TODO(#1255): use `applyStep` once it handles this.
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

/** A string that's the same for two trees that differ only in node ids. */
export const treeKey = (node: Node): string =>
  JSON.stringify(node, (k, value: unknown) =>
    k === 'id' || k === 'loc' ? undefined : value,
  );
