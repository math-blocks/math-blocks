import * as Semantic from '@math-blocks/semantic';

import { firstDerivationOf, rootContext } from '../rewrite/trace';
import { childrenOf } from '../rewrite/traversals';
import type { Context, StepBranch, Strategy, Trace } from '../rewrite/types';

type Node = Semantic.types.Node;

const { NodeType } = Semantic;

/**
 * The step branches of `trace`, most preferred first, including steps the
 * strategy can't finish after.
 *
 * Strategy order is the hard preference: a step the trace offers earlier
 * comes first. Steps the strategy ranks equally (those that share a
 * `tieGroup`, such as the matches of one rule or the steps of `unordered`)
 * are ordered by `compareTied` instead. Each tie group stays where its first
 * step was.
 *
 * @param trace The alternatives to choose from.
 * @returns The step branches, most preferred first.
 */
export const rankSteps = (trace: Trace): StepBranch[] => {
  // Each group of tied steps, in the order of its first step. A step
  // without a tie group is a group of its own.
  const groups: StepBranch[][] = [];
  const byTieGroup = new Map<object, StepBranch[]>();
  for (const branch of trace) {
    if (branch.type !== 'step') {
      continue;
    }
    const { tieGroup } = branch;
    const group = tieGroup && byTieGroup.get(tieGroup);
    if (group) {
      group.push(branch);
    } else {
      const newGroup = [branch];
      groups.push(newGroup);
      if (tieGroup) {
        byTieGroup.set(tieGroup, newGroup);
      }
    }
  }
  // `sort` is stable, so steps that the tie-break can't tell apart keep the
  // strategy's order.
  return groups.flatMap((group) => [...group].sort(compareTied));
};

/**
 * Whether the strategy can finish after `branch`'s step. A combinator such
 * as `seq(a, b)` offers `a`'s step before it knows whether `b` succeeds
 * after it (see "Dead ends" in `rewrite/README.md`).
 *
 * This follows the rest of the preferred derivation after the step, so it
 * costs as much as finishing the strategy from there.
 *
 * @param branch A step branch.
 * @returns Whether some derivation continues from it.
 */
export const leadsSomewhere = (branch: StepBranch): boolean =>
  firstDerivationOf(branch.next()) !== undefined;

/**
 * Every step `strategy` allows from `node`, most preferred first (see
 * `rankSteps`), leaving out steps that lead to a dead end. This is the Ideas
 * framework's `allfirsts` service.
 *
 * Each branch's `node` is `node` after the step, and `next()` gives what the
 * strategy can do after it, so callers can carry on from the strategy's
 * position rather than starting again.
 *
 * @param node The expression or relation to start from.
 * @param strategy The strategy, such as `getSimplifyStepsStrategy()` or
 *   `solveLinearStrategy(ident)`. A strategy that groups all its steps into
 *   one, such as `getSimplifyStrategy()`, has only that one step to offer.
 * @param context Where `node` is, if it's part of a larger expression.
 * @returns The steps, most preferred first. Empty if the strategy can't take
 *   a step from `node`.
 */
export const nextSteps = (
  node: Node,
  strategy: Strategy,
  context: Context = rootContext(),
): StepBranch[] => rankSteps(strategy(node, context)).filter(leadsSomewhere);

/**
 * The preferred step from the alternatives in `trace`, skipping steps that
 * lead to a dead end. Only the steps it has to look at are checked for dead
 * ends.
 *
 * @param trace The alternatives to choose from.
 * @returns The preferred step, or `undefined` if no step leads anywhere.
 */
export const preferredStepOf = (trace: Trace): StepBranch | undefined =>
  rankSteps(trace).find(leadsSomewhere);

/**
 * The step `strategy` prefers from `node`: the first of `nextSteps`. This is
 * the Ideas framework's `onefirst` service. Only the steps it has to look at
 * are checked for dead ends.
 *
 * @param node The expression or relation to start from.
 * @param strategy The strategy.
 * @param context Where `node` is, if it's part of a larger expression.
 * @returns The preferred step, or `undefined` if the strategy can't take a
 *   step from `node`.
 */
export const nextStep = (
  node: Node,
  strategy: Strategy,
  context: Context = rootContext(),
): StepBranch | undefined => preferredStepOf(strategy(node, context));

