import * as Semantic from '@math-blocks/semantic';

import { checkLinks, parse, print, solved } from '../../test-util';
import { solveProblem } from '../../solve-problem';
import { StepKind } from '../../types';
import type { AnswerForm, Problem, Solution, Step } from '../../types';
import { Rational } from '../../oracle/rational';
import { approximate, round, roundRational } from '../approximate';

const x = Semantic.builders.identifier('x');

/** The steps of `steps` and their substeps, depth first. */
const allSteps = (steps: readonly Step[]): Step[] =>
  steps.flatMap((step) => [step, ...allSteps(step.substeps)]);

/** Each step's kind, `before` and `after`, with its substeps indented. */
const describeSteps = (steps: readonly Step[], depth = 0): string[] =>
  steps.flatMap((step) => [
    `${'  '.repeat(depth)}${step.kind}: ${print(step.before)} -> ${print(step.after)}`,
    ...describeSteps(step.substeps, depth + 1),
  ]);

const solve = (problem: Problem): Solution => {
  const solution = solved(solveProblem(problem));
  allSteps(solution.steps).forEach(checkLinks);
  return solution;
};

describe('round', () => {
  it.each([
    [9.13785, { decimalPlaces: 2 }, '9.14'],
    [9.1, { decimalPlaces: 2 }, '9.10'],
    [36.8699, { decimalPlaces: 1 }, '36.9'],
    [2.5, { decimalPlaces: 0 }, '3'],
    [-6.245, { decimalPlaces: 1 }, '-6.2'],
    [-0.001, { decimalPlaces: 2 }, '0.00'],
    [36.8699, { significantFigures: 3 }, '36.9'],
    [0.0012345, { significantFigures: 2 }, '0.0012'],
    [12345, { significantFigures: 2 }, '12000'],
    // Rounding up adds a digit in front, but not a figure at the end.
    [9.996, { significantFigures: 3 }, '10.0'],
    [0, { significantFigures: 3 }, '0.00'],
    [-0.0001, { significantFigures: 1 }, '-0.0001'],
    // Without an exponent, which `toFixed` writes from 1e21.
    [1e21, { decimalPlaces: 1 }, `1${'0'.repeat(21)}.0`],
    [-9.99e20, { significantFigures: 2 }, `-1${'0'.repeat(21)}`],
  ])('%s to %j is %s', (value, precision, expected) => {
    expect(round(value, precision)).toBe(expected);
  });

  it.each([
    { decimalPlaces: -1 },
    { decimalPlaces: 1.5 },
    { decimalPlaces: 21 },
    { significantFigures: 0 },
  ])('rejects %j', (precision) => {
    expect(() => round(1, precision)).toThrow(RangeError);
  });
});

describe('approximate', () => {
  const twoPlaces = { decimalPlaces: 2 };

  it('rounds a number', () => {
    const step = approximate(parse('\\sqrt{2}'), twoPlaces);
    expect(step && print(step.after)).toBe('1.41');
  });

  it('rounds the value an equation gives its variable, with ≈', () => {
    const step = approximate(parse('x = -\\sqrt{2}'), twoPlaces);
    expect(step && print(step.after)).toBe('x\\approx-1.41');
  });

  it("rounds a power that isn't rational", () => {
    const step = approximate(parse('39^{\\frac{1}{2}}'), twoPlaces);
    expect(step && print(step.after)).toBe('6.24');
  });

  it('rounds a value with \\pi', () => {
    const step = approximate(parse('x = \\frac{5\\pi}{6}'), twoPlaces);
    expect(step && print(step.after)).toBe('x\\approx2.62');
  });

  it('writes a value that rounds exactly with =, in full', () => {
    const step = approximate(parse('x = \\frac{1}{4}'), { decimalPlaces: 3 });
    expect(step && print(step.after)).toBe('x=0.25');
  });

  it.each([
    // Already a number.
    'x = 3',
    'x = -2.5',
    '7',
    // It has a variable in it.
    'y = 2x',
    'x = 2y',
    // The variable isn't alone on one side.
    'x + 1 = \\sqrt{2}',
    // A chain of equations.
    'x = \\sqrt{2} = \\sqrt{2}',
    // No root needs rounding.
    'x = 1, x = -2',
    '\\sqrt{2}x',
    // Rounding a side of an inequality would change its solutions.
    'x < \\sqrt{2}',
    // No real value.
    '\\sqrt{-1}',
  ])('leaves %s as it is', (input) => {
    expect(approximate(parse(input), twoPlaces)).toBeUndefined();
  });

  it('rounds each root, with a substep for each', () => {
    const step = approximate(parse('x = \\sqrt{2}, x = -\\sqrt{2}'), twoPlaces);
    expect(step?.substeps.map((s) => print(s.after))).toEqual([
      'x\\approx1.41',
      'x\\approx-1.41',
    ]);
  });

  it("leaves a root that's already a number as it is", () => {
    const step = approximate(parse('x = 0, x = \\sqrt{2}'), twoPlaces);
    expect(step && print(step.after)).toBe('x=0, x\\approx1.41');
    expect(step?.substeps).toEqual([]);
  });
});

