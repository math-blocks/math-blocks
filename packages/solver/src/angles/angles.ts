import Fraction from 'fraction.js';
import * as Semantic from '@math-blocks/semantic';

import { substituteValues } from '../evaluate/substitute-values';
import { simplify } from '../simplify/simplify';
import { StepKind } from '../types';
import type { DraftStep, Quadrant } from '../types';

type Node = Semantic.types.Node;
type AngleUnit = Semantic.util.AngleUnit;

const { builders, NodeType } = Semantic;

/**
 * The size of an angle: `value` degrees, or `value` times π radians.
 */
type Measure = {
  readonly unit: AngleUnit;
  readonly value: Fraction;
};

/**
 * The unit of `angle`, which is an angle by definition: one in degrees,
 * such as `30°`, or else one in radians, such as `\frac{\pi}{6}` or `2`.
 * Unlike `getAngleUnit`, a plain number is in radians, the way it is as the
 * argument of a trig function.
 */
const unitOf = (angle: Node): AngleUnit =>
  Semantic.util.getAngleUnit(angle) ?? 'radian';

/**
 * `angle` with π replaced by 1, so that a multiple of π such as
 * `\frac{3\pi}{2}` becomes its coefficient, `\frac{3}{2}`.
 */
const withoutPi = (angle: Node): Node =>
  Semantic.util.traverse(angle, {
    exit: (node) => (node.type === NodeType.Pi ? builders.number('1') : node),
  });

/**
 * The size of `angle`, if it's a number of degrees, such as `480°` or
 * `-(60°)`, or a rational multiple of π, such as `\frac{13\pi}{6}`.
 * Otherwise, such as for `x°` or `2`, it's undefined.
 */
const measure = (angle: Node): Measure | undefined => {
  if (angle.type === NodeType.Neg) {
    const inner = measure(angle.arg);
    return inner && { ...inner, value: inner.value.neg() };
  }
  if (angle.type === NodeType.Parens) {
    return measure(angle.arg);
  }
  if (angle.type === NodeType.Quantity) {
    return angle.unit === 'degree' && Semantic.util.isRational(angle.arg)
      ? { unit: 'degree', value: Semantic.util.evalNode(angle.arg) }
      : undefined;
  }
  if (Semantic.util.isMultipleOfPi(angle)) {
    const coefficient = withoutPi(angle);
    return Semantic.util.isRational(coefficient)
      ? { unit: 'radian', value: Semantic.util.evalNode(coefficient) }
      : undefined;
  }
  return undefined;
};

const containsQuantity = (node: Node): boolean => {
  let found = false;
  Semantic.util.traverse(node, {
    enter: (child) => {
      if (child.type === NodeType.Quantity) {
        found = true;
      }
    },
  });
  return found;
};

const number = (n: number): Node => builders.number(String(n));

/**
 * `turns` full turns in `unit`, e.g. `360°`, `720°`, `2\pi` or `4\pi`.
 */
const fullTurns = (turns: number, unit: AngleUnit): Node =>
  unit === 'degree'
    ? builders.quantity(number(360 * turns), 'degree')
    : builders.mul([number(2 * turns), builders.pi()], true);

/**
 * Half a turn in `unit`: `180°` or `\pi`.
 */
const halfTurn = (unit: AngleUnit): Node =>
  unit === 'degree' ? builders.quantity(number(180), 'degree') : builders.pi();

/** `a - b`. */
const sub = (a: Node, b: Node): Node =>
  builders.add([a, builders.neg(b, true)]);

/**
 * The 'simplify-expression' step for `node`, if there's anything to
 * simplify, and what it simplifies to.
 */
const simplified = (node: Node): [DraftStep[], Node] => {
  const step = simplify(node);
  return step ? [[step], step.after] : [[], node];
};

