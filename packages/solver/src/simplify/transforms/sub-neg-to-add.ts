import * as Semantic from '@math-blocks/semantic';

import { add, rest } from '../../rewrite/pattern';
import { isNegativeLeadingFactor } from '../util';
import { rule } from '../../rewrite/rule';
import { StepKind } from '../../types';

const { NodeType } = Semantic;

/**
 * @param term A term of a sum.
 * @returns `b` if `term` subtracts the negative `-b`, as in `a - (-b)`, or
 *   `bc` if it subtracts a product with a negative first factor, as in
 *   `a - (-b)(c)`, which is written `a - -bc` too.
 */
export const negatedBySubtraction = (
  term: Semantic.types.Node,
): Semantic.types.Node | undefined => {
  if (term.type !== NodeType.Neg || !term.subtraction) {
    return undefined;
  }
  const { arg } = term;
  if (arg.type === NodeType.Neg && !arg.subtraction) {
    return arg.arg;
  }
  if (arg.type === NodeType.Mul && isNegativeLeadingFactor(arg.args)) {
    const [first, ...others] = arg.args;
    if (first.type === NodeType.Neg) {
      return Semantic.builders.mul([first.arg, ...others], arg.implicit);
    }
  }
  return undefined;
};

/**
 * `a - -b - -c -> a + b + c`, and `a - (-b)(c) -> a + bc`
 *
 * Subtracting a negative is adding: it rewrites every term that subtracts a
 * negative as the positive it negates, in one step.
 */
export const subNegToAdd = rule({
  id: 'sub-neg-to-add',
  purpose: 'simplify',
  kind: StepKind.SubtractingNegativeIsAdding,
  match: add(rest('terms')),
  condition: ({ terms }) =>
    terms.some((term) => negatedBySubtraction(term) !== undefined),
  replace: (_bindings, { node }) =>
    Semantic.builders.add(
      Semantic.util
        .getTerms(node)
        .map((term) => negatedBySubtraction(term) ?? term),
    ),
});
