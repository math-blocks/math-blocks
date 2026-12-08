/**
 * Checks that every step the solver takes keeps the meaning of what it
 * rewrites: a step on an expression gives an equivalent expression, and a
 * step on an equation gives one with the same solutions.  It checks every
 * step, and every substep, that the solver takes on the inputs of its own
 * tests and on random expressions and equations.
 *
 * It also fails a step that writes a malformed number, such as `0.(6)`.
 *
 * Some steps can't be checked yet: inequalities, a quadratic's solutions,
 * substitutions in a system of equations (which only hold given the other
 * equations), and anything with roots.  They don't fail the test.  The test
 * prints how many of each kind of step it couldn't check.
 *
 * Run more random cases with e.g.
 * `FUZZ_RUNS=5000 pnpm vitest run packages/solver/src/__tests__/step-equivalence.test.ts`.
 */
import type * as Semantic from '@math-blocks/semantic';

import { getNodes } from '../node-utils';
import { areEquivalent, haveSameSolutions } from '../oracle/equivalence';
import { harnessCases, solveCases, walkSteps } from '../testing/corpus';
import { printForFailure } from '../testing/random';
import { shrinkExpression } from '../testing/shrink-expression';
import { StepKind, type Step } from '../types';

type Node = Semantic.types.Node;

/**
 * Problems with a step that's known to be wrong.  Remove a case once its bug
 * is fixed: the test fails if a listed case passes.
 */
const KNOWN_WRONG: ReadonlySet<string> = new Set([
  // TODO(#1247): double negative factors are treated as a single negative.
  'randomEquation(87): SolveLinearRelation for x',
  'randomEquation(94): SolveLinearRelation for x',
  'randomEquation(100): SolveLinearRelation for x',
  'randomEquation(144): SolveLinearRelation for x',
  'randomEquation(207): SolveLinearRelation for x',
  'randomEquation(231): SolveLinearRelation for x',
  'randomExpression(16): SimplifyExpression',
  'randomExpression(217): SimplifyExpression',
  // This one also has the bug below.
  'randomEquation(268): SolveLinearRelation for x',

  // TODO(#1248): collecting like terms ignores a coefficient written after
  // the variable.
  'randomEquation(29): SolveLinearRelation for x',
  'randomEquation(129): SolveLinearRelation for x',
  'randomEquation(149): SolveLinearRelation for x',
  'randomExpression(231): SimplifyExpression',
  'randomExpression(282): SimplifyExpression',

  // TODO(#1252): distributing a fraction writes a repeating decimal.
  'randomEquation(56): SolveLinearRelation for x',
  'randomEquation(119): SolveLinearRelation for x',
  'randomExpression(2): SimplifyExpression',
  'randomExpression(18): SimplifyExpression',
  'randomExpression(114): SimplifyExpression',
  'randomExpression(241): SimplifyExpression',
  'randomExpression(242): SimplifyExpression',
  'randomExpression(261): SimplifyExpression',
  'randomExpression(300): SimplifyExpression',
]);

/**
 * Errors the solver is known to throw.  A case that throws one of these is
 * skipped; any other error fails the test.
 */
const KNOWN_ERRORS: readonly RegExp[] = [
  // TODO(#1249): `evalNode` can't evaluate powers.
  /cannot parse a number from Power node/,
  // TODO(#1250): dividing by zero throws.
  /Division by Zero/,
];

/**
 * Cases the solver is known to give up on because its rules loop, so the
 * solve runs until the budget is spent.  Any other give-up fails the test.
 */
const KNOWN_GAVE_UP: ReadonlySet<string> = new Set([
  // TODO(#1251): reduce-fraction flips the sign of a fraction repeatedly.
  'randomExpression(136): SimplifyExpression',
]);

const RELATIONS = [
  'Equals',
  'NotEquals',
  'LessThan',
  'LessThanOrEquals',
  'GreaterThan',
  'GreaterThanOrEquals',
];

const isExpression = (node: Node): boolean =>
  !RELATIONS.includes(node.type) && node.type !== 'Sequence';

// A substitution uses another equation of the system, so the equation it
// rewrites doesn't keep its solutions on its own.
const usesOtherEquations = (step: Step): boolean =>
  step.kind === StepKind.Substitute || step.substeps.some(usesOtherEquations);

type Verdict = 'ok' | 'wrong' | 'unchecked';

// The parser only produces unsigned integers and decimals.  Anything else,
// such as `fraction.js`'s repeating decimals (`0.(6)`), can't be evaluated
// or parsed back.
const hasMalformedNumber = (node: Node): boolean =>
  getNodes(node).some(
    (n) => n.type === 'Number' && !/^[0-9]+(\.[0-9]+)?$/.test(n.value),
  );

const check = (step: Step): Verdict => {
  const { before, after } = step;
  if (hasMalformedNumber(after) && !hasMalformedNumber(before)) {
    return 'wrong';
  }
  if (usesOtherEquations(step)) {
    return 'unchecked';
  }
  if (before.type === 'Equals' && after.type === 'Equals') {
    const result = haveSameSolutions(before, after);
    return result === 'same'
      ? 'ok'
      : result === 'different'
        ? 'wrong'
        : 'unchecked';
  }
  if (isExpression(before) && isExpression(after)) {
    const result = areEquivalent(before, after);
    // TODO(#1270): stop allowing this once simplify keeps restrictions.
    // Simplifying cancels factors, e.g. `\frac{x}{x}` to `1`, without keeping
    // the restriction `x \neq 0`.  That's how algebra is usually written, so
    // a step that only changes the domain is allowed.
    return result === 'equivalent' || result === 'different-domain'
      ? 'ok'
      : result === 'not-equivalent'
        ? 'wrong'
        : 'unchecked';
  }
  return 'unchecked';
};

