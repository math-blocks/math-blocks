import { types, builders, NodeType } from '@math-blocks/semantic';

import { StepKind, type DraftStep, type NodeLink } from '../../types';

import { cancelledFactors } from './reduce-fraction';

/**
 * The parts of adding a sum of numbers that has fractions in it, e.g.
 * `1/3 + 2 -> 1/3 + 6/3 -> 7/3`.
 */
export type FractionSum = {
  /**
   * The terms written with their common denominator, e.g. `1/3`, `6/3`, or
   * `undefined` if they already have one.  Each term keeps its sign.
   */
  readonly common?: readonly types.Node[];
  /**
   * The sum as one fraction, with the numerators added, e.g. `7/3`.  A
   * negative sum is a `Neg` that isn't a subtraction.
   */
  readonly combined: types.Node;
  /**
   * `combined` in lowest terms, or `undefined` if it already is, e.g. `1/2`
   * for `3/6`.
   */
  readonly reduced?: types.Node;
};

type Term = {
  readonly sign: 1 | -1;
  readonly num: number;
  readonly den: number;
};

const toInteger = (node: types.Node): number | undefined => {
  if (node.type !== NodeType.Number) {
    return undefined;
  }
  const value = Number(node.value);
  return Number.isInteger(value) ? value : undefined;
};

/**
 * Reads a term written as an integer or a fraction of integers, with or
 * without a sign in front.
 */
const toTerm = (node: types.Node): Term | undefined => {
  if (node.type === NodeType.Neg) {
    const term = toTerm(node.arg);
    return term && { ...term, sign: term.sign === 1 ? -1 : 1 };
  }
  if (node.type === NodeType.Div) {
    const num = toInteger(node.args[0]);
    const den = toInteger(node.args[1]);
    return num !== undefined && den !== undefined && den !== 0
      ? { sign: 1, num, den }
      : undefined;
  }
  const num = toInteger(node);
  return num !== undefined ? { sign: 1, num, den: 1 } : undefined;
};

const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b));
const lcm = (a: number, b: number): number => (a / gcd(a, b)) * b;

const fraction = (num: number, den: number): types.Node => {
  const abs =
    den === 1
      ? builders.number(String(Math.abs(num)))
      : builders.div(
          builders.number(String(Math.abs(num))),
          builders.number(String(den)),
        );
  return num < 0 ? builders.neg(abs) : abs;
};

/**
 * Puts `abs` inside the same signs as `node`, e.g. `-(-2)` with `6/3` gives
 * `-(-6/3)`.
 */
const withSigns = (node: types.Node, abs: types.Node): types.Node =>
  node.type === NodeType.Neg
    ? builders.neg(withSigns(node.arg, abs), node.subtraction)
    : abs;

/**
 * Works out the parts of adding `terms` when at least one of them is a
 * fraction: writing them with a common denominator, adding the numerators,
 * and reducing the result.  Returns `undefined` if none of the terms is a
 * fraction, or if a term isn't an integer or a fraction of integers.
 *
 * @param terms the terms of a sum, each with its sign, e.g. `1/3` and `- 2`.
 */
export const addFractions = (
  terms: readonly types.Node[],
): FractionSum | undefined => {
  const parsed: Term[] = [];
  for (const node of terms) {
    const term = toTerm(node);
    if (!term) {
      return undefined;
    }
    parsed.push(term);
  }
  if (parsed.every((term) => term.den === 1)) {
    return undefined;
  }

  const den = parsed.reduce((acc, term) => lcm(acc, term.den), 1);

  let common: types.Node[] | undefined;
  if (parsed.some((term) => term.den !== den)) {
    common = terms.map((node, index) => {
      const term = parsed[index];
      if (term.den === den) {
        return node;
      }
      const abs = builders.div(
        builders.number(String((term.num * den) / term.den)),
        builders.number(String(den)),
      );
      return withSigns(node, abs);
    });
  }

  const num = parsed.reduce(
    (acc, term) => acc + (term.sign * term.num * den) / term.den,
    0,
  );
  const combined = fraction(num, den);
  const divisor = gcd(Math.abs(num), den);
  const reduced =
    divisor > 1 ? fraction(num / divisor, den / divisor) : undefined;

  return { common, combined, reduced };
};

/**
 * Puts the terms of a sum back into the expression they came from.  Returns
 * the new expression and, in the same order as `terms`, the nodes in it that
 * stand for each term.
 */
export type PlaceTerms = (terms: readonly types.Node[]) => {
  readonly after: types.Node;
  readonly placed: readonly types.Node[];
};

/**
 * The substeps of adding `terms`, a sum of numbers with at least one fraction
 * in it, e.g. `1/3 + 2 -> 1/3 + 6/3 -> 7/3`.  Each substep goes from the whole
 * expression `before` to the whole expression after it, using `place` to put
 * the terms back in.  Returns `undefined` if `addFractions` can't add them.
 */
export const addFractionsSteps = (
  before: types.Node,
  terms: readonly types.Node[],
  place: PlaceTerms,
): { readonly steps: DraftStep[]; readonly after: types.Node } | undefined => {
  const sum = addFractions(terms);
  if (!sum) {
    return undefined;
  }

  const steps: DraftStep[] = [];
  let current = before;
  let currentTerms = terms;

  if (sum.common) {
    const { after, placed } = place(sum.common);
    const links: NodeLink[] = [];
    sum.common.forEach((term, index) => {
      if (term !== terms[index]) {
        links.push([terms[index].id, placed[index].id]);
      }
    });
    steps.push({
      kind: StepKind.WriteWithCommonDenominator,
      message: 'write the fractions with a common denominator',
      before: current,
      after,
      substeps: [],
      links,
    });
    current = after;
    currentTerms = placed;
  }

  const combined = place([sum.combined]);
  steps.push({
    kind: StepKind.AddNumerators,
    message: 'add the numerators',
    before: current,
    after: combined.after,
    substeps: [],
    links: currentTerms.map(
      (term) => [term.id, combined.placed[0].id] as const,
    ),
  });
  current = combined.after;

  if (sum.reduced) {
    const reduced = place([sum.reduced]);
    steps.push({
      kind: StepKind.ReduceFraction,
      message: 'reduce fraction',
      before: current,
      after: reduced.after,
      substeps: [],
      links: [[combined.placed[0].id, reduced.placed[0].id]],
      cancelled: cancelledFactors(sum.combined),
    });
    current = reduced.after;
  }

  return { steps, after: current };
};
