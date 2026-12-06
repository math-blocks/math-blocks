/**
 * Finds pairs of `simplify` rules that conflict: both apply at the same node,
 * and taking one first leads `simplify` to a different final result than
 * taking the other first.  This is the useful part of the Knuth-Bendix idea
 * (checking critical pairs), done by sampling instead of by unification.
 *
 * Today `simplify` resolves every conflict by the order of `simplifyRules`:
 * the earlier rule wins.  The report says which pairs depend on that order,
 * which is what the guards and phases of Rewrite Engine 3 have to replace.
 * It's written to `__snapshots__/rule-conflicts.md`, so a change to the rules
 * that adds or removes a conflict shows up in review.  Update it with
 * `pnpm vitest run packages/solver/src/simplify/__tests__/rule-conflicts.test.ts -u`.
 *
 * Each pair also gets a verdict from the oracle: if the two final results
 * aren't equivalent, one of the rules is wrong, and the test fails.
 */
import * as Semantic from '@math-blocks/semantic';

import { areEquivalent } from '../../oracle/equivalence';
import { weight } from '../../rewrite/weight';
import { inputsFromTests } from '../../testing/corpus';
import { printForFailure, randomExpression, seeds } from '../../testing/random';
import { replaceNode, treeKey } from '../../testing/replace';
import { parse } from '../../test-util';
import type { DraftStep } from '../../types';
import { simplifyRules } from '../rules';
import { simplify } from '../simplify';

type Node = Semantic.types.Node;

/**
 * Splices each sum that's a term of a sum into its parent, as `simplify`
 * does after a step, so `0 - (2x + 5)` rewritten to `-2x - 5` inside a sum
 * isn't left as a nested sum that `simplify` would never make.
 */
const flattenSums = (root: Node): Node =>
  Semantic.util.traverse(root, {
    exit: (node) =>
      node.type === 'Add' && node.args.some((arg) => arg.type === 'Add')
        ? Semantic.builders.add(
            node.args.flatMap((arg) => (arg.type === 'Add' ? arg.args : [arg])),
          )
        : undefined,
  });

/** Simplifies `node` as far as `simplify` goes. */
const normalize = (node: Node): Node => simplify(node)?.after ?? node;

/** Calls `visit` on each numeric node with its ancestors, root first. */
const forEachNumericNode = (
  root: Node,
  visit: (node: Node, path: readonly Node[]) => void,
): void => {
  const path: Node[] = [];
  Semantic.util.traverse(root, {
    enter: (node) => {
      if (Semantic.util.isNumeric(node)) {
        visit(node, [...path]);
      }
      path.push(node);
    },
    exit: () => {
      path.pop();
    },
  });
};

type Example = {
  readonly label: string;
  readonly root: Node;
  readonly node: Node;
  readonly first: Node;
  readonly second: Node;
};

type Conflict = {
  /** The ids of the two rules, in `simplifyRules` order. */
  readonly pair: readonly [string, string];
  count: number;
  /** The smallest example. */
  example: Example;
  /** An example where the two results aren't equivalent, if there is one. */
  wrong?: Example;
};

const size = (node: Node): number => weight(node)[2];

/**
 * Applies every pair of rules that both apply at a node of `root`, and
 * records each pair whose results differ in `conflicts`.
 */
const findConflicts = (
  label: string,
  root: Node,
  conflicts: Map<string, Conflict>,
): void => {
  forEachNumericNode(root, (node, path) => {
    const applicable: { id: string; step: DraftStep }[] = [];
    for (const rule of simplifyRules) {
      const [step] = rule.apply(node, { path });
      if (step) {
        applicable.push({ id: rule.id, step });
      }
    }
    for (let i = 0; i < applicable.length; i++) {
      for (let j = i + 1; j < applicable.length; j++) {
        const a = replaceNode(root, applicable[i].step);
        const b = replaceNode(root, applicable[j].step);
        if (!a || !b) {
          continue;
        }
        const first = normalize(flattenSums(a));
        const second = normalize(flattenSums(b));
        if (treeKey(flattenSums(first)) === treeKey(flattenSums(second))) {
          continue;
        }
        const key = `${applicable[i].id} / ${applicable[j].id}`;
        const example = { label, root, node, first, second };
        const conflict = conflicts.get(key) ?? {
          pair: [applicable[i].id, applicable[j].id] as const,
          count: 0,
          example,
        };
        conflict.count++;
        if (size(root) < size(conflict.example.root)) {
          conflict.example = example;
        }
        if (
          !conflict.wrong &&
          areEquivalent(first, second) === 'not-equivalent'
        ) {
          conflict.wrong = example;
        }
        conflicts.set(key, conflict);
      }
    }
  });
};

