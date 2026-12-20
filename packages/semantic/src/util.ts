/**
 * Builder functions and helper methods for working
 * with semantic nodes.
 */
import Fraction from 'fraction.js';
import type { OneOrMore } from '@math-blocks/core';

import * as types from './types';
import { NodeType } from './enums';

export { print as normalize } from './normalize';

export const isSubtraction = (node: types.Node): node is types.Neg =>
  node.type === NodeType.Neg && node.subtraction;

export const isNegative = (node: types.Node): node is types.Neg =>
  node.type === NodeType.Neg && !node.subtraction;

// TODO: investigate why updating builders.getFactors to handle Neg nodes
// causes a bunch of tests to fail
export const getFactors = (node: types.Node): OneOrMore<types.Node> =>
  node.type === NodeType.Mul ? node.args : [node];

export const getTerms = (node: types.Node): OneOrMore<types.Node> =>
  node.type === NodeType.Add ? node.args : [node];

// TODO: create a function to check if an answer is simplified or not
// TODO: rename this to canBeEvaluated()
export const isNumber = (node: types.Node): boolean => {
  if (node.type === NodeType.Number) {
    return true;
  } else if (node.type === NodeType.Neg) {
    return isNumber(node.arg);
  } else if (node.type === NodeType.Div) {
    return node.args.every(isNumber);
  } else if (node.type === NodeType.Mul) {
    return node.args.every(isNumber);
  } else if (node.type === NodeType.Add) {
    return node.args.every(isNumber);
  } else if (node.type === NodeType.Root) {
    return isNumber(node.radicand) && isNumber(node.index);
  } else if (node.type === NodeType.Power) {
    return isNumber(node.base) && isNumber(node.exp);
  } else {
    return false;
  }
};

/**
 * Whether `node` is a rational number made only of numbers, such as `2`,
 * `-\frac{3}{4}`, `2 + 3` or `2^3`. Unlike `isNumber`, it's false for
 * anything with a root in it, such as `\sqrt{3}` or `2\sqrt{3}`, and for a
 * power whose exponent isn't a whole number, such as `2^{\frac{1}{2}}`:
 * those are usually irrational.
 *
 * Code that adds and multiplies numbers can use it to treat a root like a
 * variable, so that `2\sqrt{3} + 5\sqrt{3}` is collected like `2x + 5x`.
 */
export const isRational = (node: types.Node): boolean => {
  switch (node.type) {
    case NodeType.Number:
      return true;
    case NodeType.Neg:
      return isRational(node.arg);
    case NodeType.Div:
    case NodeType.Mul:
    case NodeType.Add:
      return node.args.every(isRational);
    case NodeType.Power:
      return (
        isRational(node.base) &&
        node.exp.type === NodeType.Number &&
        /^[0-9]+$/.test(node.exp.value)
      );
    default:
      return false;
  }
};

// TODO: autogenerate this from the validation schema
const isUnsignedInteger = (node: types.Node): node is types.Number =>
  node.type === NodeType.Number && /^[0-9]+$/.test(node.value);

const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b));

/**
 * Whether `node` is an unsigned number in simplest form: an integer, a
 * decimal without trailing zeros, or a fraction of integers in lowest terms
 * with a denominator greater than 1.  The numerator may be negative, e.g.
 * `\frac{-5}{2}`.
 */
const isSimplifiedUnsigned = (node: types.Node): boolean => {
  if (node.type === NodeType.Number) {
    return /^(0|[1-9][0-9]*)(\.[0-9]*[1-9])?$/.test(node.value);
  }
  if (node.type === NodeType.Div) {
    const [num, den] = node.args;
    const absNum = num.type === NodeType.Neg ? num.arg : num;
    if (!isUnsignedInteger(absNum) || !isUnsignedInteger(den)) {
      return false;
    }
    const n = parseInt(absNum.value, 10);
    const d = parseInt(den.value, 10);
    return n !== 0 && d > 1 && gcd(n, d) === 1;
  }
  return false;
};

