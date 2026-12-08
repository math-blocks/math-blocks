import * as Semantic from '@math-blocks/semantic';

import { checkStep } from './check-step';
import type { UnsolvedReason } from './check-step';

const { NodeType } = Semantic;

type Node = Semantic.types.Node;

/**
 * A form that a step can have to count as the answer.
 *
 * - `'simplified-number'`: a single number, such as `\frac{5}{2}` or `2.5`.
 *   A number that isn't in simplest form, such as `\frac{10}{4}`, still
 *   needs simplifying.
 * - `'standard-form-polynomial'`: a sum of monomials with like terms
 *   combined, in descending order of degree, such as `x^2 + 5x + 6`. Each
 *   monomial is an optional number followed by variables, each raised to a
 *   whole-number power. Uncombined like terms, such as `x^2 + 3x + 2x + 6`,
 *   or a coefficient that isn't in simplest form, such as `x^2 + 1x` or
 *   `2 \cdot 3x`, still need simplifying. Terms in another order, such as
 *   `6 + 5x + x^2`, aren't the answer.
 * - `'product-of-binomials'`: two or more binomials multiplied together, in
 *   any order, with an optional number in front, such as `(x + 2)(x - 5)`
 *   or `-2(x + 2)(x - 5)`. A binomial is a sum of two unlike monomials, such
 *   as `x + 2` or `3x - y`.
 * - `'power-of-binomial'`: a binomial raised to a whole-number power of 2 or
 *   more, with an optional number in front, such as `(x - 4)^2`.
 */
export type AnswerForm =
  | 'simplified-number'
  | 'standard-form-polynomial'
  | 'product-of-binomials'
  | 'power-of-binomial';

/**
 * A problem that asks a student to rewrite an expression, as opposed to
 * solving an equation.
 *
 * `answerForms` lists the forms that count as the answer. It defaults to
 * `['simplified-number']` for `'evaluate'`, `['standard-form-polynomial']`
 * for `'expand'`, and `['product-of-binomials', 'power-of-binomial']` for
 * `'factor'`.
 */
export type ExpressionProblem =
  | {
      /**
       * Evaluate an expression for the given values, such as `8a - 1 + 0.5b`
       * when `a = 1/4` and `b = 10`.
       */
      readonly kind: 'evaluate';
      /** The value of each variable, by name. */
      readonly values: Readonly<Record<string, Node>>;
      readonly answerForms?: readonly AnswerForm[];
    }
  | {
      /** Expand an expression, such as `(x + 2)(x + 3)`. */
      readonly kind: 'expand';
      readonly answerForms?: readonly AnswerForm[];
    }
  | {
      /** Factor an expression, such as `x^2 - 3x - 10`. */
      readonly kind: 'factor';
      readonly answerForms?: readonly AnswerForm[];
    };

/**
 * Whether a correct step is the answer:
 *
 * - `'final'`: it's in one of the problem's answer forms and fully
 *   simplified, so the problem is finished.
 * - `'needs-simplifying'`: it's in one of the answer forms, but still needs
 *   simplifying, such as `\frac{10}{4}` or `x^2 + 3x + 2x + 6`.
 * - `'none'`: it isn't in any of the answer forms, so there's work left.
 */
export type AnswerStatus = 'final' | 'needs-simplifying' | 'none';

export type CheckExpressionStepResult =
  | {
      /** `next` is a valid step from `prev`. */
      readonly status: 'correct';
      readonly answer: AnswerStatus;
      /**
       * For an `'evaluate'` problem, the variables that have values but that
       * `next` hasn't substituted yet, in alphabetical order, such as `['d']`
       * for `5(1/5) + (1/5)d` when `c = 1/5` and `d = 15`. It's empty once
       * every value is in. Other kinds of problem leave it out.
       */
      readonly unsubstituted?: readonly string[];
    }
  | {
      /** `next` isn't a valid step from `prev`. */
      readonly status: 'incorrect';
    }
  | ({
      /** The steps couldn't be compared, so we can't tell. */
      readonly status: 'unknown';
    } & UnsolvedReason);

const DEFAULT_ANSWER_FORMS: Readonly<
  Record<ExpressionProblem['kind'], readonly AnswerForm[]>
> = {
  evaluate: ['simplified-number'],
  expand: ['standard-form-polynomial'],
  factor: ['product-of-binomials', 'power-of-binomial'],
};

type Value = ReturnType<typeof Semantic.util.evalNode>;

/**
 * A key that tells variables apart, including by their subscript, so `c`,
 * `c_1` and `c_n` are three different variables. Returns `undefined` for a
 * subscript other than a number or a single letter, such as `c_{n+1}`.
 */
