import { applyRule, print, parse, printSteps } from '../../../test-util';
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

  test('\\frac{1}{3} - -2 keeps both signs on the rewritten 2', () => {
    const step = applyRule(evalAdd, parse('\\frac{1}{3} - -2'));

    expect(step && print(step.after)).toBe('\\frac{7}{3}');
    expect(step && printSteps(step.before, step.substeps))
      .toMatchInlineSnapshot(`
        [
          "\\frac{1}{3}--2",
          "\\frac{1}{3}--\\frac{6}{3} - write-with-common-denominator",
          "\\frac{7}{3} - add-numerators",
        ]
      `);
  });
});
