import { builders, NodeType, type types } from '@math-blocks/semantic';

import { pow, bind } from '../../rewrite/pattern';
import { rule } from '../../rewrite/rule';
import { StepKind } from '../../types';

/**
 * Whether `node` is a whole number, or the negative of one.
 */
const isInteger = (node: types.Node): boolean =>
  node.type === NodeType.Neg
    ? isInteger(node.arg)
    : node.type === NodeType.Number && Number.isInteger(Number(node.value));

/**
 * `(x^2)^3 -> x^{2 \cdot 3}`
 *
 * Only when the outer exponent is a whole number, or its negative: with a
 * fraction it isn't true for every base, e.g. `((-1)^2)^{\frac{1}{2}}` is
 * `1`, but `(-1)^{2 \cdot \frac{1}{2}}` is `-1`.
 */
export const powerOfPower = rule({
  id: 'power-of-power',
  purpose: 'simplify',
  kind: StepKind.PowerOfPower,
  match: pow(pow(bind('base'), bind('inner')), bind('outer')),
  condition: ({ outer }) => isInteger(outer),
  replace: ({ base, inner, outer }) =>
    builders.pow(base, builders.mul([inner, outer], false)),
});
