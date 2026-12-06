import { builders } from '@math-blocks/semantic';

import { parse } from '../../test-util';
import { areEquivalent, haveSameSolutions } from '../equivalence';

describe('areEquivalent', () => {
  test.each([
    ['2x + 3x', '5x'],
    ['2(x + 1)', '2x + 2'],
    ['(x + 1)^2', 'x^2 + 2x + 1'],
    ['(x + y)(x - y)', 'x^2 - y^2'],
    ['\\frac{x}{2} + \\frac{x}{3}', '\\frac{5x}{6}'],
    ['\\frac{1}{x} + \\frac{1}{y}', '\\frac{x + y}{xy}'],
    ['x - (y - z)', 'x - y + z'],
    ['-(-x)', 'x'],
    ['x^0', '1'],
    ['x^{-2}', '\\frac{1}{x^2}'],
    ['2.5x', '\\frac{5}{2}x'],
    ['\\frac{6}{4}', '\\frac{3}{2}'],
    // The same domain: both are undefined at x = 0, or at x = 1.
    ['\\frac{x}{x}', '\\frac{2x}{2x}'],
    ['\\frac{x^2 - 1}{x - 1}', '\\frac{(x + 1)(x - 1)}{x - 1}'],
    ['\\frac{1}{x} \\cdot x', 'x^{-1} \\cdot x'],
    // Undefined at x = 2 and x = -2 on both sides, written differently.
    ['\\frac{1}{x^2 - 4}', '\\frac{1}{(x - 2)(x + 2)}'],
    // x^2 + 1 is never zero, so dividing by it doesn't change the domain.
    ['\\frac{x^2 + 1}{x^2 + 1}', '1'],
    // Both undefined where y = 0.
    ['\\frac{xy}{y}', '\\frac{2x}{2} \\cdot \\frac{y}{y}'],
    // Big values stay exact.  (The parser reads `(x + 1)^{10}(x + 1)^{10}`
    // as `((x + 1)^{10}(x + 1))^{10}`, hence the `\cdot`.)
    ['(x + 1)^{20}', '(x + 1)^{10} \\cdot (x + 1)^{10}'],
  ])('%s = %s', (a, b) => {
    expect(areEquivalent(parse(a), parse(b))).toBe('equivalent');
  });

  test.each([
    ['2x + 3x', '6x'],
    ['2(x + 1)', '2x + 1'],
    ['(x + 1)^2', 'x^2 + 1'],
    ['x - (y - z)', 'x - y - z'],
    ['\\frac{x}{2} \\cdot 2', '\\frac{x}{2}'],
    ['x^2', 'x^3'],
    ['xy', 'x'],
    // These only agree at x = 0.
    ['\\frac{x}{2}', '\\frac{x}{3}'],
    ['2', '3'],
    ['(x + 1)^{20}', '(x + 1)^{10} \\cdot (x + 1)^{10} + 1'],
    // Different values count first, even where the domains differ too.
    ['\\frac{x}{x}', '2'],
    // Points where `nm` is too large an exponent to compute are skipped.
    ['x^{-1 + n - m}', 'x^{nm}'],
  ])('%s != %s', (a, b) => {
    expect(areEquivalent(parse(a), parse(b))).toBe('not-equivalent');
  });

  test.each([
    // Equal wherever both are defined, but only the first is undefined at
    // x = 0, at x = 1, or at x = 5.
    ['\\frac{x}{x}', '1'],
    ['\\frac{x^2 - 1}{x - 1}', 'x + 1'],
    ['\\frac{x(x - 5)}{x - 5}', 'x'],
    ['x^{-1} \\cdot x', '1'],
    // Undefined at x = 1 and at x = 2.
    ['\\frac{x - 1}{x - 1}', '\\frac{x - 2}{x - 2}'],
    // Only the first is undefined where y = 0.  The check has to vary x
    // with y fixed, and also y with x fixed, to see it.
    ['\\frac{xy}{y}', 'x'],
    // Undefined everywhere, while 1 is defined everywhere.
    ['\\frac{x}{0}', '1'],
    ['\\frac{1}{0}', '1'],
  ])('%s and %s have different domains', (a, b) => {
    expect(areEquivalent(parse(a), parse(b))).toBe('different-domain');
  });

  test.each([
    // Roots aren't supported yet.
    ['\\sqrt{x^2}', 'x'],
    // Undefined everywhere, so there's no value to compare.
    ['\\frac{x}{0}', '\\frac{2x}{0}'],
    // A non-integer exponent is undefined at every point.
    ['x^{\\frac{1}{2}}', 'x'],
    // The values agree at integer x, but the domain of a variable exponent
    // isn't supported.
    ['2^x', '2^x'],
  ])('%s vs %s is unknown', (a, b) => {
    expect(areEquivalent(parse(a), parse(b))).toBe('unknown');
  });

  test('is unknown for malformed numbers', () => {
    const malformed = builders.number('0.(6)');
    expect(areEquivalent(malformed, parse('\\frac{2}{3}'))).toBe('unknown');
    expect(
      haveSameSolutions(
        builders.eq([parse('x'), malformed]),
        parse('x = \\frac{2}{3}'),
      ),
    ).toBe('unknown');
  });

  test('is unknown for subscripted variables', () => {
    expect(areEquivalent(parse('x_1 + x_1'), parse('2x_1'))).toBe('unknown');
  });

  test('is reproducible for a seed', () => {
    const a = parse('x^2 + 1');
    const b = parse('x^2 + 1');
    expect(areEquivalent(a, b, { seed: 7 })).toBe('equivalent');
  });
});

