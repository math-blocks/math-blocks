import * as Editor from '@math-blocks/editor';
import * as Semantic from '@math-blocks/semantic';
import type * as Solver from '@math-blocks/solver';
import * as Tex from '@math-blocks/tex';

import {
  getExampleProblem,
  getProblemState,
  labelText,
  uniqueActions,
} from '../problem-state';
import { DEFAULT_SETTINGS, toParseOptions } from '../parse-options';
import type { ProblemState } from '../problem-state';

const stateOf = (tex: string): ProblemState =>
  getProblemState(
    Editor.parse(Tex.parse(tex), toParseOptions(DEFAULT_SETTINGS)),
  );

// The description and the buttons' labels as text, main action first.
const summarize = (
  tex: string,
): { description: string; actions: string[] } | ProblemState['type'] => {
  const state = stateOf(tex);
  if (state.type !== 'actions') {
    return state.type;
  }
  return {
    description: labelText(state.description),
    actions: state.actions.map((action) => labelText(action.label)),
  };
};

describe('getProblemState', () => {
  test('a system of linear equations is solved as a system', () => {
    expect(summarize('3x − y = 6, x + 2y = −1')).toEqual({
      description: 'A system of two linear equations in x and y',
      actions: ['Solve the system'],
    });
  });

  test('a linear equation in one variable is solved for it', () => {
    expect(summarize('2x + 6 = 10')).toEqual({
      description: 'A linear equation in x',
      actions: ['Solve for x'],
    });
  });

  test('a linear equation in two variables can be solved for either', () => {
    expect(summarize('2x + 3y − 7 = x − y + 1')).toEqual({
      description: 'A linear equation in x and y',
      actions: ['Solve for x', 'Solve for y'],
    });
  });

  test('a linear inequality is solved for its variable', () => {
    expect(summarize('2x + 1 < 7')).toEqual({
      description: 'A linear inequality in x',
      actions: ['Solve for x'],
    });
  });

  test('a quadratic equation is solved for its variable', () => {
    expect(summarize('x^2 + 5x + 6 = 0')).toEqual({
      description: 'A quadratic equation in x',
      actions: ['Solve for x'],
    });
  });

  test('a function definition can be differentiated with respect to each variable', () => {
    expect(summarize('f(x) = x^3 − 4x^2 + 5')).toEqual({
      description: 'A function of x',
      actions: ['Differentiate with respect to x'],
    });
    expect(summarize('f(x, y) = x^2y')).toEqual({
      description: 'A function of x and y',
      actions: [
        'Differentiate with respect to x',
        'Differentiate with respect to y',
      ],
    });
  });

  test('the equation of a graph can be differentiated', () => {
    expect(summarize('y = x^2 − 6x + 1')).toEqual({
      description: 'An equation in x and y',
      actions: ['Differentiate with respect to x'],
    });
    expect(summarize('x = 2y + 3')).toEqual({
      description: 'A linear equation in x and y',
      actions: [
        'Solve for y',
        'Differentiate with respect to x',
        'Differentiate with respect to y',
      ],
    });
  });

  test('a quadratic expression that is already simplified can only be factored', () => {
    expect(summarize('x^2 + 5x + 6')).toEqual({
      description: 'A quadratic expression in x',
      actions: ['Factor'],
    });
  });

  test('an expression with like terms can be simplified', () => {
    expect(summarize('3x + 2x − 4')).toEqual({
      description: 'A linear expression in x',
      actions: ['Simplify'],
    });
  });

  test('an expression with parentheses is not called linear or quadratic', () => {
    expect(summarize('2(x + 3) − 4x')).toEqual({
      description: 'An expression in x',
      actions: ['Simplify'],
    });
  });

  test('an expression with numbers only can be simplified', () => {
    expect(summarize('\\frac{1}{2} + \\frac{1}{3}')).toEqual({
      description: 'An expression with numbers only',
      actions: ['Simplify'],
    });
  });

  test('nothing fits a circle', () => {
    expect(summarize('x^2 + y^2 = 1')).toBe('none');
  });

  test('nothing fits an equation that is already solved', () => {
    expect(summarize('x = 3')).toBe('none');
  });

  test('input that does not parse is still being typed', () => {
    expect(getProblemState(null)).toEqual({ type: 'typing' });
  });
});

describe('uniqueActions', () => {
  const relation = Editor.parse(
    Tex.parse('x^2 = 2x'),
  ) as Semantic.types.NumericRelation;
  const x = Semantic.builders.identifier('x');
  const linear: Solver.Problem = {
    type: 'SolveLinearRelation',
    relation,
    variable: x,
  };
  const quadratic: Solver.Problem = {
    type: 'SolveQuadraticEquation',
    relation,
    variable: x,
  };

  test('offers to solve for a variable once', () => {
    const actions = uniqueActions([linear, quadratic], 'linear equation');
    expect(actions.map((action) => action.problem)).toEqual([linear]);
  });

  test('solves a quadratic equation as one when it could be both', () => {
    const actions = uniqueActions([linear, quadratic], 'quadratic equation');
    expect(actions.map((action) => action.problem)).toEqual([quadratic]);
    expect(labelText(actions[0].label)).toBe('Solve for x');
  });
});

describe('getExampleProblem', () => {
  const parse = (tex: string): Semantic.types.Node =>
    Editor.parse(Tex.parse(tex));

  test("is the example's own action", () => {
    expect(
      getExampleProblem(parse('x^2 + 5x + 6 = 0'), 'SolveQuadraticEquation'),
    ).toMatchObject({ type: 'SolveQuadraticEquation' });
  });

  test("falls back to the main action when the example's doesn't fit", () => {
    expect(
      getExampleProblem(parse('2x + 6 = 10'), 'SolveQuadraticEquation'),
    ).toMatchObject({ type: 'SolveLinearRelation' });
  });

  test('is undefined when nothing fits', () => {
    expect(
      getExampleProblem(parse('x^2 + y^2 = 1'), 'SolveQuadraticEquation'),
    ).toBeUndefined();
    expect(getExampleProblem(null, 'SolveLinearRelation')).toBeUndefined();
  });
});
