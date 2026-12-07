import { applyRule, parse, print } from '../../../test-util';

import { simplifyMul } from '../simplify-mul';

describe('simplify multiplication', () => {
  test.each`
    input             | output
    ${'(-a)(b)(c)'}   | ${'-abc'}
    ${'(a)(b)(-c)'}   | ${'-abc'}
    ${'(-a)(-b)(c)'}  | ${'abc'}
    ${'(-a)(-b)(-c)'} | ${'-abc'}
    ${'(-a)(bc)'}     | ${'-(a)(bc)'}
  `('isNegative($input) -> $output', ({ input, output }) => {
    const result = applyRule(simplifyMul, parse(input));

    if (!result) {
      throw new Error('no result');
    }

    expect(print(result.after)).toEqual(output);
  });

  // `mulByZeroIsZero` handles these, so that `0 * -1` becomes 0, not -0.
  test.each(['(0)(-1)', '(-1)(0)', '(0)(-a)'])(
    'leaves %s with a zero factor alone',
    (input) => {
      expect(applyRule(simplifyMul, parse(input))).toBeUndefined();
    },
  );
});

describe('simplify multiplication substeps', () => {
  test.each([
    '(-a)(b)(c)',
    '(a)(b)(-c)',
    '(-a)(-b)(1)(x)',
    '(-a)(-b)(-c)(1)',
    '(-a)(-b)(-c)',
    '(a)(-b)(-c)(-d)',
    '(-1)(x)',
    '1x',
  ])('%s', (input) => {
    const result = applyRule(simplifyMul, parse(input));

    if (!result) {
      throw new Error('no result');
    }

    const steps = result.substeps.map(
      (step) =>
        `${step.message}: ${print(step.before)} -> ${print(step.after)}`,
    );
    expect(steps).toMatchSnapshot();
    // The substeps chain from the step's `before` to its `after`.
    expect(result.substeps[0].before).toBe(result.before);
    expect(result.substeps[result.substeps.length - 1].after).toBe(
      result.after,
    );
    for (let i = 1; i < result.substeps.length; i++) {
      expect(result.substeps[i].before).toBe(result.substeps[i - 1].after);
    }
  });
});
