/**
 * Compares what the solver and `checkStep` compute with what SymPy computes
 * for the same problems.  SymPy is the test oracle: see `sympy_oracle.py`.
 *
 * For each random problem from `problems.ts` it checks that:
 *
 * - the answer from `solveProblem` has the same solutions as the problem
 * - every step from `solveProblem` on a relation keeps its solutions
 * - `checkStep` gets the right verdict on student steps: each state the
 *   solver goes through, and valid and invalid rewrites of the problem
 * - `checkStep`'s `simplified` flag is right on answers such as `x = 10/4`
 *
 * For each random trig problem from `trigProblem`, it checks that `simplify`
 * uses a fundamental identity and that every step keeps the expression
 * equal.
 *
 * For each random angle problem from `angleProblem`, it checks the answer
 * and every step: a conversion keeps the angle equal, a full turn keeps it
 * coterminal, and the reference angle step gives the reference angle.
 *
 * Known bugs are listed below, so the test fails only on new ones.
 * `'unknown'` verdicts never fail it: it prints how many there were, for each
 * kind of step, along with how many steps `applySteps` can't replay.
 *
 * Run it with `pnpm test:oracle`.  It needs SymPy: `pip install -r
 * oracle/requirements.txt`, or set `ORACLE_PYTHON` to a Python that has it.
 * Run more problems with e.g. `FUZZ_RUNS=2000 FUZZ_SEED=7 pnpm test:oracle`,
 * and set `ORACLE_VERBOSE=1` to list the checks SymPy couldn't decide.
 */
import type { TwoOrMore } from '@math-blocks/core';
import { checkStep } from '@math-blocks/grader';
import * as Semantic from '@math-blocks/semantic';
import {
  applyStep,
  applySteps,
  isGaveUp,
  solveProblem,
  StepKind,
  type Solution,
  type Step,
} from '@math-blocks/solver';

// The packages don't export their test helpers, so import them by path.
// oxlint-disable-next-line no-restricted-imports
import { print } from '../packages/grader/src/testing';
// oxlint-disable-next-line no-restricted-imports
import { areEquivalent } from '../packages/solver/src/oracle/equivalence';
// oxlint-disable-next-line no-restricted-imports
import { parse, print as printExpr } from '../packages/solver/src/test-util';
// oxlint-disable-next-line no-restricted-imports
import { seeds } from '../packages/solver/src/testing/random';
// oxlint-disable-next-line no-restricted-imports
import { differentiate } from '../packages/solver/src/differentiate/differentiate';
// oxlint-disable-next-line no-restricted-imports
import type { DraftStep } from '../packages/solver/src/types';
import {
  ALL_MUTATIONS,
  VALID_MUTATIONS,
  angleProblem,
  mutate,
  problem,
  trigDerivative,
  trigProblem,
  type Problem,
} from './problems';
import {
  ask,
  coterminal,
  derivative,
  equivalent,
  referenceAngle,
  sameSolutions,
  simplest,
  type Answer,
  type Query,
} from './sympy';

type Node = Semantic.types.Node;
const { builders } = Semantic;

type Check = {
  /** How to re-create it, e.g. `problem(12): checkStep drop a term`. */
  readonly label: string;
  /** What's being checked, for the coverage report. */
  readonly kind: string;
  readonly prev: Node;
  readonly next: Node;
  /** Our answer, compared with SymPy's. */
  readonly ours: boolean | 'unknown';
  /** e.g. `(not-equivalent)`, for failure messages. */
  readonly note?: string;
  readonly query: Query;
};

/**
 * Checks that are known to disagree with SymPy.  Remove an entry once its bug
 * is fixed: the test fails if an entry matches checks that now all agree.
 */
const KNOWN_WRONG: readonly {
  readonly reason: string;
  readonly matches: (check: Check) => boolean;
}[] = [];

/**
 * Errors the solver is known to throw.  A call that throws one of these is
 * skipped; any other error fails the test.
 */
const KNOWN_ERRORS: readonly RegExp[] = [
  // TODO(#1265): factoring a quadratic such as `2x^2 + 10x + 6` throws.
  /Parameters must be integer/,
  // TODO(#1266): factoring writes repeating decimals such as `1.(6)`, which
  // `toSympy` rejects.  Distributing a fraction writes them too.
  /malformed number/,
];

const SEEDS = seeds({ runs: 300 });
// A problem takes about 0.1 s on CI.  Allow 2 s each, and at least 10 minutes,
// so that a large `FUZZ_RUNS` doesn't hit the timeout.
const timeout = Math.max(600_000, SEEDS.length * 2_000);

/** Asks SymPy each distinct query once. */
class Oracle {
  private readonly queries = new Map<string, Query>();
  private answers = new Map<string, Answer>();

  add(query: Query): void {
    this.queries.set(JSON.stringify(query), query);
  }

  async run(): Promise<void> {
    const answers = await ask([...this.queries.values()]);
    this.answers = new Map(
      [...this.queries.keys()].map((key, i) => [key, answers[i]]),
    );
  }

