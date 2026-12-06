/**
 * Exact rational numbers with `bigint` numerators and denominators.
 *
 * `fraction.js`, which the rest of the solver uses, stores its numerator and
 * denominator as JavaScript numbers, so it loses precision past 2^53.  An
 * equivalence check that raises random values to powers gets there quickly,
 * and a rounding error there would make it report a mismatch that isn't one.
 */
// The solver is built for ES2018, which has `BigInt` but not bigint literals.
const B0 = BigInt(0);
const B1 = BigInt(1);
const B10 = BigInt(10);

const gcd = (a: bigint, b: bigint): bigint => {
  while (b !== B0) {
    [a, b] = [b, a % b];
  }
  return a === B0 ? B1 : a;
};

export class Rational {
  /** Always in lowest terms, with a positive denominator. */
  readonly n: bigint;
  readonly d: bigint;

  private constructor(n: bigint, d: bigint) {
    this.n = n;
    this.d = d;
  }

  static of(n: bigint | number, d: bigint | number = B1): Rational {
    let num = BigInt(n);
    let den = BigInt(d);
    if (den === B0) {
      throw new RangeError('division by zero');
    }
    if (den < B0) {
      num = -num;
      den = -den;
    }
    const g = gcd(num < B0 ? -num : num, den);
    return new Rational(num / g, den / g);
  }

  /** Parses an integer or a decimal such as `2.5`. */
  static parse(value: string): Rational | undefined {
    const match = /^(-?)([0-9]+)(?:\.([0-9]*))?$/.exec(value);
    if (!match) {
      return undefined;
    }
    const [, sign, whole, frac = ''] = match;
    const n = BigInt(whole + frac) * (sign ? -B1 : B1);
    return Rational.of(n, B10 ** BigInt(frac.length));
  }

  static readonly ZERO = Rational.of(B0);
  static readonly ONE = Rational.of(B1);

  isZero(): boolean {
    return this.n === B0;
  }

  isInteger(): boolean {
    return this.d === B1;
  }

  sign(): number {
    return this.n === B0 ? 0 : this.n < B0 ? -1 : 1;
  }

  add(other: Rational): Rational {
    return Rational.of(this.n * other.d + other.n * this.d, this.d * other.d);
  }

  sub(other: Rational): Rational {
    return Rational.of(this.n * other.d - other.n * this.d, this.d * other.d);
  }

  mul(other: Rational): Rational {
    return Rational.of(this.n * other.n, this.d * other.d);
  }

  /** Throws a `RangeError` when `other` is zero. */
  div(other: Rational): Rational {
    return Rational.of(this.n * other.d, this.d * other.n);
  }

  neg(): Rational {
    return Rational.of(-this.n, this.d);
  }

  /** Raises to an integer power.  Throws a `RangeError` for `0^-n`. */
  pow(exp: bigint): Rational {
    if (exp < B0) {
      return Rational.ONE.div(this.pow(-exp));
    }
    return Rational.of(this.n ** exp, this.d ** exp);
  }

  equals(other: Rational): boolean {
    return this.n === other.n && this.d === other.d;
  }

  toString(): string {
    return this.d === B1 ? String(this.n) : `${this.n}/${this.d}`;
  }
}