describe('answerForm', () => {
  // The same problem, `x^2 = 39`, in each form.
  const quadratic = (answerForm?: AnswerForm): Problem => ({
    type: 'SolveQuadraticEquation',
    relation: parse('x^2 = 39') as Semantic.types.NumericRelation,
    variable: x,
    answerForm,
  });

  it('keeps radicals exact by default', () => {
    const solution = solve(quadratic());
    expect(print(solution.answer)).toBe('x=\\sqrt{39}, x=-\\sqrt{39}');
    expect(solution.approximateAnswer).toBeUndefined();
    expect(allSteps(solution.steps).map((s) => s.kind)).not.toContain(
      StepKind.Approximate,
    );
  });

  it('gives an exact answer', () => {
    const solution = solve(quadratic({ form: 'exact' }));
    expect(print(solution.answer)).toBe('x=\\sqrt{39}, x=-\\sqrt{39}');
    expect(solution.approximateAnswer).toBeUndefined();
  });

  it('gives an approximate answer, after the exact one', () => {
    const solution = solve(
      quadratic({ form: 'approximate', precision: { decimalPlaces: 2 } }),
    );
    expect(print(solution.answer)).toBe('x\\approx6.24, x\\approx-6.24');
    expect(solution.approximateAnswer).toBeUndefined();
    // Only the last step rounds; the steps before it are exact.
    const [first, last] = solution.steps;
    expect(solution.steps).toHaveLength(2);
    expect(first.kind).toBe(StepKind.SolveQuadratic);
    expect(describeSteps([last])).toEqual([
      'approximate: x=\\sqrt{39}, x=-\\sqrt{39} -> x\\approx6.24, x\\approx-6.24',
      '  approximate: x=\\sqrt{39} -> x\\approx6.24',
      '  approximate: x=-\\sqrt{39} -> x\\approx-6.24',
    ]);
    expect(last.kind === StepKind.Approximate && last.precision).toEqual({
      decimalPlaces: 2,
    });
  });

  it('gives both answers', () => {
    const solution = solve(quadratic({ form: 'both' }));
    expect(print(solution.answer)).toBe('x=\\sqrt{39}, x=-\\sqrt{39}');
    expect(solution.approximateAnswer).toBe(solution.steps.at(-1)?.after);
    expect(print(solution.approximateAnswer!)).toBe(
      'x\\approx6.24, x\\approx-6.24',
    );
  });

  it('rounds to significant figures', () => {
    const solution = solve(
      quadratic({ form: 'approximate', precision: { significantFigures: 4 } }),
    );
    expect(print(solution.answer)).toBe('x\\approx6.245, x\\approx-6.245');
  });

  it('defaults to 2 decimal places', () => {
    const solution = solve({
      type: 'SolveLinearRelation',
      relation: parse('3x = 2') as Semantic.types.NumericRelation,
      variable: x,
      answerForm: { form: 'approximate' },
    });
    expect(print(solution.answer)).toBe('x\\approx0.67');
  });

  describe('an expression with a trig function', () => {
    // `\frac{7}{\cos 2}`, with the angle in radians.
    const expression = parse('\\frac{7}{\\cos 2}');

    it('is approximated by default', () => {
      const solution = solve({ type: 'SimplifyExpression', expression });
      expect(print(solution.answer)).toBe('-16.82');
      expect(solution.steps).toHaveLength(1);
      expect(solution.steps[0].kind).toBe(StepKind.Approximate);
      expect(solution.steps[0].before).toBe(expression);
    });

    it('stays exact when the problem asks', () => {
      // There's nothing to simplify, so there's no solution at all.
      expect(
        solveProblem({
          type: 'SimplifyExpression',
          expression,
          answerForm: { form: 'exact' },
        }),
      ).toBeUndefined();
    });

    it('gives both answers', () => {
      const solution = solve({
        type: 'SimplifyExpression',
        expression,
        answerForm: { form: 'both', precision: { decimalPlaces: 3 } },
      });
      expect(solution.answer).toBe(expression);
      expect(print(solution.approximateAnswer!)).toBe('-16.821');
    });
  });

  it('keeps an answer with a variable in it exact', () => {
    const solution = solve({
      type: 'SimplifyExpression',
      expression: parse('\\sqrt{8}x'),
      answerForm: { form: 'approximate' },
    });
    expect(print(solution.answer)).toBe('2\\sqrt{2}x');
  });
});

describe('roundRational', () => {
  it.each([
    // Floating point holds 1.005 as 1.00499..., which `toFixed` rounds down.
    ['1.005', { decimalPlaces: 2 }, '1.01'],
    ['-1.005', { decimalPlaces: 2 }, '-1.01'],
    ['0.125', { decimalPlaces: 2 }, '0.13'],
    ['-0.001', { decimalPlaces: 2 }, '0.00'],
    ['12345', { significantFigures: 2 }, '12000'],
    ['9.996', { significantFigures: 3 }, '10.0'],
    ['0.00012345', { significantFigures: 3 }, '0.000123'],
    ['100', { significantFigures: 1 }, '100'],
    ['0', { significantFigures: 2 }, '0.0'],
  ])('%s to %j is %s', (value, precision, expected) => {
    expect(roundRational(Rational.parse(value)!, precision)).toBe(expected);
  });

  it('finds the first figure where floating point misplaces it', () => {
    // `Number` rounds this up to 1, which suggests the first figure is the
    // ones digit.  It's the tenths.
    const nines = Rational.of(
      BigInt('999999999999999999'),
      BigInt(10) ** BigInt(18),
    );
    expect(roundRational(nines, { significantFigures: 2 })).toBe('1.0');
    // Too large for `Number`.
    const huge = Rational.of(BigInt(10) ** BigInt(400) * BigInt(3));
    expect(roundRational(huge, { significantFigures: 1 })).toBe(
      `3${'0'.repeat(400)}`,
    );
  });

  it('rounds a fraction', () => {
    expect(roundRational(Rational.of(2, 3), { decimalPlaces: 3 })).toBe(
      '0.667',
    );
    expect(roundRational(Rational.of(-200, 3), { significantFigures: 2 })).toBe(
      '-67',
    );
  });
});
