import * as Semantic from '@math-blocks/semantic';

import { applySteps } from '../../../apply';
import { StepKind, type DraftStep } from '../../../types';
import { applyRule, parse, print, printSteps } from '../../../test-util';

import { collectLikeTerms as _collectLikeTerms } from '../collect-like-terms';

const collectLikeTerms = (node: Semantic.types.Node): DraftStep => {
  if (!Semantic.util.isNumeric(node)) {
    throw new Error('node is not a NumericNode');
  }
  const step = applyRule(_collectLikeTerms, node);
  if (!step) {
    throw new Error('no step returned');
  }
  return step;
};

describe('collect like terms', () => {
  test('computes a numeric coefficient that isn’t a sum', () => {
    const ast = parse('(2·3)x + y + y');

    const step = collectLikeTerms(ast);

    expect(printSteps(ast, step.substeps)).toMatchInlineSnapshot(`
      [
        "(2*3)(x)+y+y",
        "(2*3)(x)+1y+1y - write-coefficients",
        "(2*3)(x)+(1+1)y - factor-variable-part-of-like-terms",
        "6x+2y - compute-new-coefficients",
      ]
    `);
  });

  test('2x + 3x -> 5x', () => {
    const ast = parse('2x + 3x');

    const step = collectLikeTerms(ast);

    expect(step.kind).toEqual(StepKind.CollectLikeTerms);
    expect(print(step.after)).toMatchInlineSnapshot(`"5x"`);
    expect(print(applySteps(ast, step.substeps))).toMatchInlineSnapshot(`"5x"`);

    expect(printSteps(ast, step.substeps)).toMatchInlineSnapshot(`
      [
        "2x+3x",
        "(2+3)x - factor-variable-part-of-like-terms",
        "5x - compute-new-coefficients",
      ]
    `);
  });

  test('2x + 1 + 3x -> 5x + 1', () => {
    const ast = parse('2x + 1 + 3x');

    const step = collectLikeTerms(ast);

    expect(step.kind).toEqual(StepKind.CollectLikeTerms);
    expect(print(step.after)).toMatchInlineSnapshot(`"5x+1"`);
    expect(print(applySteps(ast, step.substeps))).toMatchInlineSnapshot(
      `"5x+1"`,
    );

    expect(printSteps(ast, step.substeps)).toMatchInlineSnapshot(`
      [
        "2x+1+3x",
        "2x+3x+1 - reorder-like-terms",
        "(2+3)x+1 - factor-variable-part-of-like-terms",
        "5x+1 - compute-new-coefficients",
      ]
    `);
  });

  test('2x - 1 + 3x -> 5x - 1', () => {
    const ast = parse('2x - 1 + 3x');

    const step = collectLikeTerms(ast);

    expect(step.kind).toEqual(StepKind.CollectLikeTerms);
    expect(print(step.after)).toMatchInlineSnapshot(`"5x-1"`);
    expect(print(applySteps(ast, step.substeps))).toMatchInlineSnapshot(
      `"5x-1"`,
    );

    expect(printSteps(ast, step.substeps)).toMatchInlineSnapshot(`
      [
        "2x-1+3x",
        "2x+3x-1 - reorder-like-terms",
        "(2+3)x-1 - factor-variable-part-of-like-terms",
        "5x-1 - compute-new-coefficients",
      ]
    `);
  });

  test('2x + 3x -> unchanged', () => {
    const ast = parse('2x + 3y');

    expect(() => collectLikeTerms(ast)).toThrowErrorMatchingInlineSnapshot(
      `[Error: no step returned]`,
    );
  });

  test('x + 3x -> 4x', () => {
    const ast = parse('x + 3x');

    const step = collectLikeTerms(ast);

    expect(step.kind).toEqual(StepKind.CollectLikeTerms);
    expect(print(step.after)).toMatchInlineSnapshot(`"4x"`);
  });

  test('-x + 3x -> 2x', () => {
    const ast = parse('-x + 3x');

    const step = collectLikeTerms(ast);

    expect(step.kind).toEqual(StepKind.CollectLikeTerms);
    expect(print(step.after)).toMatchInlineSnapshot(`"2x"`);
  });

  // Shows that we drop the `1` in `-1x`
  test('x - 2x -> -x', () => {
    const ast = parse('x - 2x');

    const step = collectLikeTerms(ast);

    expect(step.kind).toEqual(StepKind.CollectLikeTerms);
    expect(print(step.after)).toMatchInlineSnapshot(`"-x"`);
    expect(print(applySteps(ast, step.substeps))).toMatchInlineSnapshot(`"-x"`);

    expect(printSteps(ast, step.substeps)).toMatchInlineSnapshot(`
      [
        "x-2x",
        "1x-2x - write-coefficients",
        "(1-2)x - factor-variable-part-of-like-terms",
        "-1x - compute-new-coefficients",
        "-x - simplify-terms",
      ]
    `);
  });

  // Shows that we convert additive inverse to subtraction where possible
  test('a + x - 2x -> a - x', () => {
    const ast = parse('a + x - 2x');

    const step = collectLikeTerms(ast);

    expect(step.kind).toEqual(StepKind.CollectLikeTerms);
    expect(print(step.after)).toMatchInlineSnapshot(`"a-x"`);
    expect(print(applySteps(ast, step.substeps))).toMatchInlineSnapshot(
      `"a-x"`,
    );
  });

  // Shows that we convert additive inverse to subtraction where possible
  test('a + 2x - 5x -> a - 3x', () => {
    const ast = parse('a + 2x - 5x');

    const step = collectLikeTerms(ast);

    expect(step.kind).toEqual(StepKind.CollectLikeTerms);
    expect(print(step.after)).toMatchInlineSnapshot(`"a-3x"`);
    expect(print(applySteps(ast, step.substeps))).toMatchInlineSnapshot(
      `"a-3x"`,
    );
  });

  test('2x - -3x -> 5x', () => {
    const ast = parse('2x - -3x');

    const step = collectLikeTerms(ast);

    expect(step.kind).toEqual(StepKind.CollectLikeTerms);
    expect(print(step.after)).toMatchInlineSnapshot(`"5x"`);
  });

  // TODO: add transform that converts (neg (mul 2 x)) to (mul (neg 2 x))
  // or update how deal directly with the first and then add a transform that
  // converts (mul (neg 2) x) to (neg (mul 2 x)).  The second option seems easier.
  test('2x - (-3)(x) -> 5x', () => {
    const ast = parse('2x - (-3)(x)');

    const step = collectLikeTerms(ast);

    expect(step.kind).toEqual(StepKind.CollectLikeTerms);
    expect(print(step.after)).toMatchInlineSnapshot(`"5x"`);
    expect(print(applySteps(ast, step.substeps))).toMatchInlineSnapshot(`"5x"`);

    expect(printSteps(ast, step.substeps)).toMatchInlineSnapshot(`
      [
        "2x--3x",
        "(2--3)x - factor-variable-part-of-like-terms",
        "5x - compute-new-coefficients",
      ]
    `);
  });

  test('5x + 1 - 3x - 7 -> 2x - 6', () => {
    const ast = parse('5x + 1 - 3x - 7');

    const step = collectLikeTerms(ast);

    expect(step.kind).toEqual(StepKind.CollectLikeTerms);
    expect(print(step.after)).toMatchInlineSnapshot(`"2x-6"`);
    expect(print(applySteps(ast, step.substeps))).toMatchInlineSnapshot(
      `"2x-6"`,
    );

    expect(printSteps(ast, step.substeps)).toMatchInlineSnapshot(`
      [
        "5x+1-3x-7",
        "5x-3x+1-7 - reorder-like-terms",
        "5x-3x-6 - evaluate-addition",
        "(5-3)x-6 - factor-variable-part-of-like-terms",
        "2x-6 - compute-new-coefficients",
      ]
    `);
  });

  test('4x + -3x - 1 -> 7x - 1', () => {
    const ast = parse('4x + -3x - 1');

    const step = collectLikeTerms(ast);

    expect(step.kind).toEqual(StepKind.CollectLikeTerms);
    expect(print(step.after)).toMatchInlineSnapshot(`"x-1"`);
    expect(print(applySteps(ast, step.substeps))).toMatchInlineSnapshot(
      `"x-1"`,
    );
  });

  test('4x - 3x - 1 -> 7x - 1', () => {
    const ast = parse('4x - 3x - 1');

    const step = collectLikeTerms(ast);

    expect(step.kind).toEqual(StepKind.CollectLikeTerms);
    expect(print(step.after)).toMatchInlineSnapshot(`"x-1"`);
    expect(print(applySteps(ast, step.substeps))).toMatchInlineSnapshot(
      `"x-1"`,
    );
  });

  describe('fractions', () => {
    test('\\frac{1}{2}x + \\frac{1}{3}x -> \\frac{5}{6}x', () => {
      const ast = parse('\\frac{1}{2}x + \\frac{1}{3}x');

      const step = collectLikeTerms(ast);

      expect(step.kind).toEqual(StepKind.CollectLikeTerms);
      expect(print(step.after)).toMatchInlineSnapshot(`"\\frac{5}{6}x"`);
      expect(print(applySteps(ast, step.substeps))).toMatchInlineSnapshot(
        `"\\frac{5}{6}x"`,
      );

      expect(printSteps(ast, step.substeps)).toMatchInlineSnapshot(`
        [
          "\\frac{1}{2}x+\\frac{1}{3}x",
          "(\\frac{1}{2}+\\frac{1}{3})x - factor-variable-part-of-like-terms",
          "\\frac{5}{6}x - compute-new-coefficients",
        ]
      `);
    });

    test('\\frac{x}{2}+\\frac{x}{3} -> \\frac{5}{6}x', () => {
      const ast = parse('\\frac{x}{2}+\\frac{x}{3}');

      const step = collectLikeTerms(ast);

      expect(step.kind).toEqual(StepKind.CollectLikeTerms);
      expect(print(step.after)).toMatchInlineSnapshot(`"\\frac{5}{6}x"`);
      expect(print(applySteps(ast, step.substeps))).toMatchInlineSnapshot(
        `"\\frac{5}{6}x"`,
      );

      expect(printSteps(ast, step.substeps)).toMatchInlineSnapshot(`
        [
          "\\frac{x}{2}+\\frac{x}{3}",
          "\\frac{1}{2}x+\\frac{1}{3}x - write-coefficients",
          "(\\frac{1}{2}+\\frac{1}{3})x - factor-variable-part-of-like-terms",
          "\\frac{5}{6}x - compute-new-coefficients",
        ]
      `);
    });

    test('\\frac{2x}{7}+\\frac{3x}{7} -> \\frac{5}{7}x', () => {
      const ast = parse('\\frac{2x}{7}+\\frac{3x}{7}');

      const step = collectLikeTerms(ast);

      expect(step.kind).toEqual(StepKind.CollectLikeTerms);
      expect(print(step.after)).toMatchInlineSnapshot(`"\\frac{5}{7}x"`);
      expect(print(applySteps(ast, step.substeps))).toMatchInlineSnapshot(
        `"\\frac{5}{7}x"`,
      );

      expect(printSteps(ast, step.substeps)).toMatchInlineSnapshot(`
        [
          "\\frac{2x}{7}+\\frac{3x}{7}",
          "\\frac{2}{7}x+\\frac{3}{7}x - write-coefficients",
          "(\\frac{2}{7}+\\frac{3}{7})x - factor-variable-part-of-like-terms",
          "\\frac{5}{7}x - compute-new-coefficients",
        ]
      `);
    });

    test('\\frac{x}{2}-\\frac{x}{3} -> \\frac{1}{6}x', () => {
      const ast = parse('\\frac{x}{2}-\\frac{x}{3}');

      const step = collectLikeTerms(ast);

      expect(step.kind).toEqual(StepKind.CollectLikeTerms);
      expect(print(step.after)).toMatchInlineSnapshot(`"\\frac{1}{6}x"`);
    });

    test('\\frac{x}{2}+\\frac{x}{-3} -> \\frac{1}{6}x', () => {
      const ast = parse('\\frac{x}{2}+\\frac{x}{-3}');

      const step = collectLikeTerms(ast);

      expect(step.kind).toEqual(StepKind.CollectLikeTerms);
      expect(print(step.after)).toMatchInlineSnapshot(`"\\frac{1}{6}x"`);
      expect(print(applySteps(ast, step.substeps))).toMatchInlineSnapshot(
        `"\\frac{1}{6}x"`,
      );
    });

    test('\\frac{x}{-2}+\\frac{x}{3} -> -\\frac{1}{6}x', () => {
      const ast = parse('\\frac{x}{-2}+\\frac{x}{3}');

      const step = collectLikeTerms(ast);

      expect(step.kind).toEqual(StepKind.CollectLikeTerms);
      expect(print(step.after)).toMatchInlineSnapshot(`"-\\frac{1}{6}x"`);
      expect(print(applySteps(ast, step.substeps))).toMatchInlineSnapshot(
        `"-\\frac{1}{6}x"`,
      );
    });
  });

  describe('terms with multiple variables', () => {
    test('2xy + 3xy -> 5xy', () => {
      const ast = parse('2xy + 3xy');

      const step = collectLikeTerms(ast);

      expect(step.kind).toEqual(StepKind.CollectLikeTerms);
      expect(print(step.after)).toMatchInlineSnapshot(`"5xy"`);
      expect(print(applySteps(ast, step.substeps))).toMatchInlineSnapshot(
        `"5xy"`,
      );
    });

    test('2ab + 3xy + 4ab - xy -> 6ab + 2xy', () => {
      const ast = parse('2ab + 3xy + 4ab - xy');

      const step = collectLikeTerms(ast);

      expect(step.kind).toEqual(StepKind.CollectLikeTerms);
      expect(print(step.after)).toMatchInlineSnapshot(`"6ab+2xy"`);
      expect(print(applySteps(ast, step.substeps))).toMatchInlineSnapshot(
        `"6ab+2xy"`,
      );

      expect(printSteps(ast, step.substeps)).toMatchInlineSnapshot(`
        [
          "2ab+3xy+4ab-xy",
          "2ab+4ab+3xy-xy - reorder-like-terms",
          "2ab+4ab+3xy-1xy - write-coefficients",
          "(2+4)ab+(3-1)xy - factor-variable-part-of-like-terms",
          "6ab+2xy - compute-new-coefficients",
        ]
      `);
    });
  });

  describe('simplifying terms', () => {
    test('x + 1 + 4 -> x + 5', () => {
      const ast = parse('x + 1 + 4');

      const step = collectLikeTerms(ast);

      // The numbers are the only like terms, so the step only adds them.
      expect(step.kind).toEqual(StepKind.EvaluateAddition);
      expect(print(step.after)).toMatchInlineSnapshot(`"x+5"`);
    });

    test('3 - 1x - 1 -> 2 - 1x', () => {
      const ast = parse('3 - 1x - 1');

      const step = collectLikeTerms(ast);

      // The numbers are the only like terms, so the step only adds them, and
      // leaves `1x` for another step.
      expect(step.kind).toEqual(StepKind.EvaluateAddition);
      expect(print(step.after)).toMatchInlineSnapshot(`"2-1x"`);
    });

    test('3 - x - 1 -> -x + 2', () => {
      const ast = parse('3 - x - 1');

      const step = collectLikeTerms(ast);

      // The numbers are the only like terms, so the step only adds them.
      expect(step.kind).toEqual(StepKind.EvaluateAddition);
      expect(print(step.after)).toMatchInlineSnapshot(`"2-x"`);
    });
  });

  describe('canceling terms', () => {
    test('8 + 2x - 2x -> 8', () => {
      const ast = parse('8 + 2x - 2x');

      const step = collectLikeTerms(ast);

      expect(step.kind).toEqual(StepKind.CollectLikeTerms);
      expect(print(step.after)).toMatchInlineSnapshot(`"8"`);

      expect(printSteps(ast, step.substeps)).toMatchInlineSnapshot(`
        [
          "8+2x-2x",
          "8+(2-2)x - factor-variable-part-of-like-terms",
          "8+0x - compute-new-coefficients",
          "8 - drop-adding-zero",
        ]
      `);
    });

    test('2x - 2x - 8 -> -8', () => {
      const ast = parse('2x - 2x - 8');

      const step = collectLikeTerms(ast);

      expect(step.kind).toEqual(StepKind.CollectLikeTerms);
      expect(print(step.after)).toMatchInlineSnapshot(`"-8"`);

      expect(printSteps(ast, step.substeps)).toMatchInlineSnapshot(`
        [
          "2x-2x-8",
          "(2-2)x-8 - factor-variable-part-of-like-terms",
          "0x-8 - compute-new-coefficients",
          "-8 - drop-adding-zero",
        ]
      `);
    });
  });

  describe('keeping subtraction', () => {
    test('x - x - 7 -> -7', () => {
      const ast = parse('x - x - 7');

      const step = collectLikeTerms(ast);

      expect(printSteps(ast, step.substeps)).toMatchInlineSnapshot(`
        [
          "x-x-7",
          "1x-1x-7 - write-coefficients",
          "(1-1)x-7 - factor-variable-part-of-like-terms",
          "0x-7 - compute-new-coefficients",
          "-7 - drop-adding-zero",
        ]
      `);
    });

    test('3 - 2x + x -> 3 - x', () => {
      const ast = parse('3 - 2x + x');

      const step = collectLikeTerms(ast);

      expect(printSteps(ast, step.substeps)).toMatchInlineSnapshot(`
        [
          "3-2x+x",
          "3-2x+1x - write-coefficients",
          "3+(-2+1)x - factor-variable-part-of-like-terms",
          "3-1x - compute-new-coefficients",
          "3-x - simplify-terms",
        ]
      `);
    });

    test('2 - 2 + \\frac{7y}{3} -> \\frac{7y}{3}', () => {
      const ast = parse('2 - 2 + \\frac{7y}{3}');

      const step = collectLikeTerms(ast);

      // Adding `2 - 2` isn't collecting like terms: the numbers are the only
      // like terms.
      expect(step.kind).toEqual(StepKind.EvaluateAddition);
      expect(printSteps(ast, step.substeps)).toMatchInlineSnapshot(`
        [
          "2-2+\\frac{7y}{3}",
          "0+\\frac{7y}{3} - evaluate-addition",
          "\\frac{7y}{3} - drop-adding-zero",
        ]
      `);
      // There are no variable terms to factor, so no coefficients to compute.
      expect(step.substeps.map((substep) => substep.kind)).toEqual([
        'evaluate-addition',
        'drop-adding-zero',
      ]);
    });

    test('never adds a negative', () => {
      const ast = parse('2x - 1 + 3x - x - 4');

      const step = collectLikeTerms(ast);

      expect(printSteps(ast, step.substeps)).toMatchInlineSnapshot(`
        [
          "2x-1+3x-x-4",
          "2x+3x-x-1-4 - reorder-like-terms",
          "2x+3x-x-5 - evaluate-addition",
          "2x+3x-1x-5 - write-coefficients",
          "(2+3-1)x-5 - factor-variable-part-of-like-terms",
          "4x-5 - compute-new-coefficients",
        ]
      `);
      expect(step.substeps.map((substep) => substep.kind)).not.toContain(
        'subtraction-is-adding-inverse',
      );
      expect(step.substeps.map((substep) => substep.kind)).not.toContain(
        'adding-inverse-is-subtraction',
      );
    });
  });
});

