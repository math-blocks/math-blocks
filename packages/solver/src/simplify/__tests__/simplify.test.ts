import * as Semantic from '@math-blocks/semantic';

import { applyStep, applySteps } from '../../apply';
import { StepKind, type DraftStep } from '../../types';
import { parse, print, printSteps } from '../../test-util';

import { isGaveUp, withBudget } from '../../rewrite/budget';
import { run } from '../../rewrite/trace';
import { inputsFromTests } from '../../testing/corpus';
import { randomExpression, seeds } from '../../testing/random';
import { simplifyPhases } from '../phases';
import {
  MAX_STEPS_WITHOUT_BUDGET,
  simplify as _simplify,
  simplifyKeepingRationalExpressions,
  simplifyStrategy,
} from '../simplify';

const printFullSubsteps = (step: DraftStep): string[] => {
  let current = step.before;
  return [
    print(step.before),
    ...step.substeps.map((step) => {
      current = applyStep(current, step);
      return print(current);
    }),
  ];
};

const simplify = (node: Semantic.types.Node): DraftStep => {
  if (!Semantic.util.isNumeric(node)) {
    throw new Error('node is not a NumericNode');
  }
  const result = _simplify(node);
  if (!result) {
    throw new Error('no step returned');
  }
  return result;
};

describe('simplify', () => {
  describe('collect like terms', () => {
    test('3x + 4x -> 7x', () => {
      const ast = parse('3x + 4x');

      const step = simplify(ast);

      expect(step.kind).toEqual(StepKind.SimplifyExpression);
      expect(step.substeps.map((substep) => substep.kind)).toEqual([
        StepKind.CollectLikeTerms,
      ]);
      expect(print(step.after)).toMatchInlineSnapshot(`"7x"`);
    });

    test('x + 3x -> 4x', () => {
      const ast = parse('x + 3x');

      const step = simplify(ast);

      expect(step.kind).toEqual(StepKind.SimplifyExpression);
      expect(step.substeps.map((substep) => substep.kind)).toEqual([
        StepKind.CollectLikeTerms,
      ]);
      expect(print(step.after)).toMatchInlineSnapshot(`"4x"`);

      expect(printFullSubsteps(step)).toMatchInlineSnapshot(`
        [
          "x+3x",
          "4x",
        ]
      `);
    });

    test('-x + 3x -> 2x', () => {
      const ast = parse('-x + 3x');

      const step = simplify(ast);

      expect(step.kind).toEqual(StepKind.SimplifyExpression);
      expect(step.substeps.map((substep) => substep.kind)).toEqual([
        StepKind.CollectLikeTerms,
      ]);
      expect(print(step.after)).toMatchInlineSnapshot(`"2x"`);
    });

    // Shows that we drop the `1` in `-1x`
    test('x - 2x -> -x', () => {
      const ast = parse('x - 2x');

      const step = simplify(ast);

      expect(step.kind).toEqual(StepKind.SimplifyExpression);
      expect(step.substeps.map((substep) => substep.kind)).toEqual([
        StepKind.CollectLikeTerms,
      ]);
      expect(print(step.after)).toMatchInlineSnapshot(`"-x"`);
    });

    // Shows that we convert additive inverse to subtraction where possible
    test('a + x - 2x -> a - x', () => {
      const ast = parse('a + x - 2x');

      const step = simplify(ast);

      expect(step.kind).toEqual(StepKind.SimplifyExpression);
      expect(step.substeps.map((substep) => substep.kind)).toEqual([
        StepKind.CollectLikeTerms,
      ]);
      expect(print(step.after)).toMatchInlineSnapshot(`"a-x"`);
    });

    // Shows that we convert additive inverse to subtraction where possible
    test('a + 2x - 5x -> a - 3x', () => {
      const ast = parse('a + 2x - 5x');

      const step = simplify(ast);

      expect(step.kind).toEqual(StepKind.SimplifyExpression);
      expect(step.substeps.map((substep) => substep.kind)).toEqual([
        StepKind.CollectLikeTerms,
      ]);
      expect(print(step.after)).toMatchInlineSnapshot(`"a-3x"`);
    });

    // TODO: add transform that converts (neg (mul 2 x)) to (mul (neg 2 x))
    // or update how deal directly with the first and then add a transform that
    // converts (mul (neg 2) x) to (neg (mul 2 x)).  The second option seems easier.
    test('2x - (-3)(x) -> 5x', () => {
      const ast = parse('2x - (-3)(x)');

      const step = simplify(ast);

      expect(step.kind).toEqual(StepKind.SimplifyExpression);
      expect(printSteps(ast, step.substeps)).toMatchInlineSnapshot(`
        [
          "2x--3x",
          "2x+3x - subtracting-negative-is-adding",
          "5x - collect-like-terms",
        ]
      `);
    });

    test('2x - -3x -> 5x', () => {
      const ast = parse('2x - -3x');

      const step = simplify(ast);

      expect(step.kind).toEqual(StepKind.SimplifyExpression);
      expect(step.substeps.map((substep) => substep.kind)).toEqual([
        StepKind.SubtractingNegativeIsAdding,
        StepKind.CollectLikeTerms,
      ]);
      expect(print(step.after)).toMatchInlineSnapshot(`"5x"`);
    });

    test('5x + -3x -> 2x', () => {
      const ast = parse('5x + -3x');

      const step = simplify(ast);

      expect(step.kind).toEqual(StepKind.SimplifyExpression);
      expect(step.substeps.map((substep) => substep.kind)).toEqual([
        StepKind.CollectLikeTerms,
      ]);
      expect(print(step.after)).toMatchInlineSnapshot(`"2x"`);
    });

    test('4x + -3x - 1 -> 7x - 1', () => {
      const ast = parse('4x + -3x - 1');

      const step = simplify(ast);

      expect(step.kind).toEqual(StepKind.SimplifyExpression);
      expect(step.substeps.map((substep) => substep.kind)).toEqual([
        StepKind.CollectLikeTerms,
      ]);
      expect(print(step.after)).toMatchInlineSnapshot(`"x-1"`);
    });

    test('4x - 3x - 1 -> 7x - 1', () => {
      const ast = parse('4x - 3x - 1');

      const step = simplify(ast);

      expect(step.kind).toEqual(StepKind.SimplifyExpression);
      expect(step.substeps.map((substep) => substep.kind)).toEqual([
        StepKind.CollectLikeTerms,
      ]);
      expect(print(step.after)).toMatchInlineSnapshot(`"x-1"`);
    });

    test('\\frac{x}{2}+\\frac{x}{2} -> x', () => {
      const ast = parse('\\frac{x}{2}+\\frac{x}{2}');

      const step = simplify(ast);

      expect(step.kind).toEqual(StepKind.SimplifyExpression);
      expect(step.substeps.map((substep) => substep.kind)).toEqual([
        StepKind.CollectLikeTerms,
      ]);
      expect(print(step.after)).toMatchInlineSnapshot(`"x"`);
    });

    test('\\frac{x}{2}-\\frac{x}{3} -> \\frac{x}{6}', () => {
      const ast = parse('\\frac{x}{2}-\\frac{x}{3}');

      const step = simplify(ast);

      expect(step.kind).toEqual(StepKind.SimplifyExpression);
      expect(step.substeps.map((substep) => substep.kind)).toEqual([
        StepKind.CollectLikeTerms,
        StepKind.MultiplyFractions,
        StepKind.DropMultiplyingByOne,
      ]);
      expect(print(step.after)).toMatchInlineSnapshot(`"\\frac{x}{6}"`);
    });

    test('\\frac{x}{2}+\\frac{x}{-3} -> \\frac{x}{6}', () => {
      const ast = parse('\\frac{x}{2}+\\frac{x}{-3}');

      const step = simplify(ast);

      expect(step.kind).toEqual(StepKind.SimplifyExpression);
      expect(step.substeps.map((substep) => substep.kind)).toEqual([
        StepKind.ReduceFraction,
        StepKind.CollectLikeTerms,
        StepKind.MultiplyFractions,
        StepKind.DropMultiplyingByOne,
      ]);
      expect(print(step.after)).toMatchInlineSnapshot(`"\\frac{x}{6}"`);
    });

    test('\\frac{x}{-2}+\\frac{x}{3} -> -\\frac{x}{6}', () => {
      const ast = parse('\\frac{x}{-2}+\\frac{x}{3}');

      const result = simplify(ast);

      expect(result.kind).toEqual(StepKind.SimplifyExpression);
      expect(result.substeps.map((substep) => substep.kind)).toEqual([
        StepKind.ReduceFraction,
        StepKind.CollectLikeTerms,
        StepKind.MultiplyFractions,
        StepKind.DropMultiplyingByOne,
      ]);
      expect(print(result.after)).toMatchInlineSnapshot(`"-\\frac{x}{6}"`);

      const steps = [
        print(result.before),
        ...result.substeps.map((step) => {
          const before = print(step.before);
          const after = print(step.after);
          return `${before} => ${after}`;
        }),
      ];

      expect(steps).toMatchInlineSnapshot(`
        [
          "\\frac{x}{-2}+\\frac{x}{3}",
          "\\frac{x}{-2} => -\\frac{x}{2}",
          "-\\frac{x}{2}+\\frac{x}{3} => -\\frac{1}{6}x",
          "\\frac{1}{6}x => \\frac{1x}{6}",
          "1x => x",
        ]
      `);
    });

    test('2xy + 3xy -> 5xy', () => {
      const ast = parse('2xy + 3xy');

      const step = simplify(ast);

      expect(step.kind).toEqual(StepKind.SimplifyExpression);
      expect(step.substeps.map((substep) => substep.kind)).toEqual([
        StepKind.CollectLikeTerms,
      ]);
      expect(print(step.after)).toMatchInlineSnapshot(`"5xy"`);
    });

    test('1x -> x', () => {
      const ast = parse('1x');

      const step = simplify(ast);

      expect(step.kind).toEqual(StepKind.SimplifyExpression);
      expect(step.substeps.map((substep) => substep.kind)).toEqual([
        StepKind.DropMultiplyingByOne, // Don't elide this step
      ]);
      expect(print(step.after)).toMatchInlineSnapshot(`"x"`);
    });

    test('-1x -> -x', () => {
      const ast = parse('-1x');

      const step = simplify(ast);

      expect(step.kind).toEqual(StepKind.SimplifyExpression);
      expect(step.substeps.map((substep) => substep.kind)).toEqual([
        StepKind.DropMultiplyingByOne, // Don't elide this step
      ]);
      expect(print(step.after)).toMatchInlineSnapshot(`"-x"`);
    });

    test('\\frac{x}{2}+\\frac{x}{3} -> \\frac{5x}{6}', () => {
      const ast = parse('\\frac{x}{2}+\\frac{x}{3}');

      const step = simplify(ast);

      expect(step.kind).toEqual(StepKind.SimplifyExpression);
      expect(step.substeps.map((substep) => substep.kind)).toEqual([
        StepKind.CollectLikeTerms,
        StepKind.MultiplyFractions,
      ]);
      expect(print(step.after)).toMatchInlineSnapshot(`"\\frac{5x}{6}"`);
    });

    test('x + 1 + 4 -> x + 5', () => {
      const ast = parse('x + 1 + 4');

      const step = simplify(ast);

      expect(step.kind).toEqual(StepKind.SimplifyExpression);
      expect(step.substeps.map((substep) => substep.kind)).toEqual([
        StepKind.EvaluateAddition,
      ]);
      expect(print(step.after)).toMatchInlineSnapshot(`"x+5"`);
    });

    // drop parens
    test('(x + 1) + 4 -> x + 5', () => {
      const ast = parse('(x + 1) + 4');

      const step = simplify(ast);

      expect(step.kind).toEqual(StepKind.SimplifyExpression);
      expect(step.substeps.map((substep) => substep.kind)).toEqual([
        StepKind.DropParentheses,
        StepKind.EvaluateAddition,
      ]);
      expect(print(step.after)).toMatchInlineSnapshot(`"x+5"`);
    });

    test('3 - 1x - 1 -> -x + 2', () => {
      const ast = parse('3 - 1x - 1');

      const step = simplify(ast);

      expect(step.kind).toEqual(StepKind.SimplifyExpression);
      expect(step.substeps.map((substep) => substep.kind)).toEqual([
        StepKind.DropMultiplyingByOne,
        StepKind.EvaluateAddition,
      ]);

      expect(print(step.after)).toMatchInlineSnapshot(`"2-x"`);
    });

    test('1 - (2x + 3x) -> 1 - 5x', () => {
      const ast = parse('1 - (2x + 3x)');

      const step = simplify(ast);

      expect(step.kind).toEqual(StepKind.SimplifyExpression);
      expect(step.substeps.map((substep) => substep.kind)).toEqual([
        StepKind.CollectLikeTerms,
      ]);
      expect(print(step.after)).toMatchInlineSnapshot(`"1-5x"`);
    });

    test('1 - (2x + 3x + 4y) -> 1 - 5x + 4y', () => {
      const ast = parse('1 - (2x + 3x + 4y)');

      const step = simplify(ast);

      expect(step.kind).toEqual(StepKind.SimplifyExpression);
      expect(step.substeps.map((substep) => substep.kind)).toEqual([
        StepKind.CollectLikeTerms,
        StepKind.Distribute,
      ]);
      expect(print(step.after)).toMatchInlineSnapshot(`"1-5x-4y"`);
    });
  });

  describe('distribution', () => {
    test('3(x + 1) + 4 -> 3x + 7', () => {
      const ast = parse('3(x + 1) + 4');

      const step = simplify(ast);

      expect(step.kind).toEqual(StepKind.SimplifyExpression);
      expect(step.substeps.map((substep) => substep.kind)).toEqual([
        StepKind.Distribute,
        StepKind.EvaluateAddition,
      ]);
      expect(print(step.after)).toMatchInlineSnapshot(`"3x+7"`);
    });

    test('3(x + 1) -> 3x + 3', () => {
      const ast = parse('3(x + 1)');

      const step = simplify(ast);

      expect(step.kind).toEqual(StepKind.SimplifyExpression);
      expect(step.substeps.map((substep) => substep.kind)).toEqual([
        StepKind.Distribute,
      ]);
      expect(print(step.after)).toMatchInlineSnapshot(`"3x+3"`);

      expect(step.substeps[0].substeps.map((step) => step.kind)).toEqual([
        StepKind.MultiplyEachTerm,
        StepKind.MultiplyMonomials,
      ]);
    });

    test('3(x + y + z) -> 3x + 3y + 3z', () => {
      const ast = parse('3(x + y + z)');

      const step = simplify(ast);

      expect(step.kind).toEqual(StepKind.SimplifyExpression);
      expect(step.substeps.map((substep) => substep.kind)).toEqual([
        StepKind.Distribute,
      ]);
      expect(print(step.after)).toMatchInlineSnapshot(`"3x+3y+3z"`);
    });

    test('(-2)(x - 3) -> -2x + 6', () => {
      const ast = parse('(-2)(x - 3)');

      const step = simplify(ast);

      expect(step.kind).toEqual(StepKind.SimplifyExpression);
      expect(step.substeps.map((substep) => substep.kind)).toEqual([
        StepKind.Distribute,
      ]);
      expect(print(step.after)).toMatchInlineSnapshot(`"-2x+6"`);
    });

    test('(1 + 2)(x + 1) -> 3x + 3', () => {
      const ast = parse('(1 + 2)(x + 1)');

      const step = simplify(ast);

      expect(step.kind).toEqual(StepKind.SimplifyExpression);
      expect(step.substeps.map((substep) => substep.kind)).toEqual([
        StepKind.EvaluateAddition,
        StepKind.Distribute,
      ]);
      expect(print(step.after)).toMatchInlineSnapshot(`"3x+3"`);
    });

    test('(6 * \\frac{1}{2})(x + 1) -> 3x + 3', () => {
      const ast = parse('(6 * \\frac{1}{2})(x + 1)');

      const step = simplify(ast);

      expect(step.kind).toEqual(StepKind.SimplifyExpression);
      expect(step.substeps.map((substep) => substep.kind)).toEqual([
        StepKind.EvaluateMultiplication,
        StepKind.Distribute,
      ]);
      expect(print(step.after)).toMatchInlineSnapshot(`"3x+3"`);
    });

    test('3 - (x + 1) -> -x + 2', () => {
      const ast = parse('3 - (x + 1)');

      const step = simplify(ast);

      expect(step.kind).toEqual(StepKind.SimplifyExpression);
      expect(step.substeps.map((substep) => substep.kind)).toEqual([
        StepKind.Distribute,
        StepKind.EvaluateAddition,
      ]);
      expect(print(step.substeps[0].after)).toMatchInlineSnapshot(`"3-x-1"`);
      expect(print(step.after)).toMatchInlineSnapshot(`"2-x"`);

      expect(step.substeps[0].substeps.map((substep) => substep.kind)).toEqual([
        StepKind.NegationIsMultiplyingByNegativeOne,
        StepKind.MultiplyEachTerm,
        StepKind.MultiplyingNegativeByPositiveIsNegative,
        StepKind.MultiplyingNegativeByPositiveIsNegative,
        StepKind.AddingInverseIsSubtraction,
        StepKind.AddingInverseIsSubtraction,
      ]);
      expect(print(step.substeps[0].substeps[0].before)).toMatchInlineSnapshot(
        `"-(x+1)"`,
      );
      expect(print(step.substeps[0].substeps[0].after)).toMatchInlineSnapshot(
        `"-1(x+1)"`,
      );
      expect(print(step.substeps[0].substeps[1].before)).toMatchInlineSnapshot(
        `"-1(x+1)"`,
      );
      expect(print(step.substeps[0].substeps[1].after)).toMatchInlineSnapshot(
        `"-1x+(-1)(1)"`,
      );
      expect(print(step.substeps[0].substeps[2].before)).toMatchInlineSnapshot(
        `"-1x"`,
      );
      expect(print(step.substeps[0].substeps[2].after)).toMatchInlineSnapshot(
        `"-x"`,
      );

      expect(printSteps(ast, step.substeps[0].substeps)).toMatchInlineSnapshot(`
        [
          "3-(x+1)",
          "3+-1(x+1) - negation-is-multiplying-by-negative-one",
          "3+-1x+(-1)(1) - multiply-each-term",
          "3+-x+(-1)(1) - multiplying-negative-by-positive-is-negative",
          "3+-x+-1 - multiplying-negative-by-positive-is-negative",
          "3-x+-1 - adding-inverse-is-subtraction",
          "3-x-1 - adding-inverse-is-subtraction",
        ]
      `);
    });

    test('3(x + 2(x - 1)) -> 3(3x - 2) -> 9x - 6', () => {
      const ast = parse('3(x + 2(x - 1))');

      const step = simplify(ast);

      expect(step.kind).toEqual(StepKind.SimplifyExpression);
      expect(step.substeps.map((substep) => substep.kind)).toEqual([
        StepKind.Distribute,
        StepKind.CollectLikeTerms,
        StepKind.Distribute,
      ]);
      expect(step.substeps[2].substeps.map((substep) => substep.kind)).toEqual([
        StepKind.SubtractionIsAddingInverse,
        StepKind.MultiplyEachTerm,
        StepKind.MultiplyMonomials,
        StepKind.MultiplyingNegativeByPositiveIsNegative,
        StepKind.AddingInverseIsSubtraction,
      ]);
      expect(print(step.after)).toMatchInlineSnapshot(`"9x-6"`);
    });

    test('(ab)(xy - yz)', () => {
      const ast = parse('(ab)(xy - yz)');

      const step = simplify(ast);

      expect(step.kind).toEqual(StepKind.SimplifyExpression);
      expect(step.substeps.map((substep) => substep.kind)).toEqual([
        StepKind.Distribute,
      ]);
      expect(print(step.after)).toMatchInlineSnapshot(`"abxy-abyz"`);
    });

    test('(-ab)(xy - yz)', () => {
      const ast = parse('(-ab)(xy - yz)');

      const step = simplify(ast);

      expect(step.kind).toEqual(StepKind.SimplifyExpression);
      expect(step.substeps.map((substep) => substep.kind)).toEqual([
        StepKind.Distribute,
      ]);
      expect(print(step.after)).toMatchInlineSnapshot(`"-abxy+abyz"`);

      expect(step.substeps[0].substeps.map((substep) => substep.kind)).toEqual([
        StepKind.SubtractionIsAddingInverse,
        StepKind.MultiplyEachTerm,
        StepKind.MultiplyingNegativeByPositiveIsNegative,
        StepKind.MultiplyingTwoNegativesIsPositive,
      ]);
    });

    test('(3)(3)(x) - 6 -> 9x - 6', () => {
      const ast = parse('(3)(3)(x) - 6');

      const step = simplify(ast);

      expect(step.kind).toEqual(StepKind.SimplifyExpression);
      expect(step.substeps.map((substep) => substep.kind)).toEqual([
        StepKind.EvaluateMultiplication,
      ]);
      expect(print(step.after)).toMatchInlineSnapshot(`"9x-6"`);
    });

    test('3(x + 1) + 4(x - 1) -> 7x - 1', () => {
      const ast = parse('3(x + 1) + 4(x - 1)');

      const step = simplify(ast);

      expect(step.kind).toEqual(StepKind.SimplifyExpression);
      expect(step.substeps.map((substep) => substep.kind)).toEqual([
        StepKind.Distribute,
        StepKind.Distribute,
        StepKind.CollectLikeTerms,
      ]);
      expect(print(step.after)).toMatchInlineSnapshot(`"7x-1"`);
    });

    test('3x + (3)(1) + 4x + (4)(-1)', () => {
      const ast = parse('3x + (3)(1) + 4x + (4)(-1)');

      const step = simplify(ast);

      expect(step.kind).toEqual(StepKind.SimplifyExpression);
      expect(step.substeps.map((substep) => substep.kind)).toEqual([
        StepKind.DropMultiplyingByOne,
        StepKind.SimplifyMultiplication,
        StepKind.CollectLikeTerms,
      ]);
      expect(print(step.after)).toMatchInlineSnapshot(`"7x-1"`);
    });

    test('3(x + 1) - (2x + 5) -> x - 2', () => {
      const ast = parse('3(x + 1) - (2x + 5)');

      const step = simplify(ast);

      expect(step.kind).toEqual(StepKind.SimplifyExpression);
      expect(step.substeps.map((substep) => substep.kind)).toEqual([
        StepKind.Distribute,
        StepKind.Distribute,
        StepKind.CollectLikeTerms,
      ]);
      expect(print(step.after)).toMatchInlineSnapshot(`"x-2"`);
    });

    test('x(x + 1) -> x^2 + x', () => {
      const ast = parse('x(x + 1)');

      const step = simplify(ast);

      expect(step.kind).toEqual(StepKind.SimplifyExpression);
      expect(step.substeps.map((substep) => substep.kind)).toEqual([
        StepKind.Distribute,
        StepKind.RepeatedMultiplicationIsPower,
      ]);
      expect(print(step.after)).toMatchInlineSnapshot(`"x^{2}+x"`);

      expect(step.substeps[0].substeps.map((substep) => substep.kind)).toEqual([
        StepKind.MultiplyEachTerm,
        StepKind.MultiplyMonomials,
      ]);
    });

    test('x(x - 1) -> x^2 - x', () => {
      const ast = parse('x(x - 1)');

      const step = simplify(ast);

      expect(step.kind).toEqual(StepKind.SimplifyExpression);
      expect(step.substeps.map((substep) => substep.kind)).toEqual([
        StepKind.Distribute,
        StepKind.RepeatedMultiplicationIsPower,
      ]);
      expect(print(step.after)).toMatchInlineSnapshot(`"x^{2}-x"`);

      expect(step.substeps[0].substeps.map((substep) => substep.kind)).toEqual([
        StepKind.SubtractionIsAddingInverse,
        StepKind.MultiplyEachTerm,
        StepKind.MultiplyingNegativeByPositiveIsNegative,
        StepKind.AddingInverseIsSubtraction,
      ]);
    });

    test('(x + 1)(x + 3) -> x^2 + 4x + 3', () => {
      const ast = parse('(x + 1)(x + 3)');

      const step = simplify(ast);

      expect(step.kind).toEqual(StepKind.SimplifyExpression);
      expect(printSteps(ast, step.substeps)).toMatchInlineSnapshot(`
        [
          "(x+1)(x+3)",
          "x(x+3)+(x+3) - distribute",
          "xx+3x+(x+3) - distribute",
          "xx+3x+x+3 - drop-parentheses",
          "xx+4x+3 - collect-like-terms",
          "x^{2}+4x+3 - repeated-multiplication-is-power",
        ]
      `);
    });

    test.each([
      ['(x + 3)(x + 5)', 'x^{2}+8x+15'],
      ['(2x + 5)(2x - 5)', '4x^{2}-25'],
      ['(3x + 1)(x + 2)', '3x^{2}+7x+2'],
      ['(2x + 1)(3x + 2)', '6x^{2}+7x+2'],
      ['6(x + 2)(x - 5)', '6x^{2}-18x-60'],
      ['2(x + 1)(x + 3)', '2x^{2}+8x+6'],
      ['(x + 1)(x + 2)(x + 3)', 'x^{3}+6x^{2}+11x+6'],
      ['-(x + 1)(x + 2)', '-x^{2}-3x-2'],
      ['2(x)(x + 1)(x - 2)', '2x^{3}-2x^{2}-4x'],
      ['(x + 1)(x + 2)(x + 3)(x + 4)', 'x^{4}+10x^{3}+35x^{2}+50x+24'],
    ])('%s -> %s', (input, expected) => {
      const ast = parse(input);

      const step = simplify(ast);

      expect(print(step.after)).toEqual(expected);
      expect(print(applySteps(ast, step.substeps))).toEqual(expected);
    });

    test('6(x + 2)(x - 5) multiplies the sums before the 6', () => {
      const ast = parse('6(x + 2)(x - 5)');

      const step = simplify(ast);

      expect(printSteps(ast, step.substeps)).toMatchInlineSnapshot(`
        [
          "6(x+2)(x-5)",
          "6(x(x-5)+2(x-5)) - distribute",
          "6(xx-5x+2(x-5)) - distribute",
          "6(xx-5x+2x-10) - distribute",
          "6(xx-3x-10) - collect-like-terms",
          "6(x^{2}-3x-10) - repeated-multiplication-is-power",
          "6x^{2}-18x-60 - distribute",
        ]
      `);
    });

    test('(x + 1)^2 -> x^2 + 2x + 1', () => {
      const ast = parse('(x + 1)^2');

      const step = simplify(ast);

      expect(step.kind).toEqual(StepKind.SimplifyExpression);
      expect(printSteps(ast, step.substeps)).toMatchInlineSnapshot(`
        [
          "(x+1)^{2}",
          "x(x+1)+(x+1) - expand-power",
          "xx+x+(x+1) - distribute",
          "xx+x+x+1 - drop-parentheses",
          "xx+2x+1 - collect-like-terms",
          "x^{2}+2x+1 - repeated-multiplication-is-power",
        ]
      `);
      expect(printSteps(ast, step.substeps[0].substeps)).toMatchInlineSnapshot(`
        [
          "(x+1)^{2}",
          "(x+1)(x+1) - power-is-repeated-multiplication",
          "x(x+1)+(x+1) - distribute",
        ]
      `);
    });

    test('1 + (x - 1)^2 -> x^2 - 2x + 2', () => {
      const ast = parse('1 + (x - 1)^2');

      const step = simplify(ast);

      expect(print(step.after)).toMatchInlineSnapshot(`"2+x^{2}-2x"`);
    });

    test('(x + 1)^3 is left alone', () => {
      expect(_simplify(parse('(x + 1)^3'))).toBeUndefined();
    });

    test('simplifyKeepingRationalExpressions keeps a rational expression whole', () => {
      const node = parse('\\frac{2x+4}{x-1}');
      expect(print(simplify(node).after)).toMatchInlineSnapshot(
        `"\\frac{2x}{x-1}+\\frac{4}{x-1}"`,
      );
      expect(simplifyKeepingRationalExpressions(node)).toBeUndefined();
      expect(
        print(
          simplifyKeepingRationalExpressions(parse('\\frac{x + x + 4}{x-1}'))!
            .after,
        ),
      ).toMatchInlineSnapshot(`"\\frac{2x+4}{x-1}"`);
      expect(
        print(
          simplifyKeepingRationalExpressions(parse('\\frac{2x+4}{2}'))!.after,
        ),
      ).toMatchInlineSnapshot(`"x+2"`);
    });

    test('(x + 1)^2 inside a fraction is left alone', () => {
      expect(_simplify(parse('\\frac{1}{(x + 1)^2}'))).toBeUndefined();
      expect(
        print(simplify(parse('\\frac{(x + 1)^2}{x + 1}')).after),
      ).toMatchInlineSnapshot(`"x+1"`);
    });
  });

  describe('powers', () => {
    test('(x^2)^3 -> x^6', () => {
      const step = simplify(parse('(x^2)^3'));

      expect(printFullSubsteps(step)).toMatchInlineSnapshot(`
        [
          "(x^{2})^{3}",
          "x^{2*3}",
          "x^{6}",
        ]
      `);
    });

    test('\\frac{1}{(x^2)^2} -> \\frac{1}{x^4}', () => {
      expect(
        print(simplify(parse('\\frac{1}{(x^2)^2}')).after),
      ).toMatchInlineSnapshot(`"\\frac{1}{x^{4}}"`);
    });

    test('(x)(x) -> x^2', () => {
      const ast = parse('(x)(x)');

      const step = simplify(ast);

      expect(step.kind).toEqual(StepKind.SimplifyExpression);
      expect(step.substeps.map((substep) => substep.kind)).toEqual([
        StepKind.RepeatedMultiplicationIsPower,
      ]);
      expect(print(step.after)).toMatchInlineSnapshot(`"x^{2}"`);
    });

    test('(3)(3) -> 9', () => {
      const ast = parse('(3)(3)');

      const step = simplify(ast);

      expect(step.kind).toEqual(StepKind.SimplifyExpression);
      expect(step.substeps.map((substep) => substep.kind)).toEqual([
        StepKind.EvaluateMultiplication,
      ]);
      expect(print(step.after)).toMatchInlineSnapshot(`"9"`);
    });

    test('banana -> ba^3n^2', () => {
      const ast = parse('banana');

      const step = simplify(ast);

      expect(step.kind).toEqual(StepKind.SimplifyExpression);
      expect(step.substeps.map((substep) => substep.kind)).toEqual([
        StepKind.RepeatedMultiplicationIsPower,
      ]);
      expect(print(step.after)).toMatchInlineSnapshot(`"ba^{3}n^{2}"`);
    });

    test.skip('(a^2)(a^3) -> a^5', () => {
      const ast = parse('(a^2)(a^3)');

      const step = simplify(ast);

      expect(step.kind).toEqual(StepKind.SimplifyExpression);
      expect(step.substeps.map((substep) => substep.kind)).toEqual([
        StepKind.EvaluateAddition,
        StepKind.Distribute,
      ]);
      expect(print(step.after)).toMatchInlineSnapshot(`'a^5'`);
    });
  });

  describe('reduce fraction', () => {
    test('\\frac{abc}{bc} -> a', () => {
      const ast = parse('\\frac{abc}{bc}');

      const step = simplify(ast);

      expect(step.kind).toEqual(StepKind.SimplifyExpression);
      expect(step.substeps.map((substep) => substep.kind)).toEqual([
        StepKind.ReduceFraction,
      ]);
      expect(print(step.after)).toMatchInlineSnapshot(`"a"`);
    });

    test('\\frac{ab}{abc} -> \\frac{1}{c}', () => {
      const ast = parse('\\frac{ab}{abc}');

      const step = simplify(ast);

      expect(step.kind).toEqual(StepKind.SimplifyExpression);
      expect(step.substeps.map((substep) => substep.kind)).toEqual([
        StepKind.ReduceFraction,
      ]);
      expect(print(step.after)).toMatchInlineSnapshot(`"\\frac{1}{c}"`);
    });

    test('\\frac{abc}{bcd} -> \\frac{a}{d}', () => {
      const ast = parse('\\frac{abc}{bcd}');

      const step = simplify(ast);

      expect(step.kind).toEqual(StepKind.SimplifyExpression);
      expect(step.substeps.map((substep) => substep.kind)).toEqual([
        StepKind.ReduceFraction,
      ]);
      expect(print(step.after)).toMatchInlineSnapshot(`"\\frac{a}{d}"`);
    });

    test('-\\frac{abc}{bcd} -> -\\frac{a}{d}', () => {
      const ast = parse('-\\frac{abc}{bcd}');

      const step = simplify(ast);

      expect(step.kind).toEqual(StepKind.SimplifyExpression);
      expect(step.substeps.map((substep) => substep.kind)).toEqual([
        StepKind.ReduceFraction,
      ]);
      expect(print(step.after)).toMatchInlineSnapshot(`"-\\frac{a}{d}"`);
    });

    test('\\frac{abc}{-bcd} -> \\frac{a}{-d}', () => {
      const ast = parse('\\frac{abc}{-bcd}');

      const step = simplify(ast);

      expect(step.kind).toEqual(StepKind.SimplifyExpression);
      expect(step.substeps.map((substep) => substep.kind)).toEqual([
        StepKind.ReduceFraction,
      ]);
      expect(print(step.after)).toMatchInlineSnapshot(`"-\\frac{a}{d}"`);
    });

    test('\\frac{abc}{abc} -> 1', () => {
      const ast = parse('\\frac{abc}{abc}');

      const step = simplify(ast);

      expect(step.kind).toEqual(StepKind.SimplifyExpression);
      expect(step.substeps.map((substep) => substep.kind)).toEqual([
        StepKind.ReduceFraction,
      ]);
      expect(print(step.after)).toMatchInlineSnapshot(`"1"`);
    });

    test('\\frac{-a}{-1}', () => {
      const ast = parse('\\frac{-a}{-1}');

      const step = simplify(ast);

      expect(step.kind).toEqual(StepKind.SimplifyExpression);
      expect(step.substeps.map((substep) => substep.kind)).toEqual([
        StepKind.ReduceFraction,
      ]);
      expect(print(step.after)).toMatchInlineSnapshot(`"a"`);
    });

    test('\\frac{a}{-1}', () => {
      const ast = parse('\\frac{a}{-1}');

      const step = simplify(ast);

      expect(step.kind).toEqual(StepKind.SimplifyExpression);
      expect(step.substeps.map((substep) => substep.kind)).toEqual([
        StepKind.ReduceFraction,
      ]);
      expect(print(step.after)).toMatchInlineSnapshot(`"-a"`);
    });

    test('\\frac{-ab}{ab}', () => {
      const ast = parse('\\frac{-ab}{ab}');

      const step = simplify(ast);

      expect(step.kind).toEqual(StepKind.SimplifyExpression);
      expect(step.substeps.map((substep) => substep.kind)).toEqual([
        StepKind.ReduceFraction,
      ]);
      expect(print(step.after)).toMatchInlineSnapshot(`"-1"`);
    });

    test('\\frac{ab}{-ab}', () => {
      const ast = parse('\\frac{ab}{-ab}');

      const step = simplify(ast);

      expect(step.kind).toEqual(StepKind.SimplifyExpression);
      expect(step.substeps.map((substep) => substep.kind)).toEqual([
        StepKind.ReduceFraction,
      ]);
      expect(print(step.after)).toMatchInlineSnapshot(`"-1"`);
    });

    test('\\frac{(-a)(b)(c)}{b}', () => {
      const ast = parse('\\frac{(-a)(b)(c)}{b}');

      const step = simplify(ast);

      expect(step.kind).toEqual(StepKind.SimplifyExpression);
      expect(step.substeps.map((substep) => substep.kind)).toEqual([
        StepKind.ReduceFraction,
      ]);
      expect(print(step.after)).toMatchInlineSnapshot(`"-ac"`);

      expect(printFullSubsteps(step)).toMatchInlineSnapshot(`
        [
          "\\frac{-abc}{b}",
          "-ac",
        ]
      `);
    });
  });

  describe('subtracting a negative', () => {
    test.each([
      ['2 - -3', '5'],
      ['3k + 1 - -1', '3k+2'],
      ['x - -3', 'x+3'],
      ['3k - -1', '3k+1'],
      ['5k + -2k - -1', '3k+1'],
      ['x - -3 - -2y', 'x+3+2y'],
      ['0 - -4', '4'],
    ])('%s -> %s', (input, output) => {
      const step = simplify(parse(input));

      expect(step.substeps[0].kind).toEqual(
        StepKind.SubtractingNegativeIsAdding,
      );
      expect(print(step.after)).toEqual(output);
    });

    test('5k + -2k - -1 adds 1 before collecting like terms', () => {
      const ast = parse('5k + -2k - -1');

      const step = simplify(ast);

      expect(printSteps(ast, step.substeps)).toMatchInlineSnapshot(`
        [
          "5k+-2k--1",
          "5k+-2k+1 - subtracting-negative-is-adding",
          "3k+1 - collect-like-terms",
        ]
      `);
    });

    test('leaves subtracting a positive alone', () => {
      const step = simplify(parse('x - 3 + -2'));

      expect(step.substeps.map((substep) => substep.kind)).not.toContain(
        StepKind.SubtractingNegativeIsAdding,
      );
    });
  });

  describe('the negative of a negative', () => {
    test.each([
      ['--x', 'x'],
      ['---9', '-9'],
      ['1 + --x', '1+x'],
      ['--6 * 5', '30'],
    ])('%s -> %s', (input, output) => {
      const step = simplify(parse(input));

      expect(step.substeps[0].kind).toEqual(
        StepKind.NegativeOfNegativeIsPositive,
      );
      expect(print(step.after)).toEqual(output);
    });

    // Show Your Work builds `--(-9)` without parentheses.
    test('--(-9) -> -9', () => {
      const { neg, number } = Semantic.builders;

      const step = simplify(neg(neg(neg(number('9')))));

      expect(print(step.after)).toEqual('-9');
    });
  });

  describe('adding fractions', () => {
    test('2 + -\\frac{3}{7} -> \\frac{11}{7}', () => {
      const ast = parse('2 + -\\frac{3}{7}');

      const step = simplify(ast);

      expect(print(step.after)).toMatchInlineSnapshot(`"\\frac{11}{7}"`);
      const [add] = step.substeps;
      expect(printSteps(add.before, add.substeps)).toMatchInlineSnapshot(`
        [
          "2+-\\frac{3}{7}",
          "\\frac{14}{7}+-\\frac{3}{7} - write-with-common-denominator",
          "\\frac{11}{7} - add-numerators",
        ]
      `);
    });

    test('\\frac{1}{6} + \\frac{1}{3} -> \\frac{1}{2}', () => {
      const ast = parse('\\frac{1}{6} + \\frac{1}{3}');

      const step = simplify(ast);

      expect(print(step.after)).toMatchInlineSnapshot(`"\\frac{1}{2}"`);
      const [add] = step.substeps;
      expect(printSteps(add.before, add.substeps)).toMatchInlineSnapshot(`
        [
          "\\frac{1}{6}+\\frac{1}{3}",
          "\\frac{1}{6}+\\frac{2}{6} - write-with-common-denominator",
          "\\frac{3}{6} - add-numerators",
          "\\frac{1}{2} - reduce-fraction",
        ]
      `);
    });

    test('\\frac{1}{3} - -2 adds 2 after rewriting the subtraction', () => {
      const ast = parse('\\frac{1}{3} - -2');

      const step = simplify(ast);

      expect(printSteps(ast, step.substeps)).toMatchInlineSnapshot(`
        [
          "\\frac{1}{3}--2",
          "\\frac{1}{3}+2 - subtracting-negative-is-adding",
          "\\frac{7}{3} - evaluate-addition",
        ]
      `);
    });

    test('\\frac{2}{7} + \\frac{3}{7} has no common denominator step', () => {
      const ast = parse('\\frac{2}{7} + \\frac{3}{7}');

      const step = simplify(ast);

      const [add] = step.substeps;
      expect(printSteps(add.before, add.substeps)).toMatchInlineSnapshot(`
        [
          "\\frac{2}{7}+\\frac{3}{7}",
          "\\frac{5}{7} - add-numerators",
        ]
      `);
    });

    test('adding whole numbers has no substeps', () => {
      const ast = parse('1 - 3');

      const step = simplify(ast);

      expect(step.substeps[0].substeps).toEqual([]);
    });
  });

  describe('decimals', () => {
    // A sum or product of decimals stays a decimal, as long as it ends.
    test.each([
      ['1.3b+7.8-3.2b', '-1.9b+7.8'],
      ['1.3b-3.2b', '-1.9b'],
      ['0.4+0.3', '0.7'],
      ['0.5x+1.25x', '1.75x'],
      ['1.5x+2.5x', '4x'],
      ['0.1\\cdot0.2', '0.02'],
      ['0.5(2x+0.4)', 'x+0.2'],
      ['\\frac{1}{2.5}', '0.4'],
      ['\\frac{x}{2.5}', '0.4x'],
      ['\\frac{1}{-2.5}', '-0.4'],
    ])('%s -> %s', (input, expected) => {
      expect(print(simplify(parse(input)).after)).toEqual(expected);
    });

    // With a fraction among the inputs, the result is a fraction.
    test.each([
      ['\\frac{1}{3}+0.5', '\\frac{5}{6}'],
      ['\\frac{1}{4}+0.5', '\\frac{3}{4}'],
      ['\\frac{1}{3}x+0.5x', '\\frac{5x}{6}'],
    ])('%s -> %s', (input, expected) => {
      expect(print(simplify(parse(input)).after)).toEqual(expected);
    });
  });

  describe('evaluate division', () => {
    test('\\frac{4}{6} -> \\frac{2}{3}', () => {
      const ast = parse('\\frac{4}{6}');

      const step = simplify(ast);

      expect(step.kind).toEqual(StepKind.SimplifyExpression);
      expect(step.substeps.map((substep) => substep.kind)).toEqual([
        StepKind.ReduceFraction,
      ]);
      expect(print(step.after)).toMatchInlineSnapshot(`"\\frac{2}{3}"`);
    });

    test('-\\frac{4}{6} -> -\\frac{2}{3}', () => {
      const ast = parse('-\\frac{4}{6}');

      const step = simplify(ast);

      expect(step.kind).toEqual(StepKind.SimplifyExpression);
      expect(step.substeps.map((substep) => substep.kind)).toEqual([
        StepKind.ReduceFraction,
      ]);
      expect(print(step.after)).toMatchInlineSnapshot(`"-\\frac{2}{3}"`);
    });

    test('\\frac{-4}{6} -> \\frac{-2}{3}', () => {
      const ast = parse('\\frac{-4}{6}');

      const step = simplify(ast);

      expect(step.kind).toEqual(StepKind.SimplifyExpression);
      expect(step.substeps.map((substep) => substep.kind)).toEqual([
        StepKind.ReduceFraction,
      ]);
      // TODO: if the numerator or denominator was signed to begin with
      // keep it that way instead of making the entire fraction signed.
      expect(print(step.after)).toMatchInlineSnapshot(`"-\\frac{2}{3}"`);
    });

    test('\\frac{2}{3} cannot be simplified', () => {
      const ast = parse('\\frac{2}{3}');

      expect(() => simplify(ast)).toThrowError();
    });

    test('\\frac{2x}{2} -> x', () => {
      const ast = parse('\\frac{2x}{2}');

      const step = simplify(ast);

      expect(step.kind).toEqual(StepKind.SimplifyExpression);
      expect(step.substeps.map((substep) => substep.kind)).toEqual([
        StepKind.ReduceFraction,
      ]);
      expect(print(step.after)).toMatchInlineSnapshot(`"x"`);
    });
  });

  describe('numeric fractions', () => {
    test('\\frac{1}{2}+\\frac{1}{3}', () => {
      const ast = parse('\\frac{1}{2}+\\frac{1}{3}');

      const step = simplify(ast);

      expect(step.kind).toEqual(StepKind.SimplifyExpression);
      expect(step.substeps.map((substep) => substep.kind)).toEqual([
        StepKind.EvaluateAddition,
      ]);
      expect(print(step.after)).toMatchInlineSnapshot(`"\\frac{5}{6}"`);
    });

    test('\\frac{1}{2}-\\frac{1}{3}', () => {
      const ast = parse('\\frac{1}{2}-\\frac{1}{3}');

      const step = simplify(ast);

      expect(step.kind).toEqual(StepKind.SimplifyExpression);
      expect(step.substeps.map((substep) => substep.kind)).toEqual([
        StepKind.EvaluateAddition,
      ]);
      expect(print(step.after)).toMatchInlineSnapshot(`"\\frac{1}{6}"`);
    });

    test('-\\frac{1}{6} * 6', () => {
      const ast = parse('-\\frac{1}{6} * 6');

      const step = simplify(ast);

      expect(step.kind).toEqual(StepKind.SimplifyExpression);
      expect(print(step.after)).toMatchInlineSnapshot(`"-1"`);
      expect(print(applySteps(ast, step.substeps))).toEqual('-1');

      expect(step.substeps.map((substep) => substep.kind)).toEqual([
        StepKind.EvaluateMultiplication,
      ]);

      expect(printFullSubsteps(step)).toMatchInlineSnapshot(`
        [
          "-\\frac{1}{6}*6",
          "-1",
        ]
      `);
    });
  });

  describe('addition of negative is subtraction', () => {
    test('a + -b', () => {
      const ast = parse('a + -b');

      const step = simplify(ast);

      expect(step.kind).toEqual(StepKind.SimplifyExpression);
      expect(step.substeps.map((substep) => substep.kind)).toEqual([
        StepKind.AddingInverseIsSubtraction,
      ]);
      expect(print(step.after)).toMatchInlineSnapshot(`"a-b"`);
    });
  });

  describe('adding/subtracting zero', () => {
    test('a + 0', () => {
      const ast = parse('a + 0');

      const step = simplify(ast);

      expect(step.kind).toEqual(StepKind.SimplifyExpression);
      expect(step.substeps.map((substep) => substep.kind)).toEqual([
        StepKind.DropAddingZero,
      ]);
      expect(print(step.after)).toMatchInlineSnapshot(`"a"`);
    });

    test('a + 0 + b', () => {
      const ast = parse('a + 0 + b');

      const step = simplify(ast);

      expect(step.kind).toEqual(StepKind.SimplifyExpression);
      expect(step.substeps.map((substep) => substep.kind)).toEqual([
        StepKind.DropAddingZero,
      ]);
      expect(print(step.after)).toMatchInlineSnapshot(`"a+b"`);
    });

    test('a - 0', () => {
      const ast = parse('a - 0');

      const step = simplify(ast);

      expect(step.kind).toEqual(StepKind.SimplifyExpression);
      expect(step.substeps.map((substep) => substep.kind)).toEqual([
        StepKind.DropAddingZero,
      ]);
      expect(print(step.after)).toMatchInlineSnapshot(`"a"`);
    });

    test('0 - a', () => {
      const ast = parse('0 - a');

      const step = simplify(ast);

      expect(step.kind).toEqual(StepKind.SimplifyExpression);
      expect(step.substeps.map((substep) => substep.kind)).toEqual([
        StepKind.DropAddingZero,
      ]);
      expect(print(step.after)).toMatchInlineSnapshot(`"-a"`);
    });
  });

  describe('multiplication by zero', () => {
    test('(a)(0)', () => {
      const ast = parse('(a)(0)');

      const step = simplify(ast);

      expect(step.kind).toEqual(StepKind.SimplifyExpression);
      expect(step.substeps.map((substep) => substep.kind)).toEqual([
        StepKind.MultiplyingByZeroIsZero,
      ]);
      expect(print(step.after)).toMatchInlineSnapshot(`"0"`);
    });
  });

  describe('simplifying multiplication', () => {
    test('(2)(x)(3/2)', () => {
      // const ast = parse('(3/2)(x)*2');
      // const ast = parse('2*(3/2)(x)');
      const ast = parse('(2)((\\frac{3}{2})(x)+(\\frac{1}{2}))');

      const step = simplify(ast);

      print(step.after); // ?
    });

    test('(-(5 / 2)(n))(-2)', () => {
      const ast = parse('(-(\\frac{5}{2})(n))(-2)');
      const step = simplify(ast);
      print(step.after); // ?
    });
  });

  describe('long derivations', () => {
    // A thousand steps, one per product. The call stack used to grow with
    // the number of steps. The rewrite engine's own tests take 10,000 steps
    // (`combinators.test.ts`, `trace.test.ts`).
    test('a thousand steps finish without overflowing the stack', () => {
      // Built from a variable rather than a `parse('...')` literal, so that
      // the harness tests (`testing/corpus.ts`) don't pick it up.
      const input = Array.from(
        { length: 1_000 },
        (_, i) => `(${i + 2})(3)`,
      ).join('+');
      const ast = parse(input);

      const result = withBudget(
        { steps: 2_000, size: 100_000, time: 60_000 },
        () => simplify(ast),
      );

      expect(result).toMatchObject({ substeps: { length: 1_001 } });
    });

    // Traversals recurse once per level of the expression. Node manages about
    // 1,000 levels of this, so this fails if each level starts to use much
    // more stack. See "Call stack" in the rewrite engine's README.
    //
    // It takes a few seconds: every step rewrites a node 500 levels down,
    // so it rebuilds all 500 nodes above it, and none of the subtrees a step
    // skips (see `oncebuSkippingFailures`) are left to save time.
    test('2(2(…(x + 1))) 500 levels deep finishes without overflowing', () => {
      let ast: Semantic.types.Node = Semantic.builders.add([
        Semantic.builders.identifier('x'),
        Semantic.builders.number('1'),
      ]);
      for (let i = 0; i < 500; i++) {
        ast = Semantic.builders.mul([Semantic.builders.number('2'), ast], true);
      }

      const result = withBudget(
        { steps: 10_000, size: 100_000, depth: 1_000, time: 60_000 },
        () => simplify(ast),
      );

      expect(isGaveUp(result)).toBe(false);
    }, 60_000);
  });

  describe('skipping subtrees where no rule applied', () => {
    // Each step skips the subtrees where no rule applied in an earlier step,
    // which is only right if `simplifyContextKey` captures everything the
    // rules read from a node's ancestors.
    test("doesn't change the output", { timeout: 60_000 }, () => {
      const inputs: { label: string; node: Semantic.types.Node }[] = [];
      for (const input of inputsFromTests()) {
        try {
          inputs.push({ label: input, node: parse(input) });
        } catch {
          // Some test inputs are deliberately invalid.
        }
      }
      for (const seed of seeds({ runs: 500 })) {
        inputs.push({
          label: `randomExpression(${seed})`,
          node: randomExpression(seed),
        });
      }
      const phases = simplifyPhases();
      // One strategy for every input, as `simplify` uses, so that what it
      // remembers from one input carries over to the next.
      const skipping = simplifyStrategy(phases);
      const searching = simplifyStrategy(
        phases,
        [],
        MAX_STEPS_WITHOUT_BUDGET,
        false,
      );
      const output = (
        strategy: typeof skipping,
        node: Semantic.types.Node,
      ): string => {
        try {
          return JSON.stringify(
            run(strategy, node)?.steps[0],
            (key, value: unknown) =>
              key === 'id' || key === 'links' ? undefined : value,
          );
        } catch (e) {
          // Some inputs make a rule throw (known bugs). Both should throw
          // the same error.
          return `threw ${String(e)}`;
        }
      };

      const changed = inputs
        .filter(
          ({ node }) => output(skipping, node) !== output(searching, node),
        )
        .map(({ label }) => label);

      expect(changed).toEqual([]);
    });
  });
});

