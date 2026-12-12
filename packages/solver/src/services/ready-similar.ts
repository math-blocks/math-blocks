import * as Semantic from '@math-blocks/semantic';

import { canonicalForm } from '../oracle/canonical';
import { Rational } from '../oracle/rational';
import { getSimplifyStepsStrategy } from '../simplify/simplify';

import { nextStep } from './next-steps';

type Node = Semantic.types.Node;

const { NodeType } = Semantic;

const B0 = BigInt(0);
const B1 = BigInt(1);

// Fields that never make two nodes different: where a node came from, and
// how a product was written (`2x` or `2 \cdot x`). Whether a negative term
// of a sum is written as a subtraction depends on where it is in the sum, so
// `Add` ignores that too (see `orderKey`).
const IGNORED_FIELDS: ReadonlySet<string> = new Set([
  'id',
  'loc',
  'source',
  'implicit',
]);

// Relations whose sides can be swapped, and the relation each becomes.
const SWAPPED: Readonly<Record<string, string>> = {
  [NodeType.Equals]: NodeType.Equals,
  [NodeType.NotEquals]: NodeType.NotEquals,
  [NodeType.LessThan]: NodeType.GreaterThan,
  [NodeType.LessThanOrEquals]: NodeType.GreaterThanOrEquals,
  [NodeType.GreaterThan]: NodeType.LessThan,
  [NodeType.GreaterThanOrEquals]: NodeType.LessThanOrEquals,
};

// The args of `node`, with any arg of the same type (a sum in a sum, or a
// product in a product, ignoring parentheses) spliced in.
const flatArgs = (node: Node & { args: readonly Node[] }): Node[] =>
  node.args.flatMap((arg) => {
    const inner = arg.type === NodeType.Parens ? arg.arg : arg;
    return inner.type === node.type
      ? flatArgs(inner as Node & { args: readonly Node[] })
      : [arg];
  });

const sortedKeys = (nodes: readonly Node[]): string =>
  nodes.map(orderKey).sort().join(',');

/**
 * A key for `node` that's the same for two nodes exactly when they're
 * `similar`: the same apart from the order of terms and factors, the
 * grouping of sums and products, parentheses, how a product or a
 * subtraction is written, and which side of a relation is which.
 *
 * @param node An expression or relation.
 * @returns The key.
 */
export const orderKey = (node: Node): string => {
  switch (node.type) {
    case NodeType.Parens:
      return orderKey(node.arg);
    case NodeType.Add:
      // `x - 3` and `-3 + x` have the same terms in another order.
      return `Add(${sortedKeys(
        flatArgs(node).map((term) =>
          term.type === NodeType.Neg && term.subtraction
            ? { ...term, subtraction: false }
            : term,
        ),
      )})`;
    case NodeType.Mul:
      return `Mul(${sortedKeys(flatArgs(node))})`;
    default:
      break;
  }
  if (node.type in SWAPPED && 'args' in node && node.args.length === 2) {
    const [left, right] = node.args.map(orderKey);
    const swapped = SWAPPED[node.type];
    // Write `a > b` as `b < a`, and put the sides of `=` in order.
    const forward = `${node.type}(${left},${right})`;
    const backward = `${swapped}(${right},${left})`;
    return forward < backward ? forward : backward;
  }
  const fields = Object.entries(node)
    .filter(([key, value]) => !IGNORED_FIELDS.has(key) && value !== undefined)
    .map(([key, value]) => {
      if (Array.isArray(value)) {
        return `${key}:[${(value as Node[]).map(orderKey).join(',')}]`;
      }
      if (typeof value === 'object' && value !== null && 'type' in value) {
        return `${key}:${orderKey(value as Node)}`;
      }
      return `${key}:${JSON.stringify(value)}`;
    });
  return `{${fields.join(';')}}`;
};

