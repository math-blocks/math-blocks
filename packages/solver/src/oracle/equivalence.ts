/**
 * Checks that two expressions, or two equations, mean the same thing.  The
 * test harnesses use these to check the solver's steps, and the tutor will
 * use them to check a student's.  Neither check uses the solver itself, so a
 * bug in a solver strategy can't hide a bug in the step it produced.
 */
import type * as Semantic from '@math-blocks/semantic';

import {
  evaluate,
  getVariables,
  UNDEFINED,
  unknownIfUnsupported,
} from './evaluate';
import { canonicalForm, printCanonical } from './canonical';
import * as P from './poly';
import { mulberry32, type Rng } from './prng';
import { Rational } from './rational';

type Node = Semantic.types.Node;

export type Options = {
  /** Seeds the random sample points, so that results are reproducible. */
  readonly seed?: number;
};

/**
 * A random rational for a sample point: an integer from -30 to 30, or a
 * fraction with a small denominator.  Fractions matter: an expression like
 * `\frac{x}{2} \cdot 2` only gets non-integer values at fractions.
 */
const randomValue = (rng: Rng): Rational => {
  const n = Math.floor(rng() * 61) - 30;
  const d = rng() < 0.6 ? 1 : 2 + Math.floor(rng() * 6);
  return Rational.of(n, d);
};

const randomEnv = (
  rng: Rng,
  variables: readonly string[],
): Map<string, Rational> =>
  new Map(variables.map((name) => [name, randomValue(rng)]));

const union = (a: Node, b: Node): string[] =>
  [...new Set([...getVariables(a), ...getVariables(b)])].sort();

export type Equivalence = 'equivalent' | 'not-equivalent' | 'unknown';

/**
 * Compares two expressions by their canonical forms (see `canonicalForm`).
 *
 * @param a The first expression.
 * @param b The second expression.
 * @returns 'equivalent' or 'not-equivalent', which is exact, or `undefined`
 *   if either isn't a polynomial that `canonicalForm` handles.
 */
export const compareCanonicalForms = (
  a: Node,
  b: Node,
): 'equivalent' | 'not-equivalent' | undefined => {
  const canonicalA = canonicalForm(a);
  const canonicalB = canonicalForm(b);
  if (!canonicalA || !canonicalB) {
    return undefined;
  }
  return printCanonical(canonicalA) === printCanonical(canonicalB)
    ? 'equivalent'
    : 'not-equivalent';
};

// How many sample points `areEquivalent` wants where both sides are defined,
// how few it accepts, and how many it tries before giving up.
const WANTED_POINTS = 8;
const MIN_POINTS = 3;
const MAX_TRIES = 50;

/**
 * Whether expressions `a` and `b` are equal at every point where both are
 * defined.
 *
 * When both are polynomials (see `canonicalForm`), it compares their
 * canonical forms, which is exact.  Otherwise it evaluates both exactly at
 * random rational points:
 *
 * - Points where either side is undefined, e.g. `x = 0` for `\frac{x}{x}`
 *   and `1`, are skipped rather than counted as a mismatch.
 * - It returns 'unknown' when either side has a node it can't evaluate yet
 *   (see `evaluate`), or when too few points are defined on both sides.
 *
 * Two different polynomials agree at a random point only rarely, so 8
 * agreeing points make a false 'equivalent' very unlikely.  'not-equivalent'
 * is always right: the point where they differ proves it.
 *
 * @param a The first expression.
 * @param b The second expression.
 * @param options `seed` picks the sample points.  It defaults to 1.
 * @returns 'equivalent', 'not-equivalent' or 'unknown'.
 */
export const areEquivalent = (
  a: Node,
  b: Node,
  { seed = 1 }: Options = {},
): Equivalence => {
  const exact = compareCanonicalForms(a, b);
  if (exact) {
    return exact;
  }
  const rng = mulberry32(seed);
  const variables = union(a, b);
  return unknownIfUnsupported((): Equivalence => {
    let defined = 0;
    for (let i = 0; i < MAX_TRIES && defined < WANTED_POINTS; i++) {
      const env = randomEnv(rng, variables);
      const left = evaluate(a, env);
      const right = evaluate(b, env);
      if (left === UNDEFINED || right === UNDEFINED) {
        continue;
      }
      if (!left.equals(right)) {
        return 'not-equivalent';
      }
      defined++;
      if (variables.length === 0) {
        // Every point gives the same values.
        return 'equivalent';
      }
    }
    return defined >= MIN_POINTS ? 'equivalent' : 'unknown';
  });
};

/**
 * The real solutions of an equation in one variable, with every other
 * variable given a value:
 *
 * - 'finite': the real roots of `roots`, a square-free monic polynomial.
 * - 'all-except': every real number except the real roots of `excluded`.
 *
 * An equation with no solutions is 'finite', with a `roots` that has no real
 * roots: `1` for a contradiction such as `x + 1 = x` or one that's undefined
 * everywhere such as `\frac{x}{0} = 1`, or e.g. `x^2 + 1` for `x^2 = -1`.
 * `sameRealRoots` counts real roots rather than comparing the polynomials, so
 * any two of these are the same solution set.
 */