/**
 * Orders two steps that the strategy ranks equally, comparing them on each
 * criterion in turn until one differs:
 *
 * 1. fewer fractions after the step (avoid introducing fractions)
 * 2. fewer variable terms with a negative coefficient after the step (keep
 *    coefficients positive)
 * 3. the step further left in the expression
 *
 * @param a A step.
 * @param b Another step.
 * @returns A negative number if `a` is preferred, a positive number if `b`
 *   is, and zero if the criteria can't tell them apart.
 */
export const compareTied = (a: StepBranch, b: StepBranch): number =>
  countFractions(a.node) - countFractions(b.node) ||
  countNegativeVariableTerms(a.node) - countNegativeVariableTerms(b.node) ||
  comparePositions(positionOf(a), positionOf(b));

/**
 * How many fractions `node` has, at any depth.
 *
 * @param node An expression or relation.
 * @returns The number of `Div` nodes in it.
 */
export const countFractions = (node: Node): number => {
  let count = 0;
  Semantic.util.traverse(node, {
    enter: (n) => {
      if (n.type === NodeType.Div) {
        count += 1;
      }
    },
  });
  return count;
};

/**
 * How many terms of `node` have a variable and a negative coefficient, such
 * as `-2x` in `-2x = 4` or `3x` in `5 - 3x`. The terms counted are each
 * side of a relation, the expression itself, and every term of every sum in
 * them.
 *
 * @param node An expression or relation.
 * @returns The number of such terms.
 */
export const countNegativeVariableTerms = (node: Node): number => {
  const terms: Node[] = Semantic.util.isNumericRelation(node)
    ? [...node.args]
    : [node];
  Semantic.util.traverse(node, {
    enter: (n) => {
      if (n.type === NodeType.Add) {
        terms.push(...n.args);
      }
    },
  });
  return terms.filter(
    (term) =>
      term.type !== NodeType.Add && isNegative(term) && hasVariable(term),
  ).length;
};

// Whether a term has a negative sign: a negation (including a subtracted
// term), or a product whose first factor has one.
const isNegative = (node: Node): boolean =>
  node.type === NodeType.Neg ||
  (node.type === NodeType.Mul && isNegative(node.args[0])) ||
  (node.type === NodeType.Number && node.value.startsWith('-'));

const hasVariable = (node: Node): boolean => {
  let found = false;
  Semantic.util.traverse(node, {
    enter: (n) => {
      if (n.type === NodeType.Identifier) {
        found = true;
      }
    },
  });
  return found;
};

/**
 * Where in the expression `branch`'s step is, as the index of each child on
 * the way from the root down to the step's node, followed by the index of
 * the first of that node's children that the step changes, if it changes
 * the children of a node of the same type. Indices count children in the
 * order of `childrenOf`.
 *
 * For example, combining `2x + 4x` in `2x + 3y + 4x` is at `[0]`, and
 * combining `3y + 5y` in `2x + 3y + 4x + 5y` is at `[1]`.
 *
 * @param branch A step branch whose `path` starts at the root.
 * @returns The position.
 */
export const positionOf = (branch: StepBranch): number[] => {
  const { path, step } = branch;
  const chain = [...path, step.before];
  const position: number[] = [];
  for (let i = 1; i < chain.length; i++) {
    position.push(indexOfChild(chain[i - 1], chain[i]));
  }
  const { before, after } = step;
  if (before.type === after.type) {
    const oldChildren = childrenOf(before);
    const newChildren = childrenOf(after);
    const changed = oldChildren.findIndex(
      (child, i) =>
        i >= newChildren.length ||
        !Semantic.util.deepEquals(child, newChildren[i]),
    );
    if (changed !== -1) {
      position.push(changed);
    } else if (newChildren.length > oldChildren.length) {
      position.push(oldChildren.length);
    }
  }
  return position;
};

// The index of `child` among `parent`'s children, by identity, or else by
// value. Paths hold the nodes as a traversal found them, so identity
// usually finds it.
const indexOfChild = (parent: Node, child: Node): number => {
  const children = childrenOf(parent);
  const index = children.indexOf(child);
  return index !== -1
    ? index
    : Math.max(
        0,
        children.findIndex((c) => Semantic.util.deepEquals(c, child)),
      );
};

// Compares positions left to right. Where one is a prefix of the other, the
// shorter one, which encloses the longer one, comes first.
const comparePositions = (
  a: readonly number[],
  b: readonly number[],
): number => {
  for (let i = 0; i < Math.min(a.length, b.length); i++) {
    if (a[i] !== b[i]) {
      return a[i] - b[i];
    }
  }
  return a.length - b.length;
};
