import * as Semantic from '@math-blocks/semantic';

import * as Testing from '../../testing';

import { checkExpressionStep, getAnswerStatus } from '../check-expression-step';
import type {
  AnswerForm,
  CheckExpressionStepResult,
  ExpressionProblem,
} from '../check-expression-step';

/** An expand problem. Only its type matters to `checkExpressionStep`. */
const EXPAND: ExpressionProblem = {
  type: 'ExpandExpression',
  expression: Testing.parse('(x + 2)(x + 3)'),
};

/** A factor problem. Only its type matters to `checkExpressionStep`. */
const FACTOR: ExpressionProblem = {
  type: 'FactorPolynomial',
  expression: Testing.parse('x^2 - 3x - 10') as Semantic.types.Add,
};

const check = (
  problem: ExpressionProblem,
  prev: string,
  next: string,
): CheckExpressionStepResult =>
  checkExpressionStep(problem, Testing.parse(prev), Testing.parse(next));

describe('checkExpressionStep', () => {
  describe('evaluate', () => {
    // 8a - 1 + 0.5b when a = 1/4 and b = 10
    const problem: ExpressionProblem = {
      type: 'EvaluateExpression',
      expression: Testing.parse('8a - 1 + 0.5b'),
      values: { a: Testing.parse('1/4'), b: Testing.parse('10') },
    };
    const expression = '8a - 1 + 0.5b';

    test.each([
      // Substituting some of the values.
      [expression, '8(1/4) - 1 + 0.5b'],
      [expression, '8a - 1 + 0.5 * 10'],
      // Substituting `b` and multiplying in one step.
      [expression, '8a - 1 + 5'],
      // Substituting all of them.
      [expression, '8(1/4) - 1 + 0.5 * 10'],
      // Rewriting without substituting.
      [expression, '0.5b + 8a - 1'],
      ['8(1/4) - 1 + 0.5b', '2 - 1 + 0.5b'],
      ['8(1/4) - 1 + 0.5b', '1 + 0.5 * 10'],
      ['2 - 1 + 5', '6'],
    ])('%s -> %s is correct', (prev, next) => {
      expect(check(problem, prev, next).status).toBe('correct');
    });

    test.each([
      [expression, '8(1/4) - 1 + 0.5 * 4'],
      [expression, '8a - 1 + 0.5'],
      [expression, '8a + 4b'],
      ['2 - 1 + 5', '7'],
    ])('%s -> %s is incorrect', (prev, next) => {
      expect(check(problem, prev, next).status).toBe('incorrect');
    });

    it('does not count a variable as substituted while it still appears', () => {
      // Both sides are 15 when b = 10, but `0.5b` was replaced without
      // substituting `b` everywhere.
      expect(check(problem, '0.5b + b', '5 + b').status).toBe('incorrect');
    });

    test.each([
      ['2 - 1 + 5', '6', 'final', []],
      ['8a - 1 + 0.5b', '2 - 1 + 0.5b', 'none', ['b']],
      ['8a - 1 + 0.5b', '0.5b + 8a - 1', 'none', ['a', 'b']],
      ['8a - 1 + 0.5b', '8(1/4) - 1 + 0.5 * 10', 'needs-simplifying', []],
    ])('%s -> %s: the answer is %s', (prev, next, answer, unsubstituted) => {
      expect(check(problem, prev, next)).toEqual({
        status: 'correct',
        answer,
        unsubstituted,
      });
    });

    describe('substituting one variable at a time', () => {
      // 5c + cd when c = 1/5 and d = 15
      const cd: ExpressionProblem = {
        type: 'EvaluateExpression',
        expression: Testing.parse('5c + cd'),
        values: { c: Testing.parse('1/5'), d: Testing.parse('15') },
      };

      test.each([
        ['5c + cd', '5(1/5) + (1/5)d', 'none', ['d']],
        ['5c + cd', '5c + c(15)', 'none', ['c']],
        ['5(1/5) + (1/5)d', '5(1/5) + (1/5)(15)', 'needs-simplifying', []],
        ['5c + c(15)', '5(1/5) + (1/5)(15)', 'needs-simplifying', []],
        ['5(1/5) + (1/5)d', '1 + (1/5)d', 'none', ['d']],
        ['5(1/5) + (1/5)(15)', '1 + 3', 'needs-simplifying', []],
        ['1 + 3', '4', 'final', []],
      ])('%s -> %s is correct', (prev, next, answer, unsubstituted) => {
        expect(check(cd, prev, next)).toEqual({
          status: 'correct',
          answer,
          unsubstituted,
        });
      });

      test.each([
        // The wrong value for `c`.
        ['5c + cd', '5(1/3) + (1/3)d'],
        // The wrong value for `d`.
        ['5(1/5) + (1/5)d', '5(1/5) + (1/5)(5)'],
        // Putting a variable back.
        ['5(1/5) + (1/5)(15)', '5(1/5) + (1/5)d'],
      ])('%s -> %s is incorrect', (prev, next) => {
        expect(check(cd, prev, next).status).toBe('incorrect');
      });

      it('accepts the substeps that generateSolution writes', () => {
        const steps = ['5c + cd', '(5)(1/5) + (1/5)d', '(5)(1/5) + (1/5)(15)'];
        expect(check(cd, steps[0], steps[1]).status).toBe('correct');
        expect(check(cd, steps[1], steps[2]).status).toBe('correct');
      });

      it('does not give a subscripted variable the value', () => {
        const { builders } = Semantic;
        // c + c_1
        const c1 = (): Semantic.types.Identifier =>
          builders.identifier('c', builders.number('1'));
        const prev = builders.add([builders.identifier('c'), c1()]);
        const next = builders.add([Testing.parse('1/5'), c1()]);
        const wrong = builders.add([
          builders.identifier('c'),
          Testing.parse('1/5'),
        ]);
        expect(checkExpressionStep(cd, prev, next)).toEqual({
          status: 'correct',
          answer: 'none',
          unsubstituted: [],
        });
        expect(checkExpressionStep(cd, prev, wrong).status).toBe('incorrect');
      });

      it('ignores variables that have no value', () => {
        expect(check(cd, '5c + x', '5(1/5) + x')).toEqual({
          status: 'correct',
          answer: 'none',
          unsubstituted: [],
        });
      });
    });

    it('asks for a fraction to be simplified', () => {
      const half: ExpressionProblem = {
        type: 'EvaluateExpression',
        expression: Testing.parse('x/2'),
        values: { x: Testing.parse('5') },
      };
      expect(check(half, 'x/2', '5/2')).toEqual({
        status: 'correct',
        answer: 'final',
        unsubstituted: [],
      });
      expect(check(half, '2x/4', '10/4')).toEqual({
        status: 'correct',
        answer: 'needs-simplifying',
        unsubstituted: [],
      });
      expect(check(half, 'x/2', '2.5')).toEqual({
        status: 'correct',
        answer: 'final',
        unsubstituted: [],
      });
    });
  });

  describe('expand', () => {
    const problem = EXPAND;

    test.each([
      ['(x + 2)(x + 3)', 'x(x + 3) + 2(x + 3)', 'none'],
      ['(x + 2)(x + 3)', 'x^2 + 3x + 2x + 6', 'needs-simplifying'],
      ['(x + 2)(x + 3)', 'x^2 + 5x + 6', 'final'],
      // Equivalent, but not in standard form.
      ['(x + 2)(x + 3)', '6 + 5x + x^2', 'none'],
      ['(x + 2)(x + 3)', '5x + x^2 + 6', 'none'],
      ['(x - 3)^2', 'x^2 - 6x + 9', 'final'],
      ['(x - 3)^2', 'x^2 + -6x + 9', 'needs-simplifying'],
      ['2(x + 1)', '2x + 2', 'final'],
      ['x(x + 1)', '1x^2 + x', 'needs-simplifying'],
      ['(x + y)^2', 'x^2 + 2xy + y^2', 'final'],
      ['(2x - 1)(x + 4)', '2x^2 + 7x - 4', 'final'],
    ])('%s -> %s is correct, and the answer is %s', (prev, next, answer) => {
      expect(check(problem, prev, next)).toEqual({ status: 'correct', answer });
    });

    test.each([
      ['(x + 2)(x + 3)', 'x^2 + 6'],
      ['(x + 2)(x + 3)', 'x^2 + 5x + 5'],
      ['(x - 3)^2', 'x^2 + 9'],
      ['(x + 2)(x + 3)', 'y^2 + 5y + 6'],
    ])('%s -> %s is incorrect', (prev, next) => {
      expect(check(problem, prev, next).status).toBe('incorrect');
    });
  });

  describe('factor', () => {
    const problem = FACTOR;

    test.each([
      ['x^2 - 3x - 10', 'x^2 + 2x - 5x - 10', 'none'],
      ['x^2 - 3x - 10', 'x(x + 2) - 5(x + 2)', 'none'],
      ['x^2 - 3x - 10', '(x + 2)(x - 5)', 'final'],
      // The factors can be in either order.
      ['x^2 - 3x - 10', '(x - 5)(x + 2)', 'final'],
      ['x^2 - 3x - 10', '(2 + x)(-5 + x)', 'final'],
      ['x^2 - 8x + 16', '(x - 4)^2', 'final'],
      ['x^2 - 8x + 16', '(x - 4)(x - 4)', 'final'],
      ['2x^2 - 6x - 20', '2(x + 2)(x - 5)', 'final'],
      ['-x^2 + 3x + 10', '-(x + 2)(x - 5)', 'final'],
      ['x^2 - 3x - 10', '(x + 4/2)(x - 5)', 'needs-simplifying'],
      ['x^2 - 3x - 10', '1(x + 2)(x - 5)', 'needs-simplifying'],
    ])('%s -> %s is correct, and the answer is %s', (prev, next, answer) => {
      expect(check(problem, prev, next)).toEqual({ status: 'correct', answer });
    });

    test.each([
      ['x^2 - 3x - 10', '(x - 2)(x + 5)'],
      ['x^2 - 3x - 10', '(x + 2)(x + 5)'],
      ['x^2 - 8x + 16', '(x + 4)^2'],
    ])('%s -> %s is incorrect', (prev, next) => {
      expect(check(problem, prev, next).status).toBe('incorrect');
    });

    it('accepts only the answer forms it is given', () => {
      const powerOnly = { answerForms: ['power-of-binomial'] } as const;
      const expression = Testing.parse('x^2 - 8x + 16') as Semantic.types.Add;
      const problem: ExpressionProblem = {
        type: 'FactorPolynomial',
        expression,
      };
      expect(
        checkExpressionStep(
          problem,
          expression,
          Testing.parse('(x - 4)^2'),
          powerOnly,
        ),
      ).toEqual({ status: 'correct', answer: 'final' });
      expect(
        checkExpressionStep(
          problem,
          expression,
          Testing.parse('(x - 4)(x - 4)'),
          powerOnly,
        ),
      ).toEqual({ status: 'correct', answer: 'none' });
    });
  });

  it('tells subscripted variables apart', () => {
    const { builders } = Semantic;
    const c = builders.identifier('c');
    const c1 = builders.identifier('c', builders.number('1'));
    const cn = builders.identifier('c', builders.identifier('n'));
    const problem = EXPAND;
    // c + c_1 isn't 2c, and c_1 + c_n isn't 2c_1.
    expect(
      checkExpressionStep(
        problem,
        builders.add([c, c1]),
        builders.mul([builders.number('2'), c]),
      ).status,
    ).toBe('incorrect');
    expect(
      checkExpressionStep(
        problem,
        builders.add([c1, cn]),
        builders.mul([builders.number('2'), c1]),
      ).status,
    ).toBe('incorrect');
    expect(
      checkExpressionStep(problem, builders.add([c1, c]), builders.add([c, c1]))
        .status,
    ).toBe('correct');
  });

  it('treats a product of subscripted variables as simplified', () => {
    const { builders } = Semantic;
    const c = builders.identifier('c');
    const c1 = builders.identifier('c', builders.number('1'));
    const sq = (n: Semantic.types.Node): Semantic.types.Node =>
      builders.pow(n, builders.number('2'));
    const forms: AnswerForm[] = ['standard-form-polynomial'];
    expect(getAnswerStatus(builders.mul([c, c1]), forms)).toBe('final');
    expect(getAnswerStatus(builders.mul([sq(c), sq(c1)]), forms)).toBe('final');
    expect(getAnswerStatus(builders.mul([c1, c1]), forms)).toBe(
      'needs-simplifying',
    );
  });

  it('falls back to the solver for a subscript that is not a number or a letter', () => {
    const { builders } = Semantic;
    const c = builders.identifier('c');
    // c_{n+1}
    const cn1 = builders.identifier(
      'c',
      builders.add([builders.identifier('n'), builders.number('1')]),
    );
    const result = checkExpressionStep(
      EXPAND,
      builders.add([c, cn1]),
      builders.mul([builders.number('2'), c]),
    );
    expect(result.status).not.toBe('correct');
  });

  it('falls back to the solver for expressions it cannot evaluate', () => {
    const problem = EXPAND;
    const sqrtX = (): Semantic.types.Node =>
      Semantic.builders.sqrt(Semantic.builders.identifier('x'));
    const result = checkExpressionStep(
      problem,
      Semantic.builders.add([sqrtX(), sqrtX()]),
      Semantic.builders.mul([Semantic.builders.number('2'), sqrtX()], true),
    );
    expect(result).toEqual({ status: 'correct', answer: 'none' });
    expect(
      checkExpressionStep(
        problem,
        Semantic.builders.add([sqrtX(), sqrtX()]),
        Semantic.builders.mul([Semantic.builders.number('3'), sqrtX()], true),
      ),
    ).toEqual({ status: 'incorrect' });
  });

  it('falls back to the solver for powers that are not whole numbers', () => {
    const problem = EXPAND;
    expect(check(problem, 'x^(1/2) + x^(1/2)', '2x^(1/2)')).toEqual({
      status: 'correct',
      answer: 'none',
    });
  });

  it('compares big expansions exactly', () => {
    // At random rational points, the expansion's numerators and denominators
    // pass `Number.MAX_SAFE_INTEGER`.
    const binomial = (n: number, k: number): number =>
      k === 0 ? 1 : (binomial(n, k - 1) * (n - k + 1)) / k;
    const expansion = Array.from({ length: 13 }, (_, k) => {
      const coefficient = binomial(12, k);
      return `${coefficient === 1 ? '' : coefficient}x^${12 - k}y^${k}`;
    }).join(' + ');
    const problem = EXPAND;
    expect(check(problem, '(x + y)^12', expansion)).toEqual({
      status: 'correct',
      answer: 'needs-simplifying',
    });
    expect(
      check(problem, '(x + y)^12', expansion.replace('924', '925')).status,
    ).toBe('incorrect');
  });

  it('skips points where a side divides by zero', () => {
    const problem = EXPAND;
    expect(check(problem, '(x^2 - 1) / (x - 1)', 'x + 1').status).toBe(
      'correct',
    );
  });
});