describe('simplify roots', () => {
  test.each`
    input                         | output
    ${'\\sqrt{4}'}                | ${'2'}
    ${'\\sqrt{75}'}               | ${'5\\sqrt{3}'}
    ${'\\sqrt[3]{8}'}             | ${'2'}
    ${'\\sqrt{x^2}'}              | ${'|x|'}
    ${'\\sqrt{\\frac{9}{16}}'}    | ${'\\frac{3}{4}'}
    ${'\\sqrt{0.25}'}             | ${'0.5'}
    ${'3 + \\sqrt{4}'}            | ${'5'}
    ${'2\\sqrt{3} + 5\\sqrt{3}'}  | ${'7\\sqrt{3}'}
    ${'3\\sqrt{2} - \\sqrt{8}'}   | ${'\\sqrt{2}'}
    ${'\\sqrt{12} + \\sqrt{27}'}  | ${'5\\sqrt{3}'}
    ${'\\sqrt{2} * \\sqrt{8}'}    | ${'4'}
    ${'\\sqrt{2} * \\sqrt{6}'}    | ${'2\\sqrt{3}'}
    ${'2\\sqrt{3} * 5\\sqrt{6}'}  | ${'30\\sqrt{2}'}
    ${'\\frac{\\sqrt{8}}{2}'}     | ${'\\sqrt{2}'}
    ${'2\\sqrt{75}'}              | ${'10\\sqrt{3}'}
    ${'\\sqrt{3}x + 2\\sqrt{3}x'} | ${'3\\sqrt{3}x'}
  `('$input -> $output', ({ input, output }) => {
    expect(print(simplify(parse(input)).after)).toEqual(output);
  });

  test.each([
    '\\sqrt{2}',
    '\\sqrt{2} + \\sqrt{3}',
    '5\\sqrt{3}',
    '\\sqrt{x}',
    // A root is treated like a variable, so it isn't collected into the
    // coefficient of `x`.
    '\\sqrt{3}x + 2x',
  ])('%s is already simplified', (input) => {
    expect(_simplify(parse(input))).toBeUndefined();
  });

  test('2\\sqrt{3} * 5\\sqrt{6} -> 30\\sqrt{2}', () => {
    const ast = parse('2\\sqrt{3} * 5\\sqrt{6}');

    const step = simplify(ast);

    expect(printSteps(ast, step.substeps)).toMatchInlineSnapshot(`
      [
        "2\\sqrt{3}*5\\sqrt{6}",
        "(2)(5)(\\sqrt{3})(\\sqrt{6}) - regroup-factors",
        "10\\sqrt{3}\\sqrt{6} - evaluate-multiplication",
        "10\\sqrt{3*6} - multiply-radicals",
        "10\\sqrt{18} - evaluate-multiplication",
        "(10)(3\\sqrt{2}) - simplify-radical",
        "(10)(3)(\\sqrt{2}) - regroup-factors",
        "30\\sqrt{2} - evaluate-multiplication",
      ]
    `);
  });

  test('\\sqrt{12} + \\sqrt{27} -> 5\\sqrt{3}', () => {
    const ast = parse('\\sqrt{12} + \\sqrt{27}');

    const step = simplify(ast);

    expect(printSteps(ast, step.substeps)).toMatchInlineSnapshot(`
      [
        "\\sqrt{12}+\\sqrt{27}",
        "2\\sqrt{3}+\\sqrt{27} - simplify-radical",
        "2\\sqrt{3}+3\\sqrt{3} - simplify-radical",
        "5\\sqrt{3} - collect-like-terms",
      ]
    `);
  });
});

