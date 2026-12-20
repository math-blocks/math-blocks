/**
 * Checks that two expressions, or two equations, mean the same thing.  The
 * test harnesses use these to check the solver's steps, and the tutor will
 * use them to check a student's.  Neither check uses the solver itself, so a
 * bug in a solver strategy can't hide a bug in the step it produced.
 */
import * as Semantic from '@math-blocks/semantic';

import {
  evaluate,
  getVariables,
  UNDEFINED,
  unknownIfUnsupported,
  ExponentTooLargeError,
} from './evaluate';
import { canonicalForm, printCanonical } from './canonical';
import { close, evaluateNumeric, isTranscendental } from './numeric';
import * as P from './poly';
import { mulberry32, type Rng } from './prng';
import { Rational } from './rational';

type Node = Semantic.types.Node;

export type Options = {
  /** Seeds the random sample points, so that results are reproducible. */
  readonly seed?: number;
};

export type EquivalenceOptions = Options & {
  /**
   * Restrictions on the second expression, such as `x \neq 0`: it only
   * counts as defined where they all hold.  A step that cancels a factor
   * gives these (see `Step.restrictions`), so that `\frac{x}{x}` and `1`
   * with `x \neq 0` are 'equivalent'.
   */
  readonly restrictions?: readonly Semantic.types.Neq[];
};

/**
 * `node`, made undefined wherever one of `restrictions` fails: `l \neq r`
 * adds `\frac{0}{l - r}`, which is 0 where `l \neq r` and undefined where
 * `l = r`.  Every check below handles division, so none needs to know about
 * restrictions.
 */
