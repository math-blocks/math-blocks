/**
 * Rounds a problem's exact answer to the precision it asks for, as the last
 * step of a solution.  See `AnswerForm`.
 */
import * as Semantic from '@math-blocks/semantic';

import { getNodes } from '../node-utils';
import { evaluate, UNDEFINED, UnsupportedError } from '../oracle/evaluate';
import { evaluateNumeric } from '../oracle/numeric';
import { Rational } from '../oracle/rational';
import { StepKind } from '../types';
import type { AnswerForm, DraftStep, Precision } from '../types';

type Node = Semantic.types.Node;
const { builders } = Semantic;

/** The precision of an approximate answer that doesn't give one. */
export const DEFAULT_PRECISION: Precision = { decimalPlaces: 2 };

/**
 * The functions whose values at most inputs a student would find with a
 * calculator, such as `\cos 2` or `\arcsin 0.3`.  An exact answer that still
 * has one of them in it gets approximated when the problem doesn't say which
 * form it wants.
 */
const CALCULATOR_FUNCTIONS = new Set<Node['type']>([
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
]);

/**
 * What a problem's answer form comes to for one exact answer: whether to
 * approximate it, and whether to keep the exact answer as the answer.
 *
 * @param form The problem's `answerForm`, if it has one.
 * @param exact The exact answer.
 * @returns `undefined` to keep the exact answer, or the precision to round it
 *   to and whether the solution's answer is the exact one (`both`).
 */
export const resolveAnswerForm = (
  form: AnswerForm | undefined,
  exact: Node,
): { readonly precision: Precision; readonly both: boolean } | undefined => {
  if (!form) {
    const needsCalculator = getNodes(exact).some((node) =>
      CALCULATOR_FUNCTIONS.has(node.type),
    );
    return needsCalculator
      ? { precision: DEFAULT_PRECISION, both: false }
      : undefined;
  }
  if (form.form === 'exact') {
    return undefined;
  }
  return {
    precision: form.precision ?? DEFAULT_PRECISION,
    both: form.form === 'both',
  };
};

/**
 * @throws RangeError unless `precision` is a whole number of decimal places,
 *   from 0 to 20, or of significant figures, from 1 to 21.
 */
const checkPrecision = (precision: Precision): void => {
  if ('decimalPlaces' in precision) {
    const n = precision.decimalPlaces;
    if (!Number.isInteger(n) || n < 0 || n > 20) {
      throw new RangeError(`decimalPlaces must be 0 to 20, not ${n}`);
    }
  } else {
    const n = precision.significantFigures;
    if (!Number.isInteger(n) || n < 1 || n > 21) {
      throw new RangeError(`significantFigures must be 1 to 21, not ${n}`);
    }
  }
};

/**
 * Writes `value` rounded to `precision`, keeping the trailing zeros that the
 * precision asks for, e.g. `9.1` to 2 decimal places is `9.10` and `36.87`
 * to 3 significant figures is `36.9`.  It never uses an exponent: `12345` to
 * 2 significant figures is `12000`.
 *
 * @param value A finite number.
 * @param precision How far to round it.
 * @returns The rounded number, with a leading `-` if it's negative, but never
 *   `-0`.
 */
export const round = (value: number, precision: Precision): string => {
  checkPrecision(precision);
  // `toFixed` writes `1e21` and up with an exponent.  A float this large is
  // a whole number, so `BigInt` holds it exactly.
  if (Math.abs(value) >= Number.MAX_SAFE_INTEGER) {
    return roundRational(Rational.of(BigInt(value)), precision);
  }
  let text: string;
  if ('decimalPlaces' in precision) {
    text = value.toFixed(precision.decimalPlaces);
  } else if (value === 0) {
    text = (0).toFixed(precision.significantFigures - 1);
  } else {
    // `toPrecision` rounds, but writes large and small numbers with an
    // exponent.  Its result, read back, has the right number of figures:
    // keep as many decimal places as the last of them needs.
    const rounded = Number(value.toPrecision(precision.significantFigures));
    const exponent = Math.floor(Math.log10(Math.abs(rounded)));
    const places = Math.max(0, precision.significantFigures - 1 - exponent);
    text = rounded.toFixed(places);
  }
  // A small negative number can round to zero, e.g. `-0.001` -> `-0.00`.
  return /^-0(\.0*)?$/.test(text) ? text.slice(1) : text;
};

