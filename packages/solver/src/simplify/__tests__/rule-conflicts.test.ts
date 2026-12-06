/**
 * Finds pairs of `simplify` rules that conflict: both apply at the same node,
 * and taking one first leads `simplify` to a different final result than
 * taking the other first.  This is the useful part of the Knuth-Bendix idea
 * (checking critical pairs), done by sampling instead of by unification.
 *
 * `simplify` decides which rule of a pair goes first by its phases and the
 * guards on its rules (see `phases.ts`).  The report says how each pair is
 * decided, and the test fails if two rules of the same phase both apply at a
 * node with no guard to decide between them, because then the order of the
 * rules within the phase would matter.  It's written to
 * `__snapshots__/rule-conflicts.md`, so a change to the rules that adds or
 * removes a conflict shows up in review.  Update it with
 * `pnpm vitest run packages/solver/src/simplify/__tests__/rule-conflicts.test.ts -u`.
 *
 * The oracle also checks each rule's step against the node it rewrote, and
 * each final result against the expression it came from.  If either isn't
 * equivalent, a rule is wrong, and the test fails unless the pair is listed
 * under a known bug.
 */
import * as Semantic from '@math-blocks/semantic';

import { areEquivalent } from '../../oracle/equivalence';
import { weight } from '../../rewrite/weight';
import { inputsFromTests } from '../../testing/corpus';
import { printForFailure, randomExpression, seeds } from '../../testing/random';
import { replaceNode, treeKey } from '../../testing/replace';
import { parse } from '../../test-util';
import type { DraftStep } from '../../types';
import { blockingGuards, simplifyPhases } from '../phases';
import { simplifyRules, type SimplifyRule } from '../rules';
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
  /**
   * Whether the first rule's step means the same as `node`, and `first` the
   * same as `root`.  Checking the step too catches a wrong step that the
   * rest of the expression hides, e.g. inside `(\ldots)^{0}`.
   */
  readonly firstCorrect: boolean;
  /** The same for the second rule's step and `second`. */
  readonly secondCorrect: boolean;
};

type Conflict = {
  /** The ids of the two rules, in `simplifyRules` order. */
  readonly pair: readonly [string, string];
  /** The number of examples where both results are correct. */
  count: number;
  /** The smallest example where both results are correct. */
  example?: Example;
  /** The number of examples where a result is wrong. */
  wrongCount: number;
  /** The smallest example where a result is wrong. */
  wrong?: Example;
  /** How `simplify` decided which rule goes first, in each example. */
  readonly decidedBy: Set<string>;
};

/**
 * Says how `simplify` decides between `a` and `b`, which both apply at
 * `node`: by their phases, or by a guard that stops one of them.
 *
 * @param a A rule.
 * @param b Another rule of a different or the same phase.
 * @param node The node they both apply to.
 * @param path The ancestors of `node`.
 * @returns A description, or `undefined` if nothing decides between them.
 */
const decide = (
  a: SimplifyRule,
  b: SimplifyRule,
  node: Node,
  path: readonly Node[],
): string | undefined => {
  const describe = (rule: SimplifyRule): string | undefined => {
    const guards = blockingGuards(rule, node, { path });
    return guards.length > 0
      ? `${rule.id}: ${guards.map((g) => g.name).join(', ')}`
      : undefined;
  };
  const guarded = [describe(a), describe(b)].filter((d) => d !== undefined);
  if (guarded.length > 0) {
    return `guard on ${guarded.join('; ')}`;
  }
  const phases = simplifyPhases();
  const pa = phases.findIndex((phase) => phase.rules.includes(a));
  const pb = phases.findIndex((phase) => phase.rules.includes(b));
  return pa === pb ? undefined : `phase: ${phases[Math.min(pa, pb)].name}`;
};

const size = (node: Node): number => weight(node)[2];

/**
 * @param root The expression that was simplified.
 * @param result What `simplify` made of it.
 * @returns Whether `result` means the same as `root`.  A result that only
 *   changes the domain, e.g. `\frac{x}{x}` to `1`, counts as correct, as in
 *   the step-equivalence test, and so does one the oracle can't check.
 */
const isCorrect = (root: Node, result: Node): boolean =>
  areEquivalent(root, result) !== 'not-equivalent';

/**
 * @param smallest The smallest example so far, if any.
 * @param example A new example.
 * @returns Whichever of the two has the smaller expression.
 */
const smaller = (smallest: Example | undefined, example: Example): Example =>
  smallest && size(smallest.root) <= size(example.root) ? smallest : example;

/**
 * Applies every pair of rules that both apply at a node of `root`, and
 * records each pair whose results differ in `conflicts`.
 */