/**
 * Whether `a` and `b` are the same apart from trivial differences: the order
 * of terms (`3 + 2x` and `2x + 3`) and factors (`x \cdot 2` and `2x`), how
 * sums and products are grouped, parentheses, how a product or subtraction is
 * written (`x - 3` and `-3 + x`), and which side of a relation is which
 * (`x = 4` and `4 = x`, `x < 4` and `4 > x`).
 *
 * It only reorders, it doesn't expand or evaluate, so `2(x + 1)` and
 * `2x + 2` are equivalent but not similar, and so are `2 + 3` and `5`. Use
 * `areEquivalent` for equivalence.
 *
 * @param a An expression or relation.
 * @param b Another one.
 * @returns Whether they're similar.
 */
export const similar = (a: Node, b: Node): boolean =>
  orderKey(a) === orderKey(b);

/** Options for `ready`. */
export type ReadyOptions = {
  /**
   * The variable a relation is solved for. Defaults to the relation's only
   * variable, if it has exactly one.
   */
  readonly variable?: Semantic.types.Identifier;
};

/**
 * Whether a student has finished with `node`:
 *
 * - An expression is finished when it's simplified. For a polynomial, that
 *   means it's written as its canonical form (`canonicalForm`) would be, in
 *   any order: one term for each monomial, none of them zero, and each term
 *   a number, a variable part, or a number times a variable part, with any
 *   fraction in lowest terms, such as `3x^2 - \frac{1}{2}x + 4` or
 *   `\frac{x}{2}`. Anything else, such as `\frac{1}{x}`, is finished when
 *   the solver has nothing left to simplify.
 * - A relation is finished when the variable is alone on one side and the
 *   other side is a finished expression without it, such as `x = 4`. A
 *   relation the variable has dropped out of, such as `1 = 3`, is finished
 *   when both sides are numbers that are finished.
 *
 * @param node An expression or relation.
 * @param options The variable to solve for.
 * @returns Whether it's finished.
 */
export const ready = (node: Node, options: ReadyOptions = {}): boolean => {
  if (!Semantic.util.isNumericRelation(node)) {
    return isSimplified(node);
  }
  if (node.args.length !== 2) {
    return false;
  }
  const [left, right] = node.args;
  const variables = variablesOf(node);
  if (variables.size === 0) {
    return isSimplified(left) && isSimplified(right);
  }
  const variable =
    options.variable ??
    (variables.size === 1 ? [...variables.values()][0] : undefined);
  if (!variable) {
    return false;
  }
  const key = orderKey(variable);
  const isVariable = (side: Node): boolean =>
    side.type === NodeType.Identifier && orderKey(side) === key;
  const hasVariable = (side: Node): boolean =>
    [...variablesOf(side).keys()].includes(key);
  if (isVariable(left) && !hasVariable(right)) {
    return isSimplified(right);
  }
  if (isVariable(right) && !hasVariable(left)) {
    return isSimplified(left);
  }
  return false;
};

// Keyed by `orderKey`, so `x_1` and `x_2` are different variables.
const variablesOf = (node: Node): Map<string, Semantic.types.Identifier> => {
  const variables = new Map<string, Semantic.types.Identifier>();
  Semantic.util.traverse(node, {
    enter: (n) => {
      if (n.type === NodeType.Identifier) {
        variables.set(orderKey(n), n);
      }
    },
  });
  return variables;
};

/**
 * Whether `node` is simplified. See `ready`.
 *
 * @param node An expression.
 * @returns Whether it's simplified.
 */
export const isSimplified = (node: Node): boolean => {
  const poly = canonicalForm(node);
  if (!poly) {
    return nextStep(node, getSimplifyStepsStrategy()) === undefined;
  }
  const terms = Semantic.util.getTerms(node);
  if (poly.size === 0) {
    // Zero is only finished written as `0`.
    return node.type === NodeType.Number && node.value === '0';
  }
  const monomials = new Set<string>();
  for (const term of terms) {
    const monomial = simpleTermMonomial(term);
    if (monomial === undefined || monomials.has(monomial)) {
      return false;
    }
    monomials.add(monomial);
  }
  return monomials.size === poly.size;
};

