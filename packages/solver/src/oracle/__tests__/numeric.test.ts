import { builders } from '@math-blocks/semantic';

import { parse } from '../../test-util';
import { UNDEFINED } from '../evaluate';
import {
  evaluateNumeric,
  isTranscendental,
  type NumericValue,
} from '../numeric';

const at = (expr: string, x = 0): NumericValue =>
  evaluateNumeric(parse(expr), new Map([['x', x]]));

describe('evaluateNumeric', () => {
  test.each([
    ['\\sin \\frac{\\pi}{6}', 0.5],
    ['\\cos \\pi', -1],
    ['\\tan \\frac{\\pi}{4}', 1],
    ['\\cot \\frac{\\pi}{4}', 1],
    ['\\sec 0', 1],
    ['\\csc \\frac{\\pi}{2}', 1],
    ['\\arcsin 1', Math.PI / 2],
    ['\\arccos(-1)', Math.PI],
    ['\\arctan 1', Math.PI / 4],
    // SymPy's ranges: arccot x = arctan(1/x), so arccot(-1) is negative.
    ['\\arccot(-1)', -Math.PI / 4],
    ['\\arccot 0', Math.PI / 2],
    ['\\arcsec 2', Math.PI / 3],
    ['\\arccsc 2', Math.PI / 6],
    ['\\sqrt{4} + |-3|', 5],
    ['\\sqrt[3]{-8}', -2],
    ['2^{\\frac{1}{2}}', Math.SQRT2],
  ])('%s = %s', (expr, value) => {
    expect(at(expr)).toBeCloseTo(value, 12);
  });

  test.each([
    '\\tan \\frac{\\pi}{2}',
    '\\sec \\frac{\\pi}{2}',
    '\\cot \\pi',
    '\\csc 0',
    '\\frac{1}{\\sin \\pi}',
    '\\arcsin 2',
    '\\arccos(-1.5)',
    '\\arcsec \\frac{1}{2}',
    '\\arccsc 0',
    '\\sqrt{-1}',
    '(-8)^{\\frac{1}{3}}',
    '0^{-1}',
    '\\sqrt{\\arcsin 2}',
    // The zeroth root would be x^{1/0}.
    '\\sqrt[0]{\\frac{1}{2}}',
    '\\sqrt[0]{2}',
  ])('%s is undefined', (expr) => {
    expect(at(expr)).toBe(UNDEFINED);
  });

  test('rounds a value just outside [-1, 1] onto it', () => {
    // Math.SQRT2 * Math.cos(Math.PI / 4) is 1.0000000000000002.
    expect(at('\\arcsin(\\sqrt{2} \\cos \\frac{\\pi}{4})')).toBeCloseTo(
      Math.PI / 2,
      12,
    );
    expect(at('\\arcsin(\\sin x)', Math.PI / 2)).toBeCloseTo(Math.PI / 2, 6);
  });

  test('evaluates parentheses', () => {
    const node = builders.sin(builders.parens(builders.identifier('x')));
    expect(evaluateNumeric(node, new Map([['x', 1]]))).toBe(Math.sin(1));
  });

  test('throws for malformed numbers', () => {
    const malformed = builders.number('0.(6)');
    expect(() => evaluateNumeric(builders.sin(malformed), new Map())).toThrow(
      'unsupported node: Number',
    );
  });

  test('throws for nodes it does not handle', () => {
    expect(() => at('\\ln x', 2)).toThrow('unsupported node: Ln');
    expect(() => at('y')).toThrow('unsupported node: Identifier');
  });
});

describe('isTranscendental', () => {
  test.each([
    ['\\sin x', true],
    ['2\\pi', true],
    ['x^2 + \\frac{1}{\\arctan x}', true],
    ['x^2 + 1', false],
  ])('%s: %s', (expr, expected) => {
    expect(isTranscendental(parse(expr))).toBe(expected);
  });
});
