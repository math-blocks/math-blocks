import type * as Semantic from '@math-blocks/semantic';

import { getNodes } from '../node-utils';
import { Rational } from './rational';

type Node = Semantic.types.Node;

/**
 * Thrown when an expression has a node the oracle can't handle yet, such as
 * a root, an absolute value or a constant like `\pi`.  Callers turn it into
 * an "unknown" result, so that they never reject a valid step on a guess.
 */
export class UnsupportedError extends Error {
  constructor(readonly node: Node) {
    super(`unsupported node: ${node.type}`);
  }
}

/**
 * Thrown when a power's exponent is too large to compute exactly at this
 * point.  With a variable in the exponent, other points may be fine, so
 * `areEquivalent` skips the point instead of giving up.
 */
export class ExponentTooLargeError extends UnsupportedError {}

/**
 * Runs a check, turning an unsupported node into an 'unknown' result.
 *
 * @param check The check to run.
 * @returns What `check` returns, or 'unknown' if it throws
 *   `UnsupportedError`.  Any other error is rethrown.
 */
export const unknownIfUnsupported = <T>(check: () => T): T | 'unknown' => {
  try {
    return check();
  } catch (e) {
    if (e instanceof UnsupportedError) {
      return 'unknown';
    }
    throw e;
  }
};

/** The value of an expression at a point where it isn't defined, e.g. `1/0`. */
export const UNDEFINED = Symbol('undefined');

export type Value = Rational | typeof UNDEFINED;

// Larger exponents make numbers too big to be worth computing exactly.  No
// school algebra problem needs them.
const MAX_EXPONENT = BigInt(64);

/**
 * Evaluates an expression exactly at one point.
 *
 * @param node The expression to evaluate.
 * @param env The value of each variable in `node`.
 * @returns The exact value of `node`, or `UNDEFINED` where it has no value:
 *   dividing by zero, `0` to a negative power, or a power whose exponent
 *   isn't an integer (so that every result stays rational).
 * @throws UnsupportedError for nodes it doesn't handle, for variables
 *   missing from `env`, and for exponents larger than 64.
 */
export const evaluate = (
  node: Node,
  env: ReadonlyMap<string, Rational>,
): Value => {
  switch (node.type) {
    case 'Number': {
      const value = Rational.parse(node.value);
      if (!value) {
        throw new UnsupportedError(node);
      }
      return value;
    }
    case 'Identifier': {
      const value = node.subscript ? undefined : env.get(node.name);
      if (!value) {
        throw new UnsupportedError(node);
      }
      return value;
    }
    case 'Add':
    case 'Mul': {
      // Evaluate every argument first, so that an unsupported node is
      // reported even when another argument is undefined.
      const values = node.args.map((arg) => evaluate(arg, env));
      let result = node.type === 'Add' ? Rational.ZERO : Rational.ONE;
      for (const value of values) {
        if (value === UNDEFINED) {
          return UNDEFINED;
        }
        result = node.type === 'Add' ? result.add(value) : result.mul(value);
      }
      return result;
    }
    case 'Parens':
      return evaluate(node.arg, env);
    case 'Neg': {
      const value = evaluate(node.arg, env);
      return value === UNDEFINED ? UNDEFINED : value.neg();
    }
    case 'Div': {
      const num = evaluate(node.args[0], env);
      const den = evaluate(node.args[1], env);
      if (num === UNDEFINED || den === UNDEFINED || den.isZero()) {
        return UNDEFINED;
      }
      return num.div(den);
    }
    case 'Power': {
      const base = evaluate(node.base, env);
      const exp = evaluate(node.exp, env);
      if (base === UNDEFINED || exp === UNDEFINED || !exp.isInteger()) {
        return UNDEFINED;
      }
      if (exp.n > MAX_EXPONENT || exp.n < -MAX_EXPONENT) {
        throw new ExponentTooLargeError(node);
      }
      if (base.isZero() && exp.sign() < 0) {
        return UNDEFINED;
      }
      return base.pow(exp.n);
    }
    default:
      throw new UnsupportedError(node);
  }
};

/**
 * @param node The expression to search.
 * @returns The names of the variables in `node`, each once, sorted.
 */
export const getVariables = (node: Node): string[] => {
  const names = new Set<string>();
  for (const n of getNodes(node)) {
    if (n.type === 'Identifier') {
      names.add(n.name);
    }
  }
  return [...names].sort();
};
