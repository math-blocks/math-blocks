/**
 * Evaluates expressions with trig functions and `\pi` in floating point.
 * `evaluate` works with exact rationals, which can't hold `\sin 1` or `\pi`,
 * so `areEquivalent` uses this instead for an expression that has them.
 */
import type * as Semantic from '@math-blocks/semantic';

import { getNodes } from '../node-utils';
import { UNDEFINED, UnsupportedError } from './evaluate';

type Node = Semantic.types.Node;

export type NumericValue = number | typeof UNDEFINED;

/**
 * Values closer to zero than this count as zero, where a division or a pole
 * needs one.  Floating point can't hit a pole exactly: `\cos \frac{\pi}{2}`
 * is about `6e-17`, not 0.  So `\tan \frac{\pi}{2}` and `\frac{1}{\sin \pi}`
 * are undefined, as they are exactly.
 */
export const EPSILON = 1e-12;

/** The node types that only `evaluateNumeric` handles, not `evaluate`. */
const TRANSCENDENTAL = new Set<Node['type']>([
  'Sin',
  'Cos',
  'Tan',
  'Cot',
  'Sec',
  'Csc',
  'ArcSin',
  'ArcCos',
  'ArcTan',
  'ArcCot',
  'ArcSec',
  'ArcCsc',
  'Pi',
]);

/**
 * @param node The expression to search.
 * @returns Whether `node` has a trig function, an inverse trig function or
 *   `\pi`, which only `evaluateNumeric` can evaluate.
 */
export const isTranscendental = (node: Node): boolean =>
  getNodes(node).some((n) => TRANSCENDENTAL.has(n.type));

const isZero = (value: number): boolean => Math.abs(value) < EPSILON;

/** `value`, or `UNDEFINED` where it's infinite or NaN. */
const real = (value: number): NumericValue =>
  Number.isFinite(value) ? value : UNDEFINED;

/** `1 / x`, or `UNDEFINED` where `x` is zero. */
const reciprocal = (x: number): NumericValue => (isZero(x) ? UNDEFINED : 1 / x);

/**
 * `Math.asin` or `Math.acos`, which are only defined on `[-1, 1]`.  A value
 * just outside it is rounded onto it: `\sqrt{2} \cos \frac{\pi}{4}` is exactly
 * 1, but evaluates to `1.0000000000000002`, so `\arcsin(\sqrt{2} \cos
 * \frac{\pi}{4})` is still `\frac{\pi}{2}`.
 */
const inUnitInterval = (fn: (x: number) => number, x: number): NumericValue => {
  if (Math.abs(x) > 1 + EPSILON) {
    return UNDEFINED;
  }
  return fn(Math.max(-1, Math.min(1, x)));
};

/**
 * Evaluates an expression in floating point at one point.
 *
 * Angles are in radians.  The inverse functions have SymPy's ranges:
 * `\arccot x` is `\arctan \frac{1}{x}` (with `\arccot 0 = \frac{\pi}{2}`),
 * `\arcsec x` is `\arccos \frac{1}{x}` and `\arccsc x` is `\arcsin
 * \frac{1}{x}`.
 *
 * @param node The expression to evaluate.
 * @param env The value of each variable in `node`.
 * @returns The value of `node`, or `UNDEFINED` where it has no real value:
 *   dividing by zero, a pole such as `\tan \frac{\pi}{2}`, an inverse
 *   function outside its domain such as `\arcsin 2`, a zeroth root, or an
 *   even root or a fractional power of a negative number.
 * @throws UnsupportedError for nodes it doesn't handle, such as logarithms,
 *   and for variables missing from `env`.
 */
