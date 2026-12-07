import * as Semantic from '@math-blocks/semantic';

import { add, neg, rest, bind } from '../../rewrite/pattern';
import { rule } from '../../rewrite/rule';
import { StepKind } from '../../types';

const { NodeType } = Semantic;

/**
 * `a + -b + -c -> a - b - c`
 *
 * It rewrites every added negation after the first term in one step.
 */
export const addNegToSub = rule({
  id: 'add-neg-to-sub',
  purpose: 'simplify',
  kind: StepKind.AddingInverseIsSubtraction,
  message: 'adding the inverse is the same as subtraction',
  match: add(
    bind('first'),
    rest('before'),
    neg(bind('arg'), { subtraction: false }),
    rest('after'),
  ),
  replace: (_bindings, { node }) =>
    Semantic.builders.add(
      Semantic.util
        .getTerms(node)
        .map((term, index) =>
          index > 0 && term.type === NodeType.Neg && !term.subtraction
            ? Semantic.builders.neg(term.arg, true)
            : term,
        ),
    ),
});