  get(query: Query): Answer {
    const answer = this.answers.get(JSON.stringify(query));
    if (!answer) {
      throw new Error(`no answer for ${JSON.stringify(query)}`);
    }
    return answer;
  }
}

const show = (node: Node): string => {
  try {
    return print(node);
  } catch {
    return JSON.stringify(node);
  }
};

/** The steps of `steps` and their substeps, depth first. */
const allSteps = (steps: readonly Step[]): Step[] =>
  steps.flatMap((step) => [step, ...allSteps(step.substeps)]);

const RELATIONS = [
  'Equals',
  'LessThan',
  'LessThanOrEquals',
  'GreaterThan',
  'GreaterThanOrEquals',
];
const isRelation = (node: Node): boolean => RELATIONS.includes(node.type);

/**
 * @param p The problem to solve.
 * @returns The solver's solution, or `undefined` if it can't solve `p`.
 * @throws If the solver runs out of budget, so that the run reports it: the
 *   default budget is meant to cover every problem here.
 */
const solve = (p: Problem): Solution | undefined => {
  const solution = solveProblem({
    type:
      p.type === 'quadratic equation'
        ? 'SolveQuadraticEquation'
        : 'SolveLinearRelation',
    relation: p.node as Semantic.types.NumericRelation,
    variable: builders.identifier(p.variable),
  });
  if (isGaveUp(solution)) {
    throw new Error(`the solver gave up: ran out of ${solution.reason}`);
  }
  return solution ?? undefined;
};

/**
 * A number as a student would write it, such as `-5/2` or `2.5`, for SymPy's
 * `simplest` check, or `undefined` if `node` isn't one.
 */
const numberText = (node: Node): string | undefined => {
  if (node.type === 'Number') {
    return node.value;
  }
  if (node.type === 'Neg') {
    const text = numberText(node.arg);
    return text && !text.startsWith('-') ? `-${text}` : undefined;
  }
  if (
    node.type === 'Div' &&
    node.args[0].type === 'Number' &&
    node.args[1].type === 'Number'
  ) {
    return `${node.args[0].value}/${node.args[1].value}`;
  }
  return undefined;
};

/** `n/d`, e.g. `5/2`, with `n` and `d` both multiplied by 2: `10/4`. */
const doubledOver = (text: string): Node | undefined => {
  const negative = text.startsWith('-');
  const [n, d = '1'] = text.replace('-', '').split('/');
  if (n.includes('.')) {
    return undefined;
  }
  const fraction = builders.div(
    builders.number(String(Number(n) * 2)),
    builders.number(String(Number(d) * 2)),
  );
  return negative ? builders.neg(fraction) : fraction;
};

type Count = {
  agree: number;
  unknown: number;
  sympyUnknown: number;
  known: number;
  wrong: number;
};

const increment = (map: Map<string, number>, key: string): void => {
  map.set(key, (map.get(key) ?? 0) + 1);
};

const list = (map: ReadonlyMap<string, number>): string =>
  [...map.entries()].map(([key, n]) => `${key} ${n}`).join(', ') || 'none';

