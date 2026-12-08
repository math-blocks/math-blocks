import { parse } from '../../test-util';
import { compareWeights, weight } from '../weight';

const lighter = (a: string, b: string): boolean =>
  compareWeights(weight(parse(a)), weight(parse(b))) < 0;

describe('weight', () => {
  test('counts variables, leaves and nodes', () => {
    expect(weight(parse('2x + 3'))).toEqual([1, 3, 5]);
  });

  test.each([
    ['2x', 'x + x'],
    ['x^2', 'x \\cdot x'],
    ['6', '2 \\cdot 3'],
    ['x', 'x + 0'],
    ['x + 1 + 2', '(x + 1) + 2'],
  ])('%s is lighter than %s', (a, b) => {
    expect(lighter(a, b)).toBe(true);
    expect(lighter(b, a)).toBe(false);
  });

  test('ties', () => {
    expect(
      compareWeights(weight(parse('x - y')), weight(parse('x + -y'))),
    ).toBe(0);
  });
});
