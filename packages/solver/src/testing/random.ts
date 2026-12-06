/**
 * Seeded random expressions for property tests.
 *
 * Every case is built from a single integer seed, so a failing case can be
 * re-created with `randomExpression(seed, options)`.  `forEachRandomExpression`
 * runs a check over many seeds and, when it fails, reports the seed and the
 * printed expression.
 *
 * The defaults keep expressions in the range a tutor would see: at most 4
 * levels deep and 30 nodes, with small integers and the variables `x` and
 * `y`.
 */
import * as Semantic from '@math-blocks/semantic';
import type { TwoOrMore } from '@math-blocks/core';

import { getNodes } from '../node-utils';
import { mulberry32, type Rng } from '../oracle/prng';
import { parse, print } from '../test-util';
import { shrinkExpression } from './shrink-expression';

const { builders } = Semantic;
type Node = Semantic.types.Node;

export { mulberry32, type Rng };

/**
 * @param rng The random number generator to draw from.
 * @param min The smallest integer to return.
 * @param max The largest integer to return.
 * @returns A random integer from `min` to `max`, both included.
 */
export const randomInt = (rng: Rng, min: number, max: number): number =>
  min + Math.floor(rng() * (max - min + 1));

/**
 * @param rng The random number generator to draw from.
 * @param items The items to pick from.  There must be at least one.
 * @returns One of `items`, each equally likely.
 */
export const pick = <T>(rng: Rng, items: readonly T[]): T =>
  items[Math.floor(rng() * items.length)];

/** Picks a key of `weights` with probability proportional to its weight. */
const weighted = <K extends string>(
  rng: Rng,
  weights: Readonly<Record<K, number>>,
): K => {
  const entries = Object.entries(weights) as [K, number][];
  const total = entries.reduce((sum, [, w]) => sum + w, 0);
  let r = rng() * total;
  for (const [key, w] of entries) {
    r -= w;
    if (r < 0) {
      return key;
    }
  }
  return entries[entries.length - 1][0];
};

/**
 * The operators the generator can use.  They match what `simplify`'s rules
 * work on.  Roots, `abs`, trig functions and logs can be added once the solver
 * handles them.
 *
 * Leave a new operator out of `ALL_OPERATORS`, and have tests opt in with
 * `operators`.  Adding it there changes what every seed makes, which breaks
 * the examples in `random.test.ts` and every known-bug list keyed by seed.
 *
 * The oracle needs to learn it too.  `evaluate` in `oracle/evaluate.ts`
 * handles only +, -, *, / and integer powers, and anything else makes the
 * oracle's checks say `unknown`.
 */
export type Operator = 'add' | 'sub' | 'mul' | 'neg' | 'div' | 'pow';

export const ALL_OPERATORS: readonly Operator[] = [
  'add',
  'sub',
  'mul',
  'neg',
  'div',
  'pow',
];

export type ExpressionOptions = {
  /** Variable names to use.  Pass `[]` for numeric expressions. */
  readonly variables?: readonly string[];
  /** The deepest an operator can be nested.  0 gives a single leaf. */
  readonly maxDepth?: number;
  /** The most nodes an expression can have. */
  readonly maxNodes?: number;
  /**
   * Integers are picked from 0 to `maxInt`.  With `div`, fractions need a
   * denominator of at least 2, so `maxInt` must be 2 or more.
   */
  readonly maxInt?: number;
  /** The largest exponent of a power.  Exponents start at 0. */
  readonly maxExponent?: number;
  /** The operators to use.  `sub` is an `Add` with a subtracted term. */
  readonly operators?: readonly Operator[];
};

const DEFAULTS: Required<ExpressionOptions> = {
  variables: ['x', 'y'],
  maxDepth: 4,
  maxNodes: 30,
  maxInt: 12,
  maxExponent: 3,
  operators: ALL_OPERATORS,
};

const integer = (rng: Rng, min: number, max: number): Node =>
  builders.number(String(randomInt(rng, min, max)));