test('the solver and checkStep agree with SymPy', { timeout }, async () => {
  const checks: Check[] = [];
  const unsolved = new Map<string, number>();
  const unreplayable = new Map<string, number>();
  const errors: string[] = [];
  let knownErrors = 0;

  // Runs `fn`, and records what it throws instead of stopping.
  const attempt = <T>(label: string, fn: () => T): T | undefined => {
    try {
      return fn();
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      if (KNOWN_ERRORS.some((re) => re.test(message))) {
        knownErrors++;
      } else {
        errors.push(`${label}: ${message}`);
      }
      return undefined;
    }
  };

  // Records a check, unless SymPy can't be asked about it.
  const push = (check: Omit<Check, 'query'>, query: () => Query): void => {
    const q = attempt(check.label, query);
    if (q) {
      checks.push({ ...check, query: q });
    }
  };

  // Records checkStep's verdict on the student step `p.node -> next`.
  const checkStudentStep = (
    p: Problem,
    name: string,
    kind: string,
    next: Node,
  ): void => {
    const label = `${p.label}: checkStep ${name}`;
    const result = attempt(label, () => checkStep(p.node, next));
    if (result) {
      push(
        {
          label,
          kind: `checkStep: ${kind}`,
          prev: p.node,
          next,
          ours:
            result.status === 'unknown'
              ? 'unknown'
              : result.status === 'equivalent',
          note: `(${result.status})`,
        },
        () => sameSolutions(p.node, next, p.variable),
      );
    }
  };

  for (const seed of SEEDS) {
    const p = problem(seed);
    const solution = attempt(`${p.label}: solveProblem`, () => solve(p));
    if (!solution) {
      increment(unsolved, p.type);
    }

    if (solution) {
      push(
        {
          label: `${p.label}: answer`,
          kind: `${p.type}: answer`,
          prev: p.node,
          next: solution.answer,
          ours: true,
        },
        () => sameSolutions(p.node, solution.answer, p.variable),
      );

      for (const step of allSteps(solution.steps)) {
        if (isRelation(step.before) && isRelation(step.after)) {
          push(
            {
              label: `${p.label}: ${step.kind} step`,
              kind: `${p.type}: solver step`,
              prev: step.before,
              next: step.after,
              ours: true,
            },
            () => sameSolutions(step.before, step.after, p.variable),
          );
        }

        // Whether applying a step's substeps to its `before` gives its
        // `after`.  Only reported.
        // TODO(#1268): applySteps can't replay a quadratic's substeps.  Make
        // this fail the test once it can.
        if (step.substeps.length > 0) {
          const applied = attempt(`${p.label}: applySteps`, () =>
            applySteps(step.before, step.substeps),
          );
          if (!applied || show(applied) !== show(step.after)) {
            increment(unreplayable, step.kind);
          }
        }
      }

      // Each state the solver goes through, as a student step from the
      // problem.  A substep may rewrite the whole problem or only part of it,
      // e.g. one equation of `x - 3 = 0, x + 5 = 0`.
      let state: Node | undefined = p.node;
      for (const step of solution.steps[0]?.substeps ?? []) {
        const prev: Node = state;
        state =
          show(prev) === show(step.before)
            ? step.after
            : attempt(`${p.label}: applyStep`, () => applyStep(prev, step));
        if (!state) {
          break;
        }
        checkStudentStep(p, step.kind, 'valid step: solver step', state);
      }

      // A quadratic's answer with a repeated root written once, e.g. `x = -4`
      // for `x^2 + 8x + 16 = 0`.
      if (solution.answer.type === 'Sequence') {
        const roots = [
          ...new Map(solution.answer.args.map((r) => [show(r), r])).values(),
        ];
        if (roots.length < solution.answer.args.length) {
          checkStudentStep(
            p,
            'repeated root once',
            'valid step: repeated root once',
            roots.length === 1
              ? roots[0]
              : builders.sequence(roots as unknown as TwoOrMore<Node>),
          );
        }
      }

      // The `simplified` flag on an `x = number` answer, and on the same
      // answer written as an unreduced fraction.
      const { answer } = solution;
      const text =
        answer.type === 'Equals' && answer.args[0].type === 'Identifier'
          ? numberText(answer.args[1])
          : undefined;
      if (answer.type === 'Equals' && text) {
        const [x, value] = answer.args;
        const unreduced = doubledOver(text);
        for (const right of unreduced ? [value, unreduced] : [value]) {
          const next = builders.eq([x, right]);
          const result = attempt(`${p.label}: checkStep answer`, () =>
            checkStep(p.node, next),
          );
          const rightText = numberText(right) as string;
          if (result?.status === 'equivalent') {
            push(
              {
                label: `${p.label}: simplified ${rightText}`,
                kind: 'checkStep: simplified flag',
                prev: p.node,
                next,
                ours: result.simplified,
                note: `(simplified: ${String(result.simplified)})`,
              },
              () => simplest(rightText, value),
            );
          }
        }
      }
    }

    // Valid and invalid rewrites of the problem.
    ALL_MUTATIONS.forEach((mutation, i) => {
      const next = mutate(seed * 31 + i, p.node, p.variable, mutation);
      if (next) {
        const valid = VALID_MUTATIONS.includes(mutation);
        checkStudentStep(
          p,
          mutation,
          `${valid ? 'valid' : 'invalid'} step: ${mutation}`,
          next,
        );
      }
    });
  }

  const oracle = new Oracle();
  checks.forEach((check) => oracle.add(check.query));
  await oracle.run();

  const counts = new Map<string, Count>();
  const known = KNOWN_WRONG.map(() => ({ wrong: 0, agree: 0 }));
  const wrong: string[] = [];
  for (const check of checks) {
    const count = counts.get(check.kind) ?? {
      agree: 0,
      unknown: 0,
      sympyUnknown: 0,
      known: 0,
      wrong: 0,
    };
    counts.set(check.kind, count);
    const answer = oracle.get(check.query);
    const index = KNOWN_WRONG.findIndex((k) => k.matches(check));
    if (answer.result === null || answer.result === undefined) {
      count.sympyUnknown++;
      if (process.env.ORACLE_VERBOSE) {
        console.log(
          `SymPy couldn't decide ${check.label}: ${show(check.prev)}  ->  ${show(check.next)} ${answer.error ?? ''}`,
        );
      }
    } else if (check.ours === 'unknown') {
      count.unknown++;
    } else if (check.ours === answer.result) {
      count.agree++;
      if (index !== -1) {
        known[index].agree++;
      }
    } else if (index !== -1) {
      count.known++;
      known[index].wrong++;
    } else {
      count.wrong++;
      const sets =
        answer.a !== undefined
          ? `\n    SymPy: ${answer.a}  vs  ${answer.b ?? ''}`
          : '';
      wrong.push(
        `${check.label}\n    ${show(check.prev)}  ->  ${show(check.next)}  ${check.note ?? ''}${sets}`,
      );
    }
  }

  console.log(
    [
      'Check: agree / we say unknown / SymPy says unknown / known wrong / wrong',
      ...[...counts.entries()]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(
          ([kind, c]) =>
            `  ${kind}: ${c.agree} / ${c.unknown} / ${c.sympyUnknown} / ${c.known} / ${c.wrong}`,
        ),
      `Problems solveProblem didn't solve: ${list(unsolved)}`,
      `Known errors: ${knownErrors}`,
      `Steps whose substeps applySteps can't replay: ${list(unreplayable)}`,
    ].join('\n'),
  );

  expect(wrong).toEqual([]);
  expect(errors).toEqual([]);
  const fixed = KNOWN_WRONG.filter(
    (_, i) => known[i].wrong === 0 && known[i].agree > 0,
  ).map((k) => k.reason);
  expect(fixed).toEqual([]);
});