// The solver is built for ES2018, which has `BigInt` but not bigint literals.
const B0 = BigInt(0);
const B1 = BigInt(1);
const B2 = BigInt(2);
const B10 = BigInt(10);

/** `10^k`, for `k >= 0`. */
const pow10 = (k: number): bigint => {
  let result = B1;
  for (let i = 0; i < k; i++) {
    result *= B10;
  }
  return result;
};

/**
 * `|n/d| * 10^places`, rounded to a whole number, with halves rounded up.
 *
 * @param n The numerator.
 * @param d The denominator, positive.
 * @param places How many places to move the decimal point to the right, or
 *   to the left when it's negative.
 */
const scaleAndRound = (n: bigint, d: bigint, places: number): bigint => {
  const num = (n < B0 ? -n : n) * pow10(Math.max(0, places));
  const den = d * pow10(Math.max(0, -places));
  const quotient = num / den;
  return B2 * (num % den) >= den ? quotient + B1 : quotient;
};

/**
 * Writes `digits * 10^-places`, e.g. 914 and 2 places is `9.14`, and 12 and
 * -3 places is `12000`.
 */
const formatScaled = (digits: bigint, places: number): string => {
  if (places <= 0) {
    return (digits * pow10(-places)).toString();
  }
  const text = digits.toString().padStart(places + 1, '0');
  return `${text.slice(0, -places)}.${text.slice(-places)}`;
};

/**
 * Like `round`, for an exact rational number, so that a value halfway
 * between two roundings, such as `1.005` to 2 decimal places, always rounds
 * away from zero.  Floating point can't hold `1.005`, so `toFixed` sees
 * `1.00499...` and rounds it down.
 */
export const roundRational = (
  value: Rational,
  precision: Precision,
): string => {
  checkPrecision(precision);
  const { n, d } = value;
  let places: number;
  let digits: bigint;
  if ('decimalPlaces' in precision) {
    places = precision.decimalPlaces;
    digits = scaleAndRound(n, d, places);
  } else if (n === B0) {
    places = precision.significantFigures - 1;
    digits = B0;
  } else {
    const figures = precision.significantFigures;
    // The power of 10 of the first figure: `10^exponent <= |n/d| <
    // 10^(exponent + 1)`.  Floating point gives a first guess.
    const abs = n < B0 ? -n : n;
    const below = (e: number): boolean =>
      e >= 0 ? abs < d * pow10(e) : abs * pow10(-e) < d;
    const guess = Math.floor(Math.log10(Number(abs) / Number(d)));
    // Past 1e308, `Number` is `Infinity`, and the guess `NaN`.
    let exponent = Number.isFinite(guess) ? guess : 0;
    while (below(exponent)) {
      exponent--;
    }
    while (!below(exponent + 1)) {
      exponent++;
    }
    places = figures - 1 - exponent;
    digits = scaleAndRound(n, d, places);
    // Rounding up can add a figure in front, e.g. `9.996` -> `10.00`.
    if (digits >= pow10(figures)) {
      places--;
      digits = scaleAndRound(n, d, places);
    }
  }
  const text = formatScaled(digits, places);
  return n < B0 && digits !== B0 ? `-${text}` : text;
};

/**
 * Writes `text`, a number from `round`, as a node: a `Number`, or the `Neg`
 * of one.
 */
const numberNode = (text: string): Node =>
  text.startsWith('-')
    ? builders.neg(builders.number(text.slice(1)))
    : builders.number(text);

/** Whether `node` is a number written out, e.g. `3`, `2.5` or `-0.25`. */
const isWrittenNumber = (node: Node): boolean =>
  node.type === 'Number' ||
  (node.type === 'Neg' && !node.subtraction && node.arg.type === 'Number');

/**
 * The value of an expression with no variables, rounded to `precision`.
 *
 * @returns The rounded number, and whether it's the exact value, e.g. `1/4`
 *   to 2 decimal places is exactly `0.25`; or `undefined` if `node` has a
 *   variable in it, has no real value, or is already a number written out.
 */