/**
 * Returns true if `node` is a number written in simplest form: an integer, a
 * decimal without trailing zeros, or a fraction of integers in lowest terms,
 * optionally negated.  For example `2`, `-2.5`, `\frac{5}{2}` and
 * `-\frac{5}{2}` are simplified, while `5 \cdot \frac{1}{2}`, `\frac{4}{2}`,
 * `\frac{5}{1}`, `2.0` and `-0` aren't.
 *
 * Only rational numbers are handled so far.  Roots and constants such as
 * `\pi` and `e` are never considered simplified.
 *
 * TODO(#743): recognize simplified numbers with roots and constants, e.g.
 * `\sqrt{2} + \sqrt{3}`, `3\sqrt{2} + 1` and `2\pi`.
 */
export const isSimplifiedNumber = (node: types.Node): boolean => {
  // A `Neg` node's `subtraction` flag only matters inside an `Add`, so it's
  // ignored here.  The solver leaves it set on answers such as `x = -2`.
  if (node.type === NodeType.Neg) {
    return (
      isSimplifiedUnsigned(node.arg) &&
      !(node.arg.type === NodeType.Number && node.arg.value === '0')
    );
  }
  return isSimplifiedUnsigned(node);
};

export const isNumeric = (node: types.Node): node is types.Node => {
  const NumericNodeTypes: NodeType[keyof NodeType][] = [
    NodeType.Number,
    NodeType.Identifier,
    NodeType.Pi,
    NodeType.Infinity,
    NodeType.Ellipsis,
    NodeType.Add,
    NodeType.Mul,
    NodeType.Function,
    NodeType.Div,
    NodeType.Modulo,
    NodeType.Root,
    NodeType.Power,
    NodeType.Log,
    NodeType.Sin,
    NodeType.Cos,
    NodeType.Tan,
    NodeType.Cot,
    NodeType.Sec,
    NodeType.Csc,
    NodeType.ArcSin,
    NodeType.ArcCos,
    NodeType.ArcTan,
    NodeType.ArcCot,
    NodeType.ArcSec,
    NodeType.ArcCsc,
    NodeType.Neg,
    NodeType.AbsoluteValue,
    NodeType.Summation,
    NodeType.Product,
    NodeType.Limit,
    NodeType.Derivative,
    NodeType.PartialDerivative,
    NodeType.Integral,
  ];
  return NumericNodeTypes.includes(node.type);
};

export const isNumericRelation = (
  node: types.Node,
): node is types.NumericRelation => {
  return (
    node.type === NodeType.Equals ||
    // node.type === NodeType.NotEquals ||
    node.type === NodeType.LessThan ||
    node.type === NodeType.GreaterThan ||
    node.type === NodeType.LessThanOrEquals ||
    node.type === NodeType.GreaterThanOrEquals
  );
};

const isObject = (val: unknown): val is Record<string, unknown> => {
  return typeof val === 'object' && val != null;
};

const ignoredKeys = ['id', 'loc', 'source'];

export const deepEquals = (a: unknown, b: unknown): boolean => {
  if (Array.isArray(a) && Array.isArray(b)) {
    return (
      a.length === b.length &&
      a.every((val, index) => deepEquals(val, b[index]))
    );
  } else if (isObject(a) && isObject(b)) {
    const aKeys = Object.keys(a).filter(
      (key) => !ignoredKeys.includes(key) && a[key] !== undefined,
    );
    const bKeys = Object.keys(b).filter(
      (key) => !ignoredKeys.includes(key) && b[key] !== undefined,
    );
    if (aKeys.length !== bKeys.length) {
      return false;
    }
    return aKeys.every(
      (key) =>
        Object.prototype.hasOwnProperty.call(b, key) &&
        deepEquals(a[key], b[key]),
    );
  } else {
    return a === b;
  }
};

/**
 * Returns all of the elements that appear in both as and bs.
 */
export const intersection = <T>(
  as: readonly T[],
  bs: readonly T[],
): readonly T[] => {
  const result: T[] = [];
  for (const a of as) {
    // We use deepEquals here as an optimization.  If there are equivalent
    // nodes that aren't exactly the same between the as and bs then one of
    // out other checks will find it.
    const index = bs.findIndex((b) => deepEquals(a, b));
    if (index !== -1) {
      result.push(a);
      bs = [...bs.slice(0, index), ...bs.slice(index + 1)];
    }
  }
  return result;
};

/**
 * Returns all of the elements that appear in as but not in bs.
 */
