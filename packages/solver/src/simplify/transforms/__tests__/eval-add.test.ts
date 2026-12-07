import { applyRule, print, parse } from '../../../test-util';
import { evalAdd } from '../eval';

describe('evalAdd', () => {
  test.each([
    ['6 + 4 + x', 'x+10'],
    ['x + 7 + -9', 'x+-2'],
    ['2 - 2 + y', 'y+0'],
  ])('adds the numbers of %s and keeps the other terms', (input, output) => {
    const step = applyRule(evalAdd, parse(input));
    expect(step && print(step.after)).toBe(output);
  });
});
