import { mul, num, rest, v } from '../../rewrite/pattern';
import { rule } from '../../rewrite/rule';
import { StepKind } from '../../types';
import { isZero } from '../util';

/** `2 \cdot 0 \cdot x -> 0`, including a factor of `-0`. */
export const mulByZeroIsZero = rule({
  id: 'mul-by-zero-is-zero',
  purpose: 'simplify',
  kind: StepKind.MultiplyingByZeroIsZero,
  message: 'multiplying by zero is equivalent to zero',
  match: mul(rest('before'), v('zero'), rest('after')),
  condition: ({ zero }) => isZero(zero),
  replace: num('0'),
});
