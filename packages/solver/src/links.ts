import { getId } from '@math-blocks/core';
import type * as Semantic from '@math-blocks/semantic';

import type { DraftStep, NodeId, NodeLink, Step } from './types';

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

const isNode = (value: unknown): value is Node =>
  typeof value === 'object' &&
  value !== null &&
  'type' in value &&
  'id' in value;

/**
 * Copies `node` and every node inside it, giving each copy a fresh id, so
 * that a node can appear more than once in a tree without two nodes sharing
 * an id.  For each node copied, `[original, copy]` is added to `links`
 * unless `shouldLink` says not to, e.g. because the original isn't in the
 * step's `before`.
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

const getIds = (root: Node): Set<NodeId> =>
  new Set(getNodes(root).map((node) => node.id));

/**
 * The ancestors of the node with `id` in `root`'s tree, nearest first, or
 * `undefined` if it isn't in the tree.
 */
const getAncestors = (root: Node, id: NodeId): readonly Node[] | undefined => {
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
const getShape = (node: Node): string => {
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
 * The highest nodes of `root`'s tree that have no part in `others`: neither
 * they nor any node inside them has an id in `others`.  When the same node
 * appears more than once in `root`, only its first appearance counts as a
 * part of `others`, so that a copy of it counts as new.
 */
const getHighestUnshared = (
  root: Node,
  others: ReadonlySet<NodeId>,
): Node[] => {
  const claimed = new Set<NodeId>();
  // Whether each node, in the order they're visited, shares a part with
  // `others`.
  const shares: boolean[] = [];
  const mark = (node: Node): boolean => {
    const index = shares.length;
    shares.push(false);
    let result = false;
    if (others.has(node.id) && !claimed.has(node.id)) {
      claimed.add(node.id);
      result = true;
    }
    for (const child of getChildren(node)) {
      if (mark(child)) {
        result = true;
      }
    }
    shares[index] = result;
    return result;
  };
  mark(root);

  const result: Node[] = [];
  const seen = new Set<NodeId>();
  let index = 0;
  const visit = (node: Node, collecting: boolean): void => {
    const shared = shares[index++];
    const take = collecting && !shared;
    if (take && !seen.has(node.id)) {
      seen.add(node.id);
      result.push(node);
    }
    for (const child of getChildren(node)) {
      visit(child, collecting && !take);
    }
  };
  visit(root, true);
  return result;
};

/**
 * Works out the links of a step that has no substeps by comparing its
 * `before` and `after` trees.
 *
 * Nodes that keep their id are unchanged.  The highest nodes of `before` with
 * no part left in `after` were removed or rewritten, and the highest nodes of
 * `after` with no part from `before` were added or are what something was
 * rewritten as.  A node that was rebuilt around unchanged parts, like the sum
 * in `10 -> 10 - 6`, isn't linked itself.
 *
 * A removed node and an added node that print the same are linked to each
 * other.  The rest are each linked to all the others, which is right for a
 * step that rewrites one part of an expression.  A step that makes several
 * separate changes sets its own links instead.
 */
export const diffLinks = (before: Node, after: Node): readonly NodeLink[] => {
  const removed = getHighestUnshared(before, getIds(after));
  const added = getHighestUnshared(after, getIds(before));

  const links: NodeLink[] = [...getMoves(before, after)];
  const unmatched: Node[] = [];
  const addedByShape = new Map<string, Node[]>();
  for (const node of added) {
    const shape = getShape(node);
    addedByShape.set(shape, [...(addedByShape.get(shape) ?? []), node]);
  }
  for (const node of removed) {
    const match = addedByShape.get(getShape(node))?.shift();
    if (match) {
      links.push([node.id, match.id]);
    } else {
      unmatched.push(node);
    }
  }
  const remainingAdded = [...addedByShape.values()].flat();
  // Keep the added nodes in the order they're printed.
  remainingAdded.sort((a, b) => added.indexOf(a) - added.indexOf(b));

  if (unmatched.length > 0 && remainingAdded.length > 0) {
    for (const oldNode of unmatched) {
      for (const newNode of remainingAdded) {
        links.push([oldNode.id, newNode.id]);
      }
    }
  } else {
    for (const oldNode of unmatched) {
      links.push([oldNode.id, undefined]);
    }
    for (const newNode of remainingAdded) {
      links.push([undefined, newNode.id]);
    }
  }

  if (links.length === 0) {
    // Nothing was added, removed or moved, but a node can still change while
    // keeping all its parts, e.g. `- 6` becoming `+ -6`.
    links.push(...getRebuilds(before, after));
  }
  return links;
};

/**
 * The longest run of `values` that only goes up, as indices into `values`.
 */
const getLongestIncreasing = (values: readonly number[]): Set<number> => {
  const lengths = values.map(() => 1);
  const previous = values.map(() => -1);
  values.forEach((value, i) => {
    for (let j = 0; j < i; j++) {
      if (values[j] < value && lengths[j] + 1 > lengths[i]) {
        lengths[i] = lengths[j] + 1;
        previous[i] = j;
      }
    }
  });
  const result = new Set<number>();
  let index = lengths.indexOf(Math.max(...lengths));
  while (index !== -1) {
    result.add(index);
    index = previous[index];
  }
  return result;
};

/**
 * Nodes that keep their id but that the step moved to another place among
 * their siblings, as `[a, a]` links.
 */
const getMoves = (before: Node, after: Node): NodeLink[] => {
  const oldPlaces = new Map<NodeId, { parent: NodeId; index: number }>();
  for (const node of getNodes(before)) {
    getChildren(node).forEach((child, index) => {
      oldPlaces.set(child.id, { parent: node.id, index });
    });
  }
  const moves: NodeLink[] = [];
  for (const node of getNodes(after)) {
    // Group the children that kept their id by the node they were in.
    const byOldParent = new Map<NodeId, { id: NodeId; index: number }[]>();
    for (const child of getChildren(node)) {
      const place = oldPlaces.get(child.id);
      if (place) {
        const siblings = byOldParent.get(place.parent) ?? [];
        siblings.push({ id: child.id, index: place.index });
        byOldParent.set(place.parent, siblings);
      }
    }
    for (const siblings of byOldParent.values()) {
      const inOrder = getLongestIncreasing(siblings.map((s) => s.index));
      siblings.forEach((sibling, i) => {
        if (!inOrder.has(i)) {
          moves.push([sibling.id, sibling.id]);
        }
      });
    }
  }
  return moves;
};

/**
 * The deepest nodes that changed in place: walks `before` and `after`
 * together, matching children by id, and links the children that don't match
 * each other.  A node that differs when all its children match is linked
 * itself.
 */
const getRebuilds = (before: Node, after: Node): NodeLink[] => {
  if (getShape(before) === getShape(after)) {
    return [];
  }
  if (before.type !== after.type) {
    return [[before.id, after.id]];
  }
  const oldChildren = getChildren(before);
  const newChildren = getChildren(after);
  const links: NodeLink[] = [];
  const unmatchedOld = oldChildren.filter(
    (child) => !newChildren.some((c) => c.id === child.id),
  );
  const unmatchedNew = newChildren.filter(
    (child) => !oldChildren.some((c) => c.id === child.id),
  );
  if (
    unmatchedOld.length === unmatchedNew.length &&
    unmatchedOld.every((child, i) => child.type === unmatchedNew[i].type)
  ) {
    // The same number of each, of the same types: compare them in order.
    unmatchedOld.forEach((child, i) => {
      links.push(...getRebuilds(child, unmatchedNew[i]));
    });
  } else {
    for (const oldChild of unmatchedOld) {
      for (const newChild of unmatchedNew) {
        links.push([oldChild.id, newChild.id]);
      }
    }
    if (unmatchedNew.length === 0) {
      unmatchedOld.forEach((child) => links.push([child.id, undefined]));
    }
    if (unmatchedOld.length === 0) {
      unmatchedNew.forEach((child) => links.push([undefined, child.id]));
    }
  }
  for (const newChild of newChildren) {
    const oldChild = oldChildren.find((c) => c.id === newChild.id);
    if (oldChild) {
      links.push(...getRebuilds(oldChild, newChild));
    }
  }
  return links.length > 0 ? links : [[before.id, after.id]];
};

/**
 * The `value` nodes of every 'do the same operation to both sides' step in
 * `step`'s tree, `step` included.
 */
export const getValues = (step: DraftStep): readonly Node[] => {
  const values: Node[] = [];
  const visit = (current: DraftStep): void => {
    if ('value' in current) {
      values.push(current.value);
    }
    current.substeps.forEach(visit);
  };
  visit(step);
  return values;
};

/**
 * The ids of the `value` nodes of every 'do the same operation to both sides'
 * step in `step`'s tree, `step` included.  A link can start at one of these.
 */
export const getValueIds = (step: DraftStep): Set<NodeId> =>
  new Set(getValues(step).map((value) => value.id));

/**
 * Works out a parent step's links from its substeps' links, so that they go
 * straight from `before` to `after`.
 *
 * It follows each node in `after` that some substep produced back to the nodes
 * of `before` it came from: `[a, b]` then `[b, c]` becomes `[a, c]`.  A node
 * that was added and then removed drops out.  Nodes of `before` that are gone
 * from `after` without becoming anything are listed as removed.
 */
export const composeLinks = (
  before: Node,
  after: Node,
  substeps: readonly Step[],
): readonly NodeLink[] => {
  const beforeIds = getIds(before);
  const valueIds = new Set<NodeId>();
  for (const substep of substeps) {
    for (const id of getValueIds(substep)) {
      valueIds.add(id);
    }
  }

  // For each node a substep produced, the nodes of `before` (or values) that
  // it came from.  An empty set means it's new.
  const origins = new Map<NodeId, ReadonlySet<NodeId>>();
  const originsOf = (node: Node, tree: Node): ReadonlySet<NodeId> => {
    const known = origins.get(node.id);
    if (known) {
      return known;
    }
    if (beforeIds.has(node.id) || valueIds.has(node.id)) {
      return new Set([node.id]);
    }
    // A part of a node that an earlier substep produced comes from wherever
    // that node came from.
    for (const ancestor of getAncestors(tree, node.id) ?? []) {
      const inherited = origins.get(ancestor.id);
      if (inherited) {
        return inherited;
      }
    }
    // A node that was rebuilt around other nodes, like the sum in `10 - 6`,
    // comes from wherever they came from.
    const result = new Set<NodeId>();
    for (const child of getChildren(node)) {
      for (const id of originsOf(child, tree)) {
        result.add(id);
      }
    }
    return result;
  };

  for (const substep of substeps) {
    const produced = new Map<NodeId, Set<NodeId>>();
    const nodes = new Map(
      [...getNodes(substep.before), ...getValues(substep)].map((node) => [
        node.id,
        node,
      ]),
    );
    for (const [oldId, newId] of substep.links) {
      if (newId === undefined) {
        continue;
      }
      const oldNode = oldId === undefined ? undefined : nodes.get(oldId);
      const from = oldNode
        ? originsOf(oldNode, substep.before)
        : new Set<NodeId>();
      const entry = produced.get(newId) ?? new Set<NodeId>();
      for (const id of from) {
        entry.add(id);
      }
      produced.set(newId, entry);
    }
    // A node that an earlier substep produced is still that node when a
    // later one rebuilds it without linking it, e.g. `-10` becoming `- 10`.
    const rebuilt = origins.get(substep.before.id);
    if (
      rebuilt &&
      substep.after.id !== substep.before.id &&
      !produced.has(substep.after.id)
    ) {
      origins.set(substep.after.id, rebuilt);
    }
    for (const [id, from] of produced) {
      // A node can stand for more than one thing, e.g. an expression that a
      // system's solution substitutes for a variable keeps its ids, so it
      // comes both from where it was worked out and from the variable.
      const existing = origins.get(id);
      origins.set(id, existing ? new Set([...existing, ...from]) : from);
    }
  }

  const links: NodeLink[] = [];
  const used = new Set<NodeId>();

  // The highest nodes of `after` that a substep produced.
  const visitAfter = (node: Node): void => {
    const from = origins.get(node.id);
    if (!from) {
      getChildren(node).forEach(visitAfter);
      return;
    }
    const sources = [...from].filter(
      (id) => beforeIds.has(id) || valueIds.has(id),
    );
    if (sources.length === 0) {
      links.push([undefined, node.id]);
    }
    for (const id of sources) {
      links.push([id, node.id]);
      used.add(id);
    }
  };
  visitAfter(after);

  // The highest nodes of `before` that are gone from `after` without becoming
  // anything.
  const afterIds = getIds(after);
  const isGone = (node: Node): boolean =>
    getNodes(node).every((n) => !afterIds.has(n.id) && !used.has(n.id));
  const visitBefore = (node: Node): void => {
    if (used.has(node.id)) {
      return;
    }
    if (isGone(node)) {
      links.push([node.id, undefined]);
      return;
    }
    getChildren(node).forEach(visitBefore);
  };
  visitBefore(before);

  return links;
};

/**
 * Fills in the links of `draft` and of all its substeps.  Links a draft sets
 * itself are kept.
 */
export const finishStep = <TDraft extends DraftStep>(
  draft: TDraft,
): Extract<Step, { kind: TDraft['kind'] }> => {
  const substeps = draft.substeps.map((substep) => finishStep(substep));
  const links =
    draft.links ??
    (substeps.length > 0
      ? composeLinks(draft.before, draft.after, substeps)
      : diffLinks(draft.before, draft.after));
  return { ...draft, substeps, links } as unknown as Extract<
    Step,
    { kind: TDraft['kind'] }
  >;
};

/**
 * One group of matching nodes in a step: what they were, and what they became.
 */
export type LinkGroup = {
  /**
   * Nodes of the step's `before`, plus the step's `value` when the group
   * starts at it.
   */
  readonly before: readonly NodeId[];
  /** Nodes of the step's `after`. */
  readonly after: readonly NodeId[];
};

/**
 * Splits a step's links into groups of matching nodes, for example to give
 * each group its own colour.
 *
 * Links that share a node are in one group: `[y/3, 7y/3]` and `[2y, 7y/3]`
 * make one group.  A link whose nodes sit inside another link's nodes joins
 * that link's group.  Groups are in the order their first `after` node is
 * printed, or their first `before` node when they have no `after` nodes.
 */
export const groupLinks = (
  step: Pick<Step, 'before' | 'after' | 'links'>,
): readonly LinkGroup[] => {
  const parent = new Map<NodeId, NodeId>();
  const find = (id: NodeId): NodeId => {
    let root = id;
    while (parent.get(root) !== root) {
      root = parent.get(root) as NodeId;
    }
    return root;
  };
  const add = (id: NodeId): void => {
    if (!parent.has(id)) {
      parent.set(id, id);
    }
  };
  const union = (a: NodeId, b: NodeId): void => {
    add(a);
    add(b);
    const rootA = find(a);
    const rootB = find(b);
    if (rootA !== rootB) {
      parent.set(rootB, rootA);
    }
  };

  const beforeLinked = new Set<NodeId>();
  const afterLinked = new Set<NodeId>();
  for (const [oldId, newId] of step.links) {
    if (oldId !== undefined) {
      add(oldId);
      beforeLinked.add(oldId);
    }
    if (newId !== undefined) {
      add(newId);
      afterLinked.add(newId);
    }
    if (oldId !== undefined && newId !== undefined) {
      union(oldId, newId);
    }
  }

  // Join a linked node to the nearest linked node above it.
  const joinNested = (root: Node, linked: ReadonlySet<NodeId>): void => {
    const visit = (node: Node, nearest: NodeId | undefined): void => {
      let next = nearest;
      if (linked.has(node.id)) {
        if (nearest !== undefined) {
          union(nearest, node.id);
        }
        next = node.id;
      }
      getChildren(node).forEach((child) => visit(child, next));
    };
    visit(root, undefined);
  };
  joinNested(step.before, beforeLinked);
  joinNested(step.after, afterLinked);

  const order = (root: Node): Map<NodeId, number> =>
    new Map(getNodes(root).map((node, index) => [node.id, index]));
  const afterOrder = order(step.after);
  const beforeOrder = order(step.before);

  const groups = new Map<
    NodeId,
    { before: NodeId[]; after: NodeId[]; key: [number, number] }
  >();
  const getGroup = (
    id: NodeId,
  ): { before: NodeId[]; after: NodeId[]; key: [number, number] } => {
    const root = find(id);
    let group = groups.get(root);
    if (!group) {
      group = {
        before: [],
        after: [],
        key: [Infinity, Infinity],
      };
      groups.set(root, group);
    }
    return group;
  };
  for (const id of beforeLinked) {
    const group = getGroup(id);
    group.before.push(id);
    group.key[1] = Math.min(group.key[1], beforeOrder.get(id) ?? Infinity);
  }
  for (const id of afterLinked) {
    const group = getGroup(id);
    group.after.push(id);
    group.key[0] = Math.min(group.key[0], afterOrder.get(id) ?? Infinity);
  }

  const compare = (a: number, b: number): number =>
    a === b ? 0 : a < b ? -1 : 1;
  const byPosition =
    (positions: Map<NodeId, number>) =>
    (a: NodeId, b: NodeId): number =>
      compare(positions.get(a) ?? Infinity, positions.get(b) ?? Infinity);

  return [...groups.values()]
    .sort((a, b) => compare(a.key[0], b.key[0]) || compare(a.key[1], b.key[1]))
    .map((group) => ({
      before: group.before.sort(byPosition(beforeOrder)),
      after: group.after.sort(byPosition(afterOrder)),
    }));
};