describe('trig', () => {
  /** Asks SymPy one query. */
  const askOne = async (query: Query): Promise<Answer> =>
    (await ask([query]))[0];

  // Steps a student or the solver might take on a trig expression, and
  // whether they're right.  SymPy and the step-equivalence checks
  // (`areEquivalent`) must both get each one right.
  const STEPS: readonly [string, string, boolean][] = [
    ['\\sin^2 x + \\cos^2 x', '1', true],
    ['\\sin 2x', '2 \\sin x \\cos x', true],
    ['\\cos 2x', '2\\cos^2 x - 1', true],
    ['\\sin 3x', '3\\sin x - 4\\sin^3 x', true],
    ['\\sec^2 x', '1 + \\tan^2 x', true],
    ['\\tan x', '\\frac{\\sin x}{\\cos x}', true],
    ['\\sin(x + y)', '\\sin x \\cos y + \\cos x \\sin y', true],
    ['\\sin \\frac{\\pi}{6}', '\\frac{1}{2}', true],
    ['\\cos \\frac{\\pi}{4}', '\\frac{\\sqrt{2}}{2}', true],
    ['\\arctan 1', '\\frac{\\pi}{4}', true],
    ['\\sin 2x', '2 \\sin x', false],
    ['\\sin^2 x + \\cos^2 x', '2', false],
    ['\\sin(x + y)', '\\sin x + \\sin y', false],
    ['\\cos 2x', '1 - \\sin^2 x', false],
    ['\\tan x', '\\frac{\\cos x}{\\sin x}', false],
    ['\\sin \\frac{\\pi}{6}', '\\frac{\\sqrt{3}}{2}', false],
  ];

  test('SymPy and areEquivalent agree on trig steps', async () => {
    const answers = await ask(
      STEPS.map(([a, b]) => equivalent(parse(a), parse(b))),
    );
    const results = STEPS.map(([a, b], i) => ({
      step: `${a} -> ${b}`,
      sympy: answers[i].result,
      harness: areEquivalent(parse(a), parse(b)) === 'equivalent',
    }));
    expect(results).toEqual(
      STEPS.map(([a, b, valid]) => ({
        step: `${a} -> ${b}`,
        sympy: valid,
        harness: valid,
      })),
    );
  });

  /**
   * Expressions with several standard identities, each written every way a
   * textbook or a student might.  Every form in a family equals every other,
   * so SymPy must say so for each pair.  Each form also names where it's
   * undefined: `areEquivalent` must say 'equivalent' for a pair with the
   * same domain, and 'different-domain' for a pair without, e.g. `\cos 2x`
   * is defined at `x = \frac{\pi}{2}` but `\frac{1 - \tan^2 x}{1 + \tan^2 x}`
   * isn't.
   */
  const FAMILIES: Readonly<Record<string, readonly [string, string][]>> = {
    'cos 2x': [
      ['\\cos 2x', 'everywhere'],
      ['\\cos^2 x - \\sin^2 x', 'everywhere'],
      ['2\\cos^2 x - 1', 'everywhere'],
      ['1 - 2\\sin^2 x', 'everywhere'],
      ['\\cos^4 x - \\sin^4 x', 'everywhere'],
      ['(\\cos x + \\sin x)(\\cos x - \\sin x)', 'everywhere'],
      ['\\frac{1 - \\tan^2 x}{1 + \\tan^2 x}', 'cos x = 0'],
    ],
    'sin 2x': [
      ['\\sin 2x', 'everywhere'],
      ['2\\sin x \\cos x', 'everywhere'],
      ['(\\sin x + \\cos x)^2 - 1', 'everywhere'],
      ['\\frac{2\\tan x}{1 + \\tan^2 x}', 'cos x = 0'],
    ],
    'tan 2x': [
      ['\\tan 2x', 'cos 2x = 0'],
      ['\\frac{\\sin 2x}{\\cos 2x}', 'cos 2x = 0'],
      ['\\frac{2\\sin x \\cos x}{\\cos^2 x - \\sin^2 x}', 'cos 2x = 0'],
      ['\\frac{2\\tan x}{1 - \\tan^2 x}', 'cos 2x = 0 or cos x = 0'],
    ],
    'sin^2 x': [
      ['\\sin^2 x', 'everywhere'],
      ['1 - \\cos^2 x', 'everywhere'],
      ['\\frac{1 - \\cos 2x}{2}', 'everywhere'],
      ['\\sin x \\sin x', 'everywhere'],
    ],
    'cos^2 x': [
      ['\\cos^2 x', 'everywhere'],
      ['1 - \\sin^2 x', 'everywhere'],
      ['\\frac{1 + \\cos 2x}{2}', 'everywhere'],
    ],
    'the Pythagorean identities': [
      ['1', 'everywhere'],
      ['\\sin^2 x + \\cos^2 x', 'everywhere'],
      ['\\sec^2 x - \\tan^2 x', 'cos x = 0'],
      ['\\csc^2 x - \\cot^2 x', 'sin x = 0'],
    ],
    'sec^2 x': [
      ['\\sec^2 x', 'cos x = 0'],
      ['1 + \\tan^2 x', 'cos x = 0'],
      ['\\frac{1}{\\cos^2 x}', 'cos x = 0'],
    ],
    'sin 3x': [
      ['\\sin 3x', 'everywhere'],
      ['3\\sin x - 4\\sin^3 x', 'everywhere'],
      ['3\\cos^2 x \\sin x - \\sin^3 x', 'everywhere'],
      ['\\sin 2x \\cos x + \\cos 2x \\sin x', 'everywhere'],
    ],
    'cos 3x': [
      ['\\cos 3x', 'everywhere'],
      ['4\\cos^3 x - 3\\cos x', 'everywhere'],
      ['\\cos^3 x - 3\\sin^2 x \\cos x', 'everywhere'],
      ['\\cos 2x \\cos x - \\sin 2x \\sin x', 'everywhere'],
    ],
    'sin x': [
      ['\\sin x', 'everywhere'],
      ['\\cos(\\frac{\\pi}{2} - x)', 'everywhere'],
      ['\\sin(\\pi - x)', 'everywhere'],
      ['-\\sin(-x)', 'everywhere'],
      ['2\\sin \\frac{x}{2} \\cos \\frac{x}{2}', 'everywhere'],
      ['\\tan x \\cos x', 'cos x = 0'],
    ],
    'cos x': [
      ['\\cos x', 'everywhere'],
      ['\\sin(\\frac{\\pi}{2} - x)', 'everywhere'],
      ['-\\cos(\\pi - x)', 'everywhere'],
      ['\\cos(-x)', 'everywhere'],
      ['\\cos^2 \\frac{x}{2} - \\sin^2 \\frac{x}{2}', 'everywhere'],
      ['\\cot x \\sin x', 'sin x = 0'],
    ],
    'tan x/2': [
      ['\\tan \\frac{x}{2}', 'cos x = -1'],
      ['\\frac{\\sin x}{1 + \\cos x}', 'cos x = -1'],
      ['\\frac{1 - \\cos x}{\\sin x}', 'sin x = 0'],
    ],
    'cos(x - y)': [
      ['\\cos(x - y)', 'everywhere'],
      ['\\cos x \\cos y + \\sin x \\sin y', 'everywhere'],
      ['\\cos(y - x)', 'everywhere'],
    ],
    'tan(x + y)': [
      ['\\tan(x + y)', 'cos(x + y) = 0'],
      ['\\frac{\\sin(x + y)}{\\cos(x + y)}', 'cos(x + y) = 0'],
      [
        '\\frac{\\tan x + \\tan y}{1 - \\tan x \\tan y}',
        'cos(x + y) = 0 or cos x = 0 or cos y = 0',
      ],
    ],
    'sin x + sin y': [
      ['\\sin x + \\sin y', 'everywhere'],
      ['2\\sin \\frac{x + y}{2} \\cos \\frac{x - y}{2}', 'everywhere'],
    ],
    'cos x + cos y': [
      ['\\cos x + \\cos y', 'everywhere'],
      ['2\\cos \\frac{x + y}{2} \\cos \\frac{x - y}{2}', 'everywhere'],
    ],
    'sin x cos y': [
      ['\\sin x \\cos y', 'everywhere'],
      ['\\frac{\\sin(x + y) + \\sin(x - y)}{2}', 'everywhere'],
    ],
  };

  const PAIRS = Object.entries(FAMILIES).flatMap(([family, forms]) =>
    forms.flatMap(([a, domainA], i) =>
      forms.slice(i + 1).map(([b, domainB]) => ({
        family,
        a,
        b,
        harness: domainA === domainB ? 'equivalent' : 'different-domain',
      })),
    ),
  );

  test(
    'SymPy and areEquivalent accept every form of each identity',
    { timeout: 120_000 },
    async () => {
      const answers = await ask(
        PAIRS.map(({ a, b }) => equivalent(parse(a), parse(b))),
      );
      const results = PAIRS.map(({ family, a, b }, i) => ({
        pair: `${family}: ${a} = ${b}`,
        sympy: answers[i].result,
        harness: areEquivalent(parse(a), parse(b)),
      }));
      expect(results).toEqual(
        PAIRS.map(({ family, a, b, harness }) => ({
          pair: `${family}: ${a} = ${b}`,
          sympy: true,
          harness,
        })),
      );
    },
  );

  test('SymPy reads angles in degrees', async () => {
    const answer = await askOne({
      op: 'equivalent',
      a: 'sin(deg(30))',
      b: '1/2',
    });
    expect(answer.result).toBe(true);
  });

  // The step kinds of the fundamental identities, one of which each
  // `trigProblem` must use.
  const IDENTITY_KINDS: ReadonlySet<string> = new Set([
    StepKind.PythagoreanIdentity,
    StepKind.QuotientIdentity,
    StepKind.ReciprocalIdentity,
    StepKind.EvenOddIdentity,
    StepKind.CofunctionIdentity,
  ]);

  test(
    'simplifying with the fundamental identities keeps each step equal',
    { timeout },
    async () => {
      const problems = SEEDS.map(trigProblem);
      const checks: { label: string; prev: Node; next: Node }[] = [];
      const failures: string[] = [];
      for (const p of problems) {
        const solution = solveProblem({
          type: 'SimplifyExpression',
          expression: p.node,
        });
        if (!solution || isGaveUp(solution)) {
          failures.push(`${p.label}: didn't simplify ${show(p.node)}`);
          continue;
        }
        const steps = allSteps(solution.steps);
        if (!steps.some((step) => IDENTITY_KINDS.has(step.kind))) {
          failures.push(
            `${p.label}: used no identity on ${show(p.node)} -> ${show(solution.answer)}`,
          );
        }
        checks.push({
          label: `${p.label} (${p.identity}): the answer`,
          prev: p.node,
          next: solution.answer,
        });
        for (const step of steps) {
          checks.push({
            label: `${p.label} (${p.identity}): ${step.kind}`,
            prev: step.before,
            next: step.after,
          });
        }
      }
      const answers = await ask(
        checks.map(({ prev, next }) => equivalent(prev, next)),
      );
      checks.forEach(({ label, prev, next }, i) => {
        if (answers[i].result !== true) {
          failures.push(
            `${label}: SymPy says ${String(answers[i].result)} for ${show(prev)} -> ${show(next)} ${answers[i].error ?? ''}`,
          );
        }
      });
      console.log(
        `Fundamental identities: ${problems.length} problems, ${checks.length} steps checked`,
      );
      expect(failures).toEqual([]);
    },
  );

  const HALF_OPEN_CIRCLE = {
    lo: parse('0'),
    hi: parse('2\\pi'),
    rightOpen: true,
  };

  test.each([
    [
      '\\sin x = \\frac{1}{2}',
      'x = \\frac{\\pi}{6}, x = \\frac{5\\pi}{6}',
      true,
    ],
    ['\\sin x = \\frac{1}{2}', 'x = \\frac{\\pi}{6}', false],
    ['2\\cos x + 1 = 0', 'x = \\frac{2\\pi}{3}, x = \\frac{4\\pi}{3}', true],
    ['\\tan x = 1', 'x = \\frac{\\pi}{4}, x = \\frac{5\\pi}{4}', true],
    // The interval applies to both sides, so 2\pi, which is outside it,
    // doesn't count.
    ['\\cos x = 1', 'x = 0, x = 2\\pi', true],
    ['\\cos x = 1', 'x = 2\\pi', false],
    ['\\cos x = 1', 'x = 0', true],
  ])('on [0, 2pi): %s has solutions %s: %s', async (problem, answer, same) => {
    const result = await askOne(
      sameSolutions(parse(problem), parse(answer), 'x', {
        interval: HALF_OPEN_CIRCLE,
      }),
    );
    expect(result.result).toBe(same);
  });

  test.each([
    [
      '\\sin x = \\frac{1}{2}',
      'x = \\frac{\\pi}{6} + 2k\\pi, x = \\frac{5\\pi}{6} + 2k\\pi',
      true,
    ],
    ['\\sin x = \\frac{1}{2}', 'x = \\frac{\\pi}{6} + k\\pi', false],
    // {2k\pi} and {\pi + 2k\pi} together, written as one set.
    ['\\sin x = 0', 'x = k\\pi', true],
    ['\\tan x = 1', 'x = \\frac{\\pi}{4} + k\\pi', true],
    ['\\tan x = 1', 'x = \\frac{\\pi}{4} + 2k\\pi', false],
    [
      '2\\sin^2 x - \\sin x - 1 = 0',
      'x = \\frac{\\pi}{2} + 2k\\pi, x = -\\frac{\\pi}{6} + 2k\\pi, x = \\frac{7\\pi}{6} + 2k\\pi',
      true,
    ],
    // Its period is 16\pi, so the sets only differ far from 0, at 8\pi + 16k\pi.
    ['\\sin \\frac{x}{8} = 0', 'x = 16k\\pi', false],
    ['\\sin \\frac{x}{8} = 0', 'x = 8k\\pi', true],
    // Every solution from -6\pi to 6\pi, but not the ones past them.
    [
      '\\sin x = 0',
      Array.from({ length: 13 }, (_, i) => `x = ${i - 6}\\pi`).join(', '),
      false,
    ],
    // Steps with no common period can't be compared.
    ['x = k', 'x = k\\pi', null],
  ])('in general: %s has solutions %s: %s', async (problem, answer, same) => {
    const result = await askOne(
      sameSolutions(parse(problem), parse(answer), 'x', { integers: ['k'] }),
    );
    expect(result.result).toBe(same);
  });
});

