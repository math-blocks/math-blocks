/**
 * The fundamental trig identities, as `simplify` rules:
 *
 * - Pythagorean: `\sin^2 u + \cos^2 u = 1`, `1 + \tan^2 u = \sec^2 u` and
 *   `1 + \cot^2 u = \csc^2 u`, in whichever form a sum has them, e.g.
 *   `1 - \cos^2 x -> \sin^2 x` or `\sec^2 x - 1 -> \tan^2 x`.
 * - Quotient: `\tan u = \frac{\sin u}{\cos u}` and
 *   `\cot u = \frac{\cos u}{\sin u}`.
 * - Reciprocal: `\csc u = \frac{1}{\sin u}`, `\sec u = \frac{1}{\cos u}` and
 *   `\cot u = \frac{1}{\tan u}`.
 * - Even-odd: `\sin(-u) = -\sin u`, `\cos(-u) = \cos u`, and so on.
 * - Cofunction: `\sin(\frac{\pi}{2} - u) = \cos u`, and so on.
 *
 * `simplify` stops at the form a textbook would give, so the quotient and
 * reciprocal identities only write a function in terms of another when a
 * factor next to it then cancels, as in
 * `\tan x \cos x -> \frac{\sin x}{\cos x} \cos x`. The steps that cancel it
 * come from the rules that multiply and reduce fractions, the way a student
 * would write them. Going back, `\frac{\sin x}{\cos x} -> \tan x`, is a
 * deferred tidy rule, so it only applies once nothing else does, and the two
 * never undo each other.
 */
import { builders, NodeType, util, type types } from '@math-blocks/semantic';

import { cloneNode } from '../../node-utils';
import { bind, div, num } from '../../rewrite/pattern';
import { rule } from '../../rewrite/rule';
import type { Rule } from '../../rewrite/types';
import { StepKind, type NodeLink } from '../../types';

type Node = types.Node;

/** A node of one of the six trig functions, e.g. `\sin u`. */
type TrigNode =
  | types.Sin
  | types.Cos
  | types.Tan
  | types.Cot
  | types.Sec
  | types.Csc;

/** The type of each of the six trig functions, e.g. `'Sin'`. */
export type TrigType = TrigNode['type'];

/** The node types of the six trig functions. */
export const TRIG_TYPES: readonly NodeType[] = [
  NodeType.Sin,
  NodeType.Cos,
  NodeType.Tan,
  NodeType.Cot,
  NodeType.Sec,
  NodeType.Csc,
];

const isTrig = (node: Node, type?: TrigType): node is TrigNode =>
  type === undefined
    ? (TRIG_TYPES as readonly string[]).includes(node.type)
    : node.type === type;

/** `type` applied to `arg`, e.g. `\sin u`. */
const trig = (type: TrigType, arg: Node): Node => {
  switch (type) {
    case 'Sin':
      return builders.sin(arg);
    case 'Cos':
      return builders.cos(arg);
    case 'Tan':
      return builders.tan(arg);
    case 'Cot':
      return builders.cot(arg);
    case 'Sec':
      return builders.sec(arg);
    case 'Csc':
      return builders.csc(arg);
  }
};

/** A copy of `node` with fresh ids, for a node that appears twice. */
const copy = (node: Node): Node => cloneNode(node, [] as NodeLink[]);

/** `node` if it's `type` applied to something, or the base of a power of one. */
const trigBase = (node: Node, type: TrigType): TrigNode | undefined => {
  const base = node.type === NodeType.Power ? node.base : node;
  return isTrig(base, type) ? base : undefined;
};

// Pythagorean identities

/**
 * A term of a sum that can be part of a Pythagorean identity: `k f^2(u)`, or
 * a number `k`, written `'one'` as `1` is in `1 + \tan^2 u = \sec^2 u`.
 */
type SquareTerm = {
  readonly negative: boolean;
  /** The coefficient, or `undefined` for 1. */
  readonly coeff: Node | undefined;
  readonly fn: TrigType | 'one';
  /** The function's argument, `u`, unless `fn` is `'one'`. */
  readonly arg: Node | undefined;
};

const isOne = (node: Node): boolean =>
  node.type === NodeType.Number && node.value === '1';

