import { DraftStep } from '../../types';
import { finishStep } from '../../links';
import { checkLinks, parse, parseWith, print } from '../../test-util';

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
          "6x^{5}+15x^{4}+12x^{3}+3x^{2} - simplify-expression",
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

  describe('trig functions', () => {
    // Differentiates `tex` and checks the links of every step.
    const diff = (tex: string): DraftStep => {
      const result = differentiate(parse(tex))!;
      expect(result).toBeDefined();
      checkLinks(finishStep(result));
      return result;
    };
    // Each step and its substeps, indented, as `before -> after (kind)`.
    const printTree = (step: DraftStep, indent = ''): string[] => [
      `${indent}${print(step.before)} -> ${print(step.after)} (${step.kind})`,
      ...step.substeps.flatMap((s) => printTree(s, `${indent}  `)),
    ];

    test.each([
      ['\\sin x', '\\cos x', 'sin-rule'],
      ['\\cos x', '-\\sin x', 'cos-rule'],
      ['\\tan x', '\\sec^{2}x', 'tan-rule'],
      ['\\cot x', '-\\csc^{2}x', 'cot-rule'],
      ['\\sec x', '\\sec x\\tan x', 'sec-rule'],
      ['\\csc x', '-\\csc x\\cot x', 'csc-rule'],
      ['\\arcsin x', '\\frac{1}{\\sqrt{1-x^{2}}}', 'arcsin-rule'],
      ['\\arccos x', '-\\frac{1}{\\sqrt{1-x^{2}}}', 'arccos-rule'],
      ['\\arctan x', '\\frac{1}{1+x^{2}}', 'arctan-rule'],
      ['\\arccot x', '-\\frac{1}{1+x^{2}}', 'arccot-rule'],
      ['\\arcsec x', '\\frac{1}{|x|\\sqrt{x^{2}-1}}', 'arcsec-rule'],
      ['\\arccsc x', '-\\frac{1}{|x|\\sqrt{x^{2}-1}}', 'arccsc-rule'],
    ])('D1, D2, D10, D12: %s is one step to %s', (tex, expected, kind) => {
      const result = diff(tex);
      expect(print(result.after)).toBe(expected);
      expect(result.substeps.map((step) => step.kind)).toEqual([kind]);
    });

    test('D3: a sum of trig functions', () => {
      expect(print(diff('3\\sin x - 2\\cos x').after)).toBe(
        '3\\cos x+2\\sin x',
      );
    });

    test('D4: the product rule writes the trig function last', () => {
      expect(printTree(diff('x^2\\sin x'))).toMatchInlineSnapshot(`
        [
          "x^{2}\\sin x -> 2x\\sin x+x^{2}\\cos x (differentiate)",
          "  x^{2}\\sin x -> 2x\\sin x+x^{2}\\cos x (product-rule)",
          "    x^{2} -> 2x (differentiate)",
          "      x^{2} -> 2x^{2-1} (power-rule)",
          "      2x^{2-1} -> 2x (simplify-expression)",
          "        2-1 -> 1 (evaluate-addition)",
          "        x^{1} -> x (drop-power-of-one)",
          "    \\sin x -> \\cos x (differentiate)",
          "      \\sin x -> \\cos x (sin-rule)",
        ]
      `);
      expect(print(diff('x\\cos x').after)).toBe('\\cos x-x\\sin x');
    });

    test('D5: the quotient rule', () => {
      expect(printTree(diff('\\frac{\\sin x}{x}'))).toMatchInlineSnapshot(`
        [
          "\\frac{\\sin x}{x} -> \\frac{x\\cos x-\\sin x}{x^{2}} (differentiate)",
          "  \\frac{\\sin x}{x} -> \\frac{x\\cos x-\\sin x}{x^{2}} (quotient-rule)",
          "    \\sin x -> \\cos x (differentiate)",
          "      \\sin x -> \\cos x (sin-rule)",
          "    x -> 1 (differentiate)",
        ]
      `);
    });

    test('D6: tan x as sin x over cos x, with a Pythagorean identity', () => {
      // `simplify` doesn't rewrite `\frac{1}{\cos^2 x}` as `\sec^2 x`: both
      // are fine as answers.
      expect(printTree(diff('\\frac{\\sin x}{\\cos x}')).slice(0, 2))
        .toMatchInlineSnapshot(`
          [
            "\\frac{\\sin x}{\\cos x} -> \\frac{1}{\\cos^{2}x} (differentiate)",
            "  \\frac{\\sin x}{\\cos x} -> \\frac{\\cos x\\cos x+\\sin x\\sin x}{\\cos^{2}x} (quotient-rule)",
          ]
        `);
    });

    test('D7: the chain rule, with the rule and the inner derivative as substeps', () => {
      expect(printTree(diff('\\sin(3x)'))).toMatchInlineSnapshot(`
        [
          "\\sin(3x) -> 3\\cos(3x) (differentiate)",
          "  \\sin(3x) -> 3\\cos(3x) (chain-rule)",
          "    \\sin(3x) -> \\cos(3x) (sin-rule)",
          "    3x -> 3 (differentiate)",
          "      3x -> (3)(1) (differentiate)",
          "        x -> 1 (differentiate)",
          "      (3)(1) -> 3 (simplify-expression)",
          "        (3)(1) -> 3 (drop-multiplying-by-one)",
        ]
      `);
      expect(print(diff('\\cos(x^2)').after)).toBe('-2x\\sin(x^{2})');
    });

    test('D8: a power of a trig function', () => {
      // TODO(#1569): \sin 2x, with the double-angle formula.
      expect(print(diff('\\sin^2 x').after)).toBe('2\\sin x\\cos x');
      expect(printTree(diff('\\tan^3(2x)'))).toMatchInlineSnapshot(`
        [
          "\\tan^{3}(2x) -> 6\\tan^{2}(2x)\\sec^{2}(2x) (differentiate)",
          "  \\tan^{3}(2x) -> (3)(2)(\\tan^{3-1}(2x))(\\sec^{2}(2x)) (chain-rule)",
          "    \\tan(2x) -> 2\\sec^{2}(2x) (differentiate)",
          "      \\tan(2x) -> 2\\sec^{2}(2x) (chain-rule)",
          "        \\tan(2x) -> \\sec^{2}(2x) (tan-rule)",
          "        2x -> 2 (differentiate)",
          "          2x -> (2)(1) (differentiate)",
          "            x -> 1 (differentiate)",
          "          (2)(1) -> 2 (simplify-expression)",
          "            (2)(1) -> 2 (drop-multiplying-by-one)",
          "  (3)(2)(\\tan^{3-1}(2x))(\\sec^{2}(2x)) -> 6\\tan^{2}(2x)\\sec^{2}(2x) (simplify-expression)",
          "    3-1 -> 2 (evaluate-addition)",
          "    (3)(2)(\\tan^{2}(2x))(\\sec^{2}(2x)) -> 6\\tan^{2}(2x)\\sec^{2}(2x) (evaluate-multiplication)",
        ]
      `);
    });

    test('D9: a trig function of a trig function', () => {
      expect(print(diff('\\sin(\\cos x)').after)).toBe(
        '-\\sin x\\cos(\\cos x)',
      );
      // The two minus signs cancel.
      expect(print(diff('\\cos(\\cos x)').after)).toBe('\\sin x\\sin(\\cos x)');
    });

    test('D11: an inverse trig function of 2x', () => {
      // TODO(#1602): 1 + 4x^2, once simplify expands (2x)^2.
      expect(printTree(diff('\\arctan(2x)')).slice(0, 4))
        .toMatchInlineSnapshot(`
          [
            "\\arctan(2x) -> \\frac{2}{1+(2x)^{2}} (differentiate)",
            "  \\arctan(2x) -> (2)(\\frac{1}{1+(2x)^{2}}) (chain-rule)",
            "    \\arctan(2x) -> \\frac{1}{1+(2x)^{2}} (arctan-rule)",
            "    2x -> 2 (differentiate)",
          ]
        `);
      expect(print(diff('\\arccos(x^2)').after)).toBe(
        '-\\frac{2x}{\\sqrt{1-x^{4}}}',
      );
    });

    test('a trig function of a constant is a constant', () => {
      expect(print(diff('\\sin 2 + x').after)).toBe('1');
    });

    test("a trig function of something it can't differentiate is not supported", () => {
      expect(differentiate(parse('\\sin(x^x)'))).toBeUndefined();
    });
  });
});