describe('haveSameSolutions', () => {
  test.each([
    // The examples from the issue.
    ['2x = 6', '2x + x^2 = 6 + x^2', 'same'],
    ['x = 3', 'x \\cdot x = 3x', 'different'],
    ['x^2 = 2x', 'x = 2', 'different'],
    ['2x = 0', '2x + \\frac{1}{x} = \\frac{1}{x}', 'different'],
    ['x = 2', 'x^2 = 4', 'different'],

    // Steps the solver takes.
    ['2x + 3 = 7', '2x = 4', 'same'],
    ['2x = 4', 'x = 2', 'same'],
    ['3(x + 1) = 9', '3x + 3 = 9', 'same'],
    ['\\frac{x}{3} = 2', 'x = 6', 'same'],
    ['x^2 + 5x + 6 = 0', '(x + 2)(x + 3) = 0', 'same'],
    ['x + 1 = 3', '3 = x + 1', 'same'],
    ['2x + 3 = 7', '2x = 5', 'different'],

    // Irrational roots are compared exactly, without finding them.
    ['x^2 = 2', '2x^2 = 4', 'same'],
    ['x^2 = 2', 'x^2 = 3', 'different'],
    // No real solutions on either side.
    ['x^2 = -1', 'x^2 = -4', 'same'],
    ['x^2 = -1', 'x = 0', 'different'],
    // Repeated roots don't count twice.
    ['(x - 1)^2 = 0', 'x = 1', 'same'],

    // Identities and contradictions.
    ['x + x = 2x', '0 = 0', 'same'],
    ['x + 1 = x', '1 = 0', 'same'],
    ['x + 1 = x', 'x = 0', 'different'],
    ['x = x', 'x = 0', 'different'],
    // True everywhere except x = 0.
    ['\\frac{x}{x} = 1', '1 = 1', 'different'],
    ['\\frac{x}{x} = 1', '\\frac{2x}{x} = 2', 'same'],

    // Rational equations.
    ['\\frac{1}{x} + 1 = 2', '1 + x = 2x', 'same'],
    ['\\frac{x}{x - 1} = \\frac{1}{x - 1}', 'x = 1', 'different'],

    // Undefined everywhere, so neither has solutions.
    ['\\frac{x}{0} = 1', 'x + 1 = x', 'same'],
    ['0^{-1} = x', 'x = 0', 'different'],
    // Negative exponents.
    ['x^{-1} = 2', 'x = \\frac{1}{2}', 'same'],

    // More than one variable.
    ['2x + 3y = 7', '2x = 7 - 3y', 'same'],
    ['2x + 3y = 7', '2x = 7 + 3y', 'different'],
    ['y = 2x + 1', '\\frac{y - 1}{2} = x', 'same'],
  ])('%s and %s: %s', (a, b, expected) => {
    expect(haveSameSolutions(parse(a), parse(b))).toBe(expected);
  });

  test.each([
    // Not equations.
    ['x + 1', 'x + 1'],
    ['x > 1', 'x + 1 > 2'],
    // Roots aren't supported.
    ['\\sqrt{x} = 2', 'x = 4'],
    // A variable exponent.
    ['2^x = 8', 'x = 3'],
    // Exponents that aren't integers, or are too big.
    ['x^{\\frac{1}{2}} = 2', 'x = 4'],
    ['x^{20} = 1', 'x = 1'],
    // Subscripted variables.
    ['x_1 = 2', 'x_1 + 1 = 3'],
  ])('%s and %s: unknown', (a, b) => {
    expect(haveSameSolutions(parse(a), parse(b))).toBe('unknown');
  });
});