const squareTerm = (term: Node): SquareTerm | undefined => {
  const negative = term.type === NodeType.Neg;
  const unsigned = term.type === NodeType.Neg ? term.arg : term;
  if (util.isRational(unsigned) && unsigned.type !== NodeType.Neg) {
    return {
      negative,
      coeff: isOne(unsigned) ? undefined : unsigned,
      fn: 'one',
      arg: undefined,
    };
  }
  let coeff: Node | undefined;
  let square = unsigned;
  if (
    unsigned.type === NodeType.Mul &&
    unsigned.args.length === 2 &&
    util.isRational(unsigned.args[0]) &&
    unsigned.args[0].type !== NodeType.Neg
  ) {
    coeff = isOne(unsigned.args[0]) ? undefined : unsigned.args[0];
    square = unsigned.args[1];
  }
  if (
    square.type === NodeType.Power &&
    square.exp.type === NodeType.Number &&
    square.exp.value === '2' &&
    isTrig(square.base)
  ) {
    return { negative, coeff, fn: square.base.type, arg: square.base.arg };
  }
  return undefined;
};

/**
 * The Pythagorean identities as `[a, b, c]`, for `a^2 + b^2 = c^2`.
 */
const PYTHAGOREAN_TRIPLES: readonly (readonly (TrigType | 'one')[])[] = [
  ['Sin', 'Cos', 'one'],
  ['Tan', 'one', 'Sec'],
  ['one', 'Cot', 'Csc'],
];

/**
 * What two terms of a sum add up to by a Pythagorean identity, or
 * `undefined` if no identity combines them. Each term's coefficient must be
 * the same, and so must each function's argument:
 *
 * - `a^2 + b^2 = c^2`, e.g. `\sin^2 x + \cos^2 x = 1`, and its negative.
 * - `c^2 - a^2 = b^2`, e.g. `1 - \cos^2 x = \sin^2 x` or
 *   `\sec^2 x - 1 = \tan^2 x`, and `a^2 - c^2 = -b^2`.
 */
export const combineSquares = (
  first: SquareTerm,
  second: SquareTerm,
): SquareTerm | undefined => {
  const sameCoeff =
    first.coeff === undefined || second.coeff === undefined
      ? first.coeff === second.coeff
      : util.deepEquals(first.coeff, second.coeff);
  if (!sameCoeff) {
    return undefined;
  }
  if (
    first.arg !== undefined &&
    second.arg !== undefined &&
    !util.deepEquals(first.arg, second.arg)
  ) {
    return undefined;
  }
  const arg = first.arg ?? second.arg;
  for (const triple of PYTHAGOREAN_TRIPLES) {
    const i = triple.indexOf(first.fn);
    const j = triple.indexOf(second.fn);
    if (i === -1 || j === -1 || i === j) {
      continue;
    }
    if (first.negative === second.negative) {
      // a^2 + b^2 = c^2
      if (i + j === 1) {
        return {
          negative: first.negative,
          coeff: first.coeff,
          fn: triple[2],
          arg,
        };
      }
    } else if (i === 2 || j === 2) {
      // c^2 - a^2 = b^2, and -c^2 + a^2 = -b^2
      const other = i === 2 ? j : i;
      return {
        negative: i === 2 ? first.negative : second.negative,
        coeff: first.coeff,
        fn: triple[1 - other],
        arg,
      };
    }
  }
  return undefined;
};

const squareTermNode = (term: SquareTerm, subtraction: boolean): Node => {
  const value =
    term.fn === 'one' || term.arg === undefined
      ? (term.coeff ?? builders.number('1'))
      : builders.mul(
          [
            ...(term.coeff ? [term.coeff] : []),
            builders.pow(trig(term.fn, term.arg), builders.number('2')),
          ],
          true,
        );
  return term.negative ? builders.neg(value, subtraction) : value;
};

/**
 * `\sin^2 x + \cos^2 x -> 1`, `1 - \cos^2 x -> \sin^2 x`,
 * `1 + \tan^2 x -> \sec^2 x`, `\csc^2 x - \cot^2 x -> 1`, and so on.
 *
 * It combines any two terms of a sum, in either order and with other terms
 * between them, that a Pythagorean identity combines (see `combineSquares`).
 * The result takes the place of the first of them.
 */
