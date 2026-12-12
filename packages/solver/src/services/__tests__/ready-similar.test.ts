import * as Semantic from '@math-blocks/semantic';

import { areEquivalent } from '../../oracle/equivalence';
import { parse } from '../../test-util';

import { ready, similar } from '../ready-similar';

describe('similar', () => {
  test.each([
    // term order
    ['3 + 2x', '2x + 3'],
    ['x - 3', '-3 + x'],
    ['a + b + c', 'c + (a + b)'],
    // factor order, and how a product is written
    ['2x', 'x \\cdot 2'],
    ['2xy', 'y \\cdot 2 \\cdot x'],
    ['2(x + 1)', '(1 + x) \\cdot 2'],
    // inside other expressions
    ['\\frac{x + 1}{2}', '\\frac{1 + x}{2}'],
    ['(x + 1)^2', '(1 + x)^2'],
    // linear equations
    ['2x + 3 = 7', '3 + 2x = 7'],
    ['x = 4', '4 = x'],
    ['x < 4', '4 > x'],
    ['3 - x \\geq 1', '1 \\leq -x + 3'],
  ])('%s is similar to %s', (a, b) => {
    expect(similar(parse(a), parse(b))).toBe(true);
    expect(similar(parse(b), parse(a))).toBe(true);
  });

  test.each([
    // equivalent, but not similar
    ['2(x + 1)', '2x + 2'],
    ['2 + 3', '5'],
    ['x + x', '2x'],
    ['\\frac{2}{4}', '\\frac{1}{2}'],
    ['2x + 3 = 7', 'x = 2'],
    ['2x + 3 = 7', '2x = 4'],
    // not equivalent either
    ['x - 3', '3 - x'],
    ['\\frac{x}{2}', '\\frac{2}{x}'],
    ['x < 4', '4 < x'],
    ['2^x', 'x^2'],
  ])('%s is not similar to %s', (a, b) => {
    expect(similar(parse(a), parse(b))).toBe(false);
    expect(similar(parse(b), parse(a))).toBe(false);
  });

  test('the equivalent but not similar expressions really are equivalent', () => {
    for (const [a, b] of [
      ['2(x + 1)', '2x + 2'],
      ['x + x', '2x'],
    ]) {
      expect(areEquivalent(parse(a), parse(b))).toEqual('equivalent');
    }
  });

  test('ignores parentheses', () => {
    const { builders } = Semantic;
    const x = builders.identifier('x');
    expect(
      similar(
        builders.add([builders.parens(x), builders.number('1')]),
        parse('1 + x'),
      ),
    ).toBe(true);
  });

  test('ignores ids', () => {
    expect(similar(parse('2x + 3'), parse('2x + 3'))).toBe(true);
  });
});

describe('ready', () => {
  describe('simplifying', () => {
    test.each([
      '5',
      '0',
      '-3',
      'x',
      '-x',
      '2x + 3',
      '3 + 2x',
      'x \\cdot 2',
      '3x^2 - 2x + 1',
      '2xy - y',
      '\\frac{1}{2}',
      '\\frac{1}{2}x + 1',
      '\\frac{x}{2}',
      '-\\frac{3x}{4}',
      '0.5x',
      '\\frac{1}{x}',
    ])('%s is finished', (input) => {
      expect(ready(parse(input))).toBe(true);
    });

    test.each([
      '2 + 3',
      '2x + 3x',
      'x + 1 + 2',
      '2(x + 1)',
      '(x + 1)^2',
      '1x',
      '0x + 1',
      'x + 0',
      '--x',
      'x \\cdot x',
      'x^1',
      '\\frac{6}{3}',
      '\\frac{2x}{4}',
      '\\frac{x}{1}',
      '2 \\cdot 3x',
      '\\frac{x}{x}',
      '\\frac{x + 1}{2}',
      '\\frac{0.5x}{2}',
      '\\frac{0}{2}x',
      '\\frac{1.5}{2}x',
      '\\frac{2}{4}x',
    ])('%s is not finished', (input) => {
      expect(ready(parse(input))).toBe(false);
    });
  });

  describe('solving a linear equation', () => {
    test.each([
      'x = 4',
      '4 = x',
      'x = -\\frac{1}{2}',
      'x > 3',
      '1 = 3',
      '0 = 0',
    ])('%s is finished', (input) => {
      expect(ready(parse(input))).toBe(true);
    });

    test.each([
      '2x = 4',
      'x + 1 = 4',
      'x = 2 + 2',
      'x = \\frac{6}{3}',
      'x = x + 1',
      '-x = 4',
      '1 + 2 = 3',
      'x = y',
      'x_1 = x_2',
      'x_1 = x_2 + 1',
    ])('%s is not finished', (input) => {
      expect(ready(parse(input))).toBe(false);
    });

    test('a relation with more than two sides is not finished', () => {
      expect(ready(parse('1 < x < 3'))).toBe(false);
    });

    test('takes the variable to solve for', () => {
      const y = Semantic.builders.identifier('y');
      expect(ready(parse('y = 2x + 1'), { variable: y })).toBe(true);
      expect(ready(parse('y = 2x + 1'))).toBe(false);
    });

    test('tells subscripted variables apart', () => {
      expect(ready(parse('x_1 = 4'))).toBe(true);
      const x1 = parse('x_1');
      if (x1.type !== Semantic.NodeType.Identifier) {
        throw new Error('expected an identifier');
      }
      expect(ready(parse('x_1 = 2x_2'), { variable: x1 })).toBe(true);
      expect(ready(parse('x_2 = 2x_1'), { variable: x1 })).toBe(false);
    });
  });
});
