import * as Semantic from '@math-blocks/semantic';

import { PARTIAL, unsupported } from './lexer';
import { locFromRange } from '../token/util';

type Node = Semantic.types.Node;
type Identifier = Semantic.types.Identifier;

const { NodeType, builders } = Semantic;

// Leibniz's notation: `d` for a derivative, `∂` for a partial derivative.
type LeibnizSymbol = 'd' | typeof PARTIAL;

const isSymbol = (node: Node, symbol: LeibnizSymbol): node is Identifier =>
  node.type === NodeType.Identifier && node.name === symbol && !node.subscript;

// The factors of an implicit product, or the node itself.
const factors = (node: Node): readonly Node[] =>
  node.type === NodeType.Mul && node.implicit ? node.args : [node];

// A count in Leibniz's notation, such as the 2 in d²y/dx², or undefined if
// it isn't a whole number.
const count = (node: Node): number | undefined => {
  if (node.type !== NodeType.Number) {
    return undefined;
  }
  const value = Number(node.value);
  return Number.isInteger(value) && value >= 1 ? value : undefined;
};

/**
 * Reads `d`, `d²`, `∂` or `∂²`: the symbol and how many times it's applied.
 */
const readSymbol = (
  node: Node,
): { symbol: LeibnizSymbol; degree: Node } | undefined => {
  for (const symbol of ['d', PARTIAL] as const) {
    if (isSymbol(node, symbol)) {
      return { symbol, degree: builders.number('1') };
    }
    if (
      node.type === NodeType.Power &&
      isSymbol(node.base, symbol) &&
      count(node.exp) !== undefined
    ) {
      return { symbol, degree: node.exp };
    }
  }
  return undefined;
};

/**
 * Reads the denominator of Leibniz's notation, `dx`, `dx²` or `∂x ∂y`: each
 * variable and how many times it's differentiated with respect to it.
 */
const readDenominator = (
  node: Node,
  symbol: LeibnizSymbol,
): { bvars: Identifier[]; degrees: Node[] } | undefined => {
  const args = factors(node);
  if (args.length === 0 || args.length % 2 !== 0) {
    return undefined;
  }
  const bvars: Identifier[] = [];
  const degrees: Node[] = [];
  for (let i = 0; i < args.length; i += 2) {
    const [first, second] = [args[i], args[i + 1]];
    if (!isSymbol(first, symbol)) {
      return undefined;
    }
    if (second.type === NodeType.Identifier && !isSymbol(second, symbol)) {
      bvars.push(second);
      degrees.push(builders.number('1'));
    } else if (
      second.type === NodeType.Power &&
      second.base.type === NodeType.Identifier &&
      !isSymbol(second.base, symbol) &&
      count(second.exp) !== undefined
    ) {
      bvars.push(second.base);
      degrees.push(second.exp);
    } else {
      return undefined;
    }
  }
  return { bvars, degrees };
};

/**
 * A fraction in Leibniz's notation: `rest` is what follows the `d` in the
 * numerator, such as the `y` in dy/dx, and is empty for the operator d/dx.
 */
type Leibniz = {
  readonly rest: readonly Node[];
  readonly build: (arg: Node, loc?: Semantic.types.SourceLocation) => Node;
};

/**
 * Reads a fraction in Leibniz's notation, such as dy/dx, d/dx, d²y/dx²,
 * ∂z/∂x or ∂²z/∂x∂y.  The orders on the top and bottom must add up to the
 * same number, and an ordinary derivative has one variable on the bottom.
 */
const readLeibniz = (node: Node): Leibniz | undefined => {
  if (node.type !== NodeType.Div) {
    return undefined;
  }
  const [numerator, denominator] = node.args;
  const [first, ...rest] = factors(numerator);
  const top = first && readSymbol(first);
  if (!top) {
    return undefined;
  }
  const bottom = readDenominator(denominator, top.symbol);
  if (!bottom) {
    return undefined;
  }
  const total = bottom.degrees.reduce((sum, degree) => sum + count(degree)!, 0);
  if (total !== count(top.degree)) {
    return undefined;
  }
  if (top.symbol === 'd') {
    const [bvar, ...others] = bottom.bvars;
    if (others.length > 0) {
      return undefined;
    }
    return {
      rest,
      build: (arg, loc) => builders.diff(arg, bvar, top.degree, loc),
    };
  }
  return {
    rest,
    build: (arg, loc) =>
      builders.partialdiff(arg, bottom.bvars, bottom.degrees, loc),
  };
};

// What a derivative is taken of: the inside of parentheses, or the product
// of the factors.
const operand = (args: readonly Node[]): Node => {
  if (args.length === 1) {
    const [arg] = args;
    return arg.type === NodeType.Parens ? arg.arg : arg;
  }
  return builders.mul(
    args,
    true,
    locFromRange(args[0]?.loc, args[args.length - 1]?.loc),
  );
};

/**
 * Turns a fraction in Leibniz's notation with something after the `d`, such
 * as dy/dx or d(x²)/dx, into a derivative.  Returns undefined for anything
 * else.
 */
export const readDerivative = (node: Node): Node | undefined => {
  const leibniz = readLeibniz(node);
  if (!leibniz || leibniz.rest.length === 0) {
    return undefined;
  }
  return leibniz.build(operand(leibniz.rest), node.loc);
};

/**
 * Applies each operator d/dx or ∂/∂x in the factors of an implicit product
 * to what follows it: the parentheses right after it, as in d/dx (x² + 1),
 * or else all the factors after it, as in d/dx x².  The factors are read
 * from the right, so d/dx d/dx (x³) is a derivative of a derivative.
 * Returns undefined when there's no operator to apply.
 */
export const applyOperators = (args: readonly Node[]): Node[] | undefined => {
  // The parser can nest implicit products, as in 3 d/dx (x²), which is
  // (3 · d/dx) · (x²), so an operator can end a product that's a factor.
  const flat = args.flatMap(factors);
  let changed = false;
  let after: Node[] = [];
  for (let i = flat.length - 1; i >= 0; i--) {
    const arg = flat[i];
    const leibniz = readLeibniz(arg);
    const [next, ...others] = after;
    if (!leibniz || leibniz.rest.length > 0 || !next) {
      after = [arg, ...after];
      continue;
    }
    const taken = next.type === NodeType.Parens ? [next] : after;
    const last = taken[taken.length - 1];
    const derivative = leibniz.build(
      operand(taken),
      locFromRange(arg.loc, last?.loc),
    );
    after =
      next.type === NodeType.Parens ? [derivative, ...others] : [derivative];
    changed = true;
  }
  return changed ? after : undefined;
};

/**
 * Throws if `node` still has a `∂`, or, when derivatives are read, an
 * operator d/dx with nothing after it to differentiate.
 */
export const checkLeftovers = (node: Node, derivatives: boolean): void => {
  Semantic.util.traverse(node, {
    enter: (current) => {
      if (current.type === NodeType.Identifier && current.name === PARTIAL) {
        unsupported(
          PARTIAL,
          derivatives
            ? 'write a partial derivative as ∂z/∂x'
            : 'turn on derivatives in the parse options to read ∂z/∂x',
        );
      }
      const leibniz = derivatives ? readLeibniz(current) : undefined;
      if (leibniz?.rest.length === 0) {
        throw new Error(
          'A derivative operator such as d/dx needs something after it to differentiate',
        );
      }
    },
  });
};
