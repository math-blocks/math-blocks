import { getId } from '@math-blocks/core';
import * as Semantic from '@math-blocks/semantic';
import * as Solver from '@math-blocks/solver';

import { checkStep } from '../check/check-step';
import { writtenForm } from './written-form';

const { NodeType } = Semantic;

/**
 * The value to put in place of each variable, by the variable's name, e.g.
 * `{ a: 1/4, b: 10 }`. Variables with a subscript are left alone.
 */
export type Values = Readonly<Record<string, Semantic.types.Node>>;

/**
 * An action on an expression, for `generateSolution`.
 *
 * - 'evaluate': put in the `values` of the variables, then simplify to a
 *   number.
 * - 'expand': multiply out the products and collect like terms, e.g.
 *   `(x + 2)(x + 3)` to `x^2 + 5x + 6`.
 * - 'factor': write a polynomial as a product, e.g. `x^2 - 3x - 10` to
 *   `(x - 5)(x + 2)`.
 * - 'simplify': simplify the expression as far as the solver can.
 */
export type ExpressionProblem =
  | {
      readonly action: 'evaluate';
      readonly expression: Semantic.types.Node;
      readonly values: Values;
    }
  | {
      readonly action: 'expand' | 'factor' | 'simplify';
      readonly expression: Semantic.types.Node;
    };

/**
 * One line of a solution: something a student could write next.
 */
export type SolutionStep = {
  /**
   * What the step does. Like the solver's own steps, this is an identifier
   * for the app to word (and translate) as a hint, not text to show. The
   * step that puts in an evaluate problem's values is `StepKind.Substitute`.
   */
  readonly kind: Solver.StepKind;
  /** The whole expression before this step. */
  readonly before: Semantic.types.Node;
  /** The whole expression after this step. */
  readonly after: Semantic.types.Node;
  /**
   * The solver's step for this line, whose `before` and `after` are just the
   * part of the expression that changes, e.g. `(0.5)(10)` and `5` in
   * `2 - 1 + (0.5)(10)`. A hint such as "Multiply 0.5 by 10" comes from
   * these. Left out of the step that puts in the values.
   */
  readonly step?: Solver.Step;
  /**
   * The values that the `StepKind.Substitute` step puts in: those of the
   * variables that are still in its `before`.
   */
  readonly values?: Values;
  /**
   * When the `StepKind.Substitute` step puts in more than one value, a
   * `StepKind.Substitute` substep for each of them, one variable at a time,
   * in the order of the problem's `values`. The first substep's `before` is
   * this step's `before`, and the last one's `after` is this step's `after`.
   */
  readonly substeps?: readonly SolutionStep[];
};

export type GenerateSolutionOptions = {
  /**
   * The student's latest correct step, to continue the solution from. If it
   * is one of the solution's lines, the rest of that solution comes back.
   * Otherwise the solution is worked out again from it. It must be
   * equivalent to the problem's expression; for an evaluate problem, it may
   * have some or all of the values put in already.
   */
  readonly from?: Semantic.types.Node;
  /**
   * Prints a tree as the app shows it. Two trees that print the same are the
   * same line: a step between them is left out, and `from` matches a line of
   * the solution that prints the same. Defaults to a comparison of the trees
   * that ignores ids and the differences in structure that don't change how
   * an expression is written, such as `Mul[Neg[3.5], x]` and
   * `Neg[Mul[3.5, x]]`, which are both `-3.5x`.
   */
  readonly print?: (node: Semantic.types.Node) => string;
  /** Limits on how much work the solver may do. See `SolveOptions`. */
  readonly limits?: Solver.SolveOptions['limits'];
};

export type GenerateSolutionResult =
  | {
      readonly status: 'solved';
      /**
       * The lines of the solution, in order. Each step's `before` prints the
       * same as the previous step's `after`, and the first step's `before`
       * prints the same as the expression the solution starts from. Empty when that expression is
       * already the answer.
       */
      readonly steps: readonly SolutionStep[];
      readonly answer: Semantic.types.Node;
    }
  | {
      /** `from` isn't equivalent to the problem's expression. */
      readonly status: 'not-equivalent';
    }
  | {
      /** The solver ran out of its budget. */
      readonly status: 'gave-up';
      readonly limit: Solver.GaveUpReason;
    }
  | {
      /**
       * The solver can't do this action on this expression, e.g. a
       * polynomial it doesn't know how to factor.
       */
      readonly status: 'unsupported';
    };

type Lines = {
  readonly steps: readonly SolutionStep[];
  readonly answer: Semantic.types.Node;
};

type Outcome = Lines | Solver.GaveUp | undefined;

/**
 * Returns a copy of `node` with new ids, so that a value put in for several
 * variables doesn't give two nodes the same id. The solver finds the part of
 * an expression that a step changes by its id.
 */
