import * as Semantic from '@math-blocks/semantic';
import * as Solver from '@math-blocks/solver';

export type Action = Solver.Problem['type'];

export type SolveResult =
  | {
      readonly kind: 'solved';
      readonly answer: Semantic.types.Node;
      readonly steps: readonly Solver.Step[];
    }
  | { readonly kind: 'error'; readonly error: string };

const solved = (solution: {
  readonly answer: Semantic.types.Node;
  readonly steps: readonly Solver.Step[];
}): SolveResult => ({
  kind: 'solved',
  answer: solution.answer,
  steps: solution.steps,
});

const error = (message: string): SolveResult => ({
  kind: 'error',
  error: message,
});

/**
 * Builds the problem that `action` makes of `ast` and solves it, returning
 * the answer and the steps, or the message to show when `ast` isn't
 * the kind of node the action works on or the solver can't do it.
 */
export const solve = (
  ast: Semantic.types.Node,
  action: Action,
): SolveResult => {
  switch (action) {
    case 'FactorPolynomial': {
      if (ast.type !== 'Add') {
        return error('ast is not an Add node');
      }
      const result = Solver.solveProblem({
        type: 'FactorPolynomial',
        expression: ast,
      });
      return result
        ? solved(result)
        : error('Expression could not be factored');
    }
    case 'SimplifyExpression': {
      if (!Semantic.util.isNumeric(ast)) {
        return error('ast is not a NumericNode');
      }
      const result = Solver.solveProblem({
        type: 'SimplifyExpression',
        expression: ast,
      });
      return result ? solved(result) : error('no solution found');
    }
    case 'SolveLinearRelation': {
      if (!Semantic.util.isNumericRelation(ast)) {
        return error("can't solve something that isn't an relation");
      }
      const result = Solver.solveProblem({
        type: 'SolveLinearRelation',
        relation: ast,
        variable: Semantic.builders.identifier('x'),
      });
      return result ? solved(result) : error('no solution found');
    }
    case 'SolveQuadraticEquation': {
      if (ast.type !== 'Equals') {
        return error("can't solve something that isn't an equation");
      }
      const result = Solver.solveProblem({
        type: 'SolveQuadraticEquation',
        relation: ast,
        variable: Semantic.builders.identifier('x'),
      });
      return result ? solved(result) : error('no solution found');
    }
    case 'SolveSystemOfEquations': {
      if (ast.type !== 'Sequence') {
        return error("can't solve something that isn't a sequence");
      }
      const result = Solver.solveProblem({
        type: 'SolveSystemOfEquations',
        equations: ast,
      });
      return result ? solved(result) : error('no solution found');
    }
  }
};