const approximateValue = (
  node: Node,
  precision: Precision,
): { readonly value: Node; readonly isExact: boolean } | undefined => {
  if (isWrittenNumber(node)) {
    return undefined;
  }
  if (getNodes(node).some((n) => n.type === 'Identifier')) {
    return undefined;
  }
  // A rational value, or `UNDEFINED` for a power such as `39^{\frac{1}{2}}`
  // that isn't rational, which floating point evaluates below.
  const exact = tryEvaluate(() => evaluate(node, new Map()));
  if (exact && exact !== UNDEFINED) {
    const text = roundRational(exact, precision);
    if (!Rational.parse(text)?.equals(exact)) {
      return { value: numberNode(text), isExact: false };
    }
    // An exact decimal is written in full, without the padding that shows
    // what it was rounded to: `x = 0.25`, not `x = 0.250`.
    const full = text.includes('.') ? text.replace(/\.?0+$/, '') : text;
    return { value: numberNode(full), isExact: true };
  }
  // A root, `\pi` or a trig function, whose value is irrational.  Floating
  // point is close enough to round it: it's never exactly halfway.
  const value = tryEvaluate(() => evaluateNumeric(node, new Map()));
  if (value === undefined || value === UNDEFINED) {
    return undefined;
  }
  return { value: numberNode(round(value, precision)), isExact: false };
};

/**
 * Runs `fn`, or returns `undefined` if the expression has a node it can't
 * evaluate.
 */
const tryEvaluate = <T>(fn: () => T): T | undefined => {
  try {
    return fn();
  } catch (e) {
    if (e instanceof UnsupportedError) {
      return undefined;
    }
    throw e;
  }
};

/**
 * The rounded form of an equation that gives a variable a value, e.g.
 * `x = \sqrt{39}` -> `x \approx 6.24`, or `x = \frac{1}{4}` -> `x = 0.25`.
 *
 * @returns The rounded equation, or `undefined` if `relation` isn't an
 *   equation between a variable and a value that can be rounded.
 */
const approximateEquation = (
  relation: Node,
  precision: Precision,
): Node | undefined => {
  if (relation.type !== 'Equals' || relation.args.length !== 2) {
    return undefined;
  }
  const [left, right] = relation.args;
  if (left.type !== 'Identifier') {
    return undefined;
  }
  const approximation = approximateValue(right, precision);
  if (!approximation) {
    return undefined;
  }
  const args = [left, approximation.value] as const;
  return approximation.isExact ? builders.eq(args) : builders.approx(args);
};

/**
 * One leaf step that rounds `before` to `after`.
 */
const leaf = (before: Node, after: Node, precision: Precision): DraftStep => ({
  kind: StepKind.Approximate,
  before,
  after,
  precision,
  substeps: [],
});

/**
 * The step that rounds an exact answer to `precision`: a number, e.g.
 * `\sqrt{39}` -> `6.24`; an equation that gives a variable a value, e.g.
 * `x = \sqrt{39}` -> `x \approx 6.24`; or a list of them, e.g. a quadratic's
 * `x = \sqrt{39}, x = -\sqrt{39}` -> `x \approx 6.24, x \approx -6.24`, with a
 * substep for each one that's rounded.
 *
 * A value whose rounding is exact, such as `\frac{1}{4}` to 2 decimal places,
 * becomes the decimal `0.25`, with `=`.  One that's already a number written
 * out, such as `x = 3`, is left as it is.
 *
 * @param answer The exact answer.
 * @param precision How far to round it.
 * @returns The step, or `undefined` if there's nothing to round.
 * @throws RangeError if `precision` is out of range.  See `round`.
 */
export const approximate = (
  answer: Node,
  precision: Precision,
): DraftStep | undefined => {
  checkPrecision(precision);
  if (answer.type === 'Sequence') {
    const substeps: DraftStep[] = [];
    const args = answer.args.map((arg) => {
      const after = approximateEquation(arg, precision);
      if (!after) {
        return arg;
      }
      substeps.push(leaf(arg, after, precision));
      return after;
    });
    if (substeps.length === 0) {
      return undefined;
    }
    // @ts-expect-error: TypeScript loses the TwoOrMore<Node> type after mapping
    const after = builders.sequence(args);
    // A lone substep would only repeat its parent.
    return substeps.length === 1
      ? leaf(answer, after, precision)
      : { ...leaf(answer, after, precision), substeps };
  }
  if (answer.type === 'Equals') {
    const after = approximateEquation(answer, precision);
    return after && leaf(answer, after, precision);
  }
  if (Semantic.util.isNumericRelation(answer)) {
    return undefined;
  }
  const approximation = approximateValue(answer, precision);
  return approximation && leaf(answer, approximation.value, precision);
};
