import { applyRule, parse, print } from '../../../test-util';

import { mulByZeroIsZero } from '../mul-by-zero-is-zero';

describe('mulByZeroIsZero', () => {
  // Dropping a factor assumes it's defined.
  test.each`
    input                                      | restrictions
    ${'2 \\cdot 0 \\cdot x'}                   | ${[]}
    ${'0 \\cdot \\frac{1}{x}'}                 | ${['x\\neq0']}
    ${'\\frac{0}{y} \\cdot 0'}                 | ${['y\\neq0']}
    ${'0 \\cdot x^{-2} \\cdot \\frac{y}{x-1}'} | ${['x\\neq0', 'x-1\\neq0']}
  `(
    'mulByZeroIsZero($input) assumes $restrictions',
    ({ input, restrictions }) => {
      const result = applyRule(mulByZeroIsZero, parse(input))!;
      expect(print(result.after)).toEqual('0');
      expect((result.restrictions ?? []).map(print)).toEqual(restrictions);
    },
  );
});