describe('trig derivatives', () => {
  // The steps whose `after` is the derivative of their `before`.  Any other
  // step, such as 'simplify-expression' and its substeps, rewrites its
  // `before` into something equal to it.
  const DIFFERENTIATION_KINDS: ReadonlySet<string> = new Set([
    StepKind.Differentiate,
    StepKind.PowerRule,
    StepKind.ProductRule,
    StepKind.QuotientRule,
    StepKind.ChainRule,
    StepKind.SinRule,
    StepKind.CosRule,
    StepKind.TanRule,
    StepKind.CotRule,
    StepKind.SecRule,
    StepKind.CscRule,
    StepKind.ArcSinRule,
    StepKind.ArcCosRule,
    StepKind.ArcTanRule,
    StepKind.ArcCotRule,
    StepKind.ArcSecRule,
    StepKind.ArcCscRule,
  ]);

  // A trig rule's step for a function of something other than x, such as
  // `\sin(3x) -> \cos(3x)`, is the derivative with respect to that
  // argument: the chain rule step around it multiplies by the argument's
  // derivative.  So it's checked as `\sin u -> \cos u`.
  const TRIG_RULE_KINDS: ReadonlySet<string> = new Set(
    [...DIFFERENTIATION_KINDS].filter(
      (kind) =>
        ![
          StepKind.Differentiate,
          StepKind.PowerRule,
          StepKind.ProductRule,
          StepKind.QuotientRule,
          StepKind.ChainRule,
        ].includes(kind as StepKind),
    ),
  );
  const u = builders.identifier('u');
  const withoutIds = (node: Node): string =>
    JSON.stringify(node, (key, value: unknown) =>
      key === 'id' || key === 'loc' ? undefined : value,
    );
  const query = (step: DraftStep): Query => {
    if (!DIFFERENTIATION_KINDS.has(step.kind)) {
      return equivalent(step.before, step.after);
    }
    const arg = 'arg' in step.before ? step.before.arg : undefined;
    if (
      !TRIG_RULE_KINDS.has(step.kind) ||
      !arg ||
      (arg.type === 'Identifier' && arg.name === 'x')
    ) {
      return derivative(step.before, step.after, 'x');
    }
    const target = withoutIds(arg);
    const replace = (node: Node): Node =>
      Semantic.util.traverse(node, {
        exit: (n) => (withoutIds(n) === target ? u : undefined),
      });
    return derivative(replace(step.before), replace(step.after), 'u');
  };

  const drafts = (step: DraftStep): DraftStep[] => [
    step,
    ...step.substeps.flatMap(drafts),
  ];

  test(
    'every step of a trig derivative agrees with SymPy',
    { timeout },
    async () => {
      const unsolved: string[] = [];
      const checks: { label: string; query: Query }[] = [];
      for (const seed of SEEDS) {
        const { label, node } = trigDerivative(seed);
        const step = differentiate(node, 'x');
        if (!step) {
          unsolved.push(`${label}: ${printExpr(node)}`);
          continue;
        }
        for (const s of drafts(step)) {
          checks.push({
            label: `${label}: ${s.kind} ${printExpr(s.before)}  ->  ${printExpr(s.after)}`,
            query: query(s),
          });
        }

        // The same problem through the public API, as `y = …`.
        const solution = solveProblem({
          type: 'Differentiate',
          relation: builders.eq([builders.identifier('y'), node]),
          variable: builders.identifier('x'),
        });
        if (
          !solution ||
          isGaveUp(solution) ||
          solution.answer.type !== 'Equals'
        ) {
          unsolved.push(`${label}: solveProblem y = ${printExpr(node)}`);
          continue;
        }
        checks.push({
          label: `${label}: solveProblem's answer ${printExpr(solution.answer)}`,
          query: derivative(node, solution.answer.args[1], 'x'),
        });
      }

      const answers = await ask(checks.map(({ query }) => query));
      const wrong = checks
        .filter((_, i) => answers[i].result === false)
        .map(({ label }) => label);
      const undecided = checks.filter((_, i) => answers[i].result === null);
      console.log(
        `Trig derivative checks: ${checks.length}, SymPy couldn't decide ${undecided.length}`,
      );
      if (process.env.ORACLE_VERBOSE) {
        undecided.forEach(({ label }) => console.log(`  ${label}`));
      }
      expect(unsolved).toEqual([]);
      expect(wrong).toEqual([]);
    },
  );
});