const variableKey = (n: Semantic.types.Identifier): string | undefined => {
  const sub = n.subscript;
  if (!sub) {
    return n.name;
  }
  if (sub.type === NodeType.Number) {
    return `${n.name}_${sub.value}`;
  }
  if (sub.type === NodeType.Identifier && !sub.subscript) {
    return `${n.name}_${sub.name}`;
  }
  return undefined;
};

/**
 * The keys of the variables in `node`, as `variableKey` gives them. A
 * variable whose subscript has no key is listed by its name, so that the
 * node still counts as having variables.
 */
const getVariableNames = (node: Node): Set<string> => {
  const names = new Set<string>();
  Semantic.util.traverse(node, {
    exit: (n) => {
      if (n.type === NodeType.Identifier) {
        names.add(variableKey(n) ?? n.name);
      }
    },
  });
  return names;
};

const evalNumber = (node: Node): Value | undefined => {
  try {
    return Semantic.util.evalNode(node);
  } catch {
    // evalNode throws on anything that isn't a number.
    return undefined;
  }
};

/**
 * Whether `n` is a variable that has a value. A variable with a subscript,
 * such as `a_1`, is a different variable from `a`, so it never has `a`'s
 * value.
 */
const hasValue = (
  n: Node,
  values: Readonly<Record<string, Node>>,
): n is Semantic.types.Identifier =>
  n.type === NodeType.Identifier &&
  !n.subscript &&
  Object.hasOwn(values, n.name);

/** The names of the variables in `node` that have values. */
const getNamesWithValues = (
  node: Node,
  values: Readonly<Record<string, Node>>,
): Set<string> => {
  const names = new Set<string>();
  Semantic.util.traverse(node, {
    exit: (n) => {
      if (hasValue(n, values)) {
        names.add(n.name);
      }
    },
  });
  return names;
};

const substitute = (node: Node, values: Readonly<Record<string, Node>>): Node =>
  Semantic.util.traverse(node, {
    exit: (n) => (hasValue(n, values) ? values[n.name] : undefined),
  });

// Powers above this are left to the solver, to keep the numbers small.
const MAX_EXPONENT = 12;

class Unsupported extends Error {}

class DivisionByZero extends Error {}

/**
 * An exact rational number, `n / d` in lowest terms with `d > 0`. It uses
 * `bigint`s, since the products in an expanded polynomial quickly pass
 * `Number.MAX_SAFE_INTEGER`, where `fraction.js`'s floating-point numerators
 * and denominators would lose precision.
 */
type Rational = { readonly n: bigint; readonly d: bigint };

const ZERO = BigInt(0);
const ONE = BigInt(1);

const gcd = (a: bigint, b: bigint): bigint => {
  let x = a < ZERO ? -a : a;
  let y = b < ZERO ? -b : b;
  while (y !== ZERO) {
    [x, y] = [y, x % y];
  }
  return x;
};

const rational = (n: bigint, d: bigint): Rational => {
  if (d === ZERO) {
    throw new DivisionByZero();
  }
  const sign = d < ZERO ? -ONE : ONE;
  const g = gcd(n, d) || ONE;
  return { n: (sign * n) / g, d: (sign * d) / g };
};

/** Reads a number as written, such as `12` or `0.25`. */
const parseNumber = (value: string): Rational => {
  const match = /^([0-9]*)(?:\.([0-9]*))?$/.exec(value);
  if (!match) {
    throw new Unsupported();
  }
  const [, whole, decimals = ''] = match;
  return rational(
    BigInt(whole + decimals || '0'),
    BigInt(10) ** BigInt(decimals.length),
  );
};

const add = (a: Rational, b: Rational): Rational =>
  rational(a.n * b.d + b.n * a.d, a.d * b.d);

const mul = (a: Rational, b: Rational): Rational =>
  rational(a.n * b.n, a.d * b.d);

const div = (a: Rational, b: Rational): Rational =>
  rational(a.n * b.d, a.d * b.n);

const pow = (base: Rational, exp: number): Rational => {
  let result = rational(ONE, ONE);
  for (let i = 0; i < Math.abs(exp); i++) {
    result = mul(result, base);
  }
  return exp < 0 ? div(rational(ONE, ONE), result) : result;
};

/**
 * Evaluates `node` exactly, with each variable replaced by its value in
 * `point`. Throws `Unsupported` for anything other than the four operations
 * and whole-number powers, and `DivisionByZero` when dividing by zero.
 */