const leaf = (rng: Rng, opts: Required<ExpressionOptions>): Node => {
  const kind = weighted(rng, {
    integer: 4,
    variable: opts.variables.length > 0 ? 4 : 0,
    fraction: opts.operators.includes('div') ? 1 : 0,
    negative: opts.operators.includes('neg') ? 1 : 0,
  });
  switch (kind) {
    case 'integer':
      return integer(rng, 0, opts.maxInt);
    case 'variable':
      return builders.identifier(pick(rng, opts.variables));
    case 'fraction':
      return builders.div(
        integer(rng, 1, opts.maxInt),
        integer(rng, 2, opts.maxInt),
      );
    case 'negative':
      return builders.neg(integer(rng, 1, opts.maxInt));
  }
};

// The parser makes a product implicit when its factors are written side by
// side, as in `2x`, `2(x + 1)` and `xy`.  It can't do that when a later
// factor starts with a digit or a minus sign, as in `2 \cdot 3` or
// `x \cdot -2`.  `-2x` would also parse as `-(2x)`, so a product that starts
// with a negative is written `-2 \cdot x`.  And `x(y + 1)` and `x^2(y + 1)`
// can read as function calls, which the parser doesn't always handle, so a
// parenthesized factor is only implicit after a number or another
// parenthesized factor.
const canBeImplicit = (factors: readonly Node[]): boolean =>
  factors[0].type !== 'Neg' &&
  factors.slice(1).every((factor, i) => {
    const prev = factors[i];
    return (
      factor.type === 'Identifier' ||
      (factor.type === 'Add' &&
        (prev.type === 'Number' || prev.type === 'Add')) ||
      (factor.type === 'Power' && factor.base.type === 'Identifier')
    );
  });

// The parser flattens `a + b + c` and `a \cdot b \cdot c` into one node, and
// the printer leaves out the parentheses in `a \cdot (b \cdot c)`, so an
// `Add` or `Mul` operand of the same type is spliced into its parent.
const operands = (
  rng: Rng,
  depth: number,
  opts: Required<ExpressionOptions>,
  type: 'Add' | 'Mul',
): TwoOrMore<Node> => {
  const count = rng() < 0.75 ? 2 : 3;
  const args: Node[] = [];
  for (let i = 0; i < count; i++) {
    const arg = expression(rng, depth - 1, opts);
    if (arg.type === type) {
      args.push(...arg.args);
    } else {
      args.push(arg);
    }
  }
  return args as unknown as TwoOrMore<Node>;
};

const expression = (
  rng: Rng,
  depth: number,
  opts: Required<ExpressionOptions>,
): Node => {
  // Leaves get more likely further down, so that trees vary in shape.
  if (
    depth <= 0 ||
    opts.operators.length === 0 ||
    rng() < 0.15 + 0.15 * (opts.maxDepth - depth)
  ) {
    return leaf(rng, opts);
  }

  switch (pick(rng, opts.operators)) {
    case 'add':
      return builders.add(operands(rng, depth, opts, 'Add'));
    case 'sub': {
      // A subtraction is an `Add` whose later terms can be `Neg` nodes with
      // `subtraction` set, e.g. `x - 3` is `Add(x, Neg(3, subtraction))`.
      const [first, ...rest] = operands(rng, depth, opts, 'Add');
      return builders.add([
        first,
        ...rest.map((term, i) =>
          // A term spliced in from an operand may already be subtracted.
          Semantic.util.isSubtraction(term) || (i > 0 && rng() < 0.5)
            ? term
            : builders.neg(term, true),
        ),
      ]);
    }
    case 'mul': {
      const factors = operands(rng, depth, opts, 'Mul');
      return builders.mul(factors, canBeImplicit(factors));
    }
    case 'neg':
      return builders.neg(expression(rng, depth - 1, opts));
    case 'div':
      return builders.div(
        expression(rng, depth - 1, opts),
        expression(rng, depth - 1, opts),
      );
    case 'pow':
      return builders.pow(
        expression(rng, depth - 1, opts),
        integer(rng, 0, opts.maxExponent),
      );
  }
};

/**
 * Prints `node` and parses it again, so that it has the shape the parser
 * gives for what a student would type.  The generator already avoids most
 * differences (see the comments above), but the parser has quirks that aren't
 * worth copying, e.g. `y(x + 1)z` is parsed as `(y(x + 1))z`.
 */
const asParsed = (node: Node): Node => parse(print(node));