export const pythagoreanIdentity: Rule = {
  id: 'pythagorean-identity',
  purpose: 'simplify',
  *apply(node) {
    if (node.type !== NodeType.Add) {
      return;
    }
    // Reading each term once, rather than matching every pair of terms
    // with a pattern, keeps a long sum with no squares of trig functions
    // cheap: `simplify` tries this rule at a sum after every step inside it.
    const terms = node.args.map(squareTerm);
    if (!terms.some((term) => term && term.fn !== 'one')) {
      return;
    }
    for (const [i, a] of terms.entries()) {
      for (const [j, b] of terms.entries()) {
        if (j <= i || !a || !b || (a.fn === 'one' && b.fn === 'one')) {
          continue;
        }
        const result = combineSquares(a, b);
        if (!result) {
          continue;
        }
        const args = node.args.flatMap((arg, k) =>
          k === i ? [squareTermNode(result, i > 0)] : k === j ? [] : [arg],
        );
        yield {
          kind: StepKind.PythagoreanIdentity,
          before: node,
          after: builders.add(args),
          substeps: [],
        };
      }
    }
  },
};

// Quotient and reciprocal identities

/**
 * How to write a trig function in terms of another one that it then
 * cancels with: `\tan u = \frac{\sin u}{\cos u}` cancels with `\cos u`.
 */
type Rewrite = {
  readonly kind: StepKind.QuotientIdentity | StepKind.ReciprocalIdentity;
  /** The function to rewrite, e.g. `tan`. */
  readonly from: TrigType;
  /** The function it cancels with, e.g. `cos`. */
  readonly partner: TrigType;
  /** What `from` applied to `u` becomes. */
  readonly to: (arg: Node) => Node;
};

const REWRITES: readonly Rewrite[] = [
  {
    kind: StepKind.QuotientIdentity,
    from: 'Tan',
    partner: 'Cos',
    to: (u) => builders.div(builders.sin(u), builders.cos(copy(u))),
  },
  {
    kind: StepKind.QuotientIdentity,
    from: 'Cot',
    partner: 'Sin',
    to: (u) => builders.div(builders.cos(u), builders.sin(copy(u))),
  },
  {
    kind: StepKind.ReciprocalIdentity,
    from: 'Cot',
    partner: 'Tan',
    to: (u) => builders.div(builders.number('1'), builders.tan(u)),
  },
  {
    kind: StepKind.ReciprocalIdentity,
    from: 'Sec',
    partner: 'Cos',
    to: (u) => builders.div(builders.number('1'), builders.cos(u)),
  },
  {
    kind: StepKind.ReciprocalIdentity,
    from: 'Csc',
    partner: 'Sin',
    to: (u) => builders.div(builders.number('1'), builders.sin(u)),
  },
];

/**
 * `\tan x \cos x -> \frac{\sin x}{\cos x} \cos x`,
 * `\sec x \cos x -> \frac{1}{\cos x} \cos x`, and the same for `\cot x`
 * with `\sin x` or `\tan x`, and `\csc x` with `\sin x`.
 *
 * In a product, it writes a trig function with the quotient or reciprocal
 * identity when another factor, or the base of a power that's a factor, is
 * the function it then cancels with, with the same argument. Each way to do
 * that is a step of its own, leftmost factor first.
 */
export const rewriteToCancel: Rule = {
  id: 'rewrite-trig-to-cancel',
  purpose: 'expand',
  *apply(node) {
    if (node.type !== NodeType.Mul) {
      return;
    }
    const factors = node.args;
    for (const [i, factor] of factors.entries()) {
      if (!isTrig(factor)) {
        continue;
      }
      for (const rewrite of REWRITES) {
        if (factor.type !== rewrite.from) {
          continue;
        }
        const cancels = factors.some((other, j) => {
          const base = j !== i && trigBase(other, rewrite.partner);
          return base && util.deepEquals(base.arg, factor.arg);
        });
        if (!cancels) {
          continue;
        }
        const after = builders.mul(
          factors.map((f, j) => (j === i ? rewrite.to(factor.arg) : f)),
          node.implicit,
        );
        yield {
          kind: rewrite.kind,
          before: node,
          after,
          substeps: [],
        };
      }
    }
  },
};