const evalAt = (node: Node, point: ReadonlyMap<string, Rational>): Rational => {
  switch (node.type) {
    case NodeType.Number:
      return parseNumber(node.value);
    case NodeType.Identifier: {
      const key = variableKey(node);
      const value = key === undefined ? undefined : point.get(key);
      if (!value) {
        throw new Unsupported();
      }
      return value;
    }
    case NodeType.Neg: {
      const value = evalAt(node.arg, point);
      return { n: -value.n, d: value.d };
    }
    case NodeType.Add:
      return node.args
        .slice(1)
        .reduce(
          (sum, arg) => add(sum, evalAt(arg, point)),
          evalAt(node.args[0], point),
        );
    case NodeType.Mul:
      return node.args
        .slice(1)
        .reduce(
          (product, arg) => mul(product, evalAt(arg, point)),
          evalAt(node.args[0], point),
        );
    case NodeType.Div:
      return div(evalAt(node.args[0], point), evalAt(node.args[1], point));
    case NodeType.Power: {
      const exp = evalNumber(node.exp);
      if (exp?.d !== 1 || exp.n > MAX_EXPONENT) {
        throw new Unsupported();
      }
      return pow(evalAt(node.base, point), exp.s * exp.n);
    }
    default:
      throw new Unsupported();
  }
};

/**
 * A small seeded random number generator (mulberry32), so that the points
 * we compare expressions at are the same on every run.
 */
