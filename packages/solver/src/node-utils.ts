import type * as Semantic from '@math-blocks/semantic';

import type { NodeId } from './types';

type Node = Semantic.types.Node;

/**
 * The child nodes of `node`, in the order they're printed.
 *
 * TODO(#1227): list children with a helper from `@math-blocks/semantic`
 * instead of treating any field with `type` and `id` as a node.
 */
export const getChildren = (node: Node): readonly Node[] => {
  const children: Node[] = [];
  for (const value of Object.values(node) as unknown[]) {
    if (Array.isArray(value)) {
      for (const item of value as unknown[]) {
        if (isNode(item)) {
          children.push(item);
        }
      }
    } else if (isNode(value)) {
      children.push(value);
    }
  }
  return children;
};

export const isNode = (value: unknown): value is Node =>
  typeof value === 'object' &&
  value !== null &&
  'type' in value &&
  'id' in value;

/**
 * Every node in `root`'s tree, `root` first, parents before their children.
 */
export const getNodes = (root: Node): readonly Node[] => {
  const nodes: Node[] = [];
  const visit = (node: Node): void => {
    nodes.push(node);
    for (const child of getChildren(node)) {
      visit(child);
    }
  };
  visit(root);
  return nodes;
};

export const getIds = (root: Node): Set<NodeId> =>
  new Set(getNodes(root).map((node) => node.id));

/**
 * The ancestors of the node with `id` in `root`'s tree, nearest first, or
 * `undefined` if it isn't in the tree.
 */
export const getAncestors = (
  root: Node,
  id: NodeId,
): readonly Node[] | undefined => {
  const path: Node[] = [];
  const visit = (node: Node): boolean => {
    if (node.id === id) {
      return true;
    }
    path.push(node);
    for (const child of getChildren(node)) {
      if (visit(child)) {
        return true;
      }
    }
    path.pop();
    return false;
  };
  return visit(root) ? path.reverse() : undefined;
};

/**
 * A key that two nodes share when they print the same, whatever their ids.
 */
export const getShape = (node: Node): string => {
  const parts: string[] = [node.type];
  for (const [key, value] of Object.entries(node) as [string, unknown][]) {
    if (
      key === 'id' ||
      key === 'type' ||
      key === 'loc' ||
      key === 'source' ||
      key === 'style'
    ) {
      continue;
    }
    if (Array.isArray(value)) {
      const items = (value as unknown[]).map((item) =>
        isNode(item) ? getShape(item) : JSON.stringify(item),
      );
      parts.push(`${key}:[${items.join(',')}]`);
    } else if (isNode(value)) {
      parts.push(`${key}:${getShape(value)}`);
    } else {
      parts.push(`${key}:${JSON.stringify(value)}`);
    }
  }
  return `(${parts.join(' ')})`;
};