describe('adding fractions', () => {
  const computeSteps = (input: string): string[] => {
    const ast = parse(input);
    const step = collectLikeTerms(ast);
    // A step that only adds numbers is the 'evaluate addition' step itself.
    if (step.kind === 'evaluate-addition') {
      return printSteps(step.before, step.substeps);
    }
    const compute = step.substeps.find(
      (substep) =>
        substep.kind === 'compute-new-coefficients' ||
        substep.kind === 'evaluate-addition',
    );
    if (!compute) {
      throw new Error('no compute step');
    }
    return printSteps(compute.before, compute.substeps);
  };

  test('2 + \\frac{1}{3}y + 2y -> 2 + \\frac{7}{3}y', () => {
    expect(computeSteps('2 + \\frac{y}{3} + 2y')).toMatchInlineSnapshot(`
      [
        "2+(\\frac{1}{3}+2)y",
        "2+(\\frac{1}{3}+\\frac{6}{3})y - write-with-common-denominator",
        "2+\\frac{7}{3}y - add-numerators",
      ]
    `);
  });

  test('\\frac{1}{2}x + \\frac{1}{3}x -> \\frac{5}{6}x', () => {
    expect(computeSteps('\\frac{1}{2}x + \\frac{1}{3}x'))
      .toMatchInlineSnapshot(`
        [
          "(\\frac{1}{2}+\\frac{1}{3})x",
          "(\\frac{3}{6}+\\frac{2}{6})x - write-with-common-denominator",
          "\\frac{5}{6}x - add-numerators",
        ]
      `);
  });

  test('a + \\frac{x}{2} - x -> a - \\frac{1}{2}x', () => {
    expect(computeSteps('a + \\frac{x}{2} - x')).toMatchInlineSnapshot(`
      [
        "a+(\\frac{1}{2}-1)x",
        "a+(\\frac{1}{2}-\\frac{2}{2})x - write-with-common-denominator",
        "a-\\frac{1}{2}x - add-numerators",
      ]
    `);
  });

  test('\\frac{1}{6}x + \\frac{1}{3}x reduces the sum', () => {
    expect(computeSteps('\\frac{1}{6}x + \\frac{1}{3}x'))
      .toMatchInlineSnapshot(`
        [
          "(\\frac{1}{6}+\\frac{1}{3})x",
          "(\\frac{1}{6}+\\frac{2}{6})x - write-with-common-denominator",
          "\\frac{3}{6}x - add-numerators",
          "\\frac{1}{2}x - reduce-fraction",
        ]
      `);
  });

  test('every coefficient gets a substep if one of them adds fractions', () => {
    expect(computeSteps('\\frac{1}{2}x + 2y + \\frac{1}{3}x + 3y'))
      .toMatchInlineSnapshot(`
        [
          "(\\frac{1}{2}+\\frac{1}{3})x+(2+3)y",
          "(\\frac{3}{6}+\\frac{2}{6})x+(2+3)y - write-with-common-denominator",
          "\\frac{5}{6}x+(2+3)y - add-numerators",
          "\\frac{5}{6}x+5y - evaluate-addition",
        ]
      `);
  });

  test('adding whole numbers has no substeps', () => {
    expect(computeSteps('2x + 3x')).toMatchInlineSnapshot(`
      [
        "(2+3)x",
      ]
    `);
  });

  test('x + \\frac{1}{2} - \\frac{1}{3} -> x + \\frac{1}{6}', () => {
    expect(computeSteps('x + \\frac{1}{2} - \\frac{1}{3}'))
      .toMatchInlineSnapshot(`
        [
          "x+\\frac{1}{2}-\\frac{1}{3}",
          "x+\\frac{3}{6}-\\frac{2}{6} - write-with-common-denominator",
          "x+\\frac{1}{6} - add-numerators",
        ]
      `);
  });
});