type SolutionSet =
  | { readonly kind: 'finite'; readonly roots: P.Poly }
  | { readonly kind: 'all-except'; readonly excluded: P.Poly };

const ONE = P.constant(Rational.ONE);

/** A square-free monic polynomial whose roots are all the given roots. */
const product = (polys: readonly P.Poly[]): P.Poly =>
  P.squareFree(
    polys.filter((p) => P.degree(p) > 0).reduce((acc, p) => P.mul(acc, p), ONE),
  );

const solutionSet = (
  equation: Semantic.types.Eq,
  variable: string,
  env: ReadonlyMap<string, Rational>,
): SolutionSet => {
  const [left, right] = equation.args.map((side) =>
    P.toRationalFunction(side, variable, env),
  );
  const undefinedAt = [...left.undefinedAt, ...right.undefinedAt];
  if (undefinedAt.some(P.isZero)) {
    // Undefined everywhere, e.g. `\frac{x}{0} = 1`.
    return { kind: 'finite', roots: ONE };
  }
  const excluded = product(undefinedAt);
  // left - right = 0 exactly where this numerator is zero, apart from the
  // excluded points: its denominator only vanishes where a division in the
  // equation does.
  const num = P.sub(P.mul(left.num, right.den), P.mul(right.num, left.den));
  if (P.isZero(num)) {
    return { kind: 'all-except', excluded };
  }
  const roots = P.squareFree(num);
  return {
    kind: 'finite',
    roots: P.monic(P.divmod(roots, P.gcd(roots, excluded)).quotient),
  };
};

/**
 * Whether two square-free polynomials have the same real roots: after taking
 * out their common factor, neither has any real roots left.
 */
const sameRealRoots = (a: P.Poly, b: P.Poly): boolean => {
  const common = P.gcd(a, b);
  return (
    P.countRealRoots(P.divmod(a, common).quotient) === 0 &&
    P.countRealRoots(P.divmod(b, common).quotient) === 0
  );
};

const sameSolutionSet = (a: SolutionSet, b: SolutionSet): boolean => {
  if (a.kind === 'finite' && b.kind === 'finite') {
    return sameRealRoots(a.roots, b.roots);
  }
  if (a.kind === 'all-except' && b.kind === 'all-except') {
    return sameRealRoots(a.excluded, b.excluded);
  }
  // A finite set and a co-finite one are never equal.
  return false;
};

export type SameSolutions = 'same' | 'different' | 'unknown';

// How many random values `haveSameSolutions` tries for the other variables
// of an equation in more than one variable.
const SAMPLES = 4;

const isEquation = (node: Node): node is Semantic.types.Eq =>
  node.type === 'Equals' && node.args.length === 2;

/**
 * Whether equations `a` and `b` have the same real solutions.  Use it to
 * check a step on an equation: a valid step can change both sides, e.g. by
 * adding the same thing to each, so comparing the sides with `areEquivalent`
 * doesn't work.
 *
 * For equations in one variable it's exact.  It writes each side as a
 * rational function, so `left - right = 0` holds where a polynomial is zero,
 * except at points where the equation is undefined.  Those are kept from
 * each division, so `2x + \frac{1}{x} = \frac{1}{x}` has no solutions even
 * though `2x = 0` has one.  It never finds the roots: it compares the two
 * polynomials with a gcd and counts the real roots that aren't shared with a
 * Sturm sequence.  So it handles polynomials of any degree, and irrational
 * roots, such as `x^2 = 2`.
 *
 * For equations in more than one variable, it picks the first variable
 * alphabetically, gives the others random rational values, and compares the
 * solutions for that variable.  It does this for 4 sets of values.  A
 * difference is always real, but 'same' could in theory miss one that only
 * shows up at other values.
 *
 * It returns 'unknown' for anything else: inequalities, systems, and nodes
 * that `evaluate` doesn't support, such as roots and absolute values, or
 * powers whose exponent isn't a constant integer.
 *
 * @param a The first equation.
 * @param b The second equation.
 * @param options `seed` picks the values of the other variables.  It
 *   defaults to 1.
 * @returns 'same', 'different' or 'unknown'.
 */
export const haveSameSolutions = (
  a: Node,
  b: Node,
  { seed = 1 }: Options = {},
): SameSolutions => {
  if (!isEquation(a) || !isEquation(b)) {
    return 'unknown';
  }
  const [variable = 'x', ...others] = union(a, b);
  const rng = mulberry32(seed);
  return unknownIfUnsupported((): SameSolutions => {
    for (let i = 0; i < (others.length > 0 ? SAMPLES : 1); i++) {
      const env = randomEnv(rng, others);
      if (
        !sameSolutionSet(
          solutionSet(a, variable, env),
          solutionSet(b, variable, env),
        )
      ) {
        return 'different';
      }
    }
    return 'same';
  });
};