describe('getAnswerStatus', () => {
  test.each<[string, AnswerForm, string]>([
    ['5/2', 'simplified-number', 'final'],
    ['-5/2', 'simplified-number', 'final'],
    ['10/4', 'simplified-number', 'needs-simplifying'],
    ['5 * 1/2', 'simplified-number', 'needs-simplifying'],
    ['x', 'simplified-number', 'none'],
    ['x^2 + 5x + 6', 'standard-form-polynomial', 'final'],
    ['5x', 'standard-form-polynomial', 'final'],
    ['7', 'standard-form-polynomial', 'final'],
    ['x^2 + x^2', 'standard-form-polynomial', 'needs-simplifying'],
    ['x * x + 1', 'standard-form-polynomial', 'needs-simplifying'],
    ['2 * 3x', 'standard-form-polynomial', 'needs-simplifying'],
    ['x^1 + 1', 'standard-form-polynomial', 'needs-simplifying'],
    ['x^2 + 0', 'standard-form-polynomial', 'needs-simplifying'],
    ['(x + 1)^2', 'standard-form-polynomial', 'none'],
    ['(x + 2)(x - 5)', 'product-of-binomials', 'final'],
    ['(x + 2)(x + -5)', 'product-of-binomials', 'needs-simplifying'],
    ['(x + 2)(x + 2x)', 'product-of-binomials', 'none'],
    ['x(x - 5)', 'product-of-binomials', 'none'],
    ['(x + 2)', 'product-of-binomials', 'none'],
    ['(x - 4)^2', 'product-of-binomials', 'none'],
    ['(x - 4)^2', 'power-of-binomial', 'final'],
    ['3(x - 4)^2', 'power-of-binomial', 'final'],
    ['(x - 4)^1', 'power-of-binomial', 'none'],
    ['(x + 2x)^2', 'power-of-binomial', 'none'],
    ['(x - 4/1)^2', 'power-of-binomial', 'needs-simplifying'],
    ['(x - 4)(x - 4)', 'power-of-binomial', 'none'],
  ])('%s in %s is %s', (input, form, status) => {
    expect(getAnswerStatus(Testing.parse(input), [form])).toBe(status);
  });
});