describe('simplify products of products', () => {
  test('(2x)(3x) -> 6x^2', () => {
    const ast = parse('(2x)(3x)');

    const step = simplify(ast);

    expect(printSteps(ast, step.substeps)).toMatchInlineSnapshot(`
      [
        "(2x)(3x)",
        "(2)(3)(x)(x) - regroup-factors",
        "6xx - evaluate-multiplication",
        "6x^{2} - repeated-multiplication-is-power",
      ]
    `);
  });

  test('(ab)(xy - yz) is distributed rather than regrouped', () => {
    const ast = parse('(ab)(xy - yz)');

    const step = simplify(ast);

    expect(step.substeps[0].kind).toEqual(StepKind.Distribute);
  });

  test('(2x)(3x)(x + 1) is regrouped, then distributed', () => {
    const ast = parse('(2x)(3x)(x + 1)');

    const step = simplify(ast);

    expect(printSteps(ast, step.substeps)).toMatchInlineSnapshot(`
      [
        "(2x)(3x)(x+1)",
        "(2)(3)(x)(x)(x+1) - regroup-factors",
        "6xx(x+1) - evaluate-multiplication",
        "6x^{2}(x+1) - repeated-multiplication-is-power",
        "6x^{2}x+6x^{2} - distribute",
        "6x^{2+1}+6x^{2} - multiply-powers",
        "6x^{3}+6x^{2} - evaluate-addition",
      ]
    `);
  });
});
