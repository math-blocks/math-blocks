/**
 * Checks that `simplify` finishes on its own instead of being stopped by one
 * of its iteration caps, and that it never comes back to an expression it
 * has already been through.
 *
 * Called outside a solve, `simplify` throws when it runs out of budget, which
 * counts as not finishing.  Older versions of `simplify` had iteration caps
 * that stopped it silently instead, so the checks here also look at the
 * steps it returns, which doesn't depend on how it's built:
 *
 * - The outer cap: simplifying the result again must take no steps.  If the
 *   last pass was cut off, there's still work left.
 * - The inner cap: no 10 steps in a row may rewrite the same node, i.e. each
 *   step's `before` being the previous step's `after`.
 * - Cycles: applying the steps one at a time to the whole expression must
 *   never give an expression that came up before.
 *
 * Run more random cases with e.g.
 * `FUZZ_RUNS=5000 pnpm vitest run packages/solver/src/simplify/__tests__/termination.test.ts`.
 */
import * as Semantic from '@math-blocks/semantic';

import { inputsFromTests } from '../../testing/corpus';
import { replaceNode, treeKey } from '../../testing/replace';
import { printForFailure, randomExpression, seeds } from '../../testing/random';
import { shrinkExpression } from '../../testing/shrink-expression';
import { parse } from '../../test-util';
import { StepKind, type DraftStep } from '../../types';
import { simplify } from '../simplify';

type Node = Semantic.types.Node;

// The cap on retrying the rules at one node.
const INNER_CAP = 10;

/** Returns a description of each problem with `simplify(node)`. */
const problems = (
  node: Node,
  simplifyFn: (node: Node) => DraftStep | void = simplify,
): string[] => {
  const step = simplifyFn(node);
  if (!step) {
    return [];
  }
  const found: string[] = [];

  const again = simplifyFn(step.after);
  if (again) {
    found.push(
      `stopped before it finished: simplifying ${printForFailure(step.after)} again gives ${printForFailure(again.after)}`,
    );
  }

  const substeps: readonly DraftStep[] = step.substeps;
  let run = 1;
  for (let i = 1; i < substeps.length; i++) {
    run =
      treeKey(substeps[i].before) === treeKey(substeps[i - 1].after)
        ? run + 1
        : 1;
    if (run === INNER_CAP) {
      found.push(
        `rewrote the same node ${INNER_CAP} times in a row, ending with ${substeps[i].kind}: ${printForFailure(substeps[i].before)} -> ${printForFailure(substeps[i].after)}`,
      );
      break;
    }
  }

  const seen = new Map<string, number>([[treeKey(node), 0]]);
  let current = node;
  for (const [i, substep] of substeps.entries()) {
    const next = replaceNode(current, substep);
    if (!next) {
      found.push(
        `step ${i + 1} (${substep.kind}) rewrites ${printForFailure(substep.before)}, which isn't in ${printForFailure(current)}`,
      );
      break;
    }
    current = next;
    const k = treeKey(current);
    const first = seen.get(k);
    if (first !== undefined) {
      found.push(
        `came back to ${printForFailure(current)} after step ${i + 1} (${substep.kind}); first seen after step ${first}`,
      );
      break;
    }
    seen.set(k, i + 1);
  }

  return found;
};

/**
 * Inputs whose problems are known.  Remove a case once its bug is fixed:
 * the test fails if a listed case passes.
 */
const KNOWN: ReadonlySet<string> = new Set([
  // TODO(#1251): reduce-fraction flips the sign of a fraction repeatedly.
  'randomExpression(136)',
  'randomExpression(379)',
  'randomExpression(758)',
]);

/**
 * Errors `simplify` is known to throw.  A case that throws one of these is
 * skipped; any other error fails the test.
 */
const KNOWN_ERRORS: readonly RegExp[] = [
  // TODO(#1249): `evalNode` can't evaluate powers.
  /cannot parse a number from Power node/,
  // TODO(#1250): dividing by zero throws.
  /Division by Zero/,
];

/**
 * What kind of problem `problem` is: the start of its description, without
 * the expressions, e.g. `came back to` or `stopped before it finished`.
 */
const problemKind = (problem: string): string =>
  /^(stopped before it finished|rewrote the same node|came back to|step)/.exec(
    problem,
  )?.[1] ?? problem;

