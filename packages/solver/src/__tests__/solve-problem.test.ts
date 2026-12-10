import * as Semantic from '@math-blocks/semantic';

import { parse, print, solved } from '../test-util';
import { solveProblem } from '../solve-problem';

import { NumberOfSolutions } from '../types';
import type { Problem } from '../types';

const parseNumRel = (input: string): Semantic.types.NumericRelation => {
  return parse(input) as Semantic.types.NumericRelation;
};

describe('solveProblem', () => {
  it('should factor expressions', () => {
    const problem: Problem = {
      type: 'FactorPolynomial',
      expression: parse('x^2+5x+6') as Semantic.types.Add,
    };
    const result = solved(solveProblem(problem));

    expect(print(result.answer)).toMatchInlineSnapshot(`"(x+2)(x+3)"`);
  });

  it('should simplify numeric expressions', () => {
    const problem: Problem = {
      type: 'SimplifyExpression',
      expression: parse('3x-2x'),
    };
    const result = solved(solveProblem(problem));

    expect(print(result.answer)).toMatchInlineSnapshot(`"x"`);
  });

  it('should solve linear equations', () => {
    const ast = parseNumRel('2x+5=10');

    const problem: Problem = {
      type: 'SolveLinearRelation',
      relation: ast,
      variable: Semantic.builders.identifier('x'),
    };
    const result = solved(solveProblem(problem));

    expect(print(result.answer)).toMatchInlineSnapshot(`"x=\\frac{5}{2}"`);
    expect(result.numberOfSolutions).toEqual(NumberOfSolutions.One);
  });

  it.each([
    ['-x>2', 'x', 'x\\lt-2'],
    ['-x=3', 'x', 'x=-3'],
    ['4b+5=1+5b', 'b', 'b=4'],
  ])(
    'should solve linear relations with a coefficient of -1: %s',
    (input, variable, expected) => {
      const problem: Problem = {
        type: 'SolveLinearRelation',
        relation: parseNumRel(input),
        variable: Semantic.builders.identifier(variable),
      };
      const result = solved(solveProblem(problem));

      expect(print(result.answer)).toEqual(expected);
    },
  );

  it.each([
    ['x=\\frac{12}{2}', 'x', 'x=6'],
    ['d=\\frac{6}{-3}', 'd', 'd=-2'],
    ['b=(-4)(-1)', 'b', 'b=4'],
    ['\\frac{12}{2}=x', 'x', '6=x'],
  ])(
    'should simplify the other side of an isolated variable: %s',
    (input, variable, expected) => {
      const problem: Problem = {
        type: 'SolveLinearRelation',
        relation: parseNumRel(input),
        variable: Semantic.builders.identifier(variable),
      };
      const result = solved(solveProblem(problem));

      expect(print(result.answer)).toEqual(expected);
      expect(result.steps[0].substeps).toHaveLength(1);
    },
  );

  it('should solve quadratic equations', () => {
    const ast = parseNumRel('x^2+5x+6=0');

    const problem: Problem = {
      type: 'SolveQuadraticEquation',
      relation: ast,
      variable: Semantic.builders.identifier('x'),
    };
    const result = solved(solveProblem(problem));

    expect(print(result.answer)).toMatchInlineSnapshot(`"x=-2, x=-3"`);
  });

  it.each([
    ['x^2=4', 'x=2, x=-2'],
    ['x^2-7=0', 'x=\\sqrt{7}, x=-\\sqrt{7}'],
    ['(x-1)^2=4', 'x=3, x=-1'],
    ['x^2=0', 'x=0'],
  ])('should solve %s by taking square roots', (input, expected) => {
    const result = solved(
      solveProblem({
        type: 'SolveQuadraticEquation',
        relation: parseNumRel(input),
        variable: Semantic.builders.identifier('x'),
      }),
    );

    expect(print(result.answer)).toEqual(expected);
    expect(result.numberOfSolutions).toBeUndefined();
  });

  it('says a quadratic equation has no real solutions', () => {
    const result = solved(
      solveProblem({
        type: 'SolveQuadraticEquation',
        relation: parseNumRel('x^2+4=0'),
        variable: Semantic.builders.identifier('x'),
      }),
    );

    expect(print(result.answer)).toEqual('x^{2}=-4');
    expect(result.numberOfSolutions).toEqual(NumberOfSolutions.None);
  });

  it.each([
    ['2x+1=2x+3', '0=2', NumberOfSolutions.None],
    ['2x+1=2x+1', '0=0', NumberOfSolutions.Infinite],
    ['1=2', '1=2', NumberOfSolutions.None],
  ])(
    'should solve a linear relation without the variable to numbers: %s',
    (input, expected, numberOfSolutions) => {
      const problem: Problem = {
        type: 'SolveLinearRelation',
        relation: parseNumRel(input),
        variable: Semantic.builders.identifier('x'),
      };
      const result = solved(solveProblem(problem));

      expect(print(result.answer)).toEqual(expected);
      expect(result.numberOfSolutions).toEqual(numberOfSolutions);
    },
  );

  it.each([
    ['\\frac{1}{x}+1=2', 'x=1', NumberOfSolutions.One],
    ['\\frac{x}{x+1}=2', 'x=-2', NumberOfSolutions.One],
    ['\\frac{x}{x-1}=\\frac{1}{x-1}', '\\emptyset', NumberOfSolutions.None],
    ['\\frac{1}{x}=0', '1=0', NumberOfSolutions.None],
    ['\\frac{x}{x}=1', 'x\\neq0', NumberOfSolutions.Infinite],
    // `x^2 = 4` has the extraneous solution `x = 2`.
    ['\\frac{x^2}{x-2}=\\frac{4}{x-2}', 'x=-2', NumberOfSolutions.One],
  ])(
    'should solve a rational equation: %s',
    (input, expected, numberOfSolutions) => {
      const problem: Problem = {
        type: 'SolveRationalEquation',
        relation: parse(input) as Semantic.types.Eq,
        variable: Semantic.builders.identifier('x'),
      };
      const result = solved(solveProblem(problem));

      expect(print(result.answer)).toEqual(expected);
      expect(result.numberOfSolutions).toEqual(numberOfSolutions);
    },
  );

  it.each([
    ['3x-y=6, x+2y=-1', NumberOfSolutions.One],
    ['y=2x+4, y=2x-2', NumberOfSolutions.None],
    ['y=-2x+1, 2x+y=1', NumberOfSolutions.Infinite],
  ])(
    'should say how many solutions a system has: %s',
    (input, numberOfSolutions) => {
      const problem: Problem = {
        type: 'SolveSystemOfEquations',
        equations: parse(input) as Semantic.types.Sequence,
      };
      const result = solved(solveProblem(problem));

      expect(result.numberOfSolutions).toEqual(numberOfSolutions);
    },
  );

  describe("returns nothing when the problem doesn't fit", () => {
    it.each([
      ['3x-y=6, x+2y=-1', 'x'],
      ['3x-y=6, x+2y=-1', 'y'],
      ['2x+6=10', 'y'],
      ['y=3', 'x'],
      ['2(x+3)-4x', 'x'],
      ['3x+2x-4', 'x'],
      ['x+y=x+3', 'x'],
    ])('SolveLinearRelation: %s for %s', (input, variable) => {
      const problem = {
        type: 'SolveLinearRelation',
        relation: parse(input),
        variable: Semantic.builders.identifier(variable),
      } as Problem;

      expect(solveProblem(problem)).toBeUndefined();
    });

    it.each([
      ['x^2+5x+6=0', 'y'],
      ['x^2+5x+6', 'x'],
      ['3x-y=6, x+2y=-1', 'x'],
      ['2x+6=0', 'x'],
    ])('SolveQuadraticEquation: %s for %s', (input, variable) => {
      const problem = {
        type: 'SolveQuadraticEquation',
        relation: parse(input),
        variable: Semantic.builders.identifier(variable),
      } as Problem;

      expect(solveProblem(problem)).toBeUndefined();
    });

    it.each([
      // No variable in a denominator.
      ['2x+6=0', 'x'],
      ['\\frac{x}{2}=3', 'x'],
      ['\\frac{1}{x}=2', 'y'],
      // A denominator inside another fraction.
      ['\\frac{1}{\\frac{1}{x}}=2', 'x'],
      // TODO(#705): `x^2 + 6 = 5x` isn't in `ax^2 + bx + c = 0` form.
      ['x+\\frac{6}{x}=5', 'x'],
    ])('SolveRationalEquation: %s for %s', (input, variable) => {
      const problem = {
        type: 'SolveRationalEquation',
        relation: parse(input),
        variable: Semantic.builders.identifier(variable),
      } as Problem;

      expect(solveProblem(problem)).toBeUndefined();
    });

    it('Factor: an expression that is not a sum', () => {
      const problem = {
        type: 'FactorPolynomial',
        expression: parse('x^2=4'),
      } as Problem;

      expect(solveProblem(problem)).toBeUndefined();
    });

    it('SolveSystemOfEquations: a single equation', () => {
      const problem = {
        type: 'SolveSystemOfEquations',
        equations: parse('3x-y=6'),
      } as Problem;

      expect(solveProblem(problem)).toBeUndefined();
    });
  });
});