describe('adding fractions with other coefficients', () => {
  test('a product coefficient gets an evaluate multiplication substep', () => {
    const ast = parse('(2·3)x + \\frac{1}{2}y + \\frac{1}{3}y');
    const step = collectLikeTerms(ast);
    const compute = step.substeps.find(
      (substep) => substep.kind === 'compute-new-coefficients',
    )!;

    expect(printSteps(compute.before, compute.substeps)).toMatchInlineSnapshot(`
      [
        "(2*3)(x)+(\\frac{1}{2}+\\frac{1}{3})y",
        "6x+(\\frac{1}{2}+\\frac{1}{3})y - evaluate-multiplication",
        "6x+(\\frac{3}{6}+\\frac{2}{6})y - write-with-common-denominator",
        "6x+\\frac{5}{6}y - add-numerators",
      ]
    `);
  });

  test('a quotient coefficient gets an evaluate division substep', () => {
    const ast = parse('\\frac{4}{2}x + \\frac{1}{2}y + \\frac{1}{3}y');
    const step = collectLikeTerms(ast);
    const compute = step.substeps.find(
      (substep) => substep.kind === 'compute-new-coefficients',
    )!;

    expect(printSteps(compute.before, compute.substeps)).toMatchInlineSnapshot(`
      [
        "\\frac{4}{2}x+(\\frac{1}{2}+\\frac{1}{3})y",
        "2x+(\\frac{1}{2}+\\frac{1}{3})y - evaluate-division",
        "2x+(\\frac{3}{6}+\\frac{2}{6})y - write-with-common-denominator",
        "2x+\\frac{5}{6}y - add-numerators",
      ]
    `);
  });
});

