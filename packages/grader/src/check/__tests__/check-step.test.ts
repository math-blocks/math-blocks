import * as Semantic from '@math-blocks/semantic';

import * as Testing from '../../testing';

import { checkStep } from '../check-step';
import type { CheckStepResult } from '../check-step';

const check = (prev: string, next: string): CheckStepResult =>
  checkStep(Testing.parse(prev), Testing.parse(next));

const statusOf = (prev: string, next: string): CheckStepResult['status'] =>
  check(prev, next).status;

const simplifiedOf = (prev: string, next: string): boolean | undefined => {
  const result = check(prev, next);
  return result.status === 'equivalent' ? result.simplified : undefined;
};

describe('checkStep', () => {
  describe('expressions', () => {
    test.each([
      ['2x + 3x', '5x'],
      ['2 + 3', '5'],
      ['1/2 + 1/3', '5/6'],
      ['2(x + 3)', '2x + 6'],
      ['2x + 1', '2x * 1 + 1'],
      ['(x + 1)(x + 2)', 'x^2 + 3x + 2'],
      ['(x + 1)^2', 'x^2 + 2x + 1'],
      ['(x - 3)^2', 'x^2 - 6x + 9'],
    ])('%s -> %s is equivalent', (prev, next) => {
      expect(statusOf(prev, next)).toBe('equivalent');
    });

    test.each([
      ['x + 2', '2 + x'],
      ['2(x + 3)', '6 + 2x'],
      ['2xy', 'y * 2 * x'],
      ['x^2 + x^2', '2x^2'],
    ])('%s -> %s is equivalent regardless of order', (prev, next) => {
      expect(statusOf(prev, next)).toBe('equivalent');
    });

    test.each([
      ['x - 2', '-2 + x'],
      ['3 - x', '-x + 3'],
      ['x - y - 2', '-2 - y + x'],
      ['x - (2 - y)', 'x - 2 + y'],
    ])('%s -> %s is equivalent with subtraction reordered', (prev, next) => {
      expect(statusOf(prev, next)).toBe('equivalent');
    });

    test.each([
      ['x - 2', '2 - x'],
      ['x - y', 'y - x'],
    ])('%s -> %s is not equivalent', (prev, next) => {
      expect(statusOf(prev, next)).toBe('not-equivalent');
    });

    test.each([
      ['2x + 3x', '6x'],
      ['2 + 3', '6'],
      ['2(x + 3)', '2x + 3'],
      ['(x + 1)^2', 'x^2 + 1'],
    ])('%s -> %s is not equivalent', (prev, next) => {
      expect(statusOf(prev, next)).toBe('not-equivalent');
    });

    it('returns the simplified answer', () => {
      const result = check('2x + 3x', '5x');
      expect(result.status).toBe('equivalent');
      if (result.status === 'equivalent') {
        expect(Testing.print(result.answer)).toBe('5x');
      }
    });

    it('returns both answers when they differ', () => {
      const result = check('2x + 3x', '6x');
      expect(result.status).toBe('not-equivalent');
      if (result.status === 'not-equivalent') {
        expect(Testing.print(result.prevAnswer)).toBe('5x');
        expect(Testing.print(result.nextAnswer)).toBe('6x');
      }
    });
  });

  describe('roots', () => {
    // `√` and `∛` are a square and a cube root of what follows them.
    test.each([
      ['√4', '2'],
      ['∛8', '2'],
      ['√0.25', '1/2'],
      ['√75', '√(25 * 3)'],
      ['√75', '5√3'],
      ['2√3 + 5√3', '7√3'],
      ['√12 + √27', '2√3 + 3√3'],
      ['√2 * √8', '√16'],
      ['√2 * √8', '4'],
      ['√4x = 6', '2x = 6'],
      ['√4x = 6', 'x = 3'],
    ])('%s -> %s is equivalent', (prev, next) => {
      expect(statusOf(prev, next)).toBe('equivalent');
    });

    test.each([
      ['√75', '3√5'],
      ['2√3 + 5√3', '7√6'],
      ['√2 * √8', '√10'],
      ['√4x = 6', 'x = 2'],
    ])('%s -> %s is not equivalent', (prev, next) => {
      expect(statusOf(prev, next)).toBe('not-equivalent');
    });
  });

  describe('linear equations', () => {
    test.each([
      ['2x + 5 = 10', '2x = 5'],
      ['2x + 5 = 10', 'x = 5/2'],
      ['2x + 5 = 10', '5 = 10 - 2x'],
      ['2x = 6', '3 = x'],
      ['x / 2 = 3', 'x = 6'],
      ['2.5 - 3.5x + 3.5x = 2 - 4x + 3.5x', '2.5 = 2 - 0.5x'],
      ['(-0.5)(x) = 2.5', 'x = -5'],
      ['2.5 = (-0.5)(x)', 'x = -5'],
      ['0.5 = (-0.5)(x) + 0', 'x = -1'],
    ])('%s -> %s is equivalent', (prev, next) => {
      expect(statusOf(prev, next)).toBe('equivalent');
    });

    test.each([
      ['2x + 5 = 10', '2x = 15'],
      ['2x + 5 = 10', 'x = 5'],
    ])('%s -> %s is not equivalent', (prev, next) => {
      expect(statusOf(prev, next)).toBe('not-equivalent');
    });

    it('treats two identities as equivalent', () => {
      expect(statusOf('x + 1 = x + 1', '1 = 1')).toBe('equivalent');
    });

    it('treats two contradictions as equivalent', () => {
      expect(statusOf('x + 1 = x + 2', '1 = 2')).toBe('equivalent');
    });

    it("doesn't treat an identity and a contradiction as equivalent", () => {
      expect(statusOf('x + 1 = x + 1', '1 = 2')).toBe('not-equivalent');
    });
  });

  describe('linear inequalities', () => {
    it('handles inequalities', () => {
      expect(statusOf('x + 1 > 3', 'x > 2')).toBe('equivalent');
      expect(statusOf('x + 1 > 3', 'x > 3')).toBe('not-equivalent');
    });

    it('treats flipped inequalities as equivalent', () => {
      expect(statusOf('x < 3', '3 > x')).toBe('equivalent');
    });

    it('compares inequalities that are always true or always false', () => {
      expect(statusOf('x + 1 > x', '1 > 0')).toBe('equivalent');
      expect(statusOf('x + 1 < x', '1 < 0')).toBe('equivalent');
      expect(statusOf('x + 1 > x', '1 < 0')).toBe('not-equivalent');
    });

    it('compares non-strict inequalities that are always true or false', () => {
      expect(statusOf('x + 1 ≥ x', '1 ≥ 0')).toBe('equivalent');
      expect(statusOf('x + 1 ≤ x', '1 ≤ 0')).toBe('equivalent');
      expect(statusOf('x + 1 ≥ x', '1 ≤ 0')).toBe('not-equivalent');
    });

    it('handles non-strict inequalities', () => {
      expect(statusOf('2x + 1 ≤ 7', 'x ≤ 3')).toBe('equivalent');
      expect(statusOf('2x + 1 ≥ 7', '3 ≤ x')).toBe('equivalent');
    });
  });

  describe('quadratic equations', () => {
    test.each([
      ['x^2 + 5x + 6 = 0', '(x + 2)(x + 3) = 0'],
      ['x^2 + 5x + 6 = 0', 'x^2 + 5x = -6'],
      ['(x + 1)^2 = 4', 'x^2 + 2x - 3 = 0'],
    ])('%s -> %s is equivalent', (prev, next) => {
      expect(statusOf(prev, next)).toBe('equivalent');
    });

    it('expands a product before checking the degree', () => {
      expect(statusOf('x(x + 1) = 6', 'x^2 + x = 6')).toBe('equivalent');
    });

    it('handles x * x as a square', () => {
      expect(statusOf('x * x + 5x + 6 = 0', '(x + 2)(x + 3) = 0')).toBe(
        'equivalent',
      );
    });

    it('detects a sign error', () => {
      expect(statusOf('x^2 + 5x + 6 = 0', 'x^2 + 5x = 6')).toBe(
        'not-equivalent',
      );
    });
  });

  describe('quadratic equations solved by taking square roots', () => {
    test.each([
      ['x^2 = 4', 'x = ±√4'],
      ['x^2 = 4', 'x = ±2'],
      ['x^2 = 4', 'x = 2, x = -2'],
      ['x^2 = 4', 'x = -2, x = 2'],
      ['x = ±2', 'x = 2, x = -2'],
      ['x^2 = 7', 'x = ±√7'],
      ['x^2 = 7', 'x = √7, x = -√7'],
      ['x^2 - 7 = 0', 'x^2 = 7'],
      ['3x^2 - 12 = 0', 'x^2 = 4'],
      ['(x - 1)^2 = 4', 'x - 1 = ±2'],
      ['x - 1 = ±2', 'x = 3, x = -1'],
      ['(x - 1)^2 = 7', 'x - 1 = ±√7'],
      ['x^2 = 0', 'x = 0'],
      ['x^2 = 4', 'x = ∓2'],
      ['x = ∓2', 'x = 2, x = -2'],
      ['x^2 = -4', 'x^2 + 4 = 0'],
    ])('%s -> %s is equivalent', (prev, next) => {
      expect(statusOf(prev, next)).toBe('equivalent');
    });

    test.each([
      // Only the positive root.
      ['x^2 = 4', 'x = 2'],
      ['x^2 = 4', 'x = √4'],
      ['x^2 = 4', 'x = ±4'],
      ['x^2 = 7', 'x = √7'],
      ['(x - 1)^2 = 4', 'x = 3'],
      ['(x - 1)^2 = 4', 'x = 3, x = 1'],
      ['x^2 = -4', 'x = ±2'],
    ])('%s -> %s is not equivalent', (prev, next) => {
      expect(statusOf(prev, next)).toBe('not-equivalent');
    });

    it("returns unknown when one equation of a list can't be solved", () => {
      expect(check('x^2 = 4', 'x = 2, x^3 = -8')).toEqual({
        status: 'unknown',
        reason: 'unsolved-relation',
      });
    });

    it('lists the solutions of each equation of a list', () => {
      expect(statusOf('x^2 = 4', 'x^2 = 4, x = 5')).toBe('not-equivalent');
    });

    it("doesn't split a list that isn't all relations", () => {
      expect(statusOf('x^2 = 4', 'x = 2, -2')).toBe('not-equivalent');
    });

    it("returns unknown for a quadratic it can't factor or take roots of", () => {
      expect(check('x^2 + x + 1 = 0', 'x^2 + x = -1')).toEqual({
        status: 'unknown',
        reason: 'unsolved-relation',
      });
    });

    it('accepts ± answers as simplified', () => {
      expect(simplifiedOf('x^2 = 4', 'x = ±2')).toBe(true);
      expect(simplifiedOf('x^2 = 4', 'x = 2, x = -2')).toBe(true);
      expect(simplifiedOf('x^2 = 4', 'x = ±√4')).toBe(false);
    });
  });

  describe('repeated roots', () => {
    test.each([
      ['x^2 + 2x + 1 = 0', 'x = -1'],
      ['x^2 - 6x + 9 = 0', 'x = 3'],
    ])('%s -> %s is equivalent', (prev, next) => {
      expect(statusOf(prev, next)).toBe('equivalent');
    });
  });

  describe('rational equations', () => {
    test.each([
      ['1/x + 1 = 2', '1 + x = 2x'],
      ['1/x + 1 = 2', 'x = 1'],
      ['x / (x + 1) = 2', 'x = 2(x + 1)'],
      ['x / (x + 1) = 2', 'x = -2'],
      ['2 / (x + 1) - 1/x = 0', '2x - (x + 1) = 0'],
      // `x = 2` is extraneous.
      ['x^2 / (x - 2) = 4 / (x - 2)', 'x = -2'],
    ])('%s -> %s is equivalent', (prev, next) => {
      expect(statusOf(prev, next)).toBe('equivalent');
    });

    test.each([
      ['1/x + 1 = 2', 'x = 2'],
      ['x / (x + 1) = 2', 'x = 2x + 1'],
      ['x^2 / (x - 2) = 4 / (x - 2)', 'x = 2, x = -2'],
    ])('%s -> %s is not equivalent', (prev, next) => {
      expect(statusOf(prev, next)).toBe('not-equivalent');
    });

    it('drops a restricted value', () => {
      // `x/x = 1` holds for every x but 0, while `x = x` holds for every x.
      const result = check('x/x = 1', 'x = x');
      expect(result.status).toBe('not-equivalent');
      if (result.status === 'not-equivalent') {
        expect(result.prevAnswer).toMatchObject({
          type: 'NotEquals',
          args: [
            { type: 'Identifier', name: 'x' },
            { type: 'Number', value: '0' },
          ],
        });
      }
    });

    it('rejects an extraneous solution', () => {
      // Clearing the denominators gives `x = 1`, which makes them zero, so
      // there are no solutions.
      const result = check('x / (x - 1) = 1 / (x - 1)', 'x = 1');
      expect(result.status).toBe('not-equivalent');
      if (result.status === 'not-equivalent') {
        expect(result.prevAnswer.type).toBe('EmptySet');
      }
    });

    it('matches a repeated root, which a rational equation lists once', () => {
      expect(
        statusOf('x^2 - 12x + 36 = 0', '(x^2 - 12x + 36) / x = 0 / x'),
      ).toBe('equivalent');
    });

    it('matches two rational equations with no solutions', () => {
      expect(statusOf('x / (x - 1) = 1 / (x - 1)', '1/x = 0')).toBe(
        'equivalent',
      );
    });
  });

  describe('mixed steps', () => {
    it("doesn't treat an equation and an expression as equivalent", () => {
      expect(statusOf('2x + 5 = 10', '2x + 5')).toBe('not-equivalent');
    });
  });

  describe("steps the solver can't handle", () => {
    it('returns unknown for relations with more than one variable', () => {
      const result = check('x + y = 5', 'x = 5 - y');
      expect(result).toEqual({
        status: 'unknown',
        reason: 'not-one-variable',
      });
    });

    it('returns unknown when the variable changes', () => {
      expect(check('x + 1 = 3', 'y + 1 = 3')).toEqual({
        status: 'unknown',
        reason: 'not-one-variable',
      });
    });

    it('returns unknown when the solver gives up', () => {
      // This blows up when it's expanded, so the solver runs out of budget.
      const input = '(((x+y)^2(x+y))^2(x+y))^2';

      expect(check(input, 'x')).toEqual({
        status: 'unknown',
        reason: 'gave-up',
        limit: 'steps',
      });
    });

    it('returns unknown when the solver gives up on an equation', () => {
      const input = '(((x+1)^2(x+1))^2(x+1))^2 = 0';

      expect(check(input, 'x = -1')).toEqual({
        status: 'unknown',
        reason: 'gave-up',
        limit: 'steps',
      });
    });

    it('returns unknown when the input is nested too deeply', () => {
      const input = `${'2('.repeat(150)}x+1${')'.repeat(150)}`;

      expect(check(input, 'x')).toEqual({
        status: 'unknown',
        reason: 'gave-up',
        limit: 'depth',
      });
    });

    it("returns the next step's reason when only it can't be solved", () => {
      expect(check('x = 2', 'x^3 = 8')).toEqual({
        status: 'unknown',
        reason: 'unsolved-relation',
      });
    });

    it('returns unknown for cubic equations', () => {
      expect(check('x^3 = 8', 'x = 2')).toEqual({
        status: 'unknown',
        reason: 'unsolved-relation',
      });
    });

    it('returns unknown when the variable is in an exponent', () => {
      expect(statusOf('2^x = 8', 'x = 3')).toBe('unknown');
    });

    it('returns unknown when a rational equation leaves a quadratic not in standard form', () => {
      // TODO(#705): the solver can't solve `x^2 + 6 = 5x` yet.
      expect(statusOf('x + 6/x = 5', 'x^2 + 6 = 5x')).toBe('unknown');
    });

    it('returns unknown for quadratic inequalities', () => {
      expect(statusOf('x^2 > 4', 'x^2 - 4 > 0')).toBe('unknown');
    });
  });

  describe('relations with a coefficient of -1', () => {
    it('flips the inequality when dividing by -1', () => {
      expect(statusOf('-x > 2', 'x < -2')).toBe('equivalent');
      expect(statusOf('x < -2', '-x > 2')).toBe('equivalent');
      expect(statusOf('-x > 2', 'x > -2')).toBe('not-equivalent');
      expect(statusOf('-x ≥ 2', 'x ≤ -2')).toBe('equivalent');
      expect(statusOf('x ≤ -2', '-x ≥ 2')).toBe('equivalent');
      expect(statusOf('-x ≤ 2', 'x ≥ -2')).toBe('equivalent');
      expect(statusOf('-x ≥ 2', 'x ≥ -2')).toBe('not-equivalent');
      expect(statusOf('-x ≥ 2', 'x < -2')).toBe('not-equivalent');
    });

    it('solves equations whose variable term ends up as -x', () => {
      expect(statusOf('-x = 3', 'x = -3')).toBe('equivalent');
      expect(statusOf('4b + 5 = 1 + 5b', 'b = 4')).toBe('equivalent');
      expect(statusOf('4b + 5 = 1 + 5b', '-b = -4')).toBe('equivalent');
      expect(statusOf('4b + 5 = 1 + 5b', 'b = -4')).toBe('not-equivalent');
    });
  });

  describe('comparing answers', () => {
    // Numeric answers are compared by value, however they're written.
    // `simplified` says whether `next` is a finished answer in simplest form.
    test.each`
      prev             | next             | simplified
      ${'x + 3 = 5'}   | ${'x = 2'}       | ${true}
      ${'x + 3 = 5'}   | ${'x = 4/2'}     | ${false}
      ${'x + 1 = 3'}   | ${'x = 2.0'}     | ${false}
      ${'2x + 5 = 10'} | ${'x = 5/2'}     | ${true}
      ${'2x + 5 = 10'} | ${'x = 2.5'}     | ${true}
      ${'2x + 5 = 10'} | ${'2.5 = x'}     | ${true}
      ${'2x + 5 = 10'} | ${'2x = 5'}      | ${false}
      ${'2x = 5'}      | ${'x = 5 * 1/2'} | ${false}
      ${'2x = 5'}      | ${'x = 10/4'}    | ${false}
      ${'2x = -5'}     | ${'x = -5/2'}    | ${true}
      ${'2x = -5'}     | ${'x = -2.5'}    | ${true}
      ${'2x = -5'}     | ${'x = -10/4'}   | ${false}
      ${'2x + 1 > 6'}  | ${'x > 2.5'}     | ${true}
      ${'2x + 1 > 6'}  | ${'x > 10/4'}    | ${false}
      ${'2x + 1 > 6'}  | ${'2x > 5'}      | ${false}
      ${'1/2 + 1/4'}   | ${'0.75'}        | ${true}
      ${'1/2 + 1/4'}   | ${'3/4'}         | ${true}
      ${'1/2 + 1/4'}   | ${'2/4 + 1/4'}   | ${false}
    `(
      '$prev -> $next is equivalent, and simplified is $simplified',
      ({ prev, next, simplified }) => {
        expect(statusOf(prev, next)).toBe('equivalent');
        expect(simplifiedOf(prev, next)).toBe(simplified);
      },
    );

    it('checks the solutions of a quadratic as written', () => {
      expect(simplifiedOf('x^2 + 5x + 6 = 0', '(x + 2)(x + 3) = 0')).toBe(
        false,
      );
    });

    // TODO(#743): answers that aren't numbers are never simplified yet.
    it("doesn't consider answers that aren't numbers simplified", () => {
      expect(simplifiedOf('2x + 3x', '5x')).toBe(false);
    });

    test.each([
      // Fractions
      ['x + 1 = 3', 'x = 6/3'],
      ['2x = 1', 'x = 2/4'],
      ['2x = -1', 'x = -2/4'],
      // Decimals
      ['4x = 1', 'x = 0.25'],
      ['x = 0.1 + 0.2', 'x = 0.3'],
      ['2x = 1', 'x = 0.5'],
      // The variable on either side
      ['2x + 5 = 10', '5/2 = x'],
      ['x + 3 = 5', '4/2 = x'],
      ['2.5 = x', 'x = 5/2'],
      // Inequalities
      ['2x + 1 > 6', '2.5 < x'],
      ['2x + 1 ≤ 6', 'x ≤ 10/4'],
      ['2x + 1 ≥ 6', '5/2 ≤ x'],
      // Expressions
      ['1/2 + 1/3', '5/6'],
      ['5/2', '2.5'],
    ])('%s -> %s is equivalent by value', (prev, next) => {
      expect(statusOf(prev, next)).toBe('equivalent');
    });

    test.each([
      ['x + 3 = 5', 'x = 6/2'],
      ['2x + 5 = 10', 'x = 2.4'],
      ['2x + 5 = 10', '2.4 = x'],
      ['x = 0.1 + 0.2', 'x = 0.30001'],
      // The value matches, but the relation doesn't.
      ['2x + 1 > 6', 'x ≥ 2.5'],
      ['2x + 1 > 6', 'x < 2.5'],
      ['2x + 1 > 6', '2.5 > x'],
      ['2x + 5 = 10', 'x > 2.5'],
      // Expressions
      ['1/2 + 1/4', '0.7'],
    ])('%s -> %s is not equivalent', (prev, next) => {
      expect(statusOf(prev, next)).toBe('not-equivalent');
    });

    it('compares the solutions of a quadratic in any order', () => {
      expect(statusOf('x^2 + 5x + 6 = 0', '(x + 2)(x + 3) = 0')).toBe(
        'equivalent',
      );
      expect(statusOf('x^2 - 5x + 6 = 0', 'x^2 = 5x - 6')).toBe('equivalent');
    });

    it('compares answers that are not numeric as written', () => {
      expect(statusOf('2x + 3x', '5x')).toBe('equivalent');
      expect(statusOf('2x + 3x', '6x')).toBe('not-equivalent');
      expect(statusOf('x - 2', '2 - x')).toBe('not-equivalent');
      expect(statusOf('x + 1 = x + 1', '1 = 1')).toBe('equivalent');
      expect(statusOf('x + 1 = x + 1', '1 = 2')).toBe('not-equivalent');
    });

    it("doesn't match an equation with an expression of the same value", () => {
      expect(statusOf('x + 3 = 5', '2')).toBe('not-equivalent');
    });

    it('still returns unknown when the variable changes', () => {
      expect(statusOf('x + 3 = 5', 'y = 2')).toBe('unknown');
    });

    it("returns the solver's answer", () => {
      const result = check('2x + 5 = 10', 'x = 2.5');
      expect(result.status).toBe('equivalent');
      if (result.status === 'equivalent') {
        expect(Testing.print(result.answer)).toBe('x = 5 / 2');
      }
    });
  });

  it("doesn't modify its arguments", () => {
    const prev = Testing.parse('x^2 + 5x + 6 = 0');
    const next = Testing.parse('x^2 + 5x = -6');
    const prevCopy = JSON.stringify(prev);
    const nextCopy = JSON.stringify(next);

    checkStep(prev, next);

    expect(JSON.stringify(prev)).toBe(prevCopy);
    expect(JSON.stringify(next)).toBe(nextCopy);
  });
});

describe('sums without bounds', () => {
  // `\sum x` is the sum over all data values, as in statistics.  It can't be
  // evaluated, but a step that moves it around is still checked.
  const b = Semantic.builders;
  const x = b.identifier('x');
  const n = b.identifier('n');

  test('\\frac{\\sum x}{n} is equivalent to \\frac{1}{n}\\sum x', () => {
    const prev = b.div(b.sum(x), n);
    const next = b.mul([b.div(b.number('1'), n), b.sum(x)], true);
    expect(checkStep(prev, next).status).toBe('equivalent');
  });

  test('\\sum x is not equivalent to \\sum_x x', () => {
    expect(checkStep(b.sum(x), b.sum(x, x)).status).not.toBe('equivalent');
  });
});
