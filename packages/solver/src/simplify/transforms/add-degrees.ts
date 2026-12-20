import * as Semantic from '@math-blocks/semantic';

import { add, rest } from '../../rewrite/pattern';
import { rule } from '../../rewrite/rule';
import { StepKind } from '../../types';

import { evalNumber } from '../eval-number';

type Node = Semantic.types.Node;

const { builders, NodeType } = Semantic;

/**
 * The number of degrees in `term`, if it's an angle such as `30°` or
 * `(30°)`, or a subtracted one such as the `- 30°` of `120° - 30°`: `30` or
 * `-30`.
 */
const degreesOf = (term: Node): Node | undefined => {
  if (
    term.type === NodeType.Quantity &&
    term.unit === 'degree' &&
    Semantic.util.isRational(term.arg)
  ) {
    return term.arg;
  }
  if (term.type === NodeType.Neg) {
    const degrees = degreesOf(term.arg);
    return degrees && builders.neg(degrees);
  }
  if (term.type === NodeType.Parens) {
    return degreesOf(term.arg);
  }
  return undefined;
};

/**
 * `value` degrees, e.g. `120°`, or `-(30°)` for a negative `value`.
 */
export const degrees = (value: Node): Node =>
  value.type === NodeType.Neg
    ? builders.neg(builders.quantity(value.arg, 'degree'))
    : builders.quantity(value, 'degree');

/**
 * Adds the angles in degrees in a sum, e.g. `480° - 360° -> 120°`, the way
 * `eval-add` adds numbers. It adds them all in one step and puts the result
 * last, after any other terms.
 */
export const addDegrees = rule({
  id: 'add-degrees',
  purpose: 'simplify',
  kind: StepKind.EvaluateAddition,
  match: add(rest('terms')),
  condition: ({ terms }) =>
    terms.filter((term) => degreesOf(term) !== undefined).length > 1,
  replace: (_bindings, { node }) => {
    const terms = Semantic.util.getTerms(node);
    const values = terms.map(degreesOf);
    const others = terms.filter((_, i) => values[i] === undefined);
    const sum = evalNumber(
      builders.add(values.filter((value) => value !== undefined)),
    );
    return builders.add([...others, degrees(sum)]);
  },
});