/**
 * Converts `angle` to `to`, the way a student is taught: multiply by
 * `\frac{\pi}{180}` to go from degrees to radians, or by `\frac{180}{\pi}` to
 * go from radians to degrees, then simplify.
 *
 * - `150° -> 150 \cdot \frac{\pi}{180} -> \frac{5\pi}{6}`
 * - `\frac{7\pi}{4} -> (\frac{7\pi}{4} \cdot \frac{180}{\pi})° -> 315°`
 *
 * A negative angle keeps its sign outside, so `-(30°)` becomes
 * `-\frac{\pi}{6}`.
 *
 * @param angle The angle: one in degrees, such as `150°`, or one in
 *   radians, such as `\frac{7\pi}{4}` or `2`.
 * @param to The unit to convert it to.
 * @returns A 'convert-degrees-to-radians' or 'convert-radians-to-degrees'
 *   step, or nothing if `angle` is already in `to`.
 */
export const convertAngle = (angle: Node, to: AngleUnit): DraftStep | void => {
  const from = unitOf(angle);
  if (from === to) {
    return;
  }
  const negative = angle.type === NodeType.Neg;
  const magnitude = angle.type === NodeType.Neg ? angle.arg : angle;
  if (
    from === 'degree'
      ? magnitude.type !== NodeType.Quantity
      : !Semantic.util.isNumeric(angle) || containsQuantity(angle)
  ) {
    return;
  }

  const converted =
    magnitude.type === NodeType.Quantity
      ? builders.mul(
          [magnitude.arg, builders.div(builders.pi(), number(180))],
          false,
        )
      : builders.quantity(
          builders.mul(
            [magnitude, builders.div(number(180), builders.pi())],
            false,
          ),
          'degree',
        );
  const multiplied = negative ? builders.neg(converted) : converted;
  const multiply: DraftStep = {
    kind: StepKind.MultiplyByConversionFactor,
    before: angle,
    after: multiplied,
    substeps: [],
  };
  const [simplifySteps, after] = simplified(multiplied);

  return {
    kind:
      to === 'radian'
        ? StepKind.ConvertDegreesToRadians
        : StepKind.ConvertRadiansToDegrees,
    before: angle,
    after,
    substeps: [multiply, ...simplifySteps],
  };
};

/**
 * Finds the angle from 0° up to 360°, or 0 up to 2π, that ends in the same
 * place as `angle`, the way a student is taught: add or subtract full turns,
 * then simplify.
 *
 * - `480° -> 480° - 360° -> 120°`
 * - `-\frac{\pi}{4} -> -\frac{\pi}{4} + 2\pi -> \frac{7\pi}{4}`
 *
 * An angle more than one turn away subtracts all of its turns at once, as
 * in `1000° - 720°`, and the step's `turns` says how many.
 *
 * @param angle The angle, a number of degrees or a multiple of π.
 * @returns A 'find-coterminal-angle' step, or nothing if `angle` is already
 *   in range or isn't a number of degrees or a multiple of π.
 */
export const findCoterminalAngle = (angle: Node): DraftStep | void => {
  const size = measure(angle);
  if (!size) {
    return;
  }
  const full = size.unit === 'degree' ? 360 : 2;
  const turns = Math.floor(size.value.div(full).valueOf());
  if (turns === 0) {
    return;
  }

  const count = Math.abs(turns);
  const after =
    turns > 0
      ? sub(angle, fullTurns(count, size.unit))
      : builders.add([angle, fullTurns(count, size.unit)]);
  const turn: DraftStep =
    turns > 0
      ? {
          kind: StepKind.SubtractFullTurns,
          before: angle,
          after,
          substeps: [],
          turns: count,
        }
      : {
          kind: StepKind.AddFullTurns,
          before: angle,
          after,
          substeps: [],
          turns: count,
        };
  const [simplifySteps, result] = simplified(after);

  return {
    kind: StepKind.FindCoterminalAngle,
    before: angle,
    after: result,
    substeps: [turn, ...simplifySteps],
  };
};

/**
 * The quadrant that an angle from 0 up to a full turn is in, or undefined if
 * it's on an axis, such as 90° or π.
 */
