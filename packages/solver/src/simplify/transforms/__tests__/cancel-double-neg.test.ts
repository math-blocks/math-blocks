import * as Semantic from '@math-blocks/semantic';

import { applyRule, parse, print } from '../../../test-util';

import { cancelDoubleNeg } from '../cancel-double-neg';

const { builders } = Semantic;

describe('the negative of a negative is positive', () => {
  test.each`
    input      | output
    ${'--x'}   | ${'x'}
    ${'--9'}   | ${'9'}
    ${'--2x'}  | ${'2x'}
    ${'---9'}  | ${'-9'}
    ${'----x'} | ${'--x'}
  `('$input -> $output', ({ input, output }) => {
    const result = applyRule(cancelDoubleNeg, parse(input));

    if (!result) {
      throw new Error('no result');
    }

    expect(print(result.after)).toEqual(output);
  });

  // Show Your Work builds `--(-9)` without parentheses.
  test('--(-9) -> -9', () => {
    const input = builders.neg(
      builders.neg(builders.neg(builders.number('9'))),
    );

    expect(print(applyRule(cancelDoubleNeg, input)!.after)).toEqual('-9');
  });

  // Subtracting a negative is `sub-neg-to-add`'s job.
  test.each(['x', '-x', 'a--b'])('leaves %s alone', (input) => {
    expect(applyRule(cancelDoubleNeg, parse(input))).toBeUndefined();
  });
});
