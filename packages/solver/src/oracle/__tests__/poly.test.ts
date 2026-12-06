import { parse } from '../../test-util';
import {
  evaluate,
  getVariables,
  UNDEFINED,
  unknownIfUnsupported,
  UnsupportedError,
} from '../evaluate';
import * as P from '../poly';
import { Rational } from '../rational';

/**
 * Builds a polynomial from its coefficients, constant term first, as `Poly`
 * stores them: `poly(-1, 0, 1)` is `x^2 - 1`, and `poly(2, 1)` is `x + 2`.
 */
const poly = (...coeffs: number[]): P.Poly =>
  P.add(
    [],
    coeffs.map((c) => Rational.of(c)),
  );
/** Prints the coefficients in the same order, e.g. `-1 0 1` for `x^2 - 1`. */
const str = (p: P.Poly): string => p.map(String).join(' ');

describe('Rational', () => {
  test('keeps lowest terms and a positive denominator', () => {
    // 6/-4 reduces to 3/2, and the sign moves to the numerator.
    expect(String(Rational.of(6, -4))).toBe('-3/2');
    // Decimals parse exactly: 2.50 is 250/100, and -0.125 is -1/8.
    expect(String(Rational.parse('2.50'))).toBe('5/2');
    expect(String(Rational.parse('-0.125'))).toBe('-1/8');
    // Only plain decimals parse, not exponent notation.
    expect(Rational.parse('1e3')).toBeUndefined();
  });

  test('stays exact past 2^53', () => {
    // 3^40 is about 1.2e19.  With floats, adding 1 to it would be lost to
    // rounding; with bigints, adding 1 and taking 3^40 away leaves exactly 1.
    const big = Rational.of(3).pow(BigInt(40));
    expect(String(big.add(Rational.ONE).sub(big))).toBe('1');
  });

  test('throws on division by zero', () => {
    // 1/0, and 0^-1 (which is also 1/0).
    expect(() => Rational.ONE.div(Rational.ZERO)).toThrow(RangeError);
    expect(() => Rational.ZERO.pow(BigInt(-1))).toThrow(RangeError);
  });
});

describe('evaluate', () => {
  const env = new Map([
    ['x', Rational.of(3)],
    ['y', Rational.of(1, 2)],
  ]);
  const value = (s: string): string => String(evaluate(parse(s), env));

  // With x = 3 and y = 1/2:
  test('evaluates exactly', () => {
    expect(value('2x + y')).toBe('13/2'); // 6 + 1/2
    expect(value('\\frac{x}{y}')).toBe('6'); // 3 / (1/2)
    expect(value('-(x - y)^2')).toBe('-25/4'); // -(5/2)^2
    expect(value('y^{-2}')).toBe('4'); // (1/2)^-2 = 2^2
  });

  test('returns UNDEFINED where the expression has no value', () => {
    // x - 3 is 0, so these divide by zero.
    expect(evaluate(parse('\\frac{1}{x - 3}'), env)).toBe(UNDEFINED);
    expect(evaluate(parse('(x - 3)^{-1}'), env)).toBe(UNDEFINED);
    // 3^(1/2) isn't rational, and the evaluator only gives rational values.
    expect(evaluate(parse('x^{y}'), env)).toBe(UNDEFINED);
    // An undefined part makes the whole sum undefined.
    expect(evaluate(parse('\\frac{1}{x - 3} + 1'), env)).toBe(UNDEFINED);
  });

  test('throws UnsupportedError for nodes it can’t evaluate', () => {
    // Roots aren't handled.
    expect(() => evaluate(parse('\\sqrt{x}'), env)).toThrow(UnsupportedError);
    // `env` has no value for z.
    expect(() => evaluate(parse('z'), env)).toThrow(UnsupportedError);
    // Exponents above 64 are refused, to keep the numbers small.
    expect(() => evaluate(parse('x^{100}'), env)).toThrow(UnsupportedError);
  });

  test('unknownIfUnsupported', () => {
    // A check that succeeds passes its result through.
    expect(unknownIfUnsupported(() => 'ok')).toBe('ok');
    // UnsupportedError becomes 'unknown'.
    expect(unknownIfUnsupported(() => evaluate(parse('\\sqrt{x}'), env))).toBe(
      'unknown',
    );
    // Any other error is a real bug, so it's rethrown.
    expect(() =>
      unknownIfUnsupported(() => {
        throw new TypeError('boom');
      }),
    ).toThrow(TypeError);
  });

  test('getVariables', () => {
    // Each name once, sorted.
    expect(getVariables(parse('y + 2x + y'))).toEqual(['x', 'y']);
  });
});

