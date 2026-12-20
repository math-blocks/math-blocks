import { types, util } from '@math-blocks/semantic';

import { approximate, resolveAnswerForm } from './approximate/approximate';
import { differentiateRelation } from './differentiate/differentiate-relation';
import { substituteValues } from './evaluate/substitute-values';
import { factor } from './factor/factor';
import { simplify } from './simplify/simplify';
import {
  containsIdentifier,
  isSolvedFor,
  solveLinear,
} from './solve-linear/solve-linear';
import { solveQuadratic } from './solve-quadratic/solve-quadratic';
import { solveSystem } from './solve-system/solve-system';
import { finishStep } from './links';

import { withBudget, type GaveUp } from './rewrite/budget';
import { NumberOfSolutions, StepKind } from './types';
import type { Problem, Solution, SolveOptions } from './types';

/**
 * Whether `relation` can be solved for `variable` at all: it has to be a
 * relation that contains the variable.
 */
const canSolveFor = (
  relation: types.Node,
  variable: types.Identifier,
): relation is types.NumericRelation => {
  return (
    util.isNumericRelation(relation) &&
    containsIdentifier(relation, variable.name)
  );
};

/**
 * Whether `node` is a relation between numbers, e.g. `1 = 2`. It's true or
 * false whatever the variable, so it's its own answer.
 */
const isNumberRelation = (node: types.Node): node is types.NumericRelation => {
  return util.isNumericRelation(node) && !containsIdentifier(node);
};

/**
 * Solves `problem`, showing the steps.
 *
 * The answer is in the form the problem's `answerForm` asks for.  An
 * approximate answer comes from the exact one in a last `Approximate` step,
 * so every step before it keeps full precision.
 *
 * @param problem What to solve, such as an expression to simplify or an
 *   equation to solve for a variable, and the form of its answer.
 *   `getApplicableProblems` lists the problems that make sense for an
 *   expression.
 * @param options Limits on how much work the solver may do. See
 *   `SolveOptions`.
 * @returns The steps and the answer; nothing if the solver can't solve the
 *   problem; or a `GaveUp` result if it ran out of budget first.
 */
export function solveProblem(
  problem: Problem,
  options: SolveOptions = {},
): Solution | GaveUp | void {
  return withBudget(options.limits, () => solveInForm(problem));
}

/**
 * Solves `problem`, then rounds the exact answer if its `answerForm` asks for
 * that.
 */
const solveInForm = (problem: Problem): Solution | void => {
  const exact = solve(problem);
  // An expression that's already as simple as it gets, such as `\sqrt{39}`,
  // has no steps, but can still be rounded.
  const start =
    exact ??
    (problem.type === 'SimplifyExpression' ||
    problem.type === 'EvaluateExpression'
      ? { steps: [], answer: problem.expression }
      : undefined);
  if (!start) {
    return;
  }
  const form = resolveAnswerForm(problem.answerForm, start.answer);
  const step = form && approximate(start.answer, form.precision);
  if (!step) {
    return exact;
  }
  const rounded = finishStep(step);
  return {
    ...start,
    steps: [...start.steps, rounded],
    ...(form.both
      ? { approximateAnswer: rounded.after }
      : { answer: rounded.after }),
  };
};

const solve = (problem: Problem): Solution | void => {
  if (problem.type === 'Differentiate') {
    const step = differentiateRelation(problem.relation, problem.variable);
    if (step) {
      return {
        steps: [finishStep(step)],
        answer: step.after,
      };
    }
    return;
  }

  if (problem.type === 'EvaluateExpression') {
    // Put in the values, then simplify. A step that already has all of its
    // values in, e.g. a student's step part way through, is only simplified.
    const substituted = substituteValues(problem.expression, problem.values);
    const start = substituted ? substituted.after : problem.expression;
    const simplified = simplify(start);
    const steps = [
      ...(substituted ? [finishStep(substituted)] : []),
      ...(simplified ? [finishStep(simplified)] : []),
    ];
    if (steps.length === 0) {
      return;
    }
    return {
      steps,
      answer: simplified ? simplified.after : start,
    };
  }

  if (problem.type === 'FactorPolynomial') {
    if (problem.expression.type !== 'Add') {
      return;
    }
    const step = factor(problem.expression);
    if (step) {
      return {
        steps: [finishStep(step)],
        answer: step.after,
      };
    }
    return;
  }

  if (problem.type === 'SimplifyExpression') {
    const step = simplify(problem.expression);
    if (step) {
      return {
        steps: [finishStep(step)],
        answer: step.after,
      };
    }
    return;
  }

  if (problem.type === 'SolveLinearRelation') {
    const { relation, variable } = problem;
    if (!canSolveFor(relation, variable) && !isNumberRelation(relation)) {
      return;
    }
    const step = solveLinear(relation, variable);
    if (!step) {
      return;
    }
    const answer = step.after as types.NumericRelation;
    // When the variable cancels out, the answer is a relation between numbers,
    // e.g. `0 = -6` (no solutions) or `1 = 1` (infinitely many).
    const isSolved =
      step.numberOfSolutions === NumberOfSolutions.One
        ? isSolvedFor(answer, variable)
        : !containsIdentifier(answer);
    return isSolved
      ? {
          steps: [finishStep(step)],
          answer: step.after,
          numberOfSolutions: step.numberOfSolutions,
        }
      : undefined;
  }

  if (problem.type === 'SolveQuadraticEquation') {
    const { relation, variable } = problem;
    if (!canSolveFor(relation, variable)) {
      return;
    }
    const step = solveQuadratic(relation, variable);
    if (!step || step.kind !== StepKind.SolveQuadratic) {
      return;
    }
    if (step.numberOfSolutions === NumberOfSolutions.None) {
      // No real solutions, e.g. `x^2 = -4`.
      return {
        steps: [finishStep(step)],
        answer: step.after,
        numberOfSolutions: step.numberOfSolutions,
      };
    }
    // Usually two roots, but `x^2 = 0` has only one.
    const roots =
      step.after.type === 'Sequence' ? step.after.args : [step.after];
    const isSolved = roots.every(
      (root) => util.isNumericRelation(root) && isSolvedFor(root, variable),
    );
    return isSolved
      ? { steps: [finishStep(step)], answer: step.after }
      : undefined;
  }

  if (problem.type === 'SolveSystemOfEquations') {
    if (problem.equations.type !== 'Sequence') {
      return;
    }
    const step = solveSystem(problem.equations);
    if (step) {
      return {
        steps: [finishStep(step)],
        answer: step.after,
        numberOfSolutions: step.numberOfSolutions,
      };
    }
    return;
  }
};