const quadrantOf = ({ unit, value }: Measure): Quadrant | undefined => {
  // In quarter turns, e.g. 1.5 for 135° or 3\pi/4.
  const quarters = value.div(unit === 'degree' ? 90 : new Fraction(1, 2));
  if (quarters.d === 1) {
    return undefined;
  }
  return (Math.floor(quarters.valueOf()) + 1) as Quadrant;
};

/**
 * Finds the reference angle of `angle`, the acute angle between it and the
 * x-axis, the way a student is taught: find a coterminal angle from 0° up to
 * 360° first if it needs one, then use the formula for its quadrant, then
 * simplify.
 *
 * - quadrant I: the angle itself, `30° -> 30°`
 * - quadrant II: `120° -> 180° - 120° -> 60°`
 * - quadrant III: `\frac{7\pi}{6} -> \frac{7\pi}{6} - \pi -> \frac{\pi}{6}`
 * - quadrant IV: `300° -> 360° - 300° -> 60°`
 *
 * @param angle The angle, a number of degrees or a multiple of π.
 * @returns A 'find-reference-angle' step, or nothing if `angle` is on an
 *   axis or isn't a number of degrees or a multiple of π.
 */
export const findReferenceAngle = (angle: Node): DraftStep | void => {
  const coterminal = findCoterminalAngle(angle);
  const start = coterminal ? coterminal.after : angle;
  const size = measure(start);
  if (!size) {
    return;
  }
  const quadrant = quadrantOf(size);
  if (!quadrant) {
    return;
  }

  const { unit } = size;
  const formula = {
    1: start,
    2: sub(halfTurn(unit), start),
    3: sub(start, halfTurn(unit)),
    4: sub(fullTurns(1, unit), start),
  }[quadrant];
  const write: DraftStep = {
    kind: StepKind.WriteReferenceAngle,
    before: start,
    after: formula,
    substeps: [],
    quadrant,
  };
  const [simplifySteps, result] = simplified(formula);

  return {
    kind: StepKind.FindReferenceAngle,
    before: angle,
    after: result,
    substeps: [...(coterminal ? [coterminal] : []), write, ...simplifySteps],
  };
};

const THETA = 'θ';

/**
 * The steps for a formula of a circle's radius `r` and central angle `θ`
 * in radians, such as the arc length `s = r\theta`: convert the angle to
 * radians if it's in degrees, put in the values, then simplify.
 *
 * @param formula The formula, an equation with the quantity on the left.
 * @param radius The radius.
 * @param angle The central angle, in degrees or radians.
 * @returns The steps and the answer, such as `s = 2\pi`.
 */
const applyCircleFormula = (
  formula: Semantic.types.Eq,
  radius: Node,
  angle: Node,
): { steps: DraftStep[]; answer: Node } | void => {
  const conversion =
    unitOf(angle) === 'degree' ? convertAngle(angle, 'radian') : undefined;
  if (unitOf(angle) === 'degree' && !conversion) {
    return;
  }
  const radians = conversion ? conversion.after : angle;
  // The formula has both variables, so there's always a step.
  const substitute = substituteValues(formula, {
    r: radius,
    [THETA]: radians,
  }) as DraftStep;
  const [simplifySteps, answer] = simplified(substitute.after);
  return {
    steps: [...(conversion ? [conversion] : []), substitute, ...simplifySteps],
    answer,
  };
};

const r = (): Node => builders.identifier('r');
const theta = (): Node => builders.identifier(THETA);

/**
 * Finds the length of an arc of a circle with `s = r\theta`, e.g.
 * `s = r\theta -> s = (6)(\frac{\pi}{3}) -> s = 2\pi` for a radius of 6 and
 * a central angle of `\frac{\pi}{3}`.  An angle in degrees is converted to
 * radians first.
 */
export const findArcLength = (
  radius: Node,
  angle: Node,
): { steps: DraftStep[]; answer: Node } | void =>
  applyCircleFormula(
    builders.eq([builders.identifier('s'), builders.mul([r(), theta()], true)]),
    radius,
    angle,
  );

// TODO(#1276): find the area of a sector with `A = \frac{1}{2}r^2\theta`
// once simplify evaluates a power of a number such as `6^2`.