describe('Poly', () => {
  test('arithmetic', () => {
    // (x + 1)(x - 1) = x^2 - 1, whose coefficients are -1, 0 and 1.
    expect(str(P.mul(poly(1, 1), poly(-1, 1)))).toBe('-1 0 1');
    // Dividing x^2 - 1 by x - 1 gives x + 1 with nothing left over.
    const { quotient, remainder } = P.divmod(poly(-1, 0, 1), poly(-1, 1));
    expect(str(quotient)).toBe('1 1');
    expect(P.isZero(remainder)).toBe(true);
  });

  test('gcd and square-free part', () => {
    const a = P.mul(P.pow(poly(-1, 1), 2), poly(2, 1)); // (x - 1)^2 (x + 2)
    const b = P.mul(poly(-1, 1), poly(3, 1)); // (x - 1)(x + 3)
    // The only factor they share is x - 1.
    expect(str(P.gcd(a, b))).toBe('-1 1');
    // Dropping the repeated factor of `a` gives (x - 1)(x + 2) = x^2 + x - 2.
    expect(str(P.squareFree(a))).toBe('-2 1 1');
  });

  // Each root is counted once, however often it repeats.
  test.each([
    [poly(5), 0], // a non-zero constant has no roots
    [poly(-2, 1), 1], // x - 2: the root 2
    [poly(-2, 0, 1), 2], // x^2 - 2: the irrational roots ±√2
    [poly(1, 0, 1), 0], // x^2 + 1: no real roots
    [P.pow(poly(-1, 1), 3), 1], // (x - 1)^3: the root 1, three times over
    [P.mul(poly(-2, 0, 1), poly(1, 0, 1)), 2], // (x^2 - 2)(x^2 + 1): ±√2
    [poly(0, -1, 0, 1), 3], // x^3 - x: the roots -1, 0 and 1
  ])('countRealRoots(%#)', (p, count) => {
    expect(P.countRealRoots(p)).toBe(count);
  });

  test('toRationalFunction needs a constant exponent', () => {
    // 2^x isn't a polynomial in x, so it can't be converted.
    expect(() => P.toRationalFunction(parse('2^x'), 'x', new Map())).toThrow(
      UnsupportedError,
    );
  });

  test('toRationalFunction needs a value for every other variable', () => {
    // Without a value for y, x + y isn't a polynomial in x alone.
    expect(() => P.toRationalFunction(parse('x + y'), 'x', new Map())).toThrow(
      UnsupportedError,
    );
    // With y = 2 it's x + 2.
    const f = P.toRationalFunction(
      parse('x + y'),
      'x',
      new Map([['y', Rational.of(2)]]),
    );
    expect(str(f.num)).toBe('2 1');
  });

  test('toRationalFunction keeps the points where it is undefined', () => {
    // x/x is 1 everywhere except x = 0, where it's undefined, and
    // 1/(x - 2) is undefined at x = 2.  `undefinedAt` records both
    // denominators, x and x - 2, in the order it meets them.
    const f = P.toRationalFunction(
      parse('\\frac{x}{x} + \\frac{1}{x - 2}'),
      'x',
      new Map(),
    );
    expect(f.undefinedAt.map(str)).toEqual(['0 1', '-2 1']);
  });
});