export const evaluateNumeric = (
  node: Node,
  env: ReadonlyMap<string, number>,
): NumericValue => {
  const arg = (n: Node): NumericValue => evaluateNumeric(n, env);
  const unary = (n: Node, fn: (x: number) => NumericValue): NumericValue => {
    const x = arg(n);
    return x === UNDEFINED ? UNDEFINED : fn(x);
  };
  switch (node.type) {
    case 'Number': {
      if (!/^[0-9]+(\.[0-9]+)?$/.test(node.value)) {
        throw new UnsupportedError(node);
      }
      return Number(node.value);
    }
    case 'Identifier': {
      const value = node.subscript ? undefined : env.get(node.name);
      if (value === undefined) {
        throw new UnsupportedError(node);
      }
      return value;
    }
    case 'Pi':
      return Math.PI;
    case 'Add':
    case 'Mul': {
      // Evaluate every argument first, so that an unsupported node is
      // reported even when another argument is undefined.
      const values = node.args.map(arg);
      let result = node.type === 'Add' ? 0 : 1;
      for (const value of values) {
        if (value === UNDEFINED) {
          return UNDEFINED;
        }
        result = node.type === 'Add' ? result + value : result * value;
      }
      return real(result);
    }
    case 'Parens':
      return arg(node.arg);
    case 'Neg':
      return unary(node.arg, (x) => -x);
    case 'Div': {
      const num = arg(node.args[0]);
      const den = arg(node.args[1]);
      if (num === UNDEFINED || den === UNDEFINED || isZero(den)) {
        return UNDEFINED;
      }
      return real(num / den);
    }
    case 'Power': {
      const base = arg(node.base);
      const exp = arg(node.exp);
      if (base === UNDEFINED || exp === UNDEFINED) {
        return UNDEFINED;
      }
      if (isZero(base) && exp < 0) {
        return UNDEFINED;
      }
      // A negative base to a non-integer power is NaN, which `real` makes
      // undefined.
      return real(Math.pow(base, exp));
    }
    case 'Root': {
      const radicand = arg(node.radicand);
      const index = node.sqrt ? 2 : arg(node.index);
      if (radicand === UNDEFINED || index === UNDEFINED || isZero(index)) {
        return UNDEFINED;
      }
      if (radicand < 0) {
        // Only an odd integer root of a negative number is real.
        return Number.isInteger(index) && index % 2 !== 0
          ? -Math.pow(-radicand, 1 / index)
          : UNDEFINED;
      }
      return real(Math.pow(radicand, 1 / index));
    }
    case 'AbsoluteValue':
      return unary(node.arg, Math.abs);
    case 'Sin':
      return unary(node.arg, Math.sin);
    case 'Cos':
      return unary(node.arg, Math.cos);
    case 'Tan':
      return unary(node.arg, (x) =>
        isZero(Math.cos(x)) ? UNDEFINED : Math.tan(x),
      );
    case 'Cot':
      return unary(node.arg, (x) =>
        isZero(Math.sin(x)) ? UNDEFINED : Math.cos(x) / Math.sin(x),
      );
    case 'Sec':
      return unary(node.arg, (x) => reciprocal(Math.cos(x)));
    case 'Csc':
      return unary(node.arg, (x) => reciprocal(Math.sin(x)));
    case 'ArcSin':
      return unary(node.arg, (x) => inUnitInterval(Math.asin, x));
    case 'ArcCos':
      return unary(node.arg, (x) => inUnitInterval(Math.acos, x));
    case 'ArcTan':
      return unary(node.arg, Math.atan);
    case 'ArcCot':
      return unary(node.arg, (x) => (x === 0 ? Math.PI / 2 : Math.atan(1 / x)));
    case 'ArcSec':
      return unary(node.arg, (x) =>
        x === 0 ? UNDEFINED : inUnitInterval(Math.acos, 1 / x),
      );
    case 'ArcCsc':
      return unary(node.arg, (x) =>
        x === 0 ? UNDEFINED : inUnitInterval(Math.asin, 1 / x),
      );
    default:
      throw new UnsupportedError(node);
  }
};

/**
 * How far apart, relative to their size, two values can be and still count
 * as equal in `close`.  Rounding in a few dozen floating-point operations
 * stays well below it, while two different expressions almost never agree
 * this closely at a random point.
 */
export const TOLERANCE = 1e-9;

/**
 * Whether two floating-point values are equal, allowing for rounding: their
 * difference is at most `TOLERANCE` times the larger of them, or of 1.
 */
export const close = (a: number, b: number): boolean =>
  Math.abs(a - b) <= TOLERANCE * Math.max(1, Math.abs(a), Math.abs(b));
