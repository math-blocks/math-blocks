import { bind, neg } from '../../rewrite/pattern';
import { rule } from '../../rewrite/rule';
import { StepKind } from '../../types';

/**
 * `--x -> x`
 *
 * The negative of a negative is positive. `simplify` searches from the
 * innermost node out, so `---9` becomes `-9` and `----x` becomes `--x` and
 * then `x`.
 *
 * Subtracting a negative, as in `a - -b`, is `sub-neg-to-add`'s job, so the
 * outer negation must not be subtraction.
 */
export const cancelDoubleNeg = rule({
  id: 'cancel-double-neg',
  purpose: 'simplify',
  kind: StepKind.NegativeOfNegativeIsPositive,
  match: neg(neg(bind('arg')), { subtraction: false }),
  replace: bind('arg'),
});