/**
 * Makes a random expression.  The same seed and options always give the same
 * expression (apart from node ids).
 *
 * @param seed Picks the expression.
 * @param options Limits on size, numbers and operators.  Any left out take
 *   their defaults: variables `x` and `y`, depth 4, 30 nodes, integers up to
 *   12, exponents up to 3, and every operator.
 * @returns The expression, shaped as the parser would give it.
 * @throws Error when `div` is allowed and `maxInt` is less than 2.
 */
export const randomExpression = (
  seed: number,
  options: ExpressionOptions = {},
): Node => {
  const opts = { ...DEFAULTS, ...options };
  if (opts.operators.includes('div') && opts.maxInt < 2) {
    throw new Error('maxInt must be at least 2 when div is used');
  }
  const rng = mulberry32(seed);
  // Draw again until the expression is small enough.  The depth limit keeps
  // most draws under the limit, so this rarely takes more than a few tries.
  for (let attempt = 0; attempt < 100; attempt++) {
    const node = asParsed(expression(rng, opts.maxDepth, opts));
    if (getNodes(node).length <= opts.maxNodes) {
      return node;
    }
  }
  return asParsed(leaf(rng, opts));
};

export type RunOptions = ExpressionOptions & {
  /** How many expressions to check.  `FUZZ_RUNS` overrides it. */
  readonly runs?: number;
  /** The seed of the first expression.  `FUZZ_SEED` overrides it. */
  readonly seed?: number;
};

/**
 * The value of the environment variable `name` as a whole number, or
 * `undefined` if it isn't set.  Throws on anything else, such as `100k`,
 * which would otherwise run no cases at all.
 */
const envNumber = (name: string): number | undefined => {
  const value = process.env[name];
  if (value === undefined || value === '') {
    return undefined;
  }
  const n = Number(value);
  if (!Number.isSafeInteger(n) || n < 0) {
    throw new Error(`${name} must be a whole number, got ${value}`);
  }
  return n;
};

/**
 * The seeds `forEachRandomExpression` uses.  Set `FUZZ_SEED` to start
 * somewhere else, and `FUZZ_RUNS` to check more (or fewer) cases, e.g.
 * `FUZZ_RUNS=100000 pnpm vitest run ...`.
 *
 * @param options `runs` (default 500) and `seed` (default 1).  The
 *   environment variables override them.
 * @returns `runs` consecutive seeds, starting at `seed`.
 * @throws Error when `FUZZ_SEED` or `FUZZ_RUNS` isn't a whole number.
 */
export const seeds = ({ runs = 500, seed = 1 }: RunOptions = {}): number[] => {
  const first = envNumber('FUZZ_SEED') ?? seed;
  const count = envNumber('FUZZ_RUNS') ?? runs;
  return Array.from({ length: count }, (_, i) => first + i);
};

/**
 * @param node The expression to print.
 * @returns `node` as LaTeX for a failure message, or as JSON if the printer
 *   can't handle it.
 */
export const printForFailure = (node: Node): string => {
  try {
    return print(node);
  } catch {
    return JSON.stringify(node);
  }
};

/**
 * Calls `check` with a random expression for each seed from `seeds(options)`.
 * If `check` throws, rethrows with the seed and the printed expression, so
 * that the case can be re-created with `randomExpression(seed, options)`.
 * The message also gives the smallest expression that `shrinkExpression`
 * finds that `check` still throws on, if it's smaller.
 *
 * @param options Which seeds to use, as for `seeds`, and the options for the
 *   random expressions.
 * @param check Throws if the expression fails the check.
 */
export const forEachRandomExpression = (
  options: RunOptions,
  check: (node: Node, seed: number) => void,
): void => {
  for (const seed of seeds(options)) {
    const node = randomExpression(seed, options);
    try {
      check(node, seed);
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      const shrunk = shrinkExpression(node, (candidate) => {
        try {
          check(candidate, seed);
          return false;
        } catch {
          return true;
        }
      });
      const smallest =
        shrunk === node
          ? ''
          : `\nSmallest failing expression found: ${printForFailure(shrunk)}`;
      throw new Error(
        `Failed for randomExpression(${seed}): ${printForFailure(node)}${smallest}\n${message}`,
        { cause: e },
      );
    }
  }
};
