/**
 * Asks SymPy (see `sympy_oracle.py`) questions about math problems.
 */
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import * as Semantic from '@math-blocks/semantic';

type Node = Semantic.types.Node;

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
 * become fractions so that SymPy works with exact rationals.  Throws for
 * nodes it doesn't handle.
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
    default: {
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

export type Query =
  | {
      readonly op: 'same_solutions';
      readonly a: string[];
      readonly b: string[];
      readonly var: string;
    }
  | { readonly op: 'equivalent'; readonly a: string; readonly b: string }
  | { readonly op: 'simplest'; readonly text: string; readonly value: string };

export type Answer = {
  /** SymPy's answer, or null if it couldn't decide. */
  readonly result: boolean | null;
  /** For same_solutions, the two solution sets, for reports. */
  readonly a?: string;
  readonly b?: string;
  readonly error?: string;
};

export const sameSolutions = (a: Node, b: Node, variable: string): Query => ({
  op: 'same_solutions',
  a: relations(a),
  b: relations(b),
  var: variable,
});

export const equivalent = (a: Node, b: Node): Query => ({
  op: 'equivalent',
  a: toSympy(a),
  b: toSympy(b),
});

export const simplest = (text: string, value: Node): Query => ({
  op: 'simplest',
  text,
  value: toSympy(value),
});

/**
 * Answers every query with one run of the Python script.  The interpreter is
 * `$ORACLE_PYTHON`, or `python3`.  It runs asynchronously so that a long run
 * doesn't block the test runner.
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
