import * as Semantic from '@math-blocks/semantic';

import { add, bind, neg, rest } from '../../rewrite/pattern';
import { rule } from '../../rewrite/rule';
import { StepKind } from '../../types';

const { NodeType } = Semantic;

/**
 * @param term A term of a sum.
 * @returns `b` if `term` subtracts the negative `-b`, as in `a - (-b)`.
 */
export const negatedBySubtraction = (
  term: Semantic.types.Node,
): Semantic.types.Node | undefined =>
  term.type === NodeType.Neg &&
  term.subtraction &&
  term.arg.type === NodeType.Neg &&
  !term.arg.subtraction
    ? term.arg.arg
    : undefined;

/**
 * `a - -b - -c -> a + b + c`
 *
 * Subtracting a negative is adding: it rewrites every term that subtracts a
 * negative as the positive it negates, in one step.
 */
export const subNegToAdd = rule({
  id: 'sub-neg-to-add',
  purpose: 'simplify',
  kind: StepKind.SubtractingNegativeIsAdding,
  match: add(
    rest('before'),
    neg(neg(bind('arg'), { subtraction: false }), { subtraction: true }),
    rest('after'),
  ),
  replace: (_bindings, { node }) =>
    Semantic.builders.add(
      Semantic.util
        .getTerms(node)
        .map((term) => negatedBySubtraction(term) ?? term),
    ),
});
