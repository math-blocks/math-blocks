import { num, pow, v } from '../../rewrite/pattern';
import { rule } from '../../rewrite/rule';
import { StepKind } from '../../types';

/** `x^1 -> x` */
export const removePowOne = rule({
  id: 'remove-pow-one',
  purpose: 'simplify',
  kind: StepKind.DropPowerOfOne,
  message: 'drop power of one',
  match: pow(v('base'), num('1')),
  replace: v('base'),
});
