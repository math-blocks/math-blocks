import { types, util } from '@math-blocks/semantic';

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

import { NumberOfSolutions } from './types';
import type { Problem, Solution } from './types';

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

export function solveProblem(problem: Problem): Solution | void {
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
    if (!step) {
      return;
    }
    const roots = step.after.type === 'Sequence' ? step.after.args : [];
    const isSolved =
      roots.length > 0 &&
      roots.every(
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
}
