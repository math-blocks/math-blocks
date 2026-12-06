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

/**
 * @param value The constant.
 * @returns The constant polynomial `value`, which is `[]` when `value` is 0.
 */
export const constant = (value: Rational): Poly => trim([value]);

/** The polynomial `x`. */
export const X: Poly = [Rational.ZERO, Rational.ONE];

/**
 * @param p The polynomial to test.
 * @returns Whether `p` is the zero polynomial.
 */
export const isZero = (p: Poly): boolean => p.length === 0;

/**
 * @param p The polynomial.
 * @returns The degree of `p`, or -1 for the zero polynomial.
 */
export const degree = (p: Poly): number => p.length - 1;

const lead = (p: Poly): Rational => p[p.length - 1];

/**
 * @param a The first term.
 * @param b The second term.
 * @returns `a + b`.
 */
export const add = (a: Poly, b: Poly): Poly => {
  const result: Rational[] = [];
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    result.push((a[i] ?? Rational.ZERO).add(b[i] ?? Rational.ZERO));
  }
  return trim(result);
};

/**
 * @param p The polynomial to scale.
 * @param k The factor to multiply every coefficient by.
 * @returns `k * p`.
 */
export const scale = (p: Poly, k: Rational): Poly =>
  trim(p.map((c) => c.mul(k)));

/**
 * @param p The polynomial to negate.
 * @returns `-p`.
 */
export const neg = (p: Poly): Poly => scale(p, Rational.ONE.neg());

/**
 * @param a The polynomial to subtract from.
 * @param b The polynomial to subtract.
 * @returns `a - b`.
 */
export const sub = (a: Poly, b: Poly): Poly => add(a, neg(b));

/**
 * @param a The first factor.
 * @param b The second factor.
 * @returns `a * b`.
 */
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

/**
 * @param p The base.
 * @param exp The exponent, a non-negative integer.
 * @returns `p^exp`, which is 1 when `exp` is 0.
 */
export const pow = (p: Poly, exp: number): Poly => {
  let result = constant(Rational.ONE);
  for (let i = 0; i < exp; i++) {
    result = mul(result, p);
  }
  return result;
};

/**
 * Polynomial long division.
 *
 * @param a The dividend.
 * @param b The divisor.  It must not be zero.
 * @returns The quotient `q` and remainder `r` with `a = q * b + r`, where
 *   `r` has a lower degree than `b`.
 */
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

/**
 * @param p The polynomial to scale.
 * @returns `p` scaled so that its leading coefficient is 1, or `p` itself
 *   when it's zero.
 */
export const monic = (p: Poly): Poly =>
  isZero(p) ? p : scale(p, Rational.ONE.div(lead(p)));

/**
 * @param a The first polynomial.
 * @param b The second polynomial.
 * @returns The monic greatest common divisor of `a` and `b`, e.g. `x - 1`
 *   for `(x - 1)^2` and `(x - 1)(x + 3)`.
 */
export const gcd = (a: Poly, b: Poly): Poly => {
  while (!isZero(b)) {
    [a, b] = [b, divmod(a, b).remainder];
  }
  return monic(a);
};

/**
 * @param p The polynomial to differentiate.
 * @returns The derivative of `p`.
 */
export const derivative = (p: Poly): Poly =>
  trim(p.slice(1).map((c, i) => c.mul(Rational.of(i + 1))));

/**
 * @param p The polynomial.  It must not be zero.
 * @returns The monic polynomial with the same roots as `p`, each once, e.g.
 *   `(x - 1)(x + 2)` for `(x - 1)^2 (x + 2)`.
 */
export const squareFree = (p: Poly): Poly =>
  monic(divmod(p, gcd(p, derivative(p))).quotient);

/**
 * Counts real roots with a Sturm sequence, without finding them.
 *
 * @param p The polynomial.  It must not be zero.
 * @returns How many distinct real roots `p` has, e.g. 2 for `x^2 - 2`.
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
 * Converts an expression to a rational function of one variable.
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
 *
 * @param node The expression to convert.
 * @param variable The variable to keep.
 * @param env A value for every other variable in `node`.
 * @returns `node` as `num / den`, with the polynomials whose roots are
 *   points where `node` is undefined.
 * @throws UnsupportedError for nodes it can't convert, for a variable
 *   missing from `env`, and for a power whose exponent isn't a constant
 *   integer or is larger than 12.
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

/**
 * A polynomial in `variable` whose real roots are exactly the points where
 * `node` is undefined, with every other variable given a value.  It's the
 * product of the numerator of each divisor, and of each base raised to a
 * negative power: `node` is undefined exactly where one of those is zero.
 * The zero polynomial means `node` is undefined everywhere, and a nonzero
 * constant means it's defined everywhere.
 *
 * Callers only need the roots, not which division each came from, so one
 * polynomial is enough.  It isn't square-free: `\frac{1}{x^2}` gives `x^2`.
 *
 * Unlike `toRationalFunction` on the whole of `node`, it only converts
 * divisors and the bases of negative powers to polynomials, so a large
 * positive power such as `(x + 1)^{20}` doesn't need expanding.
 *
 * @param node The expression to check.
 * @param variable The variable to find the undefined points of.
 * @param env A value for every other variable in `node`.
 * @returns The polynomial, e.g. `x^2 - 5x` (as `[0, -5, 1]`) for
 *   `\frac{1}{x} + \frac{1}{x - 5}`.
 * @throws UnsupportedError for nodes it can't handle: the ones that
 *   `toRationalFunction` can't, and powers whose exponent isn't a constant
 *   integer.
 */
export const undefinedAt = (
  node: Semantic.types.Node,
  variable: string,
  env: ReadonlyMap<string, Rational>,
): Poly => {
  const walk = (n: Semantic.types.Node): Poly[] => {
    switch (n.type) {
      case 'Number':
        return [];
      case 'Identifier':
        if (n.subscript || (n.name !== variable && !env.has(n.name))) {
          throw new UnsupportedError(n);
        }
        return [];
      case 'Add':
      case 'Mul':
        return n.args.flatMap(walk);
      case 'Parens':
      case 'Neg':
        return walk(n.arg);
      case 'Div': {
        const divisor = toRationalFunction(n.args[1], variable, env);
        return [...walk(n.args[0]), ...divisor.undefinedAt, divisor.num];
      }
      case 'Power': {
        const exp = toRationalFunction(n.exp, variable, env);
        if (degree(exp.num) > 0 || degree(exp.den) > 0) {
          throw new UnsupportedError(n);
        }
        const value = (exp.num[0] ?? Rational.ZERO).div(exp.den[0]);
        if (!value.isInteger()) {
          throw new UnsupportedError(n);
        }
        if (value.sign() >= 0) {
          return [...walk(n.base), ...exp.undefinedAt];
        }
        const base = toRationalFunction(n.base, variable, env);
        return [...base.undefinedAt, ...exp.undefinedAt, base.num];
      }
      default:
        throw new UnsupportedError(n);
    }
  };
  return walk(node).reduce(mul, constant(Rational.ONE));
};