/**
 * If `term` is a simple term, the key of its variable part, such as `x^2 y`
 * for `-3x^2 y`, or `''` for a number. Otherwise `undefined`.
 *
 * A simple term is an optional sign, then a non-zero coefficient other than
 * one, a variable part, or the coefficient times the variable part, or one
 * of those over a whole number, with the fraction in lowest terms.
 */
const simpleTermMonomial = (term: Node): string | undefined => {
  const unsigned = term.type === NodeType.Neg ? term.arg : term;
  if (unsigned.type === NodeType.Div) {
    const [num, den] = unsigned.args;
    const denominator = wholeNumber(den);
    if (denominator === undefined || denominator <= B1) {
      return undefined;
    }
    const parts = coefficientAndMonomial(num);
    if (!parts) {
      return undefined;
    }
    const { coeff, monomial } = parts;
    // The numerator has to be a whole number, if any, times the variable
    // part, so `\frac{0.5x}{2}` isn't finished.
    const numerator = coeff ?? Rational.ONE;
    if (!numerator.isInteger() || gcd(numerator.n, denominator) !== B1) {
      return undefined;
    }
    return monomial;
  }
  const parts = coefficientAndMonomial(unsigned);
  return parts && (parts.coeff !== undefined || parts.monomial !== '')
    ? parts.monomial
    : undefined;
};

/**
 * Splits a product into its number factor, if it has one, and the key of its
 * variable part. `undefined` unless it has at most one number factor, which
 * is a non-zero number other than one (or a fraction of whole numbers in
 * lowest terms), and each variable appears in at most one factor, alone or
 * raised to a whole number greater than one.
 */
const coefficientAndMonomial = (
  node: Node,
): { coeff?: Rational; monomial: string } | undefined => {
  const factors =
    node.type === NodeType.Mul ? flatArgs(node) : ([node] as const);
  let coeff: Rational | undefined;
  const powers = new Map<string, bigint>();
  for (const factor of factors) {
    if (factor.type === NodeType.Identifier && !factor.subscript) {
      if (powers.has(factor.name)) {
        return undefined;
      }
      powers.set(factor.name, B1);
    } else if (
      factor.type === NodeType.Power &&
      factor.base.type === NodeType.Identifier &&
      !factor.base.subscript
    ) {
      const exp = wholeNumber(factor.exp);
      if (exp === undefined || exp <= B1 || powers.has(factor.base.name)) {
        return undefined;
      }
      powers.set(factor.base.name, exp);
    } else {
      const value = numberValue(factor);
      if (
        value === undefined ||
        coeff !== undefined ||
        value.isZero() ||
        (value.equals(Rational.ONE) && factors.length > 1)
      ) {
        return undefined;
      }
      coeff = value;
    }
  }
  const monomial = [...powers.entries()]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([name, exp]) => `${name}^${exp}`)
    .join(' ');
  return { coeff, monomial };
};

// The value of a number, or of a fraction of whole numbers in lowest terms
// with a denominator greater than one.
const numberValue = (node: Node): Rational | undefined => {
  if (node.type === NodeType.Number) {
    return Rational.parse(node.value);
  }
  if (node.type === NodeType.Div) {
    const num = wholeNumber(node.args[0]);
    const den = wholeNumber(node.args[1]);
    if (num === undefined || den === undefined || den <= B1 || num === B0) {
      return undefined;
    }
    return gcd(num, den) === B1 ? Rational.of(num, den) : undefined;
  }
  return undefined;
};

const wholeNumber = (node: Node): bigint | undefined =>
  node.type === NodeType.Number && /^\d+$/.test(node.value)
    ? BigInt(node.value)
    : undefined;

// The gcd of two non-negative numbers.
const gcd = (a: bigint, b: bigint): bigint => {
  let [x, y] = [a, b];
  while (y !== B0) {
    [x, y] = [y, x % y];
  }
  return x;
};
