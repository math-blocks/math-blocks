import { parse } from '../../test-util';
import { canonicalForm, printCanonical } from '../canonical';
import { areEquivalent, compareCanonicalForms } from '../equivalence';

const canonical = (input: string): string | undefined => {
  const p = canonicalForm(parse(input));
  return p && printCanonical(p);
};

describe('canonicalForm', () => {
  test.each([
    ['0', '0'],
    ['x - x', '0'],
    ['3 + 4', '7'],
    ['(x + 1)^2', 'x^2 + 2 x^1 + 1'],
    ['x^2 + 2x + 1', 'x^2 + 2 x^1 + 1'],
    ['1 + x(2 + x)', 'x^2 + 2 x^1 + 1'],
    ['(x + y)(x - y)', 'x^2 + -1 y^2'],
    ['yx - xy', '0'],
    ['\\frac{x}{2} + \\frac{x}{3}', '5/6 x^1'],
    ['\\frac{6x + 3}{3}', '2 x^1 + 1'],
    ['-(-x)', 'x^1'],
    ['2.5x', '5/2 x^1'],
    ['(x^2)^3', 'x^6'],
    ['x^0', '1'],
    ['x^2 y + y x^2', '2 x^2 y^1'],
    ['(x - 1)^3', 'x^3 + -3 x^2 + 3 x^1 + -1'],
  ])('%s -> %s', (input, expected) => {
    expect(canonical(input)).toBe(expected);
  });

  test.each([
    // Dividing by a variable or by zero.
    '\\frac{1}{x}',
    '\\frac{x}{0}',
    // Exponents that aren't constant non-negative integers, or are too big.
    'x^{-1}',
    'x^{\\frac{1}{2}}',
    'x^y',
    '(x + 1)^{21}',
    // Other nodes.
    '\\sqrt{x}',
    'x_1',
  ])('%s is unsupported', (input) => {
    expect(canonical(input)).toBeUndefined();
  });
});

describe('areEquivalent', () => {
  test.each([
    ['(x + 1)^2', 'x^2 + 2x + 1', 'equivalent'],
    ['(x + y)^3', 'x^3 + 3x^2y + 3xy^2 + y^3', 'equivalent'],
    ['\\frac{2x + 4}{2}', 'x + 2', 'equivalent'],
    ['(x + 1)^2', 'x^2 + 1', 'not-equivalent'],
    // A tiny difference in a high-degree term.
    ['x^{20}', 'x^{20} + \\frac{1}{1000000}x^{19}', 'not-equivalent'],
  ])('uses the canonical form for polynomials: %s vs %s', (a, b, expected) => {
    expect(compareCanonicalForms(parse(a), parse(b))).toBe(expected);
    expect(areEquivalent(parse(a), parse(b))).toBe(expected);
  });

  test.each([
    ['\\frac{x}{x}', '\\frac{2x}{2x}', 'equivalent'],
    ['\\frac{x}{x}', '1', 'different-domain'],
    ['\\frac{1}{x} + \\frac{1}{y}', '\\frac{x + y}{xy}', 'equivalent'],
    ['x^{-2}', '\\frac{1}{x^2}', 'equivalent'],
    ['2^{-1}', '\\frac{1}{2}', 'equivalent'],
    ['\\frac{1}{x}', '\\frac{1}{x + 1}', 'not-equivalent'],
    ['\\sqrt{x}', 'x', 'unknown'],
  ])(
    'falls back to random points for anything else: %s vs %s',
    (a, b, expected) => {
      expect(compareCanonicalForms(parse(a), parse(b))).toBeUndefined();
      expect(areEquivalent(parse(a), parse(b))).toBe(expected);
    },
  );
});