/**
 * Describes the smallest input `shrinkExpression` finds that still has a
 * problem of the same kind as `first`.
 */
const describeSmallest = (node: Node, first: string): string => {
  const kind = problemKind(first);
  const sameKind = (candidate: Node): string[] =>
    problems(candidate).filter((p) => problemKind(p) === kind);
  const shrunk = shrinkExpression(node, (n) => sameKind(n).length > 0);
  return shrunk === node
    ? ''
    : `\n  Smallest input found: ${printForFailure(shrunk)}\n    ${sameKind(shrunk).join('\n    ')}`;
};

// About a thousand inputs, and the known loops each run until the budget
// gives up, which takes a few seconds, more on CI with coverage.
test(
  'simplify finishes without hitting a cap or repeating itself',
  {
    timeout: 60_000,
  },
  () => {
    const cases: { label: string; node: Node }[] = [];
    for (const input of inputsFromTests()) {
      try {
        cases.push({ label: input, node: parse(input) });
      } catch {
        // Some test inputs are deliberately invalid.
      }
    }
    for (const seed of seeds({ runs: 1000 })) {
      cases.push({
        label: `randomExpression(${seed})`,
        node: randomExpression(seed),
      });
    }

    const found = new Map<string, { node: Node; problems: string[] }>();
    // Cases that finished with no problems.  A case that threw isn't one, so a
    // known case that starts throwing isn't mistaken for a fixed one.
    const passed = new Set<string>();
    const unexpectedErrors: string[] = [];
    for (const { label, node } of cases) {
      try {
        const p = problems(node);
        if (p.length > 0) {
          found.set(label, { node, problems: p });
        } else {
          passed.add(label);
        }
      } catch (e) {
        // Running out of budget means it didn't finish on its own, e.g.
        // because two rules undo each other.
        if (String(e).includes('simplify gave up')) {
          found.set(label, { node, problems: [String(e)] });
        } else if (!KNOWN_ERRORS.some((re) => re.test(String(e)))) {
          unexpectedErrors.push(`${label}: ${String(e)}`);
        }
      }
    }

    expect(
      [...found.entries()]
        .filter(([label]) => !KNOWN.has(label))
        // Only new problems are shrunk, since shrinking runs simplify many times.
        .map(
          ([label, { node, problems: p }]) =>
            `${label}\n  ${p.join('\n  ')}${describeSmallest(node, p[0])}`,
        ),
    ).toEqual([]);
    expect(unexpectedErrors).toEqual([]);
    expect([...KNOWN].filter((label) => passed.has(label))).toEqual([]);
  },
);

describe('the checks', () => {
  // A fake `simplify` that takes the given steps, each from the previous
  // one's `after`, and takes none from `done`.
  const fake =
    (done: Node, ...afters: Node[]) =>
    (node: Node): DraftStep | void => {
      if (treeKey(node) === treeKey(done)) {
        return undefined;
      }
      let before = node;
      const substeps = afters.map((after) => {
        const step = {
          kind: StepKind.EvaluateAddition,
          message: 'evaluate addition',
          before,
          after,
          substeps: [],
        } as const;
        before = after;
        return step;
      });
      return {
        kind: StepKind.SimplifyExpression,
        message: 'simplify expression',
        before: node,
        after: before,
        substeps,
      };
    };

  test('find a cycle', () => {
    const [a, b, c] = ['1 + 1', '2 + 0', '3'].map(parse);
    expect(problems(a, fake(c, b, parse('1 + 1'), c))).toEqual([
      'came back to 1+1 after step 2 (evaluate-addition); first seen after step 0',
    ]);
  });

  test('find a result that can still be simplified', () => {
    const [a, b] = ['1 + 1', '2 + 0'].map(parse);
    expect(problems(a, fake(parse('2'), b))).toEqual([
      'stopped before it finished: simplifying 2+0 again gives 2+0',
    ]);
  });

  test('find a node rewritten too many times in a row', () => {
    const afters = Array.from({ length: INNER_CAP }, (_, i) => parse(`${i}`));
    const done = afters[afters.length - 1];
    expect(problems(parse('10'), fake(done, ...afters))).toEqual([
      'rewrote the same node 10 times in a row, ending with evaluate-addition: 8 -> 9',
    ]);
  });
});
