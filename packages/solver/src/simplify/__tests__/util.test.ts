import { parse, print } from '../../test-util';

import { multiplyMonomials, isNegative } from '../util';

describe('isNegative', () => {
  test.each`
    input             | output
    ${'-1'}           | ${true}
    ${'-a'}           | ${true}
    ${'--a'}          | ${false}
    ${'---a'}         | ${true}
    ${'(-a)(b)'}      | ${true}
    ${'(-a)(-b)'}     | ${false}
    ${'(-a)(-b)(-c)'} | ${true}
  `('isNegative($input) -> $output', ({ input, output }) => {
    const result = isNegative(parse(input));

    expect(result).toEqual(output);
  });
});

describe('mul', () => {
  test.each`
    a         | b                  | prod
    ${'1'}    | ${'1'}             | ${'1'}
    ${'-1'}   | ${'1'}             | ${'-1'}
    ${'-1'}   | ${'-1'}            | ${'1'}
    ${'1'}    | ${'-1'}            | ${'-1'}
    ${'a'}    | ${'b'}             | ${'ab'}
    ${'-a'}   | ${'b'}             | ${'-ab'}
    ${'-a'}   | ${'-b'}            | ${'ab'}
    ${'a'}    | ${'-b'}            | ${'-ab'}
    ${'1'}    | ${'ab'}            | ${'ab'}
    ${'-1'}   | ${'ab'}            | ${'-ab'}
    ${'-1'}   | ${'-ab'}           | ${'ab'}
    ${'1'}    | ${'-ab'}           | ${'-ab'}
    ${'2'}    | ${'3'}             | ${'6'}
    ${'-2'}   | ${'3'}             | ${'-6'}
    ${'-2'}   | ${'-3'}            | ${'6'}
    ${'2'}    | ${'-3'}            | ${'-6'}
    ${'2a'}   | ${'3b'}            | ${'6ab'}
    ${'-2a'}  | ${'3b'}            | ${'-6ab'}
    ${'-2a'}  | ${'-3b'}           | ${'6ab'}
    ${'2a'}   | ${'-3b'}           | ${'-6ab'}
    ${'ab'}   | ${'xy'}            | ${'abxy'}
    ${'-ab'}  | ${'xy'}            | ${'-abxy'}
    ${'-ab'}  | ${'-xy'}           | ${'abxy'}
    ${'ab'}   | ${'-xy'}           | ${'-abxy'}
    ${'2'}    | ${'\\frac{1}{3}'}  | ${'\\frac{2}{3}'}
    ${'-5'}   | ${'\\frac{1}{3}'}  | ${'-\\frac{5}{3}'}
    ${'3'}    | ${'\\frac{1}{3}x'} | ${'x'}
    ${'0.5'}  | ${'3'}             | ${'1.5'}
    ${'--2'}  | ${'3'}             | ${'6'}
    ${'-2'}   | ${'--3'}           | ${'-6'}
    ${'--2'}  | ${'--3'}           | ${'6'}
    ${'---2'} | ${'3'}             | ${'-6'}
  `('($a)($b) = $prod', ({ a, b, prod }) => {
    const result = multiplyMonomials(parse(a), parse(b));

    expect(print(result)).toEqual(prod);
  });
});
