/**
 * Asks SymPy (see `sympy_oracle.py`) questions about math problems.
 */
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import * as Semantic from '@math-blocks/semantic';

type Node = Semantic.types.Node;

/** SymPy's name for each trig function and inverse trig function. */
const FUNCTIONS: Readonly<Record<string, string>> = {
  Sin: 'sin',
  Cos: 'cos',
  Tan: 'tan',
  Cot: 'cot',
  Sec: 'sec',
  Csc: 'csc',
  ArcSin: 'asin',
  ArcCos: 'acos',
  ArcTan: 'atan',
  ArcCot: 'acot',
  ArcSec: 'asec',
  ArcCsc: 'acsc',
};

const RELATIONS: Readonly<Record<string, string>> = {
  Equals: 'Eq',
  LessThan: 'Lt',
  LessThanOrEquals: 'Le',
  GreaterThan: 'Gt',
  GreaterThanOrEquals: 'Ge',
};

/**
 * Writes `node` in SymPy's syntax, with every operation in parentheses so
 * that SymPy never has to guess how an implicit product groups.  Decimals
 * become fractions so that SymPy works with exact rationals.  Trig functions
 * take their angles in radians.
 *
 * @param node The expression or relation to write.
 * @returns The SymPy source text, such as `Eq((2*x), 4)`.
 * @throws Error when `node`, or a node inside it, has a type that this
 *   function doesn't handle.
 */
export const toSympy = (node: Node): string => {
  const args = (nodes: readonly Node[], op: string): string =>
    `(${nodes.map(toSympy).join(op)})`;
  switch (node.type) {
    case 'Number': {
      // The parser only makes unsigned integers and decimals.  Anything else,
      // such as fraction.js's repeating decimal `0.(6)`, is a bug.
      if (!/^[0-9]+(\.[0-9]+)?$/.test(node.value)) {
        throw new Error(`malformed number ${node.value}`);
      }
      const [whole, frac = ''] = node.value.split('.');
      // Python reads `05` as an error, so drop leading zeros: 0.5 is 5/10.
      const digits = `${whole}${frac}`.replace(/^0+(?=[0-9])/, '');
      return frac ? `(${digits}/1${'0'.repeat(frac.length)})` : digits;
    }
    case 'Identifier':
      if (node.subscript) {
        throw new Error('subscripts are not supported');
      }
      return node.name;
    case 'Parens':
      return `(${toSympy(node.arg)})`;
    case 'Add':
      return args(node.args, ' + ');
    case 'Mul':
      return args(node.args, '*');
    case 'Neg':
      return `(-${toSympy(node.arg)})`;
    case 'Div':
      return `(${toSympy(node.args[0])}/${toSympy(node.args[1])})`;
    case 'Power':
      return `(${toSympy(node.base)}**${toSympy(node.exp)})`;
    case 'Root':
      return node.sqrt
        ? `sqrt(${toSympy(node.radicand)})`
        : `root(${toSympy(node.radicand)}, ${toSympy(node.index)})`;
    case 'AbsoluteValue':
      return `Abs(${toSympy(node.arg)})`;
    case 'Pi':
      return 'pi';
    case 'Quantity':
      // `sympy_oracle.py` reads `deg(30)` as `30*pi/180`, so an angle in
      // degrees equals the same angle in radians.
      if (node.unit !== 'degree') {
        throw new Error(`the unit ${String(node.unit)} is not supported`);
      }
      return `deg(${toSympy(node.arg)})`;
    default: {
      const fn = FUNCTIONS[node.type];
      if (fn && 'arg' in node) {
        return `${fn}(${toSympy(node.arg)})`;
      }
      const relation = RELATIONS[node.type];
      if (relation && 'args' in node && node.args.length === 2) {
        const [left, right] = node.args as readonly Node[];
        return `${relation}(${toSympy(left)}, ${toSympy(right)})`;
      }
      throw new Error(`${node.type} is not supported`);
    }
  }
};

/**
 * The relations in a problem or an answer: one relation, or each of the
 * relations of a `Sequence`, such as a quadratic's answer `x = -2, x = -3`.
 */
const relations = (node: Node): string[] =>
  node.type === 'Sequence' ? node.args.map(toSympy) : [toSympy(node)];

/**
 * An interval from `lo` to `hi`.  Both ends are closed unless `leftOpen` or
 * `rightOpen` says otherwise.
 *
 * @template T The type of the ends: a `Node` for callers, or its SymPy text
 *   in a `Query`.
 */
export type Interval<T> = {
  readonly lo: T;
  readonly hi: T;
  readonly leftOpen?: boolean;
  readonly rightOpen?: boolean;
};

export type Query =
  | {
      readonly op: 'same_solutions';
      readonly a: string[];
      readonly b: string[];
      readonly var: string;
      /** Only solutions in it count. */
      readonly interval?: Interval<string>;
      /** The integer parameters of a general solution, such as `k`. */
      readonly integers?: readonly string[];
    }
  | { readonly op: 'equivalent'; readonly a: string; readonly b: string }
  | {
      readonly op: 'derivative';
      readonly a: string;
      readonly b: string;
      readonly var: string;
    }
  | { readonly op: 'simplest'; readonly text: string; readonly value: string }
  | { readonly op: 'coterminal'; readonly a: string; readonly b: string }
  | {
      readonly op: 'reference_angle';
      readonly a: string;
      readonly b: string;
    };

export type Answer = {
  /** SymPy's answer, or null if it couldn't decide. */
  readonly result: boolean | null;
  /** For same_solutions, the two solution sets, for reports. */
  readonly a?: string;
  readonly b?: string;
  readonly error?: string;
};