export const difference = <T>(
  as: readonly T[],
  bs: readonly T[],
): readonly T[] => {
  const result: T[] = [];
  for (const a of as) {
    // We use deepEquals here as an optimization.  If there are equivalent
    // nodes that aren't exactly the same between the as and bs then one of
    // out other checks will find it.
    const index = bs.findIndex((b) => deepEquals(a, b));
    if (index !== -1) {
      bs = [...bs.slice(0, index), ...bs.slice(index + 1)];
    } else {
      result.push(a);
    }
  }
  return result;
};

export type HasArgs =
  | types.Add
  | types.Mul
  | types.Eq
  | types.Neq
  | types.Lt
  | types.Lte
  | types.Gt
  | types.Gte
  | types.Div;

export const hasArgs = (a: types.Node): a is HasArgs =>
  a.type === NodeType.Add ||
  a.type === NodeType.Mul ||
  a.type === NodeType.Equals ||
  a.type === NodeType.NotEquals ||
  a.type === NodeType.LessThan ||
  a.type === NodeType.LessThanOrEquals ||
  a.type === NodeType.GreaterThan ||
  a.type === NodeType.GreaterThanOrEquals ||
  a.type === NodeType.Div;

// TODO: dedupe with grader package
type Options = {
  readonly skipEvalChecker?: boolean;
  readonly evalFractions?: boolean;
};

// TODO: create a wrapper around this that returns a Semantic.Types.Node
// Right now we don't handle returning fractions in a lot of places.
export const evalNode = (
  node: types.Node,
  options: Options = {
    evalFractions: true,
  },
): Fraction => {
  if (node.type === NodeType.Number) {
    return new Fraction(node.value);
  } else if (node.type === NodeType.Neg) {
    return evalNode(node.arg, options).mul(new Fraction('-1'));
  } else if (node.type === NodeType.Div && options.evalFractions) {
    // TODO: add a recursive option as well
    return evalNode(node.args[0], options).div(evalNode(node.args[1], options));
  } else if (node.type === NodeType.Add) {
    return node.args.reduce(
      (sum, term) => sum.add(evalNode(term, options)),
      new Fraction('0'),
    );
  } else if (node.type === NodeType.Mul) {
    return node.args.reduce(
      (sum, factor) => sum.mul(evalNode(factor, options)),
      new Fraction('1'),
    );
  } else {
    throw new Error(`cannot parse a number from ${node.type} node`);
  }
};

/**
 * Traverse the nodes in a semantic tree.
 *
 * Traverse supports in place mutation of nodes within the tree.  If an `exit`
 * callback is provided that returns a value, the return value will replace
 * the node that was passed to it.
 */
export const traverse = (
  node: types.Node,
  callbacks: {
    readonly enter?: (node: types.Node) => void;
    readonly exit?: (node: types.Node) => types.Node | void;
  },
): types.Node => {
  if (callbacks.enter) {
    callbacks.enter(node);
  }

  const newValues: Record<string, types.Node | types.Node[]> = {};
  for (const [key, value] of Object.entries(node) as [string, unknown][]) {
    if (Array.isArray(value)) {
      // All arrays in the tree except for Location.path contain nodes.
      // Since we never pass a Location as an arg to traverse we should
      // be okey without doing additional checks.
      newValues[key] = (value as types.Node[]).map((child) =>
        traverse(child, callbacks),
      );
    } else if (
      (value as types.Node | null | undefined)?.hasOwnProperty('type')
    ) {
      newValues[key] = traverse(value as types.Node, callbacks);
    }
  }

  const newNode = {
    ...node,
    ...newValues,
  };

  if (callbacks.exit) {
    const result = callbacks.exit(newNode);
    if (result) {
      return result;
    }
  }

  return newNode;
};

export const traverseNumeric = (
  node: types.Node,
  callbacks: {
    readonly enter?: (node: types.Node) => void;
    readonly exit?: (node: types.Node) => types.Node | void;
  },
): types.Node => {
  if (callbacks.enter) {
    callbacks.enter(node);
  }

  const newValues: Record<string, types.Node | types.Node[]> = {};
  for (const [key, value] of Object.entries(node) as [string, unknown][]) {
    if (Array.isArray(value)) {
      // All arrays in the tree except for Location.path contain nodes.
      // Since we never pass a Location as an arg to traverse we should
      // be okey without doing additional checks.
      newValues[key] = (value as types.Node[]).map((child) =>
        traverseNumeric(child, callbacks),
      );
    } else if (
      (value as types.Node | null | undefined)?.hasOwnProperty('type')
    ) {
      newValues[key] = traverseNumeric(value as types.Node, callbacks);
    }
  }

  const newNode = {
    ...node,
    ...newValues,
  };

  if (callbacks.exit) {
    const result = callbacks.exit(newNode);
    if (result) {
      return result;
    }
  }

  return newNode;
};

