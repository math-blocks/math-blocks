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
  type Solution,
  type Step,
} from '@math-blocks/solver';

// The packages don't export their test helpers, so import them by path.
// oxlint-disable-next-line no-restricted-imports
import { print } from '../packages/grader/src/testing';
// oxlint-disable-next-line no-restricted-imports
import { seeds } from '../packages/solver/src/testing/random';
import {
  ALL_MUTATIONS,
  VALID_MUTATIONS,
  mutate,
  problem,
  type Problem,
} from './problems';
import { ask, sameSolutions, simplest, type Answer, type Query } from './sympy';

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
}[] = [
  {
    // TODO(#1264): checkStep treats a list of solutions as an expression.
    reason: 'a list of solutions, e.g. `x = 3, x = -5`, is never equivalent',
    matches: (check) =>
      check.kind.startsWith('checkStep') && check.next.type === 'Sequence',
  },
  {
    // TODO(#748): checkStep counts a repeated root twice.
    reason: 'a repeated root written once is not equivalent',
    matches: (check) => check.kind.endsWith('repeated root once'),
  },
];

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
