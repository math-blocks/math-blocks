import * as Semantic from '@math-blocks/semantic';

import { parse, print } from '../../../test-util';

import type { Step } from '../../../types';
import { factorQuadratic } from '../quadratic';

const parsePolynomial = (input: string): Semantic.types.Add => {
  return parse(input) as Semantic.types.Add;
};

// Prints the `after` of each step in `steps`, and for a step with substeps,
// its message followed by its substeps, indented.
const printNestedSteps = (steps: readonly Step[], indent = ''): string[] =>
  steps.flatMap((step) =>
    step.substeps.length > 0
      ? [
          `${indent}${step.message}:`,
          ...printNestedSteps(step.substeps, `${indent}  `),
        ]
      : [`${indent}${print(step.after)}`],
  );

describe('quadratic', () => {
  test('x^2+5x+6', () => {
    const poly = parsePolynomial('x^2+5x+6');

    const result = factorQuadratic(poly)!;

    const steps = [print(result.before), ...printNestedSteps(result.substeps)];

    expect(steps).toMatchInlineSnapshot(`
      [
        "x^{2}+5x+6",
        "x^{2}+3x+2x+6",
        "x(x+3)+2x+6",
        "x(x+3)+2(x+3)",
        "(x+2)(x+3)",
      ]
    `);
  });

  test('5x+x^2+6', () => {
    const poly = parsePolynomial('5x+x^2+6');

    const result = factorQuadratic(poly)!;

    const steps = [print(result.before), ...printNestedSteps(result.substeps)];

    // TODO: add an explicit reordering step
    expect(steps).toMatchInlineSnapshot(`
      [
        "5x+x^{2}+6",
        "x^{2}+3x+2x+6",
        "x(x+3)+2x+6",
        "x(x+3)+2(x+3)",
        "(x+2)(x+3)",
      ]
    `);
  });

  test('x^2+x-6', () => {
    const poly = parsePolynomial('x^2+x-6');

    const result = factorQuadratic(poly)!;

    const steps = [print(result.before), ...printNestedSteps(result.substeps)];

    expect(steps).toMatchInlineSnapshot(`
      [
        "x^{2}+x-6",
        "x^{2}+3x-2x-6",
        "x(x+3)-2x-6",
        "x(x+3)-2(x+3)",
        "(x-2)(x+3)",
      ]
    `);
  });

  test('w^4+5w^2+6', () => {
    const poly = parsePolynomial('w^4+5w^2+6');

    const result = factorQuadratic(poly)!;

    const steps = [print(result.before), ...printNestedSteps(result.substeps)];

    expect(steps).toMatchInlineSnapshot(`
      [
        "w^{4}+5w^{2}+6",
        "w^{4}+3w^{2}+2w^{2}+6",
        "w^{2}(w^{2}+3)+2w^{2}+6",
        "w^{2}(w^{2}+3)+2(w^{2}+3)",
        "(w^{2}+2)(w^{2}+3)",
      ]
    `);
  });

  test('3x^2+11x-4', () => {
    const poly = parsePolynomial('3x^2+11x-4');

    const result = factorQuadratic(poly)!;

    const steps = [print(result.before), ...printNestedSteps(result.substeps)];

    expect(steps).toMatchInlineSnapshot(`
      [
        "3x^{2}+11x-4",
        "3x^{2}-x+12x-4",
        "x(3x-1)+12x-4",
        "x(3x-1)+4(3x-1)",
        "(x+4)(3x-1)",
      ]
    `);
  });

  test('-3x^2+11x+4', () => {
    const poly = parsePolynomial('-3x^2+11x+4');

    const result = factorQuadratic(poly)!;

    const steps = [print(result.before), ...printNestedSteps(result.substeps)];

    // TODO: factor out a `-1` so the leading coefficient is positive
    expect(steps).toMatchInlineSnapshot(`
      [
        "-3x^{2}+11x+4",
        "-3x^{2}-x+12x+4",
        "-x(3x+1)+12x+4",
        "-x(3x+1)+4(3x+1)",
        "(-x+4)(3x+1)",
      ]
    `);
  });

  test('6x^2+5x+1', () => {
    const poly = parsePolynomial('6x^2+5x+1');

    const result = factorQuadratic(poly)!;

    const steps = [print(result.before), ...printNestedSteps(result.substeps)];

    expect(steps).toMatchInlineSnapshot(`
      [
        "6x^{2}+5x+1",
        "6x^{2}+2x+3x+1",
        "2x(3x+1)+3x+1",
        "2x(3x+1)+1(3x+1)",
        "(2x+1)(3x+1)",
      ]
    `);
  });

  test('6x^2-x-2', () => {
    const poly = parsePolynomial('6x^2-x-2');

    const result = factorQuadratic(poly)!;

    const steps = [print(result.before), ...printNestedSteps(result.substeps)];

    expect(steps).toMatchInlineSnapshot(`
      [
        "6x^{2}-x-2",
        "6x^{2}-4x+3x-2",
        "2x(3x-2)+3x-2",
        "2x(3x-2)+1(3x-2)",
        "(2x+1)(3x-2)",
      ]
    `);
  });

  test('6x^2+x-2', () => {
    const poly = parsePolynomial('6x^2+x-2');

    const result = factorQuadratic(poly)!;

    const steps = [print(result.before), ...printNestedSteps(result.substeps)];

    expect(steps).toMatchInlineSnapshot(`
      [
        "6x^{2}+x-2",
        "6x^{2}+4x-3x-2",
        "2x(3x+2)-3x-2",
        "2x(3x+2)-(3x+2)",
        "(2x-1)(3x+2)",
      ]
    `);
  });

  test('2x^2+10x+12', () => {
    const poly = parsePolynomial('2x^2+10x+12');

    const result = factorQuadratic(poly)!;

    const steps = [print(result.before), ...printNestedSteps(result.substeps)];

    expect(steps).toMatchInlineSnapshot(`
      [
        "2x^{2}+10x+12",
        "2(x^{2}+5x+6)",
        "factor trinomial:",
        "  2(x^{2}+3x+2x+6)",
        "  2(x(x+3)+2x+6)",
        "  2(x(x+3)+2(x+3))",
        "  2(x+2)(x+3)",
      ]
    `);
  });

  test('10x+2x^2+12', () => {
    const poly = parsePolynomial('10x+2x^2+12');

    const result = factorQuadratic(poly)!;

    const steps = [print(result.before), ...printNestedSteps(result.substeps)];

    expect(steps).toMatchInlineSnapshot(`
      [
        "10x+2x^{2}+12",
        "2(5x+x^{2}+6)",
        "factor trinomial:",
        "  2(x^{2}+3x+2x+6)",
        "  2(x(x+3)+2x+6)",
        "  2(x(x+3)+2(x+3))",
        "  2(x+2)(x+3)",
      ]
    `);
  });

  test('4x^2-9', () => {
    const poly = parsePolynomial('4x^2-9');

    const result = factorQuadratic(poly)!;

    const steps = [print(result.before), ...printNestedSteps(result.substeps)];

    expect(steps).toMatchInlineSnapshot(`
      [
        "4x^{2}-9",
        "(2x)^{2}-3^{2}",
        "(2x+3)(2x-3)",
      ]
    `);
  });

  test('2x^2-18', () => {
    const poly = parsePolynomial('2x^2-18');

    const result = factorQuadratic(poly)!;

    const steps = [print(result.before), ...printNestedSteps(result.substeps)];

    expect(steps).toMatchInlineSnapshot(`
      [
        "2x^{2}-18",
        "2(x^{2}-9)",
        "2(x^{2}-3^{2})",
        "2(x+3)(x-3)",
      ]
    `);
  });

  test('x^4-16', () => {
    const poly = parsePolynomial('x^4-16');

    const result = factorQuadratic(poly)!;

    const steps = [print(result.before), ...printNestedSteps(result.substeps)];

    expect(steps).toMatchInlineSnapshot(`
      [
        "x^{4}-16",
        "(x^{2})^{2}-4^{2}",
        "(x^{2}+4)(x^{2}-4)",
        "(x^{2}+4)(x^{2}-2^{2})",
        "(x^{2}+4)(x+2)(x-2)",
      ]
    `);
  });

  test('x^8-1', () => {
    const poly = parsePolynomial('x^8-1');

    const result = factorQuadratic(poly)!;

    const steps = [print(result.before), ...printNestedSteps(result.substeps)];

    expect(steps).toMatchInlineSnapshot(`
      [
        "x^{8}-1",
        "(x^{4})^{2}-1^{2}",
        "(x^{4}+1)(x^{4}-1)",
        "(x^{4}+1)((x^{2})^{2}-1^{2})",
        "(x^{4}+1)(x^{2}+1)(x^{2}-1)",
        "(x^{4}+1)(x^{2}+1)(x^{2}-1^{2})",
        "(x^{4}+1)(x^{2}+1)(x+1)(x-1)",
      ]
    `);
  });

  test('3x^4-48', () => {
    const poly = parsePolynomial('3x^4-48');

    const result = factorQuadratic(poly)!;

    const steps = [print(result.before), ...printNestedSteps(result.substeps)];

    expect(steps).toMatchInlineSnapshot(`
      [
        "3x^{4}-48",
        "3(x^{4}-16)",
        "3((x^{2})^{2}-4^{2})",
        "3(x^{2}+4)(x^{2}-4)",
        "3(x^{2}+4)(x^{2}-2^{2})",
        "3(x^{2}+4)(x+2)(x-2)",
      ]
    `);
  });

  test('81-x^4', () => {
    const poly = parsePolynomial('81-x^4');

    const result = factorQuadratic(poly)!;

    const steps = [print(result.before), ...printNestedSteps(result.substeps)];

    expect(steps).toMatchInlineSnapshot(`
      [
        "81-x^{4}",
        "9^{2}-(x^{2})^{2}",
        "(9+x^{2})(9-x^{2})",
        "(9+x^{2})(3^{2}-x^{2})",
        "(9+x^{2})(3+x)(3-x)",
      ]
    `);
  });

  test('x^4-9', () => {
    const poly = parsePolynomial('x^4-9');

    const result = factorQuadratic(poly)!;

    const steps = [print(result.before), ...printNestedSteps(result.substeps)];

    expect(steps).toMatchInlineSnapshot(`
      [
        "x^{4}-9",
        "(x^{2})^{2}-3^{2}",
        "(x^{2}+3)(x^{2}-3)",
      ]
    `);
  });

  test('x^4-5x^2+4', () => {
    const poly = parsePolynomial('x^4-5x^2+4');

    const result = factorQuadratic(poly)!;

    const steps = [print(result.before), ...printNestedSteps(result.substeps)];

    expect(steps).toMatchInlineSnapshot(`
      [
        "x^{4}-5x^{2}+4",
        "factor trinomial:",
        "  x^{4}-x^{2}-4x^{2}+4",
        "  x^{2}(x^{2}-1)-4x^{2}+4",
        "  x^{2}(x^{2}-1)-4(x^{2}-1)",
        "  (x^{2}-4)(x^{2}-1)",
        "factor difference of squares:",
        "  (x^{2}-2^{2})(x^{2}-1)",
        "  (x+2)(x-2)(x^{2}-1)",
        "factor difference of squares:",
        "  (x+2)(x-2)(x^{2}-1^{2})",
        "  (x+2)(x-2)(x+1)(x-1)",
      ]
    `);
  });

  test('2x^4-10x^2+8', () => {
    const poly = parsePolynomial('2x^4-10x^2+8');

    const result = factorQuadratic(poly)!;

    const steps = [print(result.before), ...printNestedSteps(result.substeps)];

    expect(steps).toMatchInlineSnapshot(`
      [
        "2x^{4}-10x^{2}+8",
        "2(x^{4}-5x^{2}+4)",
        "factor trinomial:",
        "  2(x^{4}-x^{2}-4x^{2}+4)",
        "  2(x^{2}(x^{2}-1)-4x^{2}+4)",
        "  2(x^{2}(x^{2}-1)-4(x^{2}-1))",
        "  2(x^{2}-4)(x^{2}-1)",
        "factor difference of squares:",
        "  2(x^{2}-2^{2})(x^{2}-1)",
        "  2(x+2)(x-2)(x^{2}-1)",
        "factor difference of squares:",
        "  2(x+2)(x-2)(x^{2}-1^{2})",
        "  2(x+2)(x-2)(x+1)(x-1)",
      ]
    `);
  });

  test('4x^4-37x^2+9', () => {
    const poly = parsePolynomial('4x^4-37x^2+9');

    const result = factorQuadratic(poly)!;

    const steps = [print(result.before), ...printNestedSteps(result.substeps)];

    expect(steps).toMatchInlineSnapshot(`
      [
        "4x^{4}-37x^{2}+9",
        "factor trinomial:",
        "  4x^{4}-x^{2}-36x^{2}+9",
        "  x^{2}(4x^{2}-1)-36x^{2}+9",
        "  x^{2}(4x^{2}-1)-9(4x^{2}-1)",
        "  (x^{2}-9)(4x^{2}-1)",
        "factor difference of squares:",
        "  (x^{2}-3^{2})(4x^{2}-1)",
        "  (x+3)(x-3)(4x^{2}-1)",
        "factor difference of squares:",
        "  (x+3)(x-3)((2x)^{2}-1^{2})",
        "  (x+3)(x-3)(2x+1)(2x-1)",
      ]
    `);
  });

  test('x^4-13x^2+36', () => {
    const poly = parsePolynomial('x^4-13x^2+36');

    const result = factorQuadratic(poly)!;

    const steps = [print(result.before), ...printNestedSteps(result.substeps)];

    expect(steps).toMatchInlineSnapshot(`
      [
        "x^{4}-13x^{2}+36",
        "factor trinomial:",
        "  x^{4}-4x^{2}-9x^{2}+36",
        "  x^{2}(x^{2}-4)-9x^{2}+36",
        "  x^{2}(x^{2}-4)-9(x^{2}-4)",
        "  (x^{2}-9)(x^{2}-4)",
        "factor difference of squares:",
        "  (x^{2}-3^{2})(x^{2}-4)",
        "  (x+3)(x-3)(x^{2}-4)",
        "factor difference of squares:",
        "  (x+3)(x-3)(x^{2}-2^{2})",
        "  (x+3)(x-3)(x+2)(x-2)",
      ]
    `);
  });

  test('x^4+3x^2-4', () => {
    const poly = parsePolynomial('x^4+3x^2-4');

    const result = factorQuadratic(poly)!;

    const steps = [print(result.before), ...printNestedSteps(result.substeps)];

    expect(steps).toMatchInlineSnapshot(`
      [
        "x^{4}+3x^{2}-4",
        "factor trinomial:",
        "  x^{4}+4x^{2}-x^{2}-4",
        "  x^{2}(x^{2}+4)-x^{2}-4",
        "  x^{2}(x^{2}+4)-(x^{2}+4)",
        "  (x^{2}-1)(x^{2}+4)",
        "factor difference of squares:",
        "  (x^{2}-1^{2})(x^{2}+4)",
        "  (x+1)(x-1)(x^{2}+4)",
      ]
    `);
  });

  test('x^4-7x^2+12', () => {
    const poly = parsePolynomial('x^4-7x^2+12');

    const result = factorQuadratic(poly)!;

    const steps = [print(result.before), ...printNestedSteps(result.substeps)];

    expect(steps).toMatchInlineSnapshot(`
      [
        "x^{4}-7x^{2}+12",
        "factor trinomial:",
        "  x^{4}-3x^{2}-4x^{2}+12",
        "  x^{2}(x^{2}-3)-4x^{2}+12",
        "  x^{2}(x^{2}-3)-4(x^{2}-3)",
        "  (x^{2}-4)(x^{2}-3)",
        "factor difference of squares:",
        "  (x^{2}-2^{2})(x^{2}-3)",
        "  (x+2)(x-2)(x^{2}-3)",
      ]
    `);
  });

  describe('bail-out modes', () => {
    test('x^2+2x (not a trinomial)', () => {
      const poly = parsePolynomial('x^2+2x');

      const result = factorQuadratic(poly);

      expect(result).toBe(undefined);
    });

    test('x^3+2x+1 (not quadratic)', () => {
      const poly = parsePolynomial('x^3+2x+1');

      const result = factorQuadratic(poly);

      expect(result).toBe(undefined);
    });

    test('x^2+x-1 (no integer factors)', () => {
      const poly = parsePolynomial('x^2+x-1');

      const result = factorQuadratic(poly);

      expect(result).toBe(undefined);
    });

    test('x^2+9 (sum of squares)', () => {
      const poly = parsePolynomial('x^2+9');

      const result = factorQuadratic(poly);

      expect(result).toBe(undefined);
    });

    test('x^2-8 (not a difference of squares)', () => {
      const poly = parsePolynomial('x^2-8');

      const result = factorQuadratic(poly);

      expect(result).toBe(undefined);
    });

    test('0.5x^2+x+1 (coefficient is not an integer)', () => {
      const poly = parsePolynomial('0.5x^2+x+1');

      const result = factorQuadratic(poly);

      expect(result).toBe(undefined);
    });

    test('x^3+x^2+x+1 (more than three terms)', () => {
      const poly = parsePolynomial('x^3+x^2+x+1');

      const result = factorQuadratic(poly);

      expect(result).toBe(undefined);
    });

    test('x^4+x^2+x (no constant term)', () => {
      const poly = parsePolynomial('x^4+x^2+x');

      const result = factorQuadratic(poly);

      expect(result).toBe(undefined);
    });

    test('x^y-1 (exponent is not a number)', () => {
      const poly = parsePolynomial('x^y-1');

      const result = factorQuadratic(poly);

      expect(result).toBe(undefined);
    });

    test('4-9 (no variables)', () => {
      const poly = parsePolynomial('4-9');

      const result = factorQuadratic(poly);

      expect(result).toBe(undefined);
    });

    test('x^2+x+1 (no real answers)', () => {
      const poly = parsePolynomial('x^2+x+1');

      const result = factorQuadratic(poly);

      expect(result).toBe(undefined);
    });
  });
});
