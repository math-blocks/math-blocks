import { DraftStep } from '../../types';
import { parse, parseWith, print } from '../../test-util';

import { differentiate } from '../differentiate';

const printSteps = (result: DraftStep): string[] => {
  return [
    print(result.before),
    ...result.substeps.map((step) => `${print(step.after)} - ${step.kind}`),
  ];
};

describe('differentiate', () => {
  describe('power rule', () => {
    test('x^3', () => {
      const node = parse('x^3');
      const result = differentiate(node)!;
      expect(printSteps(result)).toMatchInlineSnapshot(`
        [
          "x^{3}",
          "3x^{3-1} - power-rule",
          "3x^{2} - simplify-expression",
        ]
      `);
    });

    test('x^n', () => {
      const node = parse('x^n');
      const result = differentiate(node)!;
      expect(printSteps(result)).toMatchInlineSnapshot(`
        [
          "x^{n}",
          "nx^{n-1} - power-rule",
        ]
      `);
    });

    test('x^2 + x', () => {
      const node = parse('x^2 + x');
      const result = differentiate(node)!;
      expect(printSteps(result)).toMatchInlineSnapshot(`
        [
          "x^{2}+x",
          "2x+1 - differentiate",
        ]
      `);
      expect(printSteps(result.substeps[0])).toMatchInlineSnapshot(`
        [
          "x^{2}+x",
          "2x - differentiate",
          "1 - differentiate",
        ]
      `);
    });

    test('x^{-1}', () => {
      const node = parse('x^{-1}');
      const result = differentiate(node)!;
      expect(printSteps(result)).toMatchInlineSnapshot(`
        [
          "x^{-1}",
          "-1x^{-1-1} - power-rule",
          "-x^{-2} - simplify-expression",
        ]
      `);
    });

    test('-x', () => {
      const node = parse('-x');
      const result = differentiate(node)!;
      expect(printSteps(result)).toMatchInlineSnapshot(`
        [
          "-x",
          "-1 - differentiate",
        ]
      `);
    });

    test('3x^2', () => {
      const node = parse('3x^2');
      const result = differentiate(node)!;
      expect(printSteps(result)).toMatchInlineSnapshot(`
        [
          "3x^{2}",
          "(3)(2)(x) - differentiate",
          "6x - simplify-expression",
        ]
      `);
    });

    test('(x^2)(3)', () => {
      const node = parse('(x^2)(3)');
      const result = differentiate(node)!;
      expect(printSteps(result)).toMatchInlineSnapshot(`
        [
          "(x^{2})(3)",
          "(3)(2)(x) - differentiate",
          "6x - simplify-expression",
        ]
      `);
    });

    test('x + 1', () => {
      const node = parse('x + 1');
      const result = differentiate(node)!;
      expect(printSteps(result)).toMatchInlineSnapshot(`
        [
          "x+1",
          "1 - differentiate",
        ]
      `);
    });
  });

  describe('exponential functions', () => {
    test('a power with the variable in its exponent is not supported', () => {
      expect(differentiate(parse('x^x'))).toBeUndefined();
      expect(differentiate(parse('x^(2x)'))).toBeUndefined();
    });

    test('a variable named e is a constant base', () => {
      expect(differentiate(parse('e^x'))).toBeUndefined();
    });

    test('e^x', () => {
      const node = parseWith('e^x', { constants: ['e'] });
      const result = differentiate(node)!;

      expect(printSteps(result)).toMatchInlineSnapshot(`
        [
          "e^{x}",
          "1e^{x} - chain-rule",
          "e^{x} - simplify-expression",
        ]
      `);
    });

    test('e^(-x)', () => {
      const node = parseWith('e^(-x)', { constants: ['e'] });
      const result = differentiate(node)!;

      expect(printSteps(result)).toMatchInlineSnapshot(`
        [
          "e^{-x}",
          "-1e^{-x} - chain-rule",
          "-e^{-x} - simplify-expression",
        ]
      `);
    });

    test('e^(x^2)', () => {
      const node = parseWith('e^(x^2)', { constants: ['e'] });
      const result = differentiate(node)!;

      expect(printSteps(result)).toMatchInlineSnapshot(`
        [
          "e^{x^{2}}",
          "(2x)(e^{x^{2}}) - chain-rule",
          "2xe^{x^{2}} - simplify-expression",
        ]
      `);
    });
  });

  describe('chain rule', () => {
    test('(2x + 1)^3', () => {
      const result = differentiate(parse('(2x + 1)^3'))!;

      expect(printSteps(result)).toMatchInlineSnapshot(`
        [
          "(2x+1)^{3}",
          "(3)(2)((2x+1)^{3-1}) - chain-rule",
          "24x^{2}+24x+6 - simplify-expression",
        ]
      `);
      expect(printSteps(result.substeps[0])).toMatchInlineSnapshot(`
        [
          "(2x+1)^{3}",
          "2 - differentiate",
        ]
      `);
    });

    test('(x^2 + 1)^5', () => {
      const result = differentiate(parse('(x^2 + 1)^5'))!;

      expect(printSteps(result)).toMatchInlineSnapshot(`
        [
          "(x^{2}+1)^{5}",
          "(5)(2x)((x^{2}+1)^{5-1}) - chain-rule",
          "10x(x^{2}+1)^{4} - simplify-expression",
        ]
      `);
    });

    test('(x^2)^n', () => {
      const result = differentiate(parse('(x^2)^n'))!;

      expect(printSteps(result)).toMatchInlineSnapshot(`
        [
          "(x^{2})^{n}",
          "(n)(2x)((x^{2})^{n-1}) - chain-rule",
          "2nx(x^{2})^{n-1} - simplify-expression",
        ]
      `);
    });

    test('(x^2 + x)^3, where the derivative of the base is a sum', () => {
      const result = differentiate(parse('(x^2 + x)^3'))!;

      expect(printSteps(result)).toMatchInlineSnapshot(`
        [
          "(x^{2}+x)^{3}",
          "3(2x+1)(x^{2}+x)^{3-1} - chain-rule",
          "6x(x^{2})^{2}+12x^{4}+12x^{3}+3(x^{2})^{2}+3x^{2} - simplify-expression",
        ]
      `);
    });

    test('(x(x + 1))^2, where the base is a product', () => {
      const result = differentiate(parse('(x(x + 1))^2'))!;

      expect(printSteps(result)).toMatchInlineSnapshot(`
        [
          "(x(x+1))^{2}",
          "2(2x+1)(x(x+1))^{2-1} - chain-rule",
          "4x^{3}+6x^{2}+2x - simplify-expression",
        ]
      `);
    });

    test('(2x + 1)^{-1}', () => {
      const result = differentiate(parse('(2x + 1)^{-1}'))!;

      expect(printSteps(result)).toMatchInlineSnapshot(`
        [
          "(2x+1)^{-1}",
          "(-1)(2)((2x+1)^{-1-1}) - chain-rule",
          "-2(2x+1)^{-2} - simplify-expression",
        ]
      `);
    });

    test('a power with the variable in its base and exponent is not supported', () => {
      expect(differentiate(parse('(x + 1)^x'))).toBeUndefined();
    });

    test("a power of something it can't differentiate is not supported", () => {
      expect(differentiate(parse('(x^x + 1)^2'))).toBeUndefined();
      expect(
        differentiate(parseWith('e^(x^x)', { constants: ['e'] })),
      ).toBeUndefined();
    });
  });

  describe('product rule', () => {
    test('xe^x', () => {
      const node = parseWith('xe^x', { constants: ['e'] });
      const result = differentiate(node)!;

      expect(printSteps(result)).toMatchInlineSnapshot(`
        [
          "xe^{x}",
          "e^{x}+xe^{x} - product-rule",
        ]
      `);
    });
  });

  describe('quotient rule', () => {
    test('\\frac{x}{1+x}', () => {
      const node = parse('\\frac{x}{1+x}');
      const result = differentiate(node)!;

      expect(printSteps(result)).toMatchInlineSnapshot(`
        [
          "\\frac{x}{1+x}",
          "\\frac{1(1+x)-(x)(1)}{(1+x)^{2}} - quotient-rule",
          "\\frac{1}{(1+x)^{2}} - simplify-expression",
        ]
      `);
    });

    test('\\frac{1+x}{1}', () => {
      const node = parse('\\frac{1+x}{1}');
      const result = differentiate(node)!;

      expect(printSteps(result)).toMatchInlineSnapshot(`
        [
          "\\frac{1+x}{1}",
          "\\frac{1}{1} - differentiate",
          "1 - simplify-expression",
        ]
      `);
    });
  });

  describe('quotient rule answers stay one fraction', () => {
    test('\\frac{x^2}{x-1}', () => {
      const node = parse('\\frac{x^2}{x-1}');
      const result = differentiate(node)!;

      expect(printSteps(result)).toMatchInlineSnapshot(`
        [
          "\\frac{x^{2}}{x-1}",
          "\\frac{(2x)(x-1)-(x^{2})(1)}{(x-1)^{2}} - quotient-rule",
          "\\frac{x^{2}-2x}{(x-1)^{2}} - simplify-expression",
        ]
      `);
    });

    test('\\frac{2x+1}{x^2}', () => {
      const node = parse('\\frac{2x+1}{x^2}');
      const result = differentiate(node)!;

      expect(printSteps(result)).toMatchInlineSnapshot(`
        [
          "\\frac{2x+1}{x^{2}}",
          "\\frac{2x^{2}-(2x+1)(2x)}{(x^{2})^{2}} - quotient-rule",
          "\\frac{-2x^{2}-2x}{x^{4}} - simplify-expression",
        ]
      `);
    });

    test('a number in the denominator still splits the fraction', () => {
      const node = parse('\\frac{x^3+3x^2}{3}');
      const result = differentiate(node)!;

      expect(print(result.after)).toMatchInlineSnapshot(`"x^{2}+2x"`);
    });

    test('a quotient in a sum', () => {
      const node = parse('x^2 + \\frac{x^2}{x-1}');
      const result = differentiate(node)!;

      expect(print(result.after)).toMatchInlineSnapshot(
        `"2x+\\frac{x^{2}-2x}{(x-1)^{2}}"`,
      );
    });
  });

  describe.skip('trig functions', () => {});
});
