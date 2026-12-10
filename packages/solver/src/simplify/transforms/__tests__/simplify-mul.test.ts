import { builders } from '@math-blocks/semantic';

import { StepKind, type DraftStep } from '../../../types';
import { applyRule, parse, print } from '../../../test-util';

import { simplifyMul } from '../simplify-mul';

describe('simplify multiplication', () => {
  test.each`
    input             | output
    ${'(a)(b)(-c)'}   | ${'-abc'}
    ${'(-a)(-b)(c)'}  | ${'abc'}
    ${'(-a)(-b)(-c)'} | ${'-abc'}
    ${'(-a)(1)(b)'}   | ${'-ab'}
  `('isNegative($input) -> $output', ({ input, output }) => {
    const result = applyRule(simplifyMul, parse(input));

    if (!result) {
      throw new Error('no result');
    }

    expect(print(result.after)).toEqual(output);
  });

  // `-3.5x` is parsed as `(-3.5)(x)`, and moving the sign out, to `-(3.5x)`,
  // wouldn't change how it's written.
  test.each(['(-a)(b)(c)', '(-a)(bc)', '(-3.5)(x)'])(
    'leaves %s, whose only negative factor is the first, alone',
    (input) => {
      expect(applyRule(simplifyMul, parse(input))).toBeUndefined();
    },
  );

  // A negated product is split into its factors, so that the coefficients
  // can be multiplied together.
  test.each`
    input            | output
    ${'(-2)(-0.5x)'} | ${'(2)(0.5)(x)'}
    ${'-2*-ab'}      | ${'2*a*b'}
    ${'(--6)(5)'}    | ${'(6)(5)'}
  `('$input -> $output', ({ input, output }) => {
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
  const describeStep = (step: DraftStep): string =>
    `${step.kind}: ${print(step.before)} -> ${print(step.after)}`;

  test.each([
    ['(a)(b)(-c)', StepKind.MultiplyingNegativeByPositiveIsNegative],
    ['(-1)(x)', StepKind.DropMultiplyingByOne],
    ['1x', StepKind.DropMultiplyingByOne],
  ])(
    '%s: a single change is the step itself, with no substeps',
    (input, kind) => {
      const result = applyRule(simplifyMul, parse(input));

      if (!result) {
        throw new Error('no result');
      }

      expect(result.kind).toEqual(kind);
      expect(result.substeps).toHaveLength(0);
      expect(describeStep(result)).toMatchSnapshot();
    },
  );

  test.each([
    '(-a)(-b)(1)(x)',
    '(-a)(-b)(-c)(1)',
    '(-a)(-b)(-c)',
    '(a)(-b)(-c)(-d)',
  ])(
    '%s: several changes are substeps that chain from before to after',
    (input) => {
      const result = applyRule(simplifyMul, parse(input));

      if (!result) {
        throw new Error('no result');
      }

      expect(result.kind).toEqual(StepKind.SimplifyMultiplication);
      expect(result.substeps.map(describeStep)).toMatchSnapshot();
      expect(result.substeps.length).toBeGreaterThan(1);
      expect(result.substeps[0].before).toBe(result.before);
      expect(result.substeps[result.substeps.length - 1].after).toBe(
        result.after,
      );
      for (let i = 1; i < result.substeps.length; i++) {
        expect(result.substeps[i].before).toBe(result.substeps[i - 1].after);
      }
    },
  );

  // A factor whose sign isn't just a negation around a factor that isn't a
  // product: the step goes straight to the result.
  test.each([
    [
      '-(-a) * b * 1',
      builders.mul([
        builders.neg(builders.neg(builders.identifier('a'))),
        builders.identifier('b'),
        builders.number('1'),
      ]),
    ],
    ['(-2)(-0.5x)', parse('(-2)(-0.5x)')],
  ])(
    '%s: a sign that is not a plain negation gives the step no substeps',
    (_, input) => {
      const result = applyRule(simplifyMul, input);

      if (!result) {
        throw new Error('no result');
      }

      expect(result.kind).toEqual(StepKind.SimplifyMultiplication);
      expect(result.substeps).toHaveLength(0);
    },
  );
});