const makeRandom = (seed: number): (() => number) => {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

const POINTS = 8;
const MIN_POINTS = 4;

/**
 * Whether `a` and `b` are equal for every value of their variables, by
 * comparing their exact values at several random rational points. Two
 * different polynomials can only agree at a handful of points, so agreeing
 * at all of them means they're the same. Points where either side divides
 * by zero are skipped. Returns `undefined` when the expressions use
 * something `evalAt` can't evaluate, or too many points were skipped.
 */
const equalAtRandomPoints = (a: Node, b: Node): boolean | undefined => {
  const names = [...new Set([...getVariableNames(a), ...getVariableNames(b)])];
  const random = makeRandom(0x5eed);
  const randomValue = (): Rational => {
    const numerator = Math.floor(random() * 19) - 9 || 10;
    const denominator = Math.floor(random() * 5) + 1;
    return rational(BigInt(numerator), BigInt(denominator));
  };

  let compared = 0;
  for (let i = 0; i < POINTS; i++) {
    const point = new Map(names.map((name) => [name, randomValue()]));
    let aValue: Rational;
    let bValue: Rational;
    try {
      aValue = evalAt(a, point);
      bValue = evalAt(b, point);
    } catch (e) {
      if (e instanceof DivisionByZero) {
        continue;
      }
      if (e instanceof Unsupported) {
        return undefined;
      }
      throw e;
    }
    if (aValue.n !== bValue.n || aValue.d !== bValue.d) {
      return false;
    }
    compared++;
  }
  return compared >= MIN_POINTS ? true : undefined;
};

/**
 * Whether `a` and `b` are equivalent expressions. Falls back to `checkStep`,
 * which simplifies both with the solver, for expressions that can't be
 * compared at random points.
 */
const compareExpressions = (
  a: Node,
  b: Node,
): CheckExpressionStepResult | 'equivalent' => {
  const equal = equalAtRandomPoints(a, b);
  if (equal !== undefined) {
    return equal ? 'equivalent' : { status: 'incorrect' };
  }
  const result = checkStep(a, b);
  switch (result.status) {
    case 'equivalent':
      return 'equivalent';
    case 'not-equivalent':
      return { status: 'incorrect' };
    default:
      return result;
  }
};

type Monomial = {
  /** The monomial's variables and their powers, such as `x^2 y`. */
  readonly key: string;
  readonly degree: number;
  /**
   * Whether the coefficient and powers are in simplest form: at most one
   * number, which is simplified and not 1 or 0, and each variable once,
   * with a power of 2 or more if it has one.
   */
  readonly simplified: boolean;
};

const isNumberNode = (node: Node): boolean =>
  getVariableNames(node).size === 0 && evalNumber(node) !== undefined;

/**
 * Returns the factors of `node`, including those of nested products, such
 * as `2`, `3` and `x` for `2 \cdot 3x`.
 */
const flattenFactors = (node: Node): Node[] =>
  node.type === NodeType.Mul ? node.args.flatMap(flattenFactors) : [node];

/**
 * Reads `node` as a monomial, such as `5`, `-x`, `3x^2 y` or `1/2 x`, or
 * returns `undefined` if it isn't one.
 */
const toMonomial = (node: Node): Monomial | undefined => {
  if (node.type === NodeType.Neg) {
    const monomial = toMonomial(node.arg);
    // `--x` needs simplifying.
    return (
      monomial && {
        ...monomial,
        simplified: monomial.simplified && node.arg.type !== NodeType.Neg,
      }
    );
  }

  const numbers: Node[] = [];
  const powers = new Map<string, number>();
  let simplified = true;
  for (const factor of flattenFactors(node)) {
    if (isNumberNode(factor)) {
      numbers.push(factor);
      continue;
    }
    let name: string | undefined;
    let exp = 1;
    if (factor.type === NodeType.Identifier) {
      name = variableKey(factor);
    } else if (
      factor.type === NodeType.Power &&
      factor.base.type === NodeType.Identifier &&
      factor.exp.type === NodeType.Number &&
      /^[0-9]+$/.test(factor.exp.value)
    ) {
      name = variableKey(factor.base);
      exp = Number(factor.exp.value);
      if (exp < 2) {
        // `x^1` and `x^0` need simplifying.
        simplified = false;
      }
    }
    if (name === undefined) {
      return undefined;
    }
    if (powers.has(name)) {
      // `x \cdot x` needs simplifying.
      simplified = false;
    }
    powers.set(name, (powers.get(name) ?? 0) + exp);
  }

  if (numbers.length > 1) {
    simplified = false;
  } else if (numbers.length === 1) {
    const [coefficient] = numbers;
    const value = evalNumber(coefficient);
    const isOneOrZero =
      value !== undefined && (value.equals(1) || value.equals(0));
    if (
      !Semantic.util.isSimplifiedNumber(coefficient) ||
      // A negative goes in front of the whole monomial, as in `-2x`.
      coefficient.type === NodeType.Neg ||
      (powers.size > 0 && isOneOrZero)
    ) {
      simplified = false;
    }
  }

  const names = [...powers.keys()].sort();
  return {
    key: names.map((name) => `${name}^${powers.get(name)}`).join(' '),
    degree: names.reduce((sum, name) => sum + (powers.get(name) ?? 0), 0),
    simplified,
  };
};

const best = (statuses: readonly AnswerStatus[]): AnswerStatus =>
  statuses.includes('final')
    ? 'final'
    : statuses.includes('needs-simplifying')
      ? 'needs-simplifying'
      : 'none';

const checkSimplifiedNumber = (node: Node): AnswerStatus => {
  if (!isNumberNode(node)) {
    return 'none';
  }
  return Semantic.util.isSimplifiedNumber(node) ? 'final' : 'needs-simplifying';
};

/**
 * Whether a term after the first is a negative added on, as in `x + -2`,
 * which should be written as subtraction, `x - 2`.
 */
const hasAddedNegative = (node: Node): boolean =>
  Semantic.util
    .getTerms(node)
    .some((term, i) => i > 0 && Semantic.util.isNegative(term));

const checkStandardFormPolynomial = (node: Node): AnswerStatus => {
  const monomials: Monomial[] = [];
  for (const term of Semantic.util.getTerms(node)) {
    const monomial = toMonomial(term);
    if (!monomial) {
      return 'none';
    }
    monomials.push(monomial);
  }
  const keys = new Set(monomials.map((m) => m.key));
  if (
    keys.size < monomials.length ||
    monomials.some((m) => !m.simplified) ||
    hasAddedNegative(node) ||
    // A constant term of 0, as in `x^2 + 0`.
    (monomials.length > 1 &&
      Semantic.util
        .getTerms(node)
        .some((term) => isNumberNode(term) && evalNumber(term)?.equals(0)))
  ) {
    return 'needs-simplifying';
  }
  const ordered = monomials.every(
    (m, i) => i === 0 || monomials[i - 1].degree >= m.degree,
  );
  return ordered ? 'final' : 'none';
};

/** Reads `node` as a binomial, such as `x + 2` or `3x - y`. */
const checkBinomial = (node: Node): AnswerStatus => {
  if (node.type !== NodeType.Add || node.args.length !== 2) {
    return 'none';
  }
  const monomials = node.args.map(toMonomial);
  const [a, b] = monomials;
  if (!a || !b || a.key === b.key) {
    return 'none';
  }
  return a.simplified && b.simplified && !hasAddedNegative(node)
    ? 'final'
    : 'needs-simplifying';
};

/**
 * Splits `node` into an optional number in front and its other factors, so
 * that `-2(x + 2)(x - 5)` gives `[-2]` and `[x + 2, x - 5]`. Returns
 * whether the numbers are simplified: at most one, simplified and not 1.
 */
const splitCoefficient = (
  node: Node,
): { readonly factors: Node[]; readonly simplified: boolean } => {
  const inner = node.type === NodeType.Neg ? node.arg : node;
  const factors = Semantic.util.getFactors(inner);
  const numbers = factors.filter(isNumberNode);
  const others = factors.filter((f) => !isNumberNode(f));
  const simplified =
    numbers.length === 0 ||
    (numbers.length === 1 &&
      Semantic.util.isSimplifiedNumber(numbers[0]) &&
      numbers[0].type !== NodeType.Neg &&
      !evalNumber(numbers[0])?.equals(1));
  return {
    factors: others,
    simplified: simplified && inner.type !== NodeType.Neg,
  };
};

const checkProductOfBinomials = (node: Node): AnswerStatus => {
  const { factors, simplified } = splitCoefficient(node);
  if (factors.length < 2) {
    return 'none';
  }
  const statuses = factors.map(checkBinomial);
  if (statuses.includes('none')) {
    return 'none';
  }
  return simplified && statuses.every((s) => s === 'final')
    ? 'final'
    : 'needs-simplifying';
};

const checkPowerOfBinomial = (node: Node): AnswerStatus => {
  const { factors, simplified } = splitCoefficient(node);
  if (factors.length !== 1) {
    return 'none';
  }
  const [power] = factors;
  if (
    power.type !== NodeType.Power ||
    power.exp.type !== NodeType.Number ||
    !/^[0-9]+$/.test(power.exp.value) ||
    Number(power.exp.value) < 2
  ) {
    return 'none';
  }
  const status = checkBinomial(power.base);
  if (status === 'none') {
    return 'none';
  }
  return simplified && status === 'final' ? 'final' : 'needs-simplifying';
};

const ANSWER_FORM_CHECKS: Readonly<
  Record<AnswerForm, (node: Node) => AnswerStatus>
> = {
  'simplified-number': checkSimplifiedNumber,
  'standard-form-polynomial': checkStandardFormPolynomial,
  'product-of-binomials': checkProductOfBinomials,
  'power-of-binomial': checkPowerOfBinomial,
};

/**
 * Says whether `node` is in one of `answerForms`, and if so, whether it's
 * fully simplified. It doesn't check that `node` has the right value: use
 * `checkExpressionStep` for that.
 */
export const getAnswerStatus = (
  node: Node,
  answerForms: readonly AnswerForm[],
): AnswerStatus =>
  best(answerForms.map((form) => ANSWER_FORM_CHECKS[form](node)));

/**
 * Checks whether `next` is a valid step from `prev` in an expression problem,
 * and whether it's the answer.
 *
 * - **Evaluate:** `next` is correct when it equals `prev` once `prev` has
 *   the values that `next` put in. A variable counts as put in when it's in
 *   `prev` and has a value, but isn't in `next`. So substituting some or all
 *   of the values is correct, but replacing a variable in only some of the
 *   places it appears isn't: `0.5b + b -> 5 + b` is incorrect even though
 *   both sides are 15 when `b = 10`.
 * - **Expand** and **factor:** `next` is correct when it's equivalent to
 *   `prev`, that is, equal for every value of the variables.
 *
 * Expressions are compared by their exact values at several random rational
 * points, so the order of terms and factors and how they're written don't
 * matter. Expressions with something other than the four operations and
 * whole-number powers, such as roots, are compared with the solver instead,
 * like `checkStep`, which can come back `'unknown'`.
 */
export const checkExpressionStep = (
  problem: ExpressionProblem,
  prev: Node,
  next: Node,
): CheckExpressionStepResult => {
  let expected = prev;
  let unsubstituted: string[] | undefined;
  if (problem.kind === 'evaluate') {
    const { values } = problem;
    const nextNames = getNamesWithValues(next, values);
    const putIn: Record<string, Node> = {};
    for (const name of getNamesWithValues(prev, values)) {
      if (!nextNames.has(name)) {
        putIn[name] = values[name];
      }
    }
    expected = substitute(prev, putIn);
    unsubstituted = [...nextNames].sort();
  }

  const comparison = compareExpressions(expected, next);
  if (comparison !== 'equivalent') {
    return comparison;
  }
  const answer = getAnswerStatus(
    next,
    problem.answerForms ?? DEFAULT_ANSWER_FORMS[problem.kind],
  );
  return unsubstituted
    ? { status: 'correct', answer, unsubstituted }
    : { status: 'correct', answer };
};