/**
 * Errors `simplify` is known to throw.  An input that throws one of these is
 * skipped; any other error fails the test.
 */
const KNOWN_ERRORS: readonly RegExp[] = [
  // TODO(#1249): `evalNode` can't evaluate powers.
  /cannot parse a number from Power node/,
  // TODO(#1250): dividing by zero throws.
  /Division by Zero/,
];

/**
 * Pairs whose two results aren't equivalent because of a known bug.  Remove
 * a pair once its bug is fixed: the test fails if a listed pair's results
 * are all equivalent.
 */
const KNOWN_WRONG: ReadonlySet<string> = new Set([
  // TODO(#1260): evalAdd builds a product instead of a sum.
  'drop-add-identity / eval-add',
  'collect-like-terms / eval-add',
  'eval-add / add-neg-to-sub',
  // TODO(#1247): double negative factors are treated as a single negative.
  // Here both results come out wrong after the double negative.
  'simplify-div-by-frac / eval-div',
  'reduce-fraction / eval-div',
  'collect-like-terms / add-neg-to-sub',
  // TODO(#1259): reduce-fraction drops the sign of a numeric numerator.
  'distribute-div / reduce-fraction',
  'reduce-fraction / divide-powers',
]);

const code = (node: Node): string => `\`${printForFailure(node)}\``;

const describeExample = (e: Example): string =>
  `${code(e.root)} at ${code(e.node)}: ${code(e.first)} vs. ${code(e.second)}`;

test('rule conflicts', async () => {
  const conflicts = new Map<string, Conflict>();
  const unexpectedErrors: string[] = [];
  const inputs: { label: string; node: Node }[] = [];
  for (const input of inputsFromTests()) {
    try {
      inputs.push({ label: input, node: parse(input) });
    } catch {
      // Some test inputs are deliberately invalid.
    }
  }
  for (const seed of seeds({ runs: 500, seed: 1 })) {
    inputs.push({
      label: `randomExpression(${seed})`,
      node: randomExpression(seed, { maxNodes: 15 }),
    });
  }
  for (const { label, node } of inputs) {
    try {
      findConflicts(label, node, conflicts);
    } catch (e) {
      if (!KNOWN_ERRORS.some((re) => re.test(String(e)))) {
        unexpectedErrors.push(`${label}: ${String(e)}`);
      }
    }
  }

  const order = (id: string): number =>
    simplifyRules.findIndex((rule) => rule.id === id);
  const sorted = [...conflicts.values()].sort(
    (a, b) =>
      order(a.pair[0]) - order(b.pair[0]) ||
      order(a.pair[1]) - order(b.pair[1]),
  );

  const lines = [
    '# Rule conflicts',
    '',
    'Pairs of `simplify` rules that both apply at the same node, where taking',
    'one first leads to a different final result than taking the other first.',
    '`simplify` takes the first rule of each pair (the order of',
    '`simplifyRules`). Each example shows the expression, the node, the',
    'result with the first rule taken first, and the result with the second',
    'rule taken first.',
    '',
    'Generated by `rule-conflicts.test.ts` from the inputs of the solver tests',
    'and 500 random expressions. Update it with `vitest -u`.',
    '',
    '| First rule | Second rule | Inputs | Smallest example |',
    '| --- | --- | --- | --- |',
    ...sorted.map(
      (c) =>
        `| ${c.pair[0]} | ${c.pair[1]} | ${c.count} | ${describeExample(c.example).replaceAll('|', '\\|')} |`,
    ),
    '',
    '## Results that aren’t equivalent',
    '',
    ...(sorted.some((c) => c.wrong)
      ? sorted
          .filter((c) => c.wrong)
          .map(
            (c) =>
              `- ${c.pair.join(' / ')}: ${describeExample(c.wrong as Example)}`,
          )
      : ['None.']),
    '',
  ];
  await expect(lines.join('\n')).toMatchFileSnapshot(
    './__snapshots__/rule-conflicts.md',
  );

  expect(unexpectedErrors).toEqual([]);
  expect(
    [...KNOWN_WRONG].filter(
      (pair) => !sorted.some((c) => c.wrong && c.pair.join(' / ') === pair),
    ),
  ).toEqual([]);
  expect(
    sorted
      .filter((c) => c.wrong && !KNOWN_WRONG.has(c.pair.join(' / ')))
      .map(
        (c) => `${c.pair.join(' / ')}: ${describeExample(c.wrong as Example)}`,
      ),
  ).toEqual([]);
});