describe('angles', () => {
  // Steps whose `after` ends in the same place as their `before`, a whole
  // number of full turns away.
  const TURN_KINDS: ReadonlySet<string> = new Set([
    StepKind.FindCoterminalAngle,
    StepKind.AddFullTurns,
    StepKind.SubtractFullTurns,
  ]);
  // Steps whose `after` is the reference angle of their `before`.
  const REFERENCE_KINDS: ReadonlySet<string> = new Set([
    StepKind.FindReferenceAngle,
    StepKind.WriteReferenceAngle,
  ]);
  // Steps that put values into a formula, which SymPy checks through the
  // answer instead.
  const SUBSTITUTE_KINDS: ReadonlySet<string> = new Set([
    StepKind.SubstituteValues,
    StepKind.Substitute,
  ]);

  /** The size of an angle in radians, as a JavaScript number. */
  const radians = (node: Node): number => {
    switch (node.type) {
      case 'Number':
        return Number(node.value);
      case 'Pi':
        return Math.PI;
      case 'Neg':
        return -radians(node.arg);
      case 'Parens':
        return radians(node.arg);
      case 'Quantity':
        return (radians(node.arg) * Math.PI) / 180;
      case 'Add':
        return node.args.reduce((sum, arg) => sum + radians(arg), 0);
      case 'Mul':
        return node.args.reduce((product, arg) => product * radians(arg), 1);
      case 'Div':
        return radians(node.args[0]) / radians(node.args[1]);
      default:
        throw new Error(`can't measure a ${node.type} node`);
    }
  };

  const toProblem = (p: ReturnType<typeof angleProblem>) => {
    switch (p.type) {
      case 'degrees to radians':
        return { type: 'ConvertAngle', angle: p.node, to: 'radian' } as const;
      case 'radians to degrees':
        return { type: 'ConvertAngle', angle: p.node, to: 'degree' } as const;
      case 'coterminal angle':
        return { type: 'FindCoterminalAngle', angle: p.node } as const;
      case 'reference angle':
        return { type: 'FindReferenceAngle', angle: p.node } as const;
      case 'arc length':
        return {
          type: 'FindArcLength',
          radius: p.radius ?? builders.number('1'),
          angle: p.node,
        } as const;
      case 'sum of multiples of pi':
        return { type: 'SimplifyExpression', expression: p.node } as const;
    }
  };

  const query = (step: Step): Query | undefined => {
    if (SUBSTITUTE_KINDS.has(step.kind)) {
      return undefined;
    }
    if (TURN_KINDS.has(step.kind)) {
      return coterminal(step.before, step.after);
    }
    if (REFERENCE_KINDS.has(step.kind)) {
      return referenceAngle(step.before, step.after);
    }
    if (isRelation(step.before) && isRelation(step.after)) {
      return sameSolutions(step.before, step.after, 's');
    }
    return equivalent(step.before, step.after);
  };

  test(
    'every step of an angle problem agrees with SymPy',
    { timeout },
    async () => {
      const failures: string[] = [];
      const checks: { label: string; query: Query }[] = [];
      for (const seed of SEEDS) {
        const p = angleProblem(seed);
        const label = `${p.label} (${p.type}) ${printExpr(p.node)}`;
        const solution = solveProblem(toProblem(p));
        if (isGaveUp(solution)) {
          failures.push(`${label}: the solver gave up`);
          continue;
        }
        if (!solution) {
          // A reference angle on an axis, such as 90°, and an angle that's
          // already in range have nothing to find.
          const size = radians(p.node);
          const quarters = size / (Math.PI / 2);
          const onAxis = Math.abs(quarters - Math.round(quarters)) < 1e-9;
          const inRange = size >= 0 && size < 2 * Math.PI;
          if (
            !(p.type === 'reference angle' && onAxis) &&
            !(p.type === 'coterminal angle' && inRange)
          ) {
            failures.push(`${label}: no solution`);
          }
          continue;
        }

        const { answer } = solution;
        const answerLabel = `${label}: the answer ${printExpr(answer)}`;
        switch (p.type) {
          case 'degrees to radians':
          case 'radians to degrees':
          case 'sum of multiples of pi':
            checks.push({
              label: answerLabel,
              query: equivalent(p.node, answer),
            });
            break;
          case 'coterminal angle': {
            checks.push({
              label: answerLabel,
              query: coterminal(p.node, answer),
            });
            const size = radians(answer);
            if (size < 0 || size >= 2 * Math.PI) {
              failures.push(`${answerLabel} isn't from 0 up to a full turn`);
            }
            break;
          }
          case 'reference angle':
            checks.push({
              label: answerLabel,
              query: referenceAngle(p.node, answer),
            });
            break;
          case 'arc length':
            if (answer.type !== 'Equals') {
              failures.push(`${answerLabel} isn't an equation`);
              break;
            }
            checks.push({
              label: answerLabel,
              query: equivalent(
                answer.args[1],
                builders.mul([p.radius ?? builders.number('1'), p.node]),
              ),
            });
            break;
        }

        for (const step of allSteps(solution.steps)) {
          const q = query(step);
          if (q) {
            checks.push({
              label: `${label}: ${step.kind} ${printExpr(step.before)} -> ${printExpr(step.after)}`,
              query: q,
            });
          }
          // Each step with substeps breaks down into them.
          if (
            step.substeps.length > 0 &&
            show(applySteps(step.before, step.substeps)) !== show(step.after)
          ) {
            failures.push(`${label}: ${step.kind}'s substeps don't replay`);
          }
        }
      }

      const answers = await ask(checks.map(({ query }) => query));
      checks.forEach(({ label }, i) => {
        if (answers[i].result !== true) {
          failures.push(
            `${label}: SymPy says ${String(answers[i].result)} ${answers[i].error ?? ''}`,
          );
        }
      });
      console.log(`Angle checks: ${checks.length}`);
      expect(failures).toEqual([]);
    },
  );
});
