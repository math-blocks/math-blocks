import * as Semantic from '@math-blocks/semantic';

import { add, rest, bind } from '../../rewrite/pattern';
import { rule } from '../../rewrite/rule';
import { StepKind } from '../../types';
import { isZero } from '../util';

/**
 * `x + 0 + y + 0 -> x + y`
 *
 * It drops every zero term in one step, as the transform it replaced did,
 * rather than one zero per step, so that `simplify`'s steps don't change.
 * A subtraction that becomes the first term is written as a negative, e.g.
 * `0 - 2y -> -2y`, since a sum can't start with a subtraction.
 */
export const dropAddIdentity = rule({
  id: 'drop-add-identity',
  purpose: 'simplify',
  kind: StepKind.DropAddingZero,
  match: add(rest('before'), bind('zero', isZero), rest('after')),
  replace: (_bindings, { node }) => {
    const [first, ...others] = Semantic.util
      .getTerms(node)
      .filter((term) => !isZero(term));
    if (first === undefined) {
      return Semantic.builders.add([]);
    }
    const newFirst = Semantic.util.isSubtraction(first)
      ? Semantic.builders.neg(first.arg)
      : first;
    return Semantic.builders.add([newFirst, ...others]);
  },
});
