/**
 * Polynomials in one variable with exact rational coefficients, and the few
 * operations `haveSameSolutions` needs: arithmetic, gcd, square-free parts
 * and counting real roots with a Sturm sequence.
 */
import type * as Semantic from '@math-blocks/semantic';

import { UnsupportedError } from './evaluate';
import { Rational } from './rational';

/**
 * Coefficients from the constant term up: `[c0, c1, c2]` is
 * `c0 + c1*x + c2*x^2`.  There are no trailing zeros, so the zero polynomial
 * is `[]`.
 */
export type Poly = readonly Rational[];

const trim = (coeffs: Rational[]): Poly => {
  let end = coeffs.length;
  while (end > 0 && coeffs[end - 1].isZero()) {
    end--;
  }
  return coeffs.slice(0, end);
};

export const constant = (value: Rational): Poly => trim([value]);

/** The polynomial `x`. */
export const X: Poly = [Rational.ZERO, Rational.ONE];

export const isZero = (p: Poly): boolean => p.length === 0;

/** The degree, with -1 for the zero polynomial. */
export const degree = (p: Poly): number => p.length - 1;

const lead = (p: Poly): Rational => p[p.length - 1];

export const add = (a: Poly, b: Poly): Poly => {
  const result: Rational[] = [];
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    result.push((a[i] ?? Rational.ZERO).add(b[i] ?? Rational.ZERO));
  }
  return trim(result);
};

export const scale = (p: Poly, k: Rational): Poly =>
  trim(p.map((c) => c.mul(k)));

export const neg = (p: Poly): Poly => scale(p, Rational.ONE.neg());

export const sub = (a: Poly, b: Poly): Poly => add(a, neg(b));

export const mul = (a: Poly, b: Poly): Poly => {
  if (isZero(a) || isZero(b)) {
    return [];
  }
  const result: Rational[] = Array.from(
    { length: a.length + b.length - 1 },
    () => Rational.ZERO,
  );
  a.forEach((ai, i) =>
    b.forEach((bj, j) => {
      result[i + j] = result[i + j].add(ai.mul(bj));
    }),
  );
  return trim(result);
};

export const pow = (p: Poly, exp: number): Poly => {
  let result = constant(Rational.ONE);
  for (let i = 0; i < exp; i++) {
    result = mul(result, p);
  }
  return result;
};

/** Polynomial long division.  `b` must not be zero. */
export const divmod = (
  a: Poly,
  b: Poly,
): { readonly quotient: Poly; readonly remainder: Poly } => {
  let remainder = a;
  let quotient: Poly = [];
  while (!isZero(remainder) && degree(remainder) >= degree(b)) {
    const shift = degree(remainder) - degree(b);
    const k = lead(remainder).div(lead(b));
    const term = trim([
      ...Array.from({ length: shift }, () => Rational.ZERO),
      k,
    ]);
    quotient = add(quotient, term);
    remainder = sub(remainder, mul(term, b));
  }
  return { quotient, remainder };
};

/** Scales `p` so that its leading coefficient is 1. */
export const monic = (p: Poly): Poly =>
  isZero(p) ? p : scale(p, Rational.ONE.div(lead(p)));

/** The monic greatest common divisor. */
export const gcd = (a: Poly, b: Poly): Poly => {
  while (!isZero(b)) {
    [a, b] = [b, divmod(a, b).remainder];
  }
  return monic(a);
};

export const derivative = (p: Poly): Poly =>
  trim(p.slice(1).map((c, i) => c.mul(Rational.of(i + 1))));

/**
 * The monic polynomial with the same roots as `p`, each once.  `p` must not
 * be zero.
 */
export const squareFree = (p: Poly): Poly =>
  monic(divmod(p, gcd(p, derivative(p))).quotient);

/**
 * How many distinct real roots `p` has, counted with a Sturm sequence.  `p`
 * must not be zero.
 */
export const countRealRoots = (p: Poly): number => {
  const sequence: Poly[] = [p, derivative(p)];
  while (!isZero(sequence[sequence.length - 1])) {
    const [prev, last] = sequence.slice(-2);
    sequence.push(neg(divmod(prev, last).remainder));
  }
  sequence.pop();
  // The sign of each polynomial at -∞ and +∞ comes from its leading term.
  const signChanges = (signs: number[]): number =>
    signs
      .filter((s) => s !== 0)
      .reduce(
        (count, s, i, arr) => (i > 0 && s !== arr[i - 1] ? count + 1 : count),
        0,
      );
  const atPlus = sequence.map((q) => lead(q).sign());
  const atMinus = sequence.map(
    (q) => lead(q).sign() * (degree(q) % 2 === 0 ? 1 : -1),
  );
  return signChanges(atMinus) - signChanges(atPlus);
};

