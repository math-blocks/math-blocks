/**
 * A canonical form for polynomials with rational coefficients, in any number
 * of variables: expand, collect like terms, and sort.  Two polynomials are
 * equal exactly when their canonical forms are, which makes this the
 * first-choice equivalence check.  `areEquivalent` falls back to evaluating
 * at random points for anything it doesn't cover.
 *
 * `poly.ts` has the same operations for polynomials in one variable, which
 * the solution-set checks need for gcds and Sturm sequences.  This module
 * handles any number of variables instead, and only needs to compare.
 */
import type * as Semantic from '@math-blocks/semantic';

import { Rational } from './rational';

/**
 * A monomial's variables and their exponents, e.g. `x^2 y` is
 * `[['x', 2], ['y', 1]]`.  Sorted by variable name, with no zero exponents,
 * so the constant monomial is `[]`.
 */
type Monomial = readonly (readonly [string, number])[];

/**
 * A polynomial as a map from each monomial's key (see `monomialKey`) to its
 * term.  No coefficient is zero, so the zero polynomial is an empty map.
 */
export type Polynomial = ReadonlyMap<
  string,
  { readonly monomial: Monomial; readonly coeff: Rational }
>;

const monomialKey = (m: Monomial): string =>
  m.map(([name, exp]) => `${name}^${exp}`).join(' ');

const constant = (value: Rational): Polynomial =>
  value.isZero() ? new Map() : new Map([['', { monomial: [], coeff: value }]]);

const variable = (name: string): Polynomial =>
  new Map([
    [monomialKey([[name, 1]]), { monomial: [[name, 1]], coeff: Rational.ONE }],
  ]);

/** Adds `coeff` times `monomial` to `result` in place. */
const addTerm = (
  result: Map<string, { monomial: Monomial; coeff: Rational }>,
  monomial: Monomial,
  coeff: Rational,
): void => {
  const key = monomialKey(monomial);
  const existing = result.get(key);
  const sum = existing ? existing.coeff.add(coeff) : coeff;
  if (sum.isZero()) {
    result.delete(key);
  } else {
    result.set(key, { monomial, coeff: sum });
  }
};

const add = (a: Polynomial, b: Polynomial): Polynomial => {
  const result = new Map(a);
  for (const term of b.values()) {
    addTerm(result, term.monomial, term.coeff);
  }
  return result;
};

const mulMonomials = (a: Monomial, b: Monomial): Monomial => {
  const exps = new Map(a);
  for (const [name, exp] of b) {
    exps.set(name, (exps.get(name) ?? 0) + exp);
  }
  return [...exps.entries()].sort(([x], [y]) => (x < y ? -1 : x > y ? 1 : 0));
};

const mul = (a: Polynomial, b: Polynomial): Polynomial => {
  // Accumulate into one map: adding each product with `add` would copy the
  // result once per pair of terms.
  const result = new Map<string, { monomial: Monomial; coeff: Rational }>();
  for (const s of a.values()) {
    for (const t of b.values()) {
      addTerm(
        result,
        mulMonomials(s.monomial, t.monomial),
        s.coeff.mul(t.coeff),
      );
    }
  }
  return result;
};

const scale = (p: Polynomial, k: Rational): Polynomial => mul(p, constant(k));

/** The value of `p` if it's a constant, or `undefined`. */
const constantValue = (p: Polynomial): Rational | undefined => {
  if (p.size === 0) {
    return Rational.ZERO;
  }
  const term = p.get('');
  return p.size === 1 && term ? term.coeff : undefined;
};

// Larger powers expand to too many terms to be worth computing.  The
// evaluation fallback handles them.
const MAX_EXPONENT = 20;

/**
 * Expands a polynomial into its canonical form.  It handles sums, products,
 * negation, powers with a constant non-negative integer exponent (at most
 * 20), and division by a non-zero constant.
 *
 * @param node The expression to expand.
 * @returns The canonical form of `node`, or `undefined` for anything it
 *   doesn't handle, such as dividing by a variable, a root or `\pi`.
 */
export const canonicalForm = (
  node: Semantic.types.Node,
): Polynomial | undefined => {
  switch (node.type) {
    case 'Number': {
      const value = Rational.parse(node.value);
      return value && constant(value);
    }
    case 'Identifier':
      return node.subscript ? undefined : variable(node.name);
    case 'Parens':
      return canonicalForm(node.arg);
    case 'Neg': {
      const arg = canonicalForm(node.arg);
      return arg && scale(arg, Rational.ONE.neg());
    }
    case 'Add':
    case 'Mul': {
      let result = constant(node.type === 'Add' ? Rational.ZERO : Rational.ONE);
      for (const arg of node.args) {
        const p = canonicalForm(arg);
        if (!p) {
          return undefined;
        }
        result = node.type === 'Add' ? add(result, p) : mul(result, p);
      }
      return result;
    }
    case 'Div': {
      const num = canonicalForm(node.args[0]);
      const den = canonicalForm(node.args[1]);
      const value = den && constantValue(den);
      if (!num || !value || value.isZero()) {
        return undefined;
      }
      return scale(num, Rational.ONE.div(value));
    }
    case 'Power': {
      const base = canonicalForm(node.base);
      const exp = canonicalForm(node.exp);
      const value = exp && constantValue(exp);
      if (
        !base ||
        !value ||
        !value.isInteger() ||
        value.sign() < 0 ||
        value.n > BigInt(MAX_EXPONENT)
      ) {
        return undefined;
      }
      let result = constant(Rational.ONE);
      for (let i = 0; i < Number(value.n); i++) {
        result = mul(result, base);
      }
      return result;
    }
    default:
      return undefined;
  }
};

/**
 * Prints a canonical form with its terms in a fixed order: highest total
 * degree first, then by variable names and exponents.  Two polynomials are
 * equal exactly when they print the same, e.g. `(x + 1)^2` and
 * `x^2 + 2x + 1` both print `x^2 + 2 x^1 + 1`.
 *
 * @param p The canonical form to print.
 * @returns The printed form.
 */
export const printCanonical = (p: Polynomial): string => {
  if (p.size === 0) {
    return '0';
  }
  const degree = (m: Monomial): number =>
    m.reduce((sum, [, exp]) => sum + exp, 0);
  return [...p.values()]
    .sort(
      (a, b) =>
        degree(b.monomial) - degree(a.monomial) ||
        (monomialKey(a.monomial) < monomialKey(b.monomial) ? -1 : 1),
    )
    .map(({ monomial, coeff }) => {
      if (monomial.length === 0) {
        return String(coeff);
      }
      const vars = monomialKey(monomial);
      return coeff.equals(Rational.ONE) ? vars : `${coeff.toString()} ${vars}`;
    })
    .join(' + ');
};