export type SolutionOptions = {
  /**
   * Only count solutions in this interval, such as `0 \le x < 2\pi` for
   * `{ lo: 0, hi: 2\pi, rightOpen: true }`.  It applies to both sides, so
   * an answer `x = 2\pi` on `0 \le x < 2\pi` has no solutions.
   */
  readonly interval?: Interval<Node>;
  /**
   * The integer parameters of a general solution, such as `k` in `x =
   * \frac{\pi}{6} + 2k\pi`.  A relation with one of them stands for its
   * solutions at every integer value of it.
   */
  readonly integers?: readonly string[];
};

/**
 * Asks whether two problems have the same solutions.
 *
 * @param a The first relation, or a `Sequence` of relations.
 * @param b The second relation, or a `Sequence` of relations.
 * @param variable The variable to solve for.
 * @param options Restrict the solutions to an interval, or name the integer
 *   parameters of a general solution.
 * @returns The query to pass to `ask`.
 */
export const sameSolutions = (
  a: Node,
  b: Node,
  variable: string,
  { interval, integers }: SolutionOptions = {},
): Query => ({
  op: 'same_solutions',
  a: relations(a),
  b: relations(b),
  var: variable,
  ...(interval && {
    interval: {
      ...interval,
      lo: toSympy(interval.lo),
      hi: toSympy(interval.hi),
    },
  }),
  ...(integers && { integers }),
});

/**
 * Asks whether two expressions are equal for every value of their variables.
 *
 * @param a The first expression.
 * @param b The second expression.
 * @returns The query to pass to `ask`.
 */
export const equivalent = (a: Node, b: Node): Query => ({
  op: 'equivalent',
  a: toSympy(a),
  b: toSympy(b),
});

/**
 * Asks whether `b` is the derivative of `a`.
 *
 * @param a The expression to differentiate.
 * @param b What its derivative should be.
 * @param variable The variable to differentiate with respect to.
 * @returns The query to pass to `ask`.
 */
export const derivative = (a: Node, b: Node, variable: string): Query => ({
  op: 'derivative',
  a: toSympy(a),
  b: toSympy(b),
  var: variable,
});

/**
 * Asks whether `text` is the number `value` in simplest form: a fraction in
 * lowest terms, or a decimal with that value.
 *
 * @param text A number as the solver printed it, such as `10/4` or `2.5`.
 * @param value The number it should equal.  SymPy answers `null` when it
 *   isn't rational.
 * @returns The query to pass to `ask`.
 */
export const simplest = (text: string, value: Node): Query => ({
  op: 'simplest',
  text,
  value: toSympy(value),
});

/**
 * Asks whether the angles `a` and `b` are coterminal: they differ by a whole
 * number of full turns, such as `480°` and `120°`.
 *
 * @param a The first angle, in degrees or radians.
 * @param b The second angle.
 * @returns The query to pass to `ask`.
 */
export const coterminal = (a: Node, b: Node): Query => ({
  op: 'coterminal',
  a: toSympy(a),
  b: toSympy(b),
});

/**
 * Asks whether `b` is the reference angle of `a`: the acute angle between
 * `a` and the x-axis, such as `60°` for `120°` or for `480°`.
 *
 * @param a The angle, in degrees or radians.
 * @param b Its reference angle.
 * @returns The query to pass to `ask`.
 */
export const referenceAngle = (a: Node, b: Node): Query => ({
  op: 'reference_angle',
  a: toSympy(a),
  b: toSympy(b),
});

/**
 * Answers every query with one run of the Python script.  The interpreter is
 * `$ORACLE_PYTHON`, or `python3`.  It runs asynchronously so that a long run
 * doesn't block the test runner.
 *
 * @param queries The queries, built with `sameSolutions`, `equivalent`,
 *   `derivative`, `simplest`, `coterminal` and `referenceAngle`.
 * @returns One answer for each query, in the same order.
 * @throws Error when the script fails, such as when SymPy isn't installed,
 *   or when it returns the wrong number of answers.
 */
export const ask = async (queries: readonly Query[]): Promise<Answer[]> => {
  const python = process.env.ORACLE_PYTHON || 'python3';
  const script = fileURLToPath(new URL('./sympy_oracle.py', import.meta.url));
  const child = spawn(python, [script], { stdio: ['pipe', 'pipe', 'pipe'] });
  let stdout = '';
  let stderr = '';
  child.stdout.setEncoding('utf8').on('data', (chunk: string) => {
    stdout += chunk;
  });
  child.stderr.setEncoding('utf8').on('data', (chunk: string) => {
    stderr += chunk;
  });
  const done = new Promise<number | null>((resolve, reject) => {
    child.on('error', reject);
    child.on('close', resolve);
  });
  // If Python exits before reading all of stdin, e.g. because SymPy isn't
  // installed, the write fails with EPIPE. The exit status reports that, with
  // a better message, so the write error itself is ignored.
  child.stdin.on('error', () => {});
  child.stdin.end(queries.map((q) => JSON.stringify(q)).join('\n'));
  const status = await done.catch((e: unknown) => {
    stderr += String(e);
    return null;
  });
  if (status !== 0) {
    throw new Error(
      `${python} sympy_oracle.py failed: ${stderr}\n` +
        'Install SymPy with `pip install -r oracle/requirements.txt`, or set ' +
        'ORACLE_PYTHON to a Python that has it.',
    );
  }
  const answers = stdout
    .split('\n')
    .filter((line) => line.trim() !== '')
    .map((line) => JSON.parse(line) as Answer);
  if (answers.length !== queries.length) {
    throw new Error(
      `expected ${queries.length} answers, got ${answers.length}`,
    );
  }
  return answers;
};
