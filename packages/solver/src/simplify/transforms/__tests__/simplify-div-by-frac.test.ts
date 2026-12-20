import { applyRule, parse, print } from '../../../test-util';

import { simplifyDivByFrac } from '../simplify-div-by-frac';

describe('simplify division by fraction', () => {
  test.each`
    input                                     | output
    ${'\\frac{\\frac{1}{x}}{\\frac{1}{y}}'}   | ${'(\\frac{1}{x})(\\frac{y}{1})'}
    ${'\\frac{-\\frac{1}{x}}{-\\frac{1}{y}}'} | ${'(-\\frac{1}{x})(-\\frac{y}{1})'}
    ${'\\frac{\\frac{1}{x}}{-\\frac{1}{y}}'}  | ${'(\\frac{1}{x})(-\\frac{y}{1})'}
    ${'\\frac{-\\frac{1}{x}}{\\frac{1}{y}}'}  | ${'(-\\frac{1}{x})(\\frac{y}{1})'}
    ${'\\frac{2}{\\frac{1}{y}}'}              | ${'(2)(\\frac{y}{1})'}
    ${'\\frac{-2}{\\frac{1}{y}}'}             | ${'(-2)(\\frac{y}{1})'}
    ${'\\frac{2}{-\\frac{1}{y}}'}             | ${'(2)(-\\frac{y}{1})'}
    ${'\\frac{-2}{-\\frac{1}{y}}'}            | ${'(-2)(-\\frac{y}{1})'}
  `('simplifyDivByFrac($input) -> $output', ({ input, output }) => {
    const result = applyRule(simplifyDivByFrac, parse(input))!;
    expect(print(result.after)).toEqual(output);
  });

  // `\\frac{b}{c}` is undefined where `c = 0`, but `\\frac{c}{b}` isn't.
  test.each`
    input                                     | restrictions
    ${'\\frac{2}{\\frac{1}{y}}'}              | ${['y\\neq0']}
    ${'\\frac{\\frac{1}{x}}{-\\frac{1}{3y}}'} | ${['y\\neq0']}
    ${'\\frac{x}{\\frac{y}{2}}'}              | ${[]}
  `(
    'simplifyDivByFrac($input) assumes $restrictions',
    ({ input, restrictions }) => {
      const result = applyRule(simplifyDivByFrac, parse(input))!;
      expect((result.restrictions ?? []).map(print)).toEqual(restrictions);
    },
  );
});
