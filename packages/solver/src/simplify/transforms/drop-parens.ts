import * as Semantic from '@math-blocks/semantic';

import { add, rest } from '../../rewrite/pattern';
import { rule } from '../../rewrite/rule';
import { StepKind } from '../../types';

const { NodeType } = Semantic;

/**
 * `a + (b + c) + (d + e) -> a + b + c + d + e`
 *
 * It takes the parentheses off every sum in the sum in one step.
 */
export const dropParens = rule({
  id: 'drop-parens',
  purpose: 'simplify',
  kind: StepKind.DropParentheses,
  message: 'drop parentheses',
  match: add(rest('before'), add(rest('inner')), rest('after')),
  condition: (_bindings, { node }) => Semantic.util.isNumeric(node),
  replace: (_bindings, { node }) =>
    Semantic.builders.add(
      Semantic.util
        .getTerms(node)
        .flatMap((term) => (term.type === NodeType.Add ? term.args : [term])),
    ),
});