/** Writes a quotient of two trig functions as one: `\frac{\sin u}{\cos u}`. */
const QUOTIENTS: readonly (readonly [TrigType, TrigType, TrigType])[] = [
  ['Sin', 'Cos', 'Tan'],
  ['Cos', 'Sin', 'Cot'],
];

/**
 * `\frac{\sin x}{\cos x} -> \tan x` and `\frac{\cos x}{\sin x} -> \cot x`.
 */
export const quotientToTrig = rule({
  id: 'quotient-to-trig',
  purpose: 'simplify',
  kind: StepKind.QuotientIdentity,
  match: div(bind('numerator'), bind('denominator')),
  replace: ({ numerator, denominator }) => {
    for (const [top, bottom, result] of QUOTIENTS) {
      if (
        isTrig(numerator, top) &&
        isTrig(denominator, bottom) &&
        util.deepEquals(numerator.arg, denominator.arg)
      ) {
        return trig(result, numerator.arg);
      }
    }
    return undefined;
  },
});

/** The function whose reciprocal each function is. */
const RECIPROCALS: Readonly<Partial<Record<TrigType, TrigType>>> = {
  Csc: 'Sin',
  Sec: 'Cos',
  Cot: 'Tan',
};

/**
 * `\frac{1}{\csc x} -> \sin x`, `\frac{1}{\sec x} -> \cos x` and
 * `\frac{1}{\cot x} -> \tan x`.
 */
export const reciprocalToTrig = rule({
  id: 'reciprocal-to-trig',
  purpose: 'simplify',
  kind: StepKind.ReciprocalIdentity,
  match: div(num('1'), bind('denominator')),
  replace: ({ denominator }) => {
    if (!isTrig(denominator)) {
      return undefined;
    }
    const result = RECIPROCALS[denominator.type];
    return result && trig(result, denominator.arg);
  },
});

// Even-odd and cofunction identities

const EVEN: ReadonlySet<TrigType> = new Set(['Cos', 'Sec']);

/**
 * `\sin(-x) -> -\sin x` and `\cos(-x) -> \cos x`: cos and sec are even, and
 * the other four are odd.
 */
export const evenOddIdentity: Rule = {
  id: 'even-odd-identity',
  purpose: 'simplify',
  *apply(node) {
    if (
      !isTrig(node) ||
      node.arg.type !== NodeType.Neg ||
      node.arg.subtraction
    ) {
      return;
    }
    const f = trig(node.type, node.arg.arg);
    yield {
      kind: StepKind.EvenOddIdentity,
      before: node,
      after: EVEN.has(node.type) ? f : builders.neg(f),
      substeps: [],
    };
  },
};

const COFUNCTIONS: Readonly<Record<TrigType, TrigType>> = {
  Sin: 'Cos',
  Cos: 'Sin',
  Tan: 'Cot',
  Cot: 'Tan',
  Sec: 'Csc',
  Csc: 'Sec',
};

/** Whether `node` is `\frac{\pi}{2}`. */
const isHalfPi = (node: Node): boolean =>
  node.type === NodeType.Div &&
  node.args[0].type === NodeType.Pi &&
  node.args[1].type === NodeType.Number &&
  node.args[1].value === '2';

/**
 * `\sin(\frac{\pi}{2} - x) -> \cos x`, and the same for each function and
 * its cofunction.
 */
export const cofunctionIdentity: Rule = {
  id: 'cofunction-identity',
  purpose: 'simplify',
  *apply(node) {
    if (
      !isTrig(node) ||
      node.arg.type !== NodeType.Add ||
      node.arg.args.length !== 2
    ) {
      return;
    }
    const [first, second] = node.arg.args;
    if (!isHalfPi(first) || second.type !== NodeType.Neg) {
      return;
    }
    yield {
      kind: StepKind.CofunctionIdentity,
      before: node,
      after: trig(COFUNCTIONS[node.type], second.arg),
      substeps: [],
    };
  },
};
