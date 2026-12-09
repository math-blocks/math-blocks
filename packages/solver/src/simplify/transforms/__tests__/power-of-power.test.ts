import { applyRule, parse, print } from '../../../test-util';

import { powerOfPower } from '../power-of-power';

describe('powerOfPower', () => {
  test.each`
    input              | output
    ${'(x^2)^3'}       | ${'x^{2*3}'}
    ${'(x^n)^2'}       | ${'x^{n*2}'}
    ${'(x^2)^{-1}'}    | ${'x^{2*-1}'}
    ${'((x + 1)^2)^2'} | ${'(x+1)^{2*2}'}
  `('powerOfPower($input) -> $output', ({ input, output }) => {
    const result = applyRule(powerOfPower, parse(input));

    if (!result) {
      throw new Error('no result');
    }

    expect(print(result.after)).toEqual(output);
  });

  test.each(['(x^2)^n', '(x^2)^{\\frac{1}{2}}', 'x^2'])(
    "doesn't apply to %s",
    (input) => {
      expect(applyRule(powerOfPower, parse(input))).toBeUndefined();
    },
  );
});