// Checking every step of a few hundred problems takes about 2 s, and more
// under coverage on CI, which is past Vitest's 5 s default.
const timeout = 60_000;

type WrongStep = {
  /** The kinds of the step and the steps it's nested in, outermost first. */
  readonly kinds: string;
  readonly step: Step;
};

const describeWrongStep = ({ kinds, step }: WrongStep): string =>
  `  ${kinds}\n    ${printForFailure(step.before)}  ->  ${printForFailure(step.after)}`;

/** The wrong steps the solver takes on every problem `node` offers. */
const wrongSteps = (node: Node): WrongStep[] => {
  const wrong: WrongStep[] = [];
  for (const { steps } of solveCases([{ label: '', node }])) {
    walkSteps(steps ?? [], (step, parents) => {
      if (check(step) === 'wrong') {
        const kinds = [...parents, step].map((s) => s.kind).join(' > ');
        wrong.push({ kinds, step });
      }
    });
  }
  return wrong;
};

const depth = ({ kinds }: WrongStep): number => kinds.split(' > ').length;

/**
 * Describes the smallest input `shrinkExpression` finds on which the solver
 * still takes a wrong step of the same kind as the most deeply nested of
 * `steps`.  That's the step that went wrong; the steps it's nested in are
 * only wrong because it is.
 */
const describeSmallest = (node: Node, steps: readonly WrongStep[]): string => {
  const deepest = steps.reduce((a, b) => (depth(b) > depth(a) ? b : a));
  const kind = deepest.step.kind;
  const hasSameKind = (candidate: Node): boolean =>
    wrongSteps(candidate).some(({ step }) => step.kind === kind);
  const shrunk = shrinkExpression(node, hasSameKind);
  if (shrunk === node) {
    return '';
  }
  const found = wrongSteps(shrunk).filter(({ step }) => step.kind === kind);
  return `\n  Smallest input found with a wrong ${kind} step: ${printForFailure(shrunk)}\n${found.map(describeWrongStep).join('\n')}`;
};

test('every step keeps the meaning of what it rewrites', { timeout }, () => {
  const wrong = new Map<string, { node: Node; steps: WrongStep[] }>();
  const ran = new Set<string>();
  const unexpectedErrors: string[] = [];
  const unchecked = new Map<string, number>();
  let checked = 0;
  let knownErrors = 0;

  for (const testCase of harnessCases({ runs: 300 })) {
    for (const { label, steps, error } of solveCases([testCase])) {
      ran.add(label);
      if (!steps) {
        const message = String(error);
        if (
          KNOWN_ERRORS.some((re) => re.test(message)) ||
          (KNOWN_GAVE_UP.has(label) && message.includes('gave up'))
        ) {
          knownErrors++;
        } else {
          unexpectedErrors.push(`${label}: ${message}`);
        }
        continue;
      }
      walkSteps(steps, (step, parents) => {
        const verdict = check(step);
        if (verdict === 'ok') {
          checked++;
        } else if (verdict === 'unchecked') {
          unchecked.set(step.kind, (unchecked.get(step.kind) ?? 0) + 1);
        } else {
          const kinds = [...parents, step].map((s) => s.kind).join(' > ');
          const entry = wrong.get(label) ?? { node: testCase.node, steps: [] };
          entry.steps.push({ kinds, step });
          wrong.set(label, entry);
        }
      });
    }
  }

  const report = [...unchecked.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([kind, count]) => `  ${kind}: ${count}`);
  console.log(
    [
      `Checked ${checked} steps.`,
      `Couldn't check ${[...unchecked.values()].reduce((a, b) => a + b, 0)} steps:`,
      ...report,
      `Known wrong: ${[...wrong.keys()].filter((l) => KNOWN_WRONG.has(l)).length} problems.`,
      `Known errors: ${knownErrors} problems.`,
    ].join('\n'),
  );

  // Only new failures are shrunk, since shrinking takes many solver runs.
  const newlyWrong = [...wrong.entries()]
    .filter(([label]) => !KNOWN_WRONG.has(label))
    .map(
      ([label, { node, steps }]) =>
        `${label}\n${steps.map(describeWrongStep).join('\n')}${describeSmallest(node, steps)}`,
    );
  // Most steps can be checked.  If far fewer are, the oracle or the corpus
  // has broken, and the test would otherwise pass without checking much.
  expect(checked).toBeGreaterThan(
    5 * [...unchecked.values()].reduce((a, b) => a + b, 0),
  );
  expect(newlyWrong).toEqual([]);
  expect(unexpectedErrors).toEqual([]);

  // Cases that were run but are no longer wrong: remove them from the list.
  const fixed = [...KNOWN_WRONG].filter(
    (label) => ran.has(label) && !wrong.has(label),
  );
  expect(fixed).toEqual([]);
});
