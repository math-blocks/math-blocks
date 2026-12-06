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
    expect(String(Rational.of(6, -4))).toBe('-3/2');
    expect(String(Rational.parse('2.50'))).toBe('5/2');
    expect(String(Rational.parse('-0.125'))).toBe('-1/8');
    expect(Rational.parse('1e3')).toBeUndefined();
  });

  test('stays exact past 2^53', () => {
    const big = Rational.of(3).pow(BigInt(40));
    expect(String(big.add(Rational.ONE).sub(big))).toBe('1');
  });

  test('throws on division by zero', () => {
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

  test('evaluates exactly', () => {
    expect(value('2x + y')).toBe('13/2');
    expect(value('\\frac{x}{y}')).toBe('6');
    expect(value('-(x - y)^2')).toBe('-25/4');
    expect(value('y^{-2}')).toBe('4');
  });

  test('returns UNDEFINED where the expression has no value', () => {
    expect(evaluate(parse('\\frac{1}{x - 3}'), env)).toBe(UNDEFINED);
    expect(evaluate(parse('(x - 3)^{-1}'), env)).toBe(UNDEFINED);
    expect(evaluate(parse('x^{y}'), env)).toBe(UNDEFINED);
    expect(evaluate(parse('\\frac{1}{x - 3} + 1'), env)).toBe(UNDEFINED);
  });

  test('throws UnsupportedError for nodes it can’t evaluate', () => {
    expect(() => evaluate(parse('\\sqrt{x}'), env)).toThrow(UnsupportedError);
    expect(() => evaluate(parse('z'), env)).toThrow(UnsupportedError);
    expect(() => evaluate(parse('x^{100}'), env)).toThrow(UnsupportedError);
  });

  test('unknownIfUnsupported', () => {
    expect(unknownIfUnsupported(() => 'ok')).toBe('ok');
    expect(unknownIfUnsupported(() => evaluate(parse('\\sqrt{x}'), env))).toBe(
      'unknown',
    );
    expect(() =>
      unknownIfUnsupported(() => {
        throw new TypeError('boom');
      }),
    ).toThrow(TypeError);
  });

  test('getVariables', () => {
    expect(getVariables(parse('y + 2x + y'))).toEqual(['x', 'y']);
  });
});

describe('Poly', () => {
  test('arithmetic', () => {
    // (x + 1)(x - 1) = x^2 - 1
    expect(str(P.mul(poly(1, 1), poly(-1, 1)))).toBe('-1 0 1');
    const { quotient, remainder } = P.divmod(poly(-1, 0, 1), poly(-1, 1));
    expect(str(quotient)).toBe('1 1');
    expect(P.isZero(remainder)).toBe(true);
  });

  test('gcd and square-free part', () => {
    // gcd((x - 1)^2 (x + 2), (x - 1)(x + 3)) = x - 1
    const a = P.mul(P.pow(poly(-1, 1), 2), poly(2, 1));
    const b = P.mul(poly(-1, 1), poly(3, 1));
    expect(str(P.gcd(a, b))).toBe('-1 1');
    // squareFree((x - 1)^2 (x + 2)) = (x - 1)(x + 2) = x^2 + x - 2
    expect(str(P.squareFree(a))).toBe('-2 1 1');
  });

  test.each([
    [poly(5), 0],
    [poly(-2, 1), 1],
    [poly(-2, 0, 1), 2], // x^2 - 2
    [poly(1, 0, 1), 0], // x^2 + 1
    [P.pow(poly(-1, 1), 3), 1], // (x - 1)^3
    [P.mul(poly(-2, 0, 1), poly(1, 0, 1)), 2], // (x^2 - 2)(x^2 + 1)
    [poly(0, -1, 0, 1), 3], // x^3 - x
  ])('countRealRoots(%#)', (p, count) => {
    expect(P.countRealRoots(p)).toBe(count);
  });

  test('toRationalFunction needs a constant exponent', () => {
    expect(() => P.toRationalFunction(parse('2^x'), 'x', new Map())).toThrow(
      UnsupportedError,
    );
  });

  test('toRationalFunction needs a value for every other variable', () => {
    expect(() => P.toRationalFunction(parse('x + y'), 'x', new Map())).toThrow(
      UnsupportedError,
    );
    const f = P.toRationalFunction(
      parse('x + y'),
      'x',
      new Map([['y', Rational.of(2)]]),
    );
    expect(str(f.num)).toBe('2 1');
  });

  test('toRationalFunction keeps the points where it is undefined', () => {
    const f = P.toRationalFunction(
      parse('\\frac{x}{x} + \\frac{1}{x - 2}'),
      'x',
      new Map(),
    );
    expect(f.undefinedAt.map(str)).toEqual(['0 1', '-2 1']);
  });
});