describe('undefinedAt', () => {
  /** The polynomial for `input`, printed with `str`. */
  const undefinedAt = (
    input: string,
    variable = 'x',
    env: ReadonlyMap<string, Rational> = new Map(),
  ): string => str(P.undefinedAt(parse(input), variable, env));

  test('is a nonzero constant where the expression is defined everywhere', () => {
    // No divisions and no negative powers: the empty product, 1.
    expect(undefinedAt('2x^2 + 3x - 1')).toBe('1');
    // Dividing by 2 multiplies in 2, which is never zero.
    expect(undefinedAt('\\frac{x}{2}')).toBe('2');
  });

  test('is the numerator of a divisor', () => {
    // Undefined at x = 5: the root of -5 + x.
    expect(undefinedAt('\\frac{x}{x - 5}')).toBe('-5 1');
    // x/x is still undefined at x = 0, even though it equals 1 elsewhere.
    expect(undefinedAt('\\frac{x}{x}')).toBe('0 1');
    // x^2 - 4 is zero at x = 2 and x = -2.
    expect(undefinedAt('\\frac{1}{x^2 - 4}')).toBe('-4 0 1');
    // x^2 + 1 has no real roots, so this is defined everywhere.  Callers
    // count the real roots rather than looking at the degree.
    expect(undefinedAt('\\frac{1}{x^2 + 1}')).toBe('1 0 1');
  });

  test('multiplies the divisors together', () => {
    // x (x - 5) = x^2 - 5x: undefined at x = 0 and at x = 5.
    expect(undefinedAt('\\frac{1}{x} + \\frac{1}{x - 5}')).toBe('0 -5 1');
    // The same divisor twice gives x^2.  Its only root is still x = 0.
    expect(undefinedAt('\\frac{1}{x} + \\frac{2}{x}')).toBe('0 0 1');
  });

  test('looks inside numerators and divisors', () => {
    // The division in the numerator is undefined at x = 1, and the outer
    // divisor, 2, is never zero: 2 (x - 1) = 2x - 2.
    expect(undefinedAt('\\frac{\\frac{1}{x - 1}}{2}')).toBe('-2 2');
    // 1/(1/x) is undefined at x = 0, where the inner fraction is.  Its
    // divisor, 1/x, has numerator 1, which is never zero.
    expect(undefinedAt('\\frac{1}{\\frac{1}{x}}')).toBe('0 1');
  });

  test('is the base of a negative power', () => {
    // x^{-2} is 1/x^2: undefined at x = 0.  The base is used, not x^2.
    expect(undefinedAt('x^{-2}')).toBe('0 1');
    // (x - 3)^{-1} is undefined at x = 3.
    expect(undefinedAt('(x - 3)^{-1}')).toBe('-3 1');
  });

  test('looks inside the base of a positive power without expanding it', () => {
    // (1/x)^2 is undefined where 1/x is.
    expect(undefinedAt('(\\frac{1}{x})^2')).toBe('0 1');
    // toRationalFunction refuses exponents above 12, but this doesn't
    // need to expand the power.
    expect(undefinedAt('(x + 1)^{20}')).toBe('1');
  });

  test('is the zero polynomial for a division by zero', () => {
    // The zero polynomial, printed as no coefficients, is zero at every
    // point: x/0 is undefined everywhere.
    expect(undefinedAt('\\frac{x}{0}')).toBe('');
    // x - x is zero for every x, too.  Multiplying by other divisors keeps
    // it zero.
    expect(undefinedAt('\\frac{1}{x - x} + \\frac{1}{x}')).toBe('');
  });

  test('uses the values of the other variables', () => {
    // With y = 3, x/y is defined for every x.  The divisor is the constant
    // 3.
    expect(
      undefinedAt('\\frac{x}{y}', 'x', new Map([['y', Rational.of(3)]])),
    ).toBe('3');
    // Taking y as the variable instead, x/y is undefined at y = 0.
    expect(
      undefinedAt('\\frac{x}{y}', 'y', new Map([['x', Rational.of(3)]])),
    ).toBe('0 1');
  });

  test("throws for what it can't handle", () => {
    // Roots aren't supported yet.
    expect(() => undefinedAt('\\sqrt{x}')).toThrow(UnsupportedError);
    // The exponent has to be a constant integer.
    expect(() => undefinedAt('2^x')).toThrow(UnsupportedError);
    expect(() => undefinedAt('x^{\\frac{1}{2}}')).toThrow(UnsupportedError);
    // Every other variable needs a value.
    expect(() => undefinedAt('x + y')).toThrow(UnsupportedError);
    // Subscripted variables aren't supported.
    expect(() => undefinedAt('x_1')).toThrow(UnsupportedError);
  });
});