const withNewIds = (node: Semantic.types.Node): Semantic.types.Node =>
  Semantic.util.traverse(node, {
    exit: (n) => ({ ...n, id: getId() }),
  });

const substitute = (
  node: Semantic.types.Node,
  values: Values,
): Semantic.types.Node =>
  Semantic.util.traverse(node, {
    exit: (n) => {
      if (
        n.type === NodeType.Identifier &&
        !n.subscript &&
        Object.hasOwn(values, n.name)
      ) {
        return withNewIds(values[n.name]);
      }
    },
  });

const hasValuesLeft = (node: Semantic.types.Node, values: Values): boolean => {
  let found = false;
  Semantic.util.traverse(node, {
    enter: (n) => {
      if (
        n.type === NodeType.Identifier &&
        !n.subscript &&
        Object.hasOwn(values, n.name)
      ) {
        found = true;
      }
    },
  });
  return found;
};

const containsId = (
  node: Semantic.types.Node,
  id: Semantic.types.Node['id'],
): boolean => {
  let found = false;
  Semantic.util.traverse(node, {
    enter: (n) => {
      if (n.id === id) {
        found = true;
      }
    },
  });
  return found;
};

/**
 * Turns the solver's step into lines a student could write, each with the
 * whole expression before and after it. A step with substeps only groups
 * them, so it's replaced by its substeps' lines. If a substep can't be found
 * in the expression, the step is kept as a single line instead.
 *
 * Returns the lines, and the expression after them, or `undefined` if `step`
 * can't be found in `current` at all.
 */
const flatten = (
  current: Semantic.types.Node,
  step: Solver.Step,
): { lines: SolutionStep[]; after: Semantic.types.Node } | undefined => {
  if (step.substeps.length > 0) {
    const lines: SolutionStep[] = [];
    let node = current;
    let complete = true;
    for (const substep of step.substeps) {
      const result = flatten(node, substep);
      if (!result) {
        complete = false;
        break;
      }
      lines.push(...result.lines);
      node = result.after;
    }
    if (complete) {
      return { lines, after: node };
    }
  }

  let after: Semantic.types.Node;
  if (Semantic.util.deepEquals(step.before, current)) {
    // A step on the whole expression. Its `before` can have a different id
    // when a step before it rebuilt the sum it's in.
    after = step.after;
  } else if (containsId(current, step.before.id)) {
    after = Solver.applyStep(current, step);
  } else {
    return undefined;
  }
  return {
    lines: [{ kind: step.kind, before: current, after, step }],
    after,
  };
};

/**
 * The lines of the solver's `steps`, starting from `start`, without the
 * lines whose `after` prints the same as their `before`. Returns `undefined`
 * if a step can't be found in the expression it should change.
 */
export const toLines = (
  start: Semantic.types.Node,
  steps: readonly Solver.Step[],
  answer: Semantic.types.Node,
  print: (node: Semantic.types.Node) => string,
): Lines | undefined => {
  const lines: SolutionStep[] = [];
  let current = start;
  for (const step of steps) {
    const result = flatten(current, step);
    if (!result) {
      return undefined;
    }
    lines.push(...result.lines);
    current = result.after;
  }

  // Drop the lines that don't change how the expression is written. The
  // next line starts from the dropped line's tree, which prints the same as
  // the line before it.
  const visible = lines.filter(
    (line) => print(line.after) !== print(line.before),
  );
  // The last line's `after` is written the same as the solver's answer, and
  // it has the ids that the lines' steps use.
  return {
    steps: visible,
    answer: print(current) === print(answer) ? current : answer,
  };
};

const simplify = (
  node: Semantic.types.Node,
  options: GenerateSolutionOptions,
  print: (node: Semantic.types.Node) => string,
): Outcome => {
  const solution = Solver.solveProblem(
    { type: 'SimplifyExpression', expression: node },
    { limits: options.limits },
  );
  if (Solver.isGaveUp(solution)) {
    return solution;
  }
  // `simplify` returns nothing when there's nothing left to simplify.
  return solution
    ? toLines(node, solution.steps, solution.answer, print)
    : { steps: [], answer: node };
};

const factor = (
  node: Semantic.types.Node,
  options: GenerateSolutionOptions,
  print: (node: Semantic.types.Node) => string,
): Outcome => {
  if (node.type !== NodeType.Add) {
    // A product is already factored, as far as the solver can tell.
    return { steps: [], answer: node };
  }
  const solution = Solver.solveProblem(
    { type: 'FactorPolynomial', expression: node },
    { limits: options.limits },
  );
  if (Solver.isGaveUp(solution)) {
    return solution;
  }
  if (solution) {
    return toLines(node, solution.steps, solution.answer, print);
  }

  // The solver only factors a polynomial in standard form, so try again
  // after simplifying, e.g. for `x(x + 2) - 5x - 10`.
  const simplified = simplify(node, options, print);
  if (!simplified || Solver.isGaveUp(simplified)) {
    return simplified;
  }
  if (simplified.steps.length === 0) {
    // It's already as simple as it gets, and the solver can't factor it.
    return undefined;
  }
  const factored = factor(simplified.answer, options, print);
  if (!factored || Solver.isGaveUp(factored)) {
    return factored;
  }
  // When simplifying gave a product, such as `2x^2` for `xx + xx`, there's
  // nothing left to factor.
  return {
    steps: [...simplified.steps, ...factored.steps],
    answer: factored.answer,
  };
};