const findConflicts = (
  label: string,
  root: Node,
  conflicts: Map<string, Conflict>,
  undecided: string[],
): void => {
  forEachNumericNode(root, (node, path) => {
    const applicable: { id: string; rule: SimplifyRule; step: DraftStep }[] =
      [];
    for (const rule of simplifyRules) {
      const [step] = rule.apply(node, { path });
      if (step) {
        applicable.push({ id: rule.id, rule, step });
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
        if (treeKey(first) === treeKey(second)) {
          continue;
        }
        const key = `${applicable[i].id} / ${applicable[j].id}`;
        const example: Example = {
          label,
          root,
          node,
          first,
          second,
          firstCorrect:
            isCorrect(node, applicable[i].step.after) && isCorrect(root, first),
          secondCorrect:
            isCorrect(node, applicable[j].step.after) &&
            isCorrect(root, second),
        };
        const conflict = conflicts.get(key) ?? {
          pair: [applicable[i].id, applicable[j].id] as const,
          count: 0,
          wrongCount: 0,
          decidedBy: new Set<string>(),
        };
        const decision = decide(
          applicable[i].rule,
          applicable[j].rule,
          node,
          path,
        );
        if (decision) {
          conflict.decidedBy.add(decision);
        } else {
          undecided.push(`${key}: ${describeExample(example)}`);
        }
        if (example.firstCorrect && example.secondCorrect) {
          conflict.count++;
          conflict.example = smaller(conflict.example, example);
        } else {
          conflict.wrongCount++;
          conflict.wrong = smaller(conflict.wrong, example);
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
 * Pairs that give a wrong result because of a known bug.  Remove a pair once
 * its bug is fixed: the test fails if a listed pair's results are all
 * correct.
 */
const KNOWN_WRONG: ReadonlySet<string> = new Set([
  // TODO(#1247): double negative factors are treated as a single negative.
  'simplify-div-by-frac / eval-div',
  'reduce-fraction / eval-div',
  // TODO(#1248): collecting like terms ignores a coefficient after the
  // variable, e.g. the -8 in `x*-8`.  Both results come out wrong.
  'collect-like-terms / eval-add',
  'collect-like-terms / add-neg-to-sub',
  // TODO(#1259): reduce-fraction drops the sign of a numeric numerator.
  'distribute-div / reduce-fraction',
  // TODO(#1280): reduce-fraction flips the sign when a factor of the
  // numerator is negative.
  'reduce-fraction / divide-powers',
]);

const code = (node: Node): string => `\`${printForFailure(node)}\``;

/**
 * @param e The example.
 * @returns The example as a table cell: the expression, the node, and the
 *   two results.
 */
const describeExample = (e: Example): string =>
  `${code(e.root)} at ${code(e.node)}: ${code(e.first)} vs. ${code(e.second)}`.replaceAll(
    '|',
    '\\|',
  );

/**
 * @param e An example with a wrong result.
 * @returns Which of its two results are wrong.
 */
const wrongResults = (e: Example): string =>
  !e.firstCorrect && !e.secondCorrect
    ? 'both'
    : !e.firstCorrect
      ? 'first'
      : 'second';

test('rule conflicts', async () => {
  const conflicts = new Map<string, Conflict>();
  const undecided: string[] = [];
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
      findConflicts(label, node, conflicts, undecided);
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

  const correct = sorted.filter((c) => c.example);
  const wrong = sorted.filter((c) => c.wrong);
  const lines = [
    '# Rule conflicts',
    '',
    'Pairs of `simplify` rules that both apply at the same node, where taking',
    'one first leads to a different final result than taking the other first.',
    'Each example shows the expression, the node, the result with the first',
    'rule taken first, and the result with the second rule taken first.',
    '"Decided by" says how `simplify` picks the rule that goes first: by the',
    'phase that comes first, or by a guard that stops a rule from applying',
    '(see `phases.ts`).',
    '',
    'Generated by `rule-conflicts.test.ts` from the inputs of the solver tests',
    'and 500 random expressions. Update it with `vitest -u`.',
    '',
    '## Both results correct',
    '',
    'Both results mean the same as the expression, but are written',
    'differently.',
    '',
    '| First rule | Second rule | Inputs | Decided by | Smallest example |',
    '| --- | --- | --- | --- | --- |',
    ...correct.map(
      (c) =>
        `| ${c.pair[0]} | ${c.pair[1]} | ${c.count} | ${[...c.decidedBy].sort().join('<br>')} | ${describeExample(c.example as Example)} |`,
    ),
    '',
    '## A result is wrong',
    '',
    'At least one result doesn’t mean the same as the expression, so one of',
    'the rules has a bug. A pair can be in both tables, with different inputs.',
    '',
    ...(wrong.length > 0
      ? [
          '| First rule | Second rule | Inputs | Wrong | Smallest example |',
          '| --- | --- | --- | --- | --- |',
          ...wrong.map(
            (c) =>
              `| ${c.pair[0]} | ${c.pair[1]} | ${c.wrongCount} | ${wrongResults(c.wrong as Example)} | ${describeExample(c.wrong as Example)} |`,
          ),
        ]
      : ['None.']),
    '',
  ];
  await expect(lines.join('\n')).toMatchFileSnapshot(
    './__snapshots__/rule-conflicts.md',
  );

  expect(unexpectedErrors).toEqual([]);
  // Two rules of the same phase that both apply, with no guard to pick one.
  expect(undecided).toEqual([]);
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
