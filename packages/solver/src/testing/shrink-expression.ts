/**
 * Shrinks a failing expression to a smaller one that still fails, so that a
 * harness can report something short enough to read and to turn into a unit
 * test.
 *
 * The search is greedy.  It tries one small edit at a time, root first, and
 * keeps the first edit that gives a smaller expression that still fails.
 * Then it starts over from the root, until no edit helps.  The edits are:
 *
 * - drop one term of a sum, or one factor of a product, with three or more
 * - replace a node with one of its children, e.g. `(x + 1)^2` with `x + 1`
 * - replace a node with `0`, `1`, `2` or one of the expression's variables
 *
 * Each candidate is printed and parsed again, so it has the shape the parser
 * gives for what a student would type, as random expressions do.
 *
 * This finds a local minimum, not the smallest failing expression, but it's
 * usually small: random expressions of 20 or so nodes shrink to 5 to 10.
 */
import * as Semantic from '@math-blocks/semantic';

import { getChildren, getNodes } from '../node-utils';
import { parse, print } from '../test-util';

type Node = Semantic.types.Node;

const { builders } = Semantic;

const RELATIONS: readonly string[] = [
  'Equals',
  'NotEquals',
  'LessThan',
  'LessThanOrEquals',
  'GreaterThan',
  'GreaterThanOrEquals',
];

export type ShrinkOptions = {
  /**
   * The most times to call `stillFails`.  The search stops there and returns
   * the smallest failing expression it has found.
   */
  readonly maxChecks?: number;
};

/**
 * Whether `a` is smaller than `b`: it has fewer nodes, or as many but a
 * shorter printed form, e.g. `2` and `12`, or the same length but an earlier
 * one in character order, e.g. `0` and `3`.  It's a strict order, so the
 * search can't go round in circles.
 */
const isSmaller = (a: Node, b: Node): boolean => {
  const nodesA = getNodes(a).length;
  const nodesB = getNodes(b).length;
  if (nodesA !== nodesB) {
    return nodesA < nodesB;
  }
  const printedA = print(a);
  const printedB = print(b);
  return printedA.length !== printedB.length
    ? printedA.length < printedB.length
    : printedA < printedB;
};

/** The trees to try in place of `target`, biggest cuts first. */
const replacements = (target: Node, leaves: readonly Node[]): Node[] => {
  const result: Node[] = [];
  if (
    (target.type === 'Add' || target.type === 'Mul') &&
    target.args.length > 2
  ) {
    for (let i = 0; i < target.args.length; i++) {
      const args = target.args.filter((_, j) => j !== i);
      result.push(
        target.type === 'Add'
          ? builders.add(args)
          : builders.mul(args, target.implicit),
      );
    }
  }
  // An equation or inequality stays one, so that the same problems apply.
  if (!RELATIONS.includes(target.type)) {
    result.push(...getChildren(target), ...leaves);
  }
  return result;
};

const replace = (root: Node, target: Node, replacement: Node): Node =>
  Semantic.util.traverse(root, {
    exit: (node) => (node.id === target.id ? replacement : undefined),
  });

/** Prints and parses `node`, or returns `undefined` if that fails. */
const reparse = (node: Node): Node | undefined => {
  try {
    return parse(print(node));
  } catch {
    return undefined;
  }
};

/**
 * Every expression that's `root` with one edit, in the order to try them.
 */
function* candidates(root: Node): Generator<Node> {
  const variables = [
    ...new Set(
      getNodes(root).flatMap((node) =>
        node.type === 'Identifier' ? [node.name] : [],
      ),
    ),
  ].sort();
  const leaves = (): Node[] => [
    builders.number('0'),
    builders.number('1'),
    builders.number('2'),
    ...variables.map((name) => builders.identifier(name)),
  ];
  for (const target of getNodes(root)) {
    for (const replacement of replacements(target, leaves())) {
      const candidate = reparse(replace(root, target, replacement));
      if (candidate) {
        yield candidate;
      }
    }
  }
}

/**
 * Returns a smaller expression than `node` for which `stillFails` returns
 * `true`, or `node` itself if there's none.
 *
 * @param node An expression, equation or inequality that fails a check.
 * @param stillFails Whether a candidate still fails.  Make it specific to the
 *   failure, e.g. the same kind of step being wrong, so that the search
 *   doesn't wander off to a different bug.  If it throws, the candidate
 *   doesn't count as failing.
 * @param options How long to search for.
 * @returns The smallest failing expression found.
 */
export const shrinkExpression = (
  node: Node,
  stillFails: (candidate: Node) => boolean,
  { maxChecks = 2000 }: ShrinkOptions = {},
): Node => {
  let current = node;
  let checks = 0;
  const fails = (candidate: Node): boolean => {
    checks++;
    try {
      return stillFails(candidate);
    } catch {
      return false;
    }
  };

  let improved = true;
  while (improved && checks < maxChecks) {
    improved = false;
    for (const candidate of candidates(current)) {
      if (checks >= maxChecks) {
        break;
      }
      if (isSmaller(candidate, current) && fails(candidate)) {
        current = candidate;
        improved = true;
        break;
      }
    }
  }
  return current;
};
