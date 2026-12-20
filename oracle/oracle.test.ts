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
 * - an approximate answer is the exact answer rounded to the precision the
 *   problem asks for, in one last step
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
import { parse } from '../packages/solver/src/test-util';
// oxlint-disable-next-line no-restricted-imports
import { seeds } from '../packages/solver/src/testing/random';
import {
  ALL_MUTATIONS,
  VALID_MUTATIONS,
  approximateProblem,
  mutate,
  problem,
  type ApproximateProblem,
  type Problem,
} from './problems';
import {
  ask,
  equivalent,
  rounded,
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

describe('approximate answers', () => {
  type Solved = {
    readonly label: string;
    readonly kind: string;
    readonly problem: ApproximateProblem['problem'];
    readonly variable?: string;
    readonly solution: Solution;
    /** The last step, if it rounds the answer. */
    readonly rounding?: Extract<Step, { kind: StepKind.Approximate }>;
  };

  /**
   * Solves each random problem from `approximateProblem`, skipping the ones
   * the solver can't solve or that throw a known error.
   */
  const solveAll = (): Solved[] => {
    const solved: Solved[] = [];
    for (const seed of SEEDS) {
      const { label, kind, problem: p, variable } = approximateProblem(seed);
      let solution: ReturnType<typeof solveProblem>;
      try {
        solution = solveProblem(p);
      } catch (e) {
        const message = e instanceof Error ? e.message : String(e);
        if (KNOWN_ERRORS.some((re) => re.test(message))) {
          continue;
        }
        throw new Error(`${label}: ${message}`);
      }
      if (isGaveUp(solution)) {
        throw new Error(`${label}: the solver gave up: ${solution.reason}`);
      }
      if (solution) {
        const last = solution.steps.at(-1);
        const rounding = last?.kind === StepKind.Approximate ? last : undefined;
        solved.push({ label, kind, problem: p, variable, solution, rounding });
      }
    }
    return solved;
  };

  let solved: Solved[] = [];
  beforeAll(() => {
    solved = solveAll();
  });

  /**
   * Asks SymPy about each check, and returns the ones it says are wrong.
   * Checks whose query can't be written, e.g. because of a known error, are
   * skipped.
   */
  const findWrong = async (
    checks: readonly { readonly label: string; readonly query: () => Query }[],
  ): Promise<string[]> => {
    const queries = checks.flatMap(({ label, query }) => {
      try {
        return [{ label, query: query() }];
      } catch (e) {
        const message = e instanceof Error ? e.message : String(e);
        if (KNOWN_ERRORS.some((re) => re.test(message))) {
          return [];
        }
        throw e;
      }
    });
    const answers = await ask(queries.map(({ query }) => query));
    return queries
      .filter((_, i) => answers[i].result === false)
      .map(({ label }) => label);
  };

  test('the random problems include answers that get rounded', () => {
    expect(solved.filter((s) => s.rounding).length).toBeGreaterThan(0);
  });

  test('only the last step rounds', () => {
    const early = solved.filter(({ solution, rounding }) =>
      allSteps(solution.steps).some(
        (step) =>
          step.kind === StepKind.Approximate &&
          step !== rounding &&
          !rounding?.substeps.includes(step),
      ),
    );
    expect(early.map((s) => s.label)).toEqual([]);
  });

  test('an exact answer is never rounded', () => {
    const rounded = solved.filter(
      (s) => s.problem.answerForm?.form === 'exact' && s.rounding,
    );
    expect(rounded.map((s) => s.label)).toEqual([]);
  });

  test('the answer is in the form the problem asks for', () => {
    const mismatched = solved.filter(({ problem, solution, rounding }) => {
      if (!rounding) {
        return solution.approximateAnswer !== undefined;
      }
      return problem.answerForm?.form === 'both'
        ? solution.answer !== rounding.before ||
            solution.approximateAnswer !== rounding.after
        : solution.answer !== rounding.after ||
            solution.approximateAnswer !== undefined;
    });
    expect(mismatched.map((s) => s.label)).toEqual([]);
  });

  test('the exact answer, before rounding, is right', { timeout }, async () => {
    const checks = solved.map(
      ({ label, problem, variable, solution, rounding }) => {
        const start =
          'relation' in problem ? problem.relation : problem.expression;
        const exact = rounding ? rounding.before : solution.answer;
        return {
          label: `${label}: ${show(start)} -> ${show(exact)}`,
          query: () =>
            variable
              ? sameSolutions(start, exact, variable)
              : equivalent(start, exact),
        };
      },
    );
    expect(await findWrong(checks)).toEqual([]);
  });

  /**
   * What a rounding step rounds: each value, what it rounds it to, and how
   * the result is written (see `rounded`).  A quadratic's answer has one for
   * each root that it rounds.
   */
  const roundedValues = (
    step: Extract<Step, { kind: StepKind.Approximate }>,
  ): {
    readonly value: Node;
    readonly result: Node;
    readonly relation: 'eq' | 'approx' | null;
  }[] => {
    const { before, after } = step;
    const pairs: [Node, Node][] =
      before.type === 'Sequence' && after.type === 'Sequence'
        ? before.args
            .map((arg, i): [Node, Node] => [arg, after.args[i]])
            .filter(([b, a]) => b !== a)
        : [[before, after]];
    return pairs.map(([b, a]) =>
      (a.type === 'Equals' || a.type === 'ApproximatelyEquals') &&
      b.type === 'Equals'
        ? {
            value: b.args[1],
            result: a.args[1],
            relation: a.type === 'Equals' ? 'eq' : 'approx',
          }
        : { value: b, result: a, relation: null },
    );
  };

  test(
    'each rounded value has the digits its precision asks for',
    { timeout },
    async () => {
      const checks = solved.flatMap(({ label, rounding }) =>
        rounding
          ? roundedValues(rounding).map(({ value, result, relation }) => ({
              label: `${label}: ${show(value)} -> ${show(result)} (${JSON.stringify(rounding.precision)})`,
              query: () => {
                const text = numberText(result);
                if (!text) {
                  throw new Error(`${label}: ${show(result)} isn't a number`);
                }
                return rounded(value, text, rounding.precision, relation);
              },
            }))
          : [],
      );
      expect(await findWrong(checks)).toEqual([]);
    },
  );

  test.each([
    ['\\sqrt{39}', '6.24', { decimalPlaces: 2 }, 'approx', true],
    ['\\sqrt{39}', '6.25', { decimalPlaces: 2 }, 'approx', false],
    // Too few digits for the precision.
    ['\\sqrt{39}', '6.2', { decimalPlaces: 2 }, 'approx', false],
    ['\\sqrt{39}', '6.245', { significantFigures: 4 }, 'approx', true],
    // `x = 0.25` must be exact, and `x \approx 0.25` mustn't be.
    ['\\frac{1}{4}', '0.25', { decimalPlaces: 3 }, 'eq', true],
    ['\\frac{1}{4}', '0.25', { decimalPlaces: 3 }, 'approx', false],
    ['\\frac{1}{3}', '0.33', { decimalPlaces: 2 }, 'eq', false],
    // Halves round away from zero.
    ['\\frac{1}{8}', '0.13', { decimalPlaces: 2 }, null, true],
  ] as const)(
    'SymPy says %s to %s at %j (%s) is %s',
    async (value, text, precision, relation, expected) => {
      const [answer] = await ask([
        rounded(parse(value), text, precision, relation),
      ]);
      expect(answer.result).toBe(expected);
    },
  );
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