/**
 * A rational function `num / den` in one variable, together with the
 * polynomials whose roots are points where the expression it came from is
 * undefined.  Simplifying `x / x` to `1` loses the fact that it's undefined
 * at `x = 0`, so `undefinedAt` keeps it.
 */
export type RationalFunction = {
  readonly num: Poly;
  readonly den: Poly;
  readonly undefinedAt: readonly Poly[];
};

// Larger exponents only come up in contrived expressions, and would make the
// polynomials too big to be worth computing.
const MAX_EXPONENT = 12;

/**
 * Converts `node` to a rational function of the variable `variable`, with
 * every other variable replaced by its value in `env`.  Throws
 * `UnsupportedError` for nodes it can't convert, and for a power whose
 * exponent isn't a constant integer.
 *
 * Coefficients are listed constant term first, as in `Poly`.  For example,
 * with `variable` `x` and `y = 3` in `env`, `1/x + y` becomes `(3x + 1) / x`,
 * which is undefined where `x = 0`:
 *
 *     { num: [1, 3], den: [0, 1], undefinedAt: [[0, 1]] }
 *
 * The result isn't reduced, so `x^2 / x` stays `x^2 / x` and is still
 * undefined at 0:
 *
 *     { num: [0, 0, 1], den: [0, 1], undefinedAt: [[0, 1]] }
 */
export const toRationalFunction = (
  node: Semantic.types.Node,
  variable: string,
  env: ReadonlyMap<string, Rational>,
): RationalFunction => {
  const one = constant(Rational.ONE);
  const of = (num: Poly): RationalFunction => ({
    num,
    den: one,
    undefinedAt: [],
  });
  // Dividing by `b` is undefined where `b`'s numerator is zero.  (Where its
  // denominator is zero, `b` itself is already undefined.)
  const divide = (
    a: RationalFunction,
    b: RationalFunction,
  ): RationalFunction => {
    if (isZero(b.num)) {
      // Dividing by zero is undefined everywhere.  Every point is a root of
      // the zero polynomial.
      return {
        num: [],
        den: one,
        undefinedAt: [...a.undefinedAt, ...b.undefinedAt, []],
      };
    }
    return {
      num: mul(a.num, b.den),
      den: mul(a.den, b.num),
      undefinedAt: [...a.undefinedAt, ...b.undefinedAt, b.num],
    };
  };

  const convert = (n: Semantic.types.Node): RationalFunction => {
    switch (n.type) {
      case 'Number': {
        const value = Rational.parse(n.value);
        if (!value) {
          throw new UnsupportedError(n);
        }
        return of(constant(value));
      }
      case 'Identifier': {
        if (n.subscript) {
          throw new UnsupportedError(n);
        }
        if (n.name === variable) {
          return of(X);
        }
        const value = env.get(n.name);
        if (!value) {
          throw new UnsupportedError(n);
        }
        return of(constant(value));
      }
      case 'Add': {
        return n.args.map(convert).reduce((a, b) => ({
          num: add(mul(a.num, b.den), mul(b.num, a.den)),
          den: mul(a.den, b.den),
          undefinedAt: [...a.undefinedAt, ...b.undefinedAt],
        }));
      }
      case 'Mul': {
        return n.args.map(convert).reduce((a, b) => ({
          num: mul(a.num, b.num),
          den: mul(a.den, b.den),
          undefinedAt: [...a.undefinedAt, ...b.undefinedAt],
        }));
      }
      case 'Parens':
        return convert(n.arg);
      case 'Neg': {
        const arg = convert(n.arg);
        return { ...arg, num: neg(arg.num) };
      }
      case 'Div':
        return divide(convert(n.args[0]), convert(n.args[1]));
      case 'Power': {
        const base = convert(n.base);
        const exp = convert(n.exp);
        if (degree(exp.num) > 0 || degree(exp.den) > 0) {
          throw new UnsupportedError(n);
        }
        const value = (exp.num[0] ?? Rational.ZERO).div(exp.den[0]);
        if (!value.isInteger() || Math.abs(Number(value.n)) > MAX_EXPONENT) {
          throw new UnsupportedError(n);
        }
        const k = Number(value.n);
        const raised: RationalFunction = {
          num: pow(base.num, Math.abs(k)),
          den: pow(base.den, Math.abs(k)),
          undefinedAt: [...base.undefinedAt, ...exp.undefinedAt],
        };
        return k < 0 ? divide(of(one), raised) : raised;
      }
      default:
        throw new UnsupportedError(n);
    }
  };

  return convert(node);
};
