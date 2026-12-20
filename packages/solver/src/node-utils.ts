import { getId } from '@math-blocks/core';
import * as Semantic from '@math-blocks/semantic';

import type { NodeId, NodeLink } from './types';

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

/**
 * Copies `node` and every node inside it, giving each copy a fresh id, so
 * that a node can appear more than once in a tree without two nodes sharing
 * an id.  For each node copied, `[original, copy]` is added to `links`
 * unless `shouldLink` says not to, e.g. because the original isn't in the
 * step's `before`.
 *
 * TODO(#1227): copy nodes with a helper from `@math-blocks/semantic`.
 */
export const cloneNode = <T extends Node>(
  node: T,
  links: NodeLink[],
  shouldLink: (original: Node) => boolean = () => true,
): T => {
  const copy = (original: Node): Node => {
    const result: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(original) as [
      string,
      unknown,
    ][]) {
      if (Array.isArray(value)) {
        result[key] = (value as unknown[]).map((item) =>
          isNode(item) ? copy(item) : item,
        );
      } else if (isNode(value)) {
        result[key] = copy(value);
      } else {
        result[key] = value;
      }
    }
    result.id = getId();
    const cloned = result as unknown as Node;
    if (shouldLink(original)) {
      links.push([original.id, cloned.id]);
    }
    return cloned;
  };
  return copy(node) as T;
};

/**
 * Replaces each appearance of `ident` in `node` with `expr`, and links each
 * appearance to what replaced it.  The first appearance gets `expr` itself,
 * so it keeps the ids it has in the equation it came from.  Any others get
 * copies with fresh ids, so that no two nodes in the result share an id.
 */
export const substitute = <T extends Node>(
  node: T,
  ident: Semantic.types.Identifier,
  expr: Node,
): [T, NodeLink[]] => {
  const links: NodeLink[] = [];
  let used = false;
  const result = Semantic.util.traverse(node, {
    exit: (current) => {
      if (current.type === 'Identifier' && current.name === ident.name) {
        const replacement = used ? cloneNode(expr, []) : expr;
        used = true;
        links.push([current.id, replacement.id]);
        return replacement;
      }
    },
  });
  return [result as T, links];
};

/**
 * `root` with each node that's already appeared in it replaced by a copy
 * with fresh ids, so that no two of its nodes share an id.  The first
 * appearance keeps its ids, and a part of the tree with no repeats is kept
 * as it is.  A rule that writes the same part of its `before` more than once
 * in its `after`, such as the `x` in the power rule's `x^2` -> `2x^{2-1}`,
 * can build its `after` freely and then pass it through this.
 */
export const withoutRepeatedIds = <T extends Node>(root: T): T => {
  const seen = new Set<NodeId>();
  const visit = (node: Node): Node => {
    if (seen.has(node.id)) {
      const copy = cloneNode(node, []);
      for (const n of getNodes(copy)) {
        seen.add(n.id);
      }
      return copy;
    }
    seen.add(node.id);
    let changed = false;
    const result: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(node) as [string, unknown][]) {
      if (Array.isArray(value)) {
        result[key] = (value as unknown[]).map((item) => {
          if (!isNode(item)) {
            return item;
          }
          const child = visit(item);
          changed ||= child !== item;
          return child;
        });
      } else if (isNode(value)) {
        const child = visit(value);
        changed ||= child !== value;
        result[key] = child;
      } else {
        result[key] = value;
      }
    }
    return changed ? (result as unknown as Node) : node;
  };
  return visit(root) as T;
};
