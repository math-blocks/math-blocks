import { builders, types } from '@math-blocks/semantic';

import { cloneNode } from '../../node-utils';
import { StepKind, type DraftStep, type NodeLink } from '../../types';

type Node = types.Node;

/**
 * A trig or inverse trig function of one argument, such as `\sin u`.
 */
export type TrigFunction =
  | types.Sin
  | types.Cos
  | types.Tan
  | types.Cot
  | types.Sec
  | types.Csc
  | types.ArcSin
  | types.ArcCos
  | types.ArcTan
  | types.ArcCot
  | types.ArcSec
  | types.ArcCsc;

type TrigRule = {
  readonly kind: TrigRuleKind;
  /**
   * The derivative with respect to `u` of the function of `u`, without its
   * sign, e.g. `\sec u \tan u` for `\sec u`.  `u` is a fresh copy of the
   * function's argument each time it's called.
   */
  readonly derivative: (u: () => Node) => Node;
  /** Whether the derivative is negative, e.g. `-\sin u` for `\cos u`. */
  readonly negative: boolean;
};

export type TrigRuleKind =
  | StepKind.SinRule
  | StepKind.CosRule
  | StepKind.TanRule
  | StepKind.CotRule
  | StepKind.SecRule
  | StepKind.CscRule
  | StepKind.ArcSinRule
  | StepKind.ArcCosRule
  | StepKind.ArcTanRule
  | StepKind.ArcCotRule
  | StepKind.ArcSecRule
  | StepKind.ArcCscRule;

const one = (): Node => builders.number('1');
const two = (): Node => builders.number('2');
const square = (u: Node): Node => builders.pow(u, two());
// `\sqrt{1 - u^2}`
const sqrtOneMinusSquare = (u: Node): Node =>
  builders.sqrt(builders.add([one(), builders.neg(square(u), true)]));
// `|u| \sqrt{u^2 - 1}`
const absSqrtSquareMinusOne = (u: () => Node): Node =>
  builders.mul(
    [
      builders.abs(u()),
      builders.sqrt(builders.add([square(u()), builders.neg(one(), true)])),
    ],
    true,
  );

/**
 * The derivative of each trig and inverse trig function, as it's written in
 * a table of derivatives.
 */
const RULES: Readonly<Record<TrigFunction['type'], TrigRule>> = {
  Sin: {
    kind: StepKind.SinRule,
    derivative: (u) => builders.cos(u()),
    negative: false,
  },
  Cos: {
    kind: StepKind.CosRule,
    derivative: (u) => builders.sin(u()),
    negative: true,
  },
  Tan: {
    kind: StepKind.TanRule,
    derivative: (u) => square(builders.sec(u())),
    negative: false,
  },
  Cot: {
    kind: StepKind.CotRule,
    derivative: (u) => square(builders.csc(u())),
    negative: true,
  },
  Sec: {
    kind: StepKind.SecRule,
    derivative: (u) =>
      builders.mul([builders.sec(u()), builders.tan(u())], true),
    negative: false,
  },
  Csc: {
    kind: StepKind.CscRule,
    derivative: (u) =>
      builders.mul([builders.csc(u()), builders.cot(u())], true),
    negative: true,
  },
  ArcSin: {
    kind: StepKind.ArcSinRule,
    derivative: (u) => builders.div(one(), sqrtOneMinusSquare(u())),
    negative: false,
  },
  ArcCos: {
    kind: StepKind.ArcCosRule,
    derivative: (u) => builders.div(one(), sqrtOneMinusSquare(u())),
    negative: true,
  },
  ArcTan: {
    kind: StepKind.ArcTanRule,
    derivative: (u) => builders.div(one(), builders.add([one(), square(u())])),
    negative: false,
  },
  ArcCot: {
    kind: StepKind.ArcCotRule,
    derivative: (u) => builders.div(one(), builders.add([one(), square(u())])),
    negative: true,
  },
  ArcSec: {
    kind: StepKind.ArcSecRule,
    derivative: (u) => builders.div(one(), absSqrtSquareMinusOne(u)),
    negative: false,
  },
  ArcCsc: {
    kind: StepKind.ArcCscRule,
    derivative: (u) => builders.div(one(), absSqrtSquareMinusOne(u)),
    negative: true,
  },
};

export const isTrigFunction = (node: Node): node is TrigFunction =>
  node.type in RULES;

/**
 * Differentiates a trig or inverse trig function of `variable`, or of an
 * expression in it.
 *
 * - Of the variable itself, it's one step, named for the function's rule,
 *   e.g. `\sin x` -> `\cos x` is 'sin-rule'.
 * - Of anything else, such as `\sin(3x)`, it's the chain rule: the outer
 *   function's derivative, with the argument left as it is, times the
 *   argument's derivative, e.g. `3 \cos(3x)`.  The step's substeps are the
 *   function's rule, `\sin(3x)` -> `\cos(3x)`, and the argument's
 *   derivative, `3x` -> `3`, as a student would work them out on the side.
 *   The argument's derivative goes first, like a coefficient, as in the
 *   power rule's chain rule.
 *
 * The argument is copied into the derivative, so that a product rule that
 * uses both the function and its derivative doesn't have the same node in
 * its answer twice.
 */
export const trigRule = (
  differentiate: (node: Node) => DraftStep | void,
  node: TrigFunction,
  variable: string,
): DraftStep | void => {
  const rule = RULES[node.type];
  const links: NodeLink[] = [];
  const u = (): Node => cloneNode(node.arg, links);
  const derivative = rule.derivative(u);
  const outer: DraftStep = {
    kind: rule.kind,
    before: node,
    after: rule.negative ? builders.neg(derivative) : derivative,
    substeps: [],
    links: [[node.id, derivative.id], ...links],
  };

  if (node.arg.type === 'Identifier' && node.arg.name === variable) {
    return outer;
  }

  const inner = differentiate(node.arg);
  if (!inner) {
    return;
  }
  // `-\sin(x^2)` times `2x` is `-2x\sin(x^2)`, with the sign in front, and
  // `-\sin(\cos x)` times `-\sin x` is `\sin x \sin(\cos x)`.
  const { after: innerAfter } = inner;
  const innerNegative = innerAfter.type === 'Neg' && !innerAfter.subtraction;
  const innerDerivative =
    innerAfter.type === 'Neg' && !innerAfter.subtraction
      ? innerAfter.arg
      : innerAfter;
  const product = builders.mul(
    [
      innerDerivative,
      ...(derivative.type === 'Mul' ? derivative.args : [derivative]),
    ],
    true,
  );
  return {
    kind: StepKind.ChainRule,
    before: node,
    after: rule.negative !== innerNegative ? builders.neg(product) : product,
    substeps: [outer, inner],
  };
};
