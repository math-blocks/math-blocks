import { applyRule, parse, print } from '../../../test-util';

import { subNegToAdd } from '../sub-neg-to-add';

describe('subtracting a negative is adding', () => {
  test.each`
    input          | output
    ${'a--b'}      | ${'a+b'}
    ${'a--b--c'}   | ${'a+b+c'}
    ${'a-(-b)(c)'} | ${'a+bc'}
    ${'a-(-3)(x)'} | ${'a+3x'}
  `('$input -> $output', ({ input, output }) => {
    const result = applyRule(subNegToAdd, parse(input));

    if (!result) {
      throw new Error('no result');
    }

    expect(print(result.after)).toEqual(output);
  });

  // `-(-b)(-c)` is subtracting a positive, `bc`.
  test.each(['a-b', 'a-(-b)(-c)', 'a-(b)(-c)'])('leaves %s alone', (input) => {
    expect(applyRule(subNegToAdd, parse(input))).toBeUndefined();
  });
});
