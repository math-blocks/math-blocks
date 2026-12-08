import { applyRule, print, parse } from '../../../test-util';
import { evalDiv } from '../eval';

describe('evalDiv', () => {
  test.each([
    ['\\frac{6}{4}', '\\frac{3}{2}'],
    ['\\frac{1}{2.5}', '0.4'],
    ['\\frac{2.2}{1.9}', '\\frac{22}{19}'],
  ])('evaluates %s', (input, output) => {
    const step = applyRule(evalDiv, parse(input));
    expect(step && print(step.after)).toBe(output);
  });

  // A numerator of one is left alone unless the denominator is a decimal.
  test.each(['\\frac{1}{2}', '\\frac{1}{-2}', '\\frac{1}{1+1}'])(
    'leaves %s alone',
    (input) => {
      expect(applyRule(evalDiv, parse(input))).toBeUndefined();
    },
  );
});
