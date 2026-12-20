import * as Semantic from '@math-blocks/semantic';

import { defined } from '../../restrictions';
import { mul, rest, bind } from '../../rewrite/pattern';
import { rule } from '../../rewrite/rule';
import { StepKind } from '../../types';
import { isZero } from '../util';

/**
 * `2 \cdot 0 \cdot x -> 0`, including a factor of `-0`.  The step assumes
 * that the other factors are defined, e.g. `x \neq 0` for `0 \cdot
 * \frac{1}{x}`.
 */
export const mulByZeroIsZero = rule({
  id: 'mul-by-zero-is-zero',
  purpose: 'simplify',
  kind: StepKind.MultiplyingByZeroIsZero,
  match: mul(rest('before'), bind('zero', isZero), rest('after')),
  replace: ({ before, zero, after }) => ({
    after: Semantic.builders.number('0'),
    substeps: [],
    // The zero itself may be undefined somewhere, e.g. `\frac{0}{x}`.
    restrictions: defined([...before, zero, ...after]),
  }),
});
