import { parse, print } from '../../../test-util';

import { reduceFraction } from '../reduce-fraction';

describe('reduce fraction', () => {
  test.each`
    input                      | output
    ${'\\frac{xyz}{xy}'}       | ${'z'}
    ${'\\frac{-xyz}{xy}'}      | ${'-z'}
    ${'\\frac{-xyz}{-xy}'}     | ${'z'}
    ${'\\frac{xyz}{-xy}'}      | ${'-z'}
    ${'\\frac{xy}{xyz}'}       | ${'\\frac{1}{z}'}
    ${'\\frac{-xy}{xyz}'}      | ${'-\\frac{1}{z}'}
    ${'\\frac{-xy}{-xyz}'}     | ${'\\frac{1}{z}'}
    ${'\\frac{xy}{-xyz}'}      | ${'-\\frac{1}{z}'}
    ${'\\frac{6x}{2}'}         | ${'3x'}
    ${'\\frac{6x}{-2}'}        | ${'-3x'}
    ${'\\frac{-6x}{2}'}        | ${'-3x'}
    ${'\\frac{-6x}{-2}'}       | ${'3x'}
    ${'\\frac{2x}{6}'}         | ${'\\frac{x}{3}'}
    ${'\\frac{10x}{6}'}        | ${'\\frac{5x}{3}'}
    ${'\\frac{1}{-1}'}         | ${'-1'}
    ${'\\frac{1}{-2}'}         | ${'-\\frac{1}{2}'}
    ${'\\frac{1}{1}'}          | ${'1'}
    ${'\\frac{0}{-1}'}         | ${'0'}
    ${'\\frac{0}{-3}'}         | ${'0'}
    ${'\\frac{(-a)(b)(c)}{b}'} | ${'-ac'}
    ${'\\frac{(-a)(-b)}{b}'}   | ${'a'}
    ${'\\frac{1}{(-x)(2)}'}    | ${'-\\frac{1}{2x}'}
    ${'\\frac{-1}{x^2}'}       | ${'-\\frac{1}{x^{2}}'}
    ${'\\frac{x}{-y}'}         | ${'-\\frac{x}{y}'}
  `('isNegative($input) -> $output', ({ input, output }) => {
    const result = reduceFraction(parse(input))!;
    expect(print(result.after)).toEqual(output);
  });

  test.each(['\\frac{1}{2}', '\\frac{1}{x}', '\\frac{x}{2}'])(
    "doesn't reduce %s",
    (input) => {
      expect(reduceFraction(parse(input))).toBeUndefined();
    },
  );

  // Cancelling a factor assumes it isn't zero, unless it's still in the
  // denominator.
  test.each`
    input                    | restrictions
    ${'\\frac{xyz}{xy}'}     | ${['x\\neq0', 'y\\neq0']}
    ${'\\frac{x}{x}'}        | ${['x\\neq0']}
    ${'\\frac{(x+1)y}{x+1}'} | ${['x+1\\neq0']}
    ${'\\frac{x^2}{x^2}'}    | ${['x\\neq0']}
    ${'\\frac{6x}{2}'}       | ${[]}
    ${'\\frac{xy}{xxz}'}     | ${[]}
  `(
    'reduceFraction($input) assumes $restrictions',
    ({ input, restrictions }) => {
      const result = reduceFraction(parse(input))!;
      expect((result.restrictions ?? []).map(print)).toEqual(restrictions);
    },
  );
});
