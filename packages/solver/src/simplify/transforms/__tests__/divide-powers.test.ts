import { applyRule, parse, print } from '../../../test-util';

import { dividePowers } from '../divide-powers';

describe('dividePowers', () => {
  // TODO: This test case requires us to use an option to move
  // factors from the denominator into the numerator which we
  // haven't implemented yet.
  //     ${'x^2 / (x^3 y)'}         | ${'x^(2 - 3)y^(-1)'}
  test.each`
    input                             | output
    ${'\\frac{x^2}{x^3}'}             | ${'x^{2-3}'}
    ${'\\frac{x^2}{x^{-3}}'}          | ${'x^{2--3}'}
    ${'\\frac{x^2 y^n}{x^3 y^m}'}     | ${'x^{2-3}y^{n-m}'}
    ${'\\frac{x x^2}{x^3}'}           | ${'x^{1+2-3}'}
    ${'\\frac{x^2}{x x^3}'}           | ${'x^{2-1-3}'}
    ${'\\frac{x^2 x^n}{x^3 x^m}'}     | ${'x^{2+n-3-m}'}
    ${'\\frac{(x + 1)^2}{(x + 1)^3}'} | ${'(x+1)^{2-3}'}
    ${'\\frac{(x + 1)^2}{(1 + x)^3}'} | ${'(x+1)^{2-3}'}
    ${'\\frac{x^2 y}{x^3}'}           | ${'x^{2-3}y'}
  `('dividePowers($input) -> $output', ({ input, output }) => {
    const result = applyRule(dividePowers, parse(input));

    if (!result) {
      throw new Error('no result');
    }

    expect(print(result.after)).toEqual(output);
  });

  // Dividing by a power assumes it isn't zero, except when the new exponent
  // is negative, which keeps the base out of the domain anyway.
  test.each`
    input                           | restrictions
    ${'\\frac{x^5}{x^3}'}           | ${['x\\neq0']}
    ${'\\frac{x^2}{x^{-3}}'}        | ${['x\\neq0']}
    ${'\\frac{x^2}{x^3}'}           | ${[]}
    ${'\\frac{x^2 y^n}{x^3 y^m}'}   | ${['y\\neq0']}
    ${'\\frac{x}{x^0}'}             | ${[]}
    ${'\\frac{x^{-1}y}{x^{-1}}'}    | ${['x\\neq0']}
    ${'\\frac{x^{\\sqrt{2}}}{x^2}'} | ${['x\\neq0']}
    ${'\\frac{x^{2^2}}{x}'}         | ${['x\\neq0']}
  `('dividePowers($input) assumes $restrictions', ({ input, restrictions }) => {
    const result = applyRule(dividePowers, parse(input))!;
    expect((result.restrictions ?? []).map(print)).toEqual(restrictions);
  });
});