describe('a coefficient written after the variable', () => {
  test('x \\cdot 6 - 2x -> 4x', () => {
    const ast = parse('x \\cdot 6 - 2x');

    const step = collectLikeTerms(ast);

    expect(print(step.after)).toMatchInlineSnapshot(`"4x"`);
    expect(printSteps(ast, step.substeps)).toMatchInlineSnapshot(`
      [
        "x*6-2x",
        "6x-2x - write-coefficients",
        "(6-2)x - factor-variable-part-of-like-terms",
        "4x - compute-new-coefficients",
      ]
    `);
  });

  test('x \\cdot 6 + x -> 7x', () => {
    const ast = parse('x \\cdot 6 + x');

    const step = collectLikeTerms(ast);

    expect(print(step.after)).toMatchInlineSnapshot(`"7x"`);
  });

  test('2 \\cdot x \\cdot 3 - x -> 5x', () => {
    const ast = parse('2 \\cdot x \\cdot 3 - x');

    const step = collectLikeTerms(ast);

    expect(print(step.after)).toMatchInlineSnapshot(`"5x"`);
    expect(printSteps(ast, step.substeps)).toMatchInlineSnapshot(`
      [
        "2*x*3-x",
        "(2)(3)(x)-1x - write-coefficients",
        "(2*3-1)x - factor-variable-part-of-like-terms",
        "5x - compute-new-coefficients",
      ]
    `);
  });

  test('a power of a number is left until it has been evaluated', () => {
    expect(
      applyRule(_collectLikeTerms, parse('x \\cdot 7^3 + x')),
    ).toBeUndefined();
    expect(applyRule(_collectLikeTerms, parse('7^3 x + x'))).toBeUndefined();

    const ast = parse('7^3 x + y + y');
    const step = collectLikeTerms(ast);
    expect(print(step.after)).toMatchInlineSnapshot(`"7^{3}x+2y"`);
  });

  test('several numbers before the variable are all part of the coefficient', () => {
    const ast = parse('-(8 \\cdot \\frac{1}{9} \\cdot x) + x');

    const step = collectLikeTerms(ast);

    expect(print(step.after)).toMatchInlineSnapshot(`"\\frac{1}{9}x"`);
    expect(printSteps(ast, step.substeps)).toMatchInlineSnapshot(`
      [
        "-(8*\\frac{1}{9}*x)+x",
        "-(8*\\frac{1}{9}*x)+1x - write-coefficients",
        "(-(8*\\frac{1}{9})+1)x - factor-variable-part-of-like-terms",
        "\\frac{1}{9}x - compute-new-coefficients",
      ]
    `);
  });
});