/**
 * Whether `node` can be the coefficient of π in an angle: a rational number,
 * a variable such as the integer `k` in `2kπ`, or a sum or product of them,
 * such as the `2k + 1` in `(2k + 1)π`.
 */
const isPiCoefficient = (node: types.Node): boolean => {
  switch (node.type) {
    case NodeType.Identifier:
      return true;
    case NodeType.Neg:
    case NodeType.Parens:
      return isPiCoefficient(node.arg);
    case NodeType.Add:
    case NodeType.Mul:
      return node.args.every(isPiCoefficient);
    case NodeType.Div:
      return isPiCoefficient(node.args[0]) && isRational(node.args[1]);
    default:
      return isRational(node);
  }
};

/**
 * Whether `node` is a multiple of π, such as `π`, `2π`, `-π`, `3π/2`,
 * `\frac{3}{2}π` or `π/6`, or a sum of them, such as `π/6 + 2π`.  The
 * coefficient can have variables in it, as in the general solutions `2kπ`,
 * `π/6 + 2kπ` and `(2k + 1)π/2`, where `k` is an integer.
 *
 * That also makes `2πr` a multiple of π.  To read a multiple of π as a
 * plain number instead of an angle, such as the circumference `2πr`, pass
 * `{multiplesOfPi: 'number'}` to `getAngleUnit`.
 */
export const isMultipleOfPi = (node: types.Node): boolean => {
  switch (node.type) {
    case NodeType.Pi:
      return true;
    case NodeType.Neg:
    case NodeType.Parens:
      return isMultipleOfPi(node.arg);
    case NodeType.Mul: {
      // One factor is π and the rest are its coefficient, e.g. `3π`,
      // `\frac{3}{2}π`, `2kπ` or `(2k + 1)π`.
      const pis = node.args.filter((arg) => arg.type === NodeType.Pi);
      return (
        pis.length === 1 &&
        node.args.every(
          (arg) => arg.type === NodeType.Pi || isPiCoefficient(arg),
        )
      );
    }
    case NodeType.Div: {
      // e.g. `\frac{3π}{2}`, `\frac{π}{6}` or `\frac{kπ}{2}`
      const [num, den] = node.args;
      return isMultipleOfPi(num) && isRational(den);
    }
    case NodeType.Add:
      return node.args.every(isMultipleOfPi);
    default:
      return false;
  }
};

/**
 * The unit of an angle: degrees or radians.
 */
export type AngleUnit = 'degree' | 'radian';

/**
 * Options for `getAngleUnit`.
 */
export type AngleUnitOptions = {
  /**
   * What a multiple of π, such as `3π/2` or `2πr`, means when it has no unit
   * of its own:
   *
   * - `'radian'` (the default): an angle in radians.
   * - `'number'`: a plain number, such as the area `9π` of a circle or the
   *   length `2π`.  It has no unit, like `2` or `x`.
   */
  readonly multiplesOfPi?: 'radian' | 'number';
};

/**
 * Returns the unit that the angle `node` is in, or undefined if it doesn't
 * have one.
 *
 * - A Quantity in degrees, such as `30°` or `-30°`, is in degrees.
 * - A multiple of π, such as `3π/2`, `\frac{3}{2}π` or `π/6 + 2kπ`, is in
 *   radians, unless `options.multiplesOfPi` is `'number'`.
 *
 * Anything else, such as `2` or `x`, has no unit of its own.  As the
 * argument of a trig function, such as `\sin 2`, it's in radians.
 */
export const getAngleUnit = (
  node: types.Node,
  options: AngleUnitOptions = {},
): AngleUnit | undefined => {
  switch (node.type) {
    case NodeType.Quantity:
      return node.unit;
    case NodeType.Neg:
    case NodeType.Parens:
      return getAngleUnit(node.arg, options);
    default: {
      const { multiplesOfPi = 'radian' } = options;
      return multiplesOfPi === 'radian' && isMultipleOfPi(node)
        ? 'radian'
        : undefined;
    }
  }
};
