/**
 * Inputs for the solver's harness tests: every expression and equation the
 * solver's own tests use, plus random ones.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';

import * as Semantic from '@math-blocks/semantic';

import { getApplicableProblems } from '../applicable-problems';
import { isGaveUp } from '../rewrite/budget';
import { solveProblem } from '../solve-problem';
import { parse } from '../test-util';
import type { Problem, Step } from '../types';
import {
  randomExpression,
  seeds,
  type ExpressionOptions,
  type RunOptions,
} from './random';

const SOLVER_SRC = path.resolve(__dirname, '..');

const testFiles = (dir: string): string[] =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      return entry.name === 'node_modules' ? [] : testFiles(full);
    }
    return entry.name.endsWith('.test.ts') ? [full] : [];
  });

// `parse('...')` calls, and `${'...'}` cells of `test.each` tables.
const LITERAL = /(?:parse\(\s*|\$\{)'((?:[^'\\]|\\.)*)'/g;

// A table cell can also be prose, such as `${'not a power'}`, which would
// parse as a product of letters.  Real inputs don't have runs of three or
// more letters outside of LaTeX commands like `\frac`.
const looksLikeProse = (str: string): boolean =>
  /[a-z]{3,}/i.test(str.replace(/\\[a-z]+/gi, ''));

/**
 * The math in the solver's own test files, as strings to `parse`: the
 * argument of every `parse('...')` call and every `${'...'}` table cell,
 * apart from cells that are prose.  The test files are read when this is
 * called, so the list keeps up with the tests.
 *
 * @returns The inputs, each once, sorted.
 */
export const inputsFromTests = (): string[] => {
  const inputs = new Set<string>();
  for (const file of testFiles(SOLVER_SRC)) {
    const source = fs.readFileSync(file, 'utf8');
    for (const [, literal] of source.matchAll(LITERAL)) {
      // Undo the string literal's escapes, e.g. `\\frac` -> `\frac`.
      const str = literal.replace(/\\(.)/g, '$1');
      if (!looksLikeProse(str)) {
        inputs.add(str);
      }
    }
  }
  return [...inputs].sort();
};

/** A labelled input for a harness test. */
export type Case = {
  /** How to re-create the input, e.g. `randomEquation(12)` or `2x + 1 = 5`. */
  readonly label: string;
  readonly node: Semantic.types.Node;
};

/**
 * The random equation for `seed`: two random expressions set equal.  The
 * defaults give small linear equations in `x`, the kind `solveLinear`
 * handles, with the odd quadratic from products of `x` terms.
 *
 * @param seed Picks the equation.  Each side uses its own seed, `2 * seed`
 *   and `2 * seed + 1`.
 * @param options Overrides the defaults: variable `x`, depth 3, 12 nodes,
 *   exponents up to 2, and no `pow`.
 * @returns The equation.
 */
export const randomEquation = (
  seed: number,
  options: ExpressionOptions = {},
): Semantic.types.Eq => {
  const opts: ExpressionOptions = {
    variables: ['x'],
    maxDepth: 3,
    maxNodes: 12,
    maxExponent: 2,
    operators: ['add', 'sub', 'mul', 'neg', 'div'],
    ...options,
  };
  return Semantic.builders.eq([
    randomExpression(2 * seed, opts),
    randomExpression(2 * seed + 1, opts),
  ]);
};

/**
 * The inputs from the solver's tests, followed by random expressions and
 * random equations, one of each for every seed of `seeds(options)`.
 *
 * @param options Which seeds to use, as for `seeds`, and the options for the
 *   random expressions.
 * @returns The cases, each labelled so it can be re-created.
 */
export const harnessCases = (options: RunOptions = {}): Case[] => {
  const cases: Case[] = [];
  for (const input of inputsFromTests()) {
    try {
      cases.push({ label: input, node: parse(input) });
    } catch {
      // Some test inputs are deliberately invalid.
    }
  }
  for (const seed of seeds(options)) {
    cases.push({
      label: `randomExpression(${seed})`,
      node: randomExpression(seed, options),
    });
    cases.push({
      label: `randomEquation(${seed})`,
      node: randomEquation(seed),
    });
  }
  return cases;
};

/**
 * A problem the solver solved, and the steps it took, or the error it threw
 * while trying.
 */
export type Solved = {
  readonly label: string;
} & (
  | { readonly steps: readonly Step[]; readonly error?: undefined }
  | { readonly steps?: undefined; readonly error: unknown }
);

const describeProblem = (problem: Problem): string =>
  'variable' in problem
    ? `${problem.type} for ${problem.variable.name}`
    : problem.type;

/**
 * Solves every problem `getApplicableProblems` offers for each case, and
 * yields the steps.  When the solver throws, it yields the error instead of
 * stopping, so that one crash doesn't hide every later case.
 *
 * @param cases The inputs to solve.
 * @returns A generator of each problem's label with its steps or error.
 */
export function* solveCases(cases: readonly Case[]): Generator<Solved> {
  for (const { label, node } of cases) {
    let problems: readonly Problem[];
    try {
      problems = getApplicableProblems(node).problems;
    } catch (error) {
      yield { label, error };
      continue;
    }
    for (const problem of problems) {
      const problemLabel = `${label}: ${describeProblem(problem)}`;
      try {
        const solution = solveProblem(problem);
        if (isGaveUp(solution)) {
          // The default budget is meant to be generous enough for every
          // case, so report running out of it as an error.
          yield {
            label: problemLabel,
            error: new Error(`gave up: ran out of ${solution.reason}`),
          };
        } else if (solution) {
          yield { label: problemLabel, steps: solution.steps };
        }
      } catch (error) {
        yield { label: problemLabel, error };
      }
    }
  }
}

/**
 * Calls `visit` on each step and, recursively, on its substeps.
 *
 * @param steps The steps to walk.
 * @param visit Gets each step and the steps it's nested in, outermost first.
 * @param parents The steps that `steps` are nested in.  Leave it out at the
 *   top level.
 */
export const walkSteps = (
  steps: readonly Step[],
  visit: (step: Step, parents: readonly Step[]) => void,
  parents: readonly Step[] = [],
): void => {
  for (const step of steps) {
    visit(step, parents);
    walkSteps(step.substeps, visit, [...parents, step]);
  }
};
