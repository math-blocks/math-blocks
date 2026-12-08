import { print, parse } from '../../test-util';
import { evalNumber, hasFraction, toDecimal } from '../eval-number';

describe('toDecimal', () => {
  test.each([
    [19, 10, '1.9'],
    [7, 4, '1.75'],
    [1, 50, '0.02'],
    [3, 1, '3'],
    [1, 1024, '0.0009765625'],
  ])('%i/%i -> %s', (n, d, expected) => {
    expect(toDecimal(n, d)).toEqual(expected);
  });

  test.each([
    [1, 3],
    [22, 19],
    [1, 6],
  ])('%i/%i repeats', (n, d) => {
    expect(toDecimal(n, d)).toBeUndefined();
  });
});

describe('hasFraction', () => {
  test.each([
    ['\\frac{1}{3}x', true],
    ['\\frac{5n}{2}', true],
    ['1.5x', false],
    ['\\frac{2.2}{1.9}', false],
  ])('%s -> %s', (input, expected) => {
    expect(hasFraction(parse(input))).toEqual(expected);
  });
});

describe('evalNumber', () => {
  test.each([
    // Decimals in, decimals out, when the decimal ends.
    ['1.3-3.2', '-1.9'],
    ['0.4+0.3', '0.7'],
    ['0.5+1.25', '1.75'],
    ['0.1\\cdot0.2', '0.02'],
    ['1.5+2.5', '4'],
    ['3-1.25', '1.75'],
    ['\\frac{0.3}{0.4}', '0.75'],
    // A repeating decimal is written as a fraction.
    ['\\frac{2.2}{1.9}', '\\frac{22}{19}'],
    // A fraction in, a fraction out.
    ['\\frac{1}{4}+0.5', '\\frac{3}{4}'],
    ['2.5\\cdot\\frac{1}{2}', '\\frac{5}{4}'],
    // Whole numbers stay whole numbers.
    ['2+3', '5'],
    ['\\frac{6}{4}', '\\frac{3}{2}'],
  ])('%s -> %s', (input, expected) => {
    expect(print(evalNumber(parse(input)))).toEqual(expected);
  });
});
