import * as Semantic from '@math-blocks/semantic';

import { add, rest, v } from '../../rewrite/pattern';
import { rule } from '../../rewrite/rule';
import { StepKind } from '../../types';
import { isZero } from '../util';

/**
 * `x + 0 + y + 0 -> x + y`
 *
 * It drops every zero term in one step, as the transform it replaced did,
 * rather than one zero per step, so that `simplify`'s steps don't change.
 */
export const dropAddIdentity = rule({
  id: 'drop-add-identity',
  purpose: 'simplify',
  kind: StepKind.DropAddingZero,
  message: 'drop adding zero',
  match: add(rest('before'), v('zero'), rest('after')),
  condition: ({ zero }) => isZero(zero),
  replace: (_bindings, { node }) =>
    Semantic.builders.add(
      Semantic.util.getTerms(node).filter((term) => !isZero(term)),
    ),
});