const restrict = (
  node: Node,
  restrictions: readonly Semantic.types.Neq[],
): Node => {
  const { builders } = Semantic;
  const zero = builders.number('0');
  // `a \neq b \neq c` says that `a \neq b` and `b \neq c`.
  const guards = restrictions.flatMap(({ args }) =>
    args
      .slice(1)
      .map((right, i) =>
        builders.div(
          zero,
          Semantic.util.deepEquals(right, zero)
            ? args[i]
            : builders.add([args[i], builders.neg(right, true)]),
        ),
      ),
  );
  return guards.length > 0 ? builders.add([node, ...guards]) : node;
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

export type Equivalence =
  | 'equivalent'
  | 'not-equivalent'
  | 'different-domain'
  | 'unknown';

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
 * Whether expressions `a` and `b` have the same domain and are equal at
 * every point in it.
 *
 * - When both are polynomials (see `canonicalForm`), it compares their
 *   canonical forms, which is exact.  Polynomials are defined everywhere,
 *   so their domains are the same.
 * - Otherwise it evaluates both exactly at random rational points.  Points
 *   where either side is undefined are skipped, since a value there can't
 *   be compared, and so are points where an exponent is too large to
 *   compute.
 * - Then it compares the domains exactly: where each side divides by zero
 *   or raises zero to a negative power.  If they differ, it returns
 *   'different-domain'.  So `\frac{x}{x}` and `1` are 'different-domain',
 *   because only one is defined at `x = 0`, while `\frac{x}{x}` and
 *   `\frac{2x}{2x}` are 'equivalent'.  Cancelling a factor gives this unless
 *   the step's `restrictions` are passed in: `\frac{x}{x}` and `1` with `x
 *   \neq 0` are 'equivalent'.  See `sameDomain`.  Without
 *   variables there's no domain to restrict, so `\frac{1}{0}` and `1` are
 *   'not-equivalent' instead.
 * - It returns 'unknown' when either side has a node it can't handle yet
 *   (see `evaluate` and `P.toRationalFunction`), or when too few points are
 *   defined on both sides and the domains match.
 *
 * Expressions with trig functions or `\pi` can't be evaluated exactly, so
 * they're compared in floating point instead (see `areEquivalentNumerically`).
 *
 * Two different polynomials agree at a random point only rarely, so 8
 * agreeing points make a false 'equivalent' very unlikely.  'not-equivalent'
 * is always right: the point where they differ proves it.
 * 'different-domain' is always right too: it's exact for one variable, and
 * with more it found values where the domains differ.
 *
 * @param a The first expression.
 * @param b The second expression.
 * @param options `seed` picks the sample points.  It defaults to 1.
 *   `restrictions` limit the domain of `b`, e.g. to check a step that
 *   cancels a factor.
 * @returns 'equivalent', 'not-equivalent', 'different-domain' or 'unknown'.
 */
export const areEquivalent = (
  a: Node,
  unrestricted: Node,
  { seed = 1, restrictions = [] }: EquivalenceOptions = {},
): Equivalence => {
  const b = restrict(unrestricted, restrictions);
  const exact = compareCanonicalForms(a, b);
  if (exact) {
    return exact;
  }
  const variables = union(a, b);
  const result = compareValues(a, b, variables, mulberry32(seed));
  // Without variables, each side is a number or undefined, so there's no
  // domain to restrict: `\frac{1}{0}` and `1` are different numbers.
  return variables.length === 0 && result === 'different-domain'
    ? 'not-equivalent'
    : result;
};

/**
 * `areEquivalent` after the canonical forms: compares the values of `a` and
 * `b` at sample points, and then their domains.
 */
const compareValues = (
  a: Node,
  b: Node,
  variables: readonly string[],
  rng: Rng,
): Equivalence => {
  if (isTranscendental(a) || isTranscendental(b)) {
    return unknownIfUnsupported(() =>
      areEquivalentNumerically(a, b, variables, rng),
    );
  }
  return unknownIfUnsupported((): Equivalence => {
    let defined = 0;
    for (let i = 0; i < MAX_TRIES && defined < WANTED_POINTS; i++) {
      const env = randomEnv(rng, variables);
      let left, right;
      try {
        left = evaluate(a, env);
        right = evaluate(b, env);
      } catch (e) {
        if (e instanceof ExponentTooLargeError) {
          // E.g. `x^{nm}` at `n = 20, m = 30`.  Smaller values may work.
          continue;
        }
        throw e;
      }
      if (left === UNDEFINED || right === UNDEFINED) {
        continue;
      }
      if (!left.equals(right)) {
        return 'not-equivalent';
      }
      defined++;
      if (variables.length === 0) {
        // Every point gives the same values.
        break;
      }
    }
    if (!sameDomain(a, b, variables, rng)) {
      return 'different-domain';
    }
    return defined >= MIN_POINTS || (variables.length === 0 && defined > 0)
      ? 'equivalent'
      : 'unknown';
  });
};

/**
 * A random real for a sample point in `areEquivalentNumerically`: half of
 * them in `(-1, 1)`, where the inverse sine and cosine are defined, and the
 * rest in `(-10, 10)`, which spans a few periods of the trig functions.
 */
const randomReal = (rng: Rng): number =>
  rng() < 0.5 ? rng() * 2 - 1 : rng() * 20 - 10;

/**
 * Values where trig expressions are often undefined or special: multiples
 * of `\frac{\pi}{6}` and `\frac{\pi}{4}`, and `0`, `\pm\frac{1}{2}` and
 * `\pm 1`.  Random points almost never land on a pole, such as `\tan x` at
 * `\frac{\pi}{2}`, so these are tried as well to compare domains.
 */
const SPECIAL_VALUES: readonly number[] = [
  0,
  ...[
    1 / 2,
    1,
    ...[1, 2, 3, 4, 6, 8, 9, 12].map((n) => (n * Math.PI) / 6),
  ].flatMap((v) => [v, -v]),
  ...[1, 3, 5, 7].map((n) => (n * Math.PI) / 4).flatMap((v) => [v, -v]),
];

/**
 * `areEquivalent` for expressions with trig functions or `\pi`.  It
 * evaluates both sides in floating point (see `evaluateNumeric`) at random
 * points, and then at each of `SPECIAL_VALUES` for each variable, with the
 * other variables random.
 *
 * - 'not-equivalent' if the values differ at a point where both are defined,
 *   by more than rounding (see `close`).
 * - Otherwise 'different-domain' if one side is defined at a point where the
 *   other isn't, e.g. `\frac{\sin x}{\sin x}` and `1` at `x = 0`.  A
 *   difference only at points other than those tried, such as `\frac{\sin
 *   x}{\sin x - \sin 1}` at `x = 1`, is missed.
 * - Otherwise 'equivalent' if enough points are defined on both sides, and
 *   'unknown' if not.
 *
 * @throws UnsupportedError when `evaluateNumeric` does.
 */
const areEquivalentNumerically = (
  a: Node,
  b: Node,
  variables: readonly string[],
  rng: Rng,
): Equivalence => {
  let defined = 0;
  let domainsDiffer = false;
  /** Whether the two sides differ at `env`. */
  const differAt = (env: ReadonlyMap<string, number>): boolean => {
    const left = evaluateNumeric(a, env);
    const right = evaluateNumeric(b, env);
    if (left === UNDEFINED || right === UNDEFINED) {
      domainsDiffer ||= left !== right;
      return false;
    }
    defined++;
    return !close(left, right);
  };
  const randomPoint = (names: readonly string[]): Map<string, number> =>
    new Map(names.map((name) => [name, randomReal(rng)]));

  for (let i = 0; i < MAX_TRIES && defined < WANTED_POINTS; i++) {
    if (differAt(randomPoint(variables))) {
      return 'not-equivalent';
    }
    if (variables.length === 0) {
      // Every point gives the same values.
      break;
    }
  }
  for (const variable of variables) {
    const others = variables.filter((v) => v !== variable);
    for (const value of SPECIAL_VALUES) {
      const env = randomPoint(others).set(variable, value);
      if (differAt(env)) {
        return 'not-equivalent';
      }
    }
  }
  if (domainsDiffer) {
    return 'different-domain';
  }
  return defined >= MIN_POINTS || (variables.length === 0 && defined > 0)
    ? 'equivalent'
    : 'unknown';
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

// How many sets of random values `sameDomain` and `haveSameSolutions` try
// for the other variables when there's more than one.
const SAMPLES = 4;

/**
 * Whether `a` and `b` are undefined at the same real points.
 *
 * It takes each variable in turn and gives the others random values, 4
 * times each, then compares the points where each side is undefined (see
 * `P.undefinedAt`) with `sameRealRoots`.  So it's exact for one variable.
 * With more, a difference that only shows up at other values of the other
 * variables could in theory be missed, but a difference it finds is always
 * real.
 *
 * Domains here only come from division and negative powers, because those
 * are the only ways to be undefined that `evaluate` supports.  Roots, such
 * as `\sqrt{5 - x}`, throw `UnsupportedError` for now.
 *
 * @param a The first expression.
 * @param b The second expression.
 * @param variables Every variable in `a` and `b`.
 * @param rng Picks the values of the other variables.
 * @returns Whether the domains are the same.
 * @throws UnsupportedError when `P.undefinedAt` does.
 */
const sameDomain = (
  a: Node,
  b: Node,
  variables: readonly string[],
  rng: Rng,
): boolean => {
  const domain = (
    node: Node,
    variable: string,
    env: ReadonlyMap<string, Rational>,
  ): P.Poly | 'nowhere' => {
    const poly = P.undefinedAt(node, variable, env);
    return P.isZero(poly) ? 'nowhere' : P.squareFree(poly);
  };
  // With no variables, any name works: every polynomial is a constant.
  for (const variable of variables.length > 0 ? variables : ['x']) {
    const others = variables.filter((v) => v !== variable);
    for (let i = 0; i < (others.length > 0 ? SAMPLES : 1); i++) {
      const env = randomEnv(rng, others);
      const left = domain(a, variable, env);
      const right = domain(b, variable, env);
      if (left === 'nowhere' || right === 'nowhere') {
        if (left !== right) {
          return false;
        }
      } else if (!sameRealRoots(left, right)) {
        return false;
      }
    }
  }
  return true;
};

export type SameSolutions = 'same' | 'different' | 'unknown';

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
 *   defaults to 1.  `restrictions` limit the solutions of `b`, e.g. to
 *   check a step that cancels a factor.
 * @returns 'same', 'different' or 'unknown'.
 */
export const haveSameSolutions = (
  a: Node,
  unrestricted: Node,
  { seed = 1, restrictions = [] }: EquivalenceOptions = {},
): SameSolutions => {
  const b =
    isEquation(unrestricted) && restrictions.length > 0
      ? Semantic.builders.eq([
          restrict(unrestricted.args[0], restrictions),
          unrestricted.args[1],
        ])
      : unrestricted;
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