/**
 * Works out the solution of `problem` from `start`, an expression equivalent
 * to the problem's.
 */
const solveFrom = (
  problem: ExpressionProblem,
  start: Semantic.types.Node,
  options: GenerateSolutionOptions,
  print: (node: Semantic.types.Node) => string,
): Outcome => {
  switch (problem.action) {
    case 'evaluate': {
      const { values } = problem;
      if (!hasValuesLeft(start, values)) {
        return simplify(start, options, print);
      }
      // Only the values of the variables that are still there.
      const remaining: Record<string, Semantic.types.Node> = {};
      for (const [name, value] of Object.entries(values)) {
        if (hasValuesLeft(start, { [name]: value })) {
          remaining[name] = value;
        }
      }
      // Put in one variable's value at a time, so that each one can be its
      // own substep.
      const substeps: SolutionStep[] = [];
      let substituted = start;
      for (const [name, value] of Object.entries(remaining)) {
        const after = substitute(substituted, { [name]: value });
        substeps.push({
          kind: Solver.StepKind.Substitute,
          before: substituted,
          after,
          values: { [name]: value },
        });
        substituted = after;
      }
      const first: SolutionStep = {
        kind: Solver.StepKind.Substitute,
        before: start,
        after: substituted,
        values: remaining,
        ...(substeps.length > 1 ? { substeps } : {}),
      };
      const rest = simplify(substituted, options, print);
      if (!rest || Solver.isGaveUp(rest)) {
        return rest;
      }
      return { steps: [first, ...rest.steps], answer: rest.answer };
    }
    case 'expand':
    case 'simplify':
      return simplify(start, options, print);
    case 'factor':
      return factor(start, options, print);
  }
};

const toResult = (outcome: Outcome): GenerateSolutionResult => {
  if (!outcome) {
    return { status: 'unsupported' };
  }
  if (Solver.isGaveUp(outcome)) {
    return { status: 'gave-up', limit: outcome.reason };
  }
  return { status: 'solved', steps: outcome.steps, answer: outcome.answer };
};

/**
 * Generates a worked solution for an action on an expression: evaluate it
 * with values for its variables, expand it, factor it or simplify it. Each
 * step is one line a student could write, with the whole expression before
 * and after it, so an app can give a hint for the next step or show how to
 * do it.
 *
 * - An evaluate problem's first step puts in all of the values, e.g.
 *   `8a - 1 + 0.5b` to `8(1/4) - 1 + 0.5(10)` for `a = 1/4`, `b = 10`. With
 *   more than one value, its `substeps` put them in one at a time.
 * - A solver step that only groups others is replaced by its substeps.
 * - A step whose `after` prints the same as its `before` is left out.
 * - With `options.from`, the solution continues from the student's step.
 *
 * @param problem The action and the expression, and for evaluate, the
 *   values.
 * @param options Where to continue from, how to print a tree, and limits on
 *   the solver. See `GenerateSolutionOptions`.
 */
export const generateSolution = (
  problem: ExpressionProblem,
  options: GenerateSolutionOptions = {},
): GenerateSolutionResult => {
  const print = options.print ?? writtenForm;
  const solution = solveFrom(problem, problem.expression, options, print);
  const { from } = options;
  if (!from || !solution || Solver.isGaveUp(solution)) {
    return toResult(solution);
  }

  // Continue along the solution if the student's step is on it.
  const fromKey = print(from);
  if (fromKey === print(problem.expression)) {
    return toResult(solution);
  }
  const index = solution.steps.findIndex(
    (step) => print(step.after) === fromKey,
  );
  if (index !== -1) {
    return toResult({
      steps: solution.steps.slice(index + 1),
      answer: solution.answer,
    });
  }

  // Otherwise check the student's step is equivalent, then solve from it.
  const check =
    problem.action === 'evaluate'
      ? checkStep(
          substitute(problem.expression, problem.values),
          substitute(from, problem.values),
        )
      : checkStep(problem.expression, from);
  if (check.status === 'not-equivalent') {
    return { status: 'not-equivalent' };
  }
  if (check.status === 'unknown') {
    return check.reason === 'gave-up'
      ? { status: 'gave-up', limit: check.limit }
      : { status: 'unsupported' };
  }
  return toResult(solveFrom(problem, from, options, print));
};
