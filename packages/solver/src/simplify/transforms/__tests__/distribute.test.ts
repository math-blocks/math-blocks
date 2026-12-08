import * as Semantic from '@math-blocks/semantic';

import { applyRule, parse, print } from '../../../test-util';
import { applyStep, applySteps } from '../../../apply';
import { StepKind, type DraftStep } from '../../../types';

import { distribute as _distribute } from '../distribute';

const printSubsteps = (step: DraftStep): string[] => {
  return [
    ...step.substeps.map((step) => {
      const before = print(step.before);
      const after = print(step.after);
      return `${before} -> ${after}`;
    }),
  ];
};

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

const distribute = (node: Semantic.types.Node): DraftStep => {
  if (!Semantic.util.isNumeric(node)) {
    throw new Error('node is not a NumericNode');
  }
  const result = applyRule(_distribute, node);
  if (!result) {
    throw new Error('no step returned');
  }
  return result;
};

describe('distribution', () => {
  test.each`
    input                       | output
    ${'2(\\frac{1}{3} + x)'}    | ${'\\frac{2}{3}+2x'}
    ${'(\\frac{1}{3} + x)(-5)'} | ${'-\\frac{5}{3}-5x'}
    ${'0.5(3 + x)'}             | ${'1.5+0.5x'}
  `('$input writes the product of its numbers exactly', ({ input, output }) => {
    // Multiplying a fraction by a whole number used to give a repeating
    // decimal, such as `0.(6)`, which can't be parsed.
    const step = distribute(parse(input));

    expect(print(step.after)).toEqual(output);
  });

  test("a negation that can't be distributed gets no substep", () => {
    // `-x` comes before the term that's distributed. Distributing used to
    // record "negation is the same as multiplying by negative one" for it
    // even though it was left as it was.
    const ast = parse('-x + 2(y + 1)');

    const step = distribute(ast);

    expect(print(step.after)).toMatchInlineSnapshot(`"-x+2y+2"`);
    expect(step.substeps.map((substep) => substep.kind)).toEqual([
      StepKind.MultiplyEachTerm,
      StepKind.MultiplyMonomials,
    ]);
    expect(print(applySteps(ast, step.substeps))).toEqual(print(step.after));
  });

  test('the multiply each term step starts from the product as written', () => {
    // An explicit product stays explicit after its subtractions are
    // rewritten as adding the inverse.
    const ast = Semantic.builders.mul([parse('x - 1'), parse('2')], false);

    const step = distribute(ast);

    const multiply = step.substeps.find(
      (substep) => substep.kind === StepKind.MultiplyEachTerm,
    );
    if (!multiply || multiply.before.type !== Semantic.NodeType.Mul) {
      throw new Error('expected a multiply each term step from a product');
    }
    expect(multiply.before.implicit).toBe(false);
    expect(multiply.before.id).toEqual(ast.id);
  });

  test('a(b + c) -> ab + ac', () => {
    const ast = parse('a(b + c)');

    const step = distribute(ast);

    expect(step.kind).toEqual(StepKind.Distribute);
    expect(print(step.after)).toMatchInlineSnapshot(`"ab+ac"`);
    expect(print(applySteps(ast, step.substeps))).toMatchInlineSnapshot(
      `"ab+ac"`,
    );

    expect(step.substeps.map((substep) => substep.kind)).toEqual([
      StepKind.MultiplyEachTerm,
    ]);
  });

  test('x + a(b + c) -> x + ab + ac', () => {
    const ast = parse('x + a(b + c)');

    const step = distribute(ast);

    expect(step.kind).toEqual(StepKind.Distribute);
    expect(print(step.after)).toMatchInlineSnapshot(`"x+ab+ac"`);
    expect(print(applySteps(ast, step.substeps))).toMatchInlineSnapshot(
      `"x+ab+ac"`,
    );

    expect(step.substeps.map((substep) => substep.kind)).toEqual([
      StepKind.MultiplyEachTerm,
    ]);
  });

  test('3(x + 1) -> 3x + 3', () => {
    const ast = parse('3(x + 1)');

    const step = distribute(ast);

    expect(step.kind).toEqual(StepKind.Distribute);
    expect(print(step.after)).toMatchInlineSnapshot(`"3x+3"`);
    expect(print(applySteps(ast, step.substeps))).toMatchInlineSnapshot(
      `"3x+3"`,
    );

    expect(step.substeps.map((substep) => substep.kind)).toEqual([
      StepKind.MultiplyEachTerm,
      StepKind.MultiplyMonomials,
    ]);
    expect(printSubsteps(step)).toMatchInlineSnapshot(`
      [
        "3(x+1) -> 3x+(3)(1)",
        "(3)(1) -> 3",
      ]
    `);
  });

  test('(x + 1)(3) -> 3x + 3', () => {
    const ast = parse('(x + 1)(3)');

    const step = distribute(ast);

    expect(step.kind).toEqual(StepKind.Distribute);
    expect(print(step.after)).toMatchInlineSnapshot(`"3x+3"`);
    expect(print(applySteps(ast, step.substeps))).toMatchInlineSnapshot(
      `"3x+3"`,
    );

    expect(step.substeps.map((substep) => substep.kind)).toEqual([
      StepKind.MultiplyEachTerm,
      StepKind.MultiplyMonomials,
      StepKind.MultiplyMonomials,
    ]);
    expect(printSubsteps(step)).toMatchInlineSnapshot(`
      [
        "(x+1)(3) -> (x)(3)+(1)(3)",
        "(x)(3) -> 3x",
        "(1)(3) -> 3",
      ]
    `);

    expect(printFullSubsteps(step)).toMatchInlineSnapshot(`
      [
        "(x+1)(3)",
        "(x)(3)+(1)(3)",
        "3x+(1)(3)",
        "3x+3",
      ]
    `);
  });

  test('(x - 1)(3) -> 3x - 3', () => {
    const ast = parse('(x - 1)(3)');

    const step = distribute(ast);

    expect(step.kind).toEqual(StepKind.Distribute);
    expect(print(step.after)).toMatchInlineSnapshot(`"3x-3"`);
    expect(print(applySteps(ast, step.substeps))).toMatchInlineSnapshot(
      `"3x-3"`,
    );

    expect(step.substeps.map((substep) => substep.kind)).toEqual([
      StepKind.SubtractionIsAddingInverse,
      StepKind.MultiplyEachTerm,
      StepKind.MultiplyMonomials,
      StepKind.MultiplyingNegativeByPositiveIsNegative,
      StepKind.AddingInverseIsSubtraction,
    ]);

    expect(printFullSubsteps(step)).toMatchInlineSnapshot(`
      [
        "(x-1)(3)",
        "(x+-1)(3)",
        "(x)(3)+(-1)(3)",
        "3x+(-1)(3)",
        "3x+-3",
        "3x-3",
      ]
    `);
  });

  test('3(x + 1) + 4 -> 3x + 3 + 4', () => {
    const ast = parse('3(x + 1) + 4');

    const step = distribute(ast);

    expect(step.kind).toEqual(StepKind.Distribute);
    expect(print(step.after)).toMatchInlineSnapshot(`"3x+3+4"`);
    expect(print(applySteps(ast, step.substeps))).toMatchInlineSnapshot(
      `"3x+3+4"`,
    );

    expect(step.substeps.map((substep) => substep.kind)).toEqual([
      StepKind.MultiplyEachTerm,
      StepKind.MultiplyMonomials,
    ]);

    expect(printSubsteps(step)).toMatchInlineSnapshot(`
      [
        "3(x+1) -> 3x+(3)(1)",
        "(3)(1) -> 3",
      ]
    `);

    expect(printFullSubsteps(step)).toMatchInlineSnapshot(`
      [
        "3(x+1)+4",
        "3x+(3)(1)+4",
        "3x+3+4",
      ]
    `);
  });

  test('3(x + y + z) -> 3x + 3y + 3z', () => {
    const ast = parse('3(x + y + z)');

    const step = distribute(ast);

    expect(step.kind).toEqual(StepKind.Distribute);
    expect(print(step.after)).toMatchInlineSnapshot(`"3x+3y+3z"`);
    expect(print(applySteps(ast, step.substeps))).toMatchInlineSnapshot(
      `"3x+3y+3z"`,
    );

    expect(step.substeps.map((substep) => substep.kind)).toEqual([
      StepKind.MultiplyEachTerm,
    ]);
  });

  test('(-2)(x - 3) -> -2x + 6', () => {
    const ast = parse('(-2)(x - 3)');

    const step = distribute(ast);

    expect(step.kind).toEqual(StepKind.Distribute);
    expect(print(step.after)).toMatchInlineSnapshot(`"-2x+6"`);
    expect(print(applySteps(ast, step.substeps))).toMatchInlineSnapshot(
      `"-2x+6"`,
    );

    expect(step.substeps.map((substep) => substep.kind)).toEqual([
      StepKind.SubtractionIsAddingInverse,
      StepKind.MultiplyEachTerm,
      StepKind.MultiplyingNegativeByPositiveIsNegative,
      StepKind.MultiplyingTwoNegativesIsPositive,
    ]);

    // we're printing both (-2)(x) and -(2x) as the same thing here
    // If the printed values are the same we should elide the step
    // This means we set `after` to be (-2)(x) with -(2x) without reporting a substep
    // It's bit a more complicatated than that becuase we want the `-2x` that appears
    // in the previous step's `after` to be replaced.  We really need to find a way
    // to do this automatically if possible.
    expect(printSubsteps(step)).toMatchInlineSnapshot(`
      [
        "-3 -> -3",
        "-2(x+-3) -> -2x+(-2)(-3)",
        "-2x -> -2x",
        "(-2)(-3) -> 6",
      ]
    `);

    // we're printing both (-2)(x) and -(2x) as the same thing here
    // If the printed values are the same we should elide the step
    // This means we set `after` to be (-2)(x) with -(2x) without reporting a substep
    // It's bit a more complicatated than that becuase we want the `-2x` that appears
    // in the previous step's `after` to be replaced.  We really need to find a way
    // to do this automatically if possible.
    expect(printFullSubsteps(step)).toMatchInlineSnapshot(`
      [
        "-2(x-3)",
        "-2(x+-3)",
        "-2x+(-2)(-3)",
        "-2x+(-2)(-3)",
        "-2x+6",
      ]
    `);
  });

  test('3 - (x + 1) -> -x + 2', () => {
    const ast = parse('3 - (x + 1)');

    const step = distribute(ast);

    expect(step.kind).toEqual(StepKind.Distribute);
    expect(print(step.after)).toMatchInlineSnapshot(`"3-x-1"`);
    expect(print(applySteps(ast, step.substeps))).toMatchInlineSnapshot(
      `"3-x-1"`,
    );

    expect(step.substeps.map((substep) => substep.kind)).toEqual([
      StepKind.NegationIsMultiplyingByNegativeOne,
      StepKind.MultiplyEachTerm,
      StepKind.MultiplyingNegativeByPositiveIsNegative,
      StepKind.MultiplyingNegativeByPositiveIsNegative,
      StepKind.AddingInverseIsSubtraction,
      StepKind.AddingInverseIsSubtraction,
    ]);

    expect(printSubsteps(step)).toMatchInlineSnapshot(`
      [
        "-(x+1) -> -1(x+1)",
        "-1(x+1) -> -1x+(-1)(1)",
        "-1x -> -x",
        "(-1)(1) -> -1",
        "-x -> -x",
        "-1 -> -1",
      ]
    `);

    expect(printFullSubsteps(step)).toMatchInlineSnapshot(`
      [
        "3-(x+1)",
        "3+-1(x+1)",
        "3+-1x+(-1)(1)",
        "3+-x+(-1)(1)",
        "3+-x+-1",
        "3-x+-1",
        "3-x-1",
      ]
    `);
  });

  test('(ab)(xy - yz)', () => {
    const ast = parse('(ab)(xy - yz)');

    const step = distribute(ast);

    expect(step.kind).toEqual(StepKind.Distribute);
    expect(print(step.after)).toMatchInlineSnapshot(`"abxy-abyz"`);
    expect(print(applySteps(ast, step.substeps))).toMatchInlineSnapshot(
      `"abxy-abyz"`,
    );

    expect(step.substeps.map((substep) => substep.kind)).toEqual([
      StepKind.SubtractionIsAddingInverse,
      StepKind.MultiplyEachTerm,
      StepKind.MultiplyMonomials,
      StepKind.MultiplyingNegativeByPositiveIsNegative,
      StepKind.AddingInverseIsSubtraction,
    ]);

    expect(printSubsteps(step)).toMatchInlineSnapshot(`
      [
        "-yz -> -yz",
        "(ab)(xy+-yz) -> (ab)(xy)+(ab)(-yz)",
        "(ab)(xy) -> abxy",
        "(ab)(-yz) -> -abyz",
        "-abyz -> -abyz",
      ]
    `);

    expect(printFullSubsteps(step)).toMatchInlineSnapshot(`
      [
        "(ab)(xy-yz)",
        "(ab)(xy+-yz)",
        "(ab)(xy)+(ab)(-yz)",
        "abxy+(ab)(-yz)",
        "abxy+-abyz",
        "abxy-abyz",
      ]
    `);
  });

  test('(-ab)(xy - yz)', () => {
    const ast = parse('(-ab)(xy - yz)');

    const step = distribute(ast);

    expect(step.kind).toEqual(StepKind.Distribute);
    expect(print(step.after)).toMatchInlineSnapshot(`"-abxy+abyz"`);
    expect(print(applySteps(ast, step.substeps))).toMatchInlineSnapshot(
      `"-abxy+abyz"`,
    );

    expect(step.substeps.map((substep) => substep.kind)).toEqual([
      StepKind.SubtractionIsAddingInverse,
      StepKind.MultiplyEachTerm,
      StepKind.MultiplyingNegativeByPositiveIsNegative,
      StepKind.MultiplyingTwoNegativesIsPositive,
    ]);
  });

  // `distribute` only performs one distribution at a time
  test('3(x + 1) + 4(x - 1) -> 3x + 3 + 4(x - 1)', () => {
    const ast = parse('3(x + 1) + 4(x - 1)');

    const step = distribute(ast);

    expect(step.kind).toEqual(StepKind.Distribute);
    expect(print(step.after)).toMatchInlineSnapshot(`"3x+3+4(x-1)"`);
    expect(print(applySteps(ast, step.substeps))).toMatchInlineSnapshot(
      `"3x+3+4(x-1)"`,
    );

    expect(step.substeps.map((substep) => substep.kind)).toEqual([
      StepKind.MultiplyEachTerm,
      StepKind.MultiplyMonomials,
    ]);

    expect(printFullSubsteps(step)).toMatchInlineSnapshot(`
      [
        "3(x+1)+4(x-1)",
        "3x+(3)(1)+4(x-1)",
        "3x+3+4(x-1)",
      ]
    `);
  });

  test('x(x + 1) -> xx + x', () => {
    const ast = parse('x(x + 1)');

    const step = distribute(ast);

    expect(step.kind).toEqual(StepKind.Distribute);
    expect(print(step.after)).toMatchInlineSnapshot(`"xx+x"`);
    expect(print(applySteps(ast, step.substeps))).toMatchInlineSnapshot(
      `"xx+x"`,
    );

    expect(step.substeps.map((substep) => substep.kind)).toEqual([
      StepKind.MultiplyEachTerm,
      StepKind.MultiplyMonomials,
    ]);

    expect(printFullSubsteps(step)).toMatchInlineSnapshot(`
      [
        "x(x+1)",
        "xx+(x)(1)",
        "xx+x",
      ]
    `);
  });

  test('x(x - 1) -> xx - x', () => {
    const ast = parse('x(x - 1)');

    const step = distribute(ast);

    expect(step.kind).toEqual(StepKind.Distribute);
    expect(print(step.after)).toMatchInlineSnapshot(`"xx-x"`);
    expect(print(applySteps(ast, step.substeps))).toMatchInlineSnapshot(
      `"xx-x"`,
    );

    expect(step.substeps.map((substep) => substep.kind)).toEqual([
      StepKind.SubtractionIsAddingInverse,
      StepKind.MultiplyEachTerm,
      StepKind.MultiplyingNegativeByPositiveIsNegative,
      StepKind.AddingInverseIsSubtraction,
    ]);

    expect(printSubsteps(step)).toMatchInlineSnapshot(`
      [
        "-1 -> -1",
        "x(x+-1) -> xx+(x)(-1)",
        "(x)(-1) -> -x",
        "-x -> -x",
      ]
    `);

    expect(printFullSubsteps(step)).toMatchInlineSnapshot(`
      [
        "x(x-1)",
        "x(x+-1)",
        "xx+(x)(-1)",
        "xx+-x",
        "xx-x",
      ]
    `);
  });

  test('0 - (2x+5) -> 0 - 2x - 5', () => {
    const ast = parse('0 - (2x+5)');

    const step = distribute(ast);

    expect(step.kind).toEqual(StepKind.Distribute);
    expect(print(step.after)).toMatchInlineSnapshot(`"0-2x-5"`);
    expect(print(applySteps(ast, step.substeps))).toMatchInlineSnapshot(
      `"0-2x-5"`,
    );

    expect(step.substeps.map((substep) => substep.kind)).toEqual([
      StepKind.NegationIsMultiplyingByNegativeOne,
      StepKind.MultiplyEachTerm,
      StepKind.MultiplyingNegativeByPositiveIsNegative,
      StepKind.MultiplyingNegativeByPositiveIsNegative,
      StepKind.AddingInverseIsSubtraction,
      StepKind.AddingInverseIsSubtraction,
    ]);

    expect(printSubsteps(step)).toMatchInlineSnapshot(`
      [
        "-(2x+5) -> -1(2x+5)",
        "-1(2x+5) -> (-1)(2x)+(-1)(5)",
        "(-1)(2x) -> -2x",
        "(-1)(5) -> -5",
        "-2x -> -2x",
        "-5 -> -5",
      ]
    `);

    expect(printFullSubsteps(step)).toMatchInlineSnapshot(`
      [
        "0-(2x+5)",
        "0+-1(2x+5)",
        "0+(-1)(2x)+(-1)(5)",
        "0+-2x+(-1)(5)",
        "0+-2x+-5",
        "0-2x+-5",
        "0-2x-5",
      ]
    `);
  });

  test('-(2x+5) -> -2x - 5', () => {
    const ast = parse('-(2x+5)');

    const step = distribute(ast);

    expect(step.kind).toEqual(StepKind.Distribute);
    expect(print(step.after)).toMatchInlineSnapshot(`"-2x-5"`);
    expect(print(applySteps(ast, step.substeps))).toMatchInlineSnapshot(
      `"-2x-5"`,
    );

    expect(step.substeps.map((substep) => substep.kind)).toEqual([
      StepKind.NegationIsMultiplyingByNegativeOne,
      StepKind.MultiplyEachTerm,
      StepKind.MultiplyingNegativeByPositiveIsNegative,
      StepKind.MultiplyingNegativeByPositiveIsNegative,
      StepKind.AddingInverseIsSubtraction,
    ]);

    expect(printSubsteps(step)).toMatchInlineSnapshot(`
      [
        "-(2x+5) -> -1(2x+5)",
        "-1(2x+5) -> (-1)(2x)+(-1)(5)",
        "(-1)(2x) -> -2x",
        "(-1)(5) -> -5",
        "-5 -> -5",
      ]
    `);

    expect(printFullSubsteps(step)).toMatchInlineSnapshot(`
      [
        "-(2x+5)",
        "-1(2x+5)",
        "(-1)(2x)+(-1)(5)",
        "-2x+(-1)(5)",
        "-2x+-5",
        "-2x-5",
      ]
    `);
  });

  describe('products of three or more factors', () => {
    test('2(x)(2x - 5) -> 4xx - 10x', () => {
      const ast = parse('2(x)(2x - 5)');

      const step = distribute(ast);

      expect(step.kind).toEqual(StepKind.Distribute);
      expect(printFullSubsteps(step)).toMatchInlineSnapshot(`
        [
          "2x(2x-5)",
          "2x(2x+-5)",
          "(2x)(2x)+(2x)(-5)",
          "4xx+(2x)(-5)",
          "4xx+-10x",
          "4xx-10x",
        ]
      `);
      expect(print(applySteps(ast, step.substeps))).toEqual(print(step.after));
    });

    test('1 + 2(x)(x + 3) -> 1 + 2xx + 6x', () => {
      const ast = parse('1 + 2(x)(x + 3)');

      const step = distribute(ast);

      expect(print(step.after)).toMatchInlineSnapshot(`"1+2xx+6x"`);
      expect(print(applySteps(ast, step.substeps))).toEqual(print(step.after));
    });

    test('2(x + 1)(x + 3) multiplies the two sums first', () => {
      const ast = parse('2(x + 1)(x + 3)');

      const step = distribute(ast);

      expect(step.kind).toEqual(StepKind.Distribute);
      expect(printFullSubsteps(step)).toMatchInlineSnapshot(`
        [
          "2(x+1)(x+3)",
          "2(x(x+3)+1(x+3))",
          "2(x(x+3)+x+3)",
        ]
      `);
    });

    test('(x - 1)(x + 2)(x + 3) multiplies the first two sums first', () => {
      const ast = parse('(x - 1)(x + 2)(x + 3)');

      const step = distribute(ast);

      expect(printFullSubsteps(step)).toMatchInlineSnapshot(`
        [
          "(x-1)(x+2)(x+3)",
          "(x+-1)(x+2)(x+3)",
          "(x(x+2)+-1(x+2))(x+3)",
          "(x(x+2)+-(x+2))(x+3)",
          "(x(x+2)-(x+2))(x+3)",
        ]
      `);
    });

    test('a product that other rules still have to tidy is left alone', () => {
      // A number that isn't the first factor, a fraction, or a repeated
      // factor is tidied first, because multiplying monomials expects the
      // number to come first.
      expect(applyRule(_distribute, parse('(x)(x + 1)(2)'))).toBeUndefined();
      expect(
        applyRule(_distribute, parse('2(x + 1)(x + 3)\\frac{1}{2}')),
      ).toBeUndefined();
      expect(applyRule(_distribute, parse('(x)(x)(x + 1)'))).toBeUndefined();
    });
  });
});
