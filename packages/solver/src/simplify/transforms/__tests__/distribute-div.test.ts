import { types, util } from '@math-blocks/semantic';

import { applyRule, parse, print } from '../../../test-util';
import { StepKind, type DraftStep } from '../../../types';

import { distributeDiv as _distributeDiv } from '../distribute-div';

const distributeDiv = (node: types.Node): DraftStep => {
  if (!util.isNumeric(node)) {
    throw new Error('node is not a NumericNode');
  }
  const result = applyRule(_distributeDiv, node);
  if (!result) {
    throw new Error('no step returned');
  }
  return result;
};

describe('distribute division', () => {
  test('\\frac{a+b}{c}', () => {
    const ast = parse('\\frac{a+b}{c}');

    const step = distributeDiv(ast);

    expect(step.kind).toEqual(StepKind.DistributeDivision);
    expect(print(step.after)).toMatchInlineSnapshot(
      `"\\frac{a}{c}+\\frac{b}{c}"`,
    );
    expect(step.substeps).toHaveLength(0);
  });

  test('\\frac{a-b}{c}', () => {
    const ast = parse('\\frac{a-b}{c}');

    const step = distributeDiv(ast);

    expect(step.kind).toEqual(StepKind.DistributeDivision);
    expect(print(step.after)).toMatchInlineSnapshot(
      `"\\frac{a}{c}-\\frac{b}{c}"`,
    );
    expect(step.substeps).toHaveLength(0);
  });

  test('\\frac{a+b}{-c}', () => {
    const ast = parse('\\frac{a+b}{-c}');

    const step = distributeDiv(ast);

    expect(step.kind).toEqual(StepKind.DistributeDivision);
    expect(print(step.after)).toMatchInlineSnapshot(
      `"-\\frac{a}{c}-\\frac{b}{c}"`,
    );
    expect(
      step.substeps.map((substep) => [
        substep.kind,
        print(substep.before),
        print(substep.after),
      ]),
    ).toMatchInlineSnapshot(`
      [
        [
          "divide-each-term",
          "\\frac{a+b}{-c}",
          "\\frac{a}{-c}+\\frac{b}{-c}",
        ],
        [
          "dividing-positive-by-negative-is-negative",
          "\\frac{a}{-c}",
          "-\\frac{a}{c}",
        ],
        [
          "dividing-positive-by-negative-is-negative",
          "\\frac{b}{-c}",
          "-\\frac{b}{c}",
        ],
      ]
    `);
  });

  test('\\frac{a-b}{-c}', () => {
    const ast = parse('\\frac{a-b}{-c}');

    const step = distributeDiv(ast);

    expect(step.kind).toEqual(StepKind.DistributeDivision);
    expect(print(step.after)).toMatchInlineSnapshot(
      `"-\\frac{a}{c}+\\frac{b}{c}"`,
    );
    expect(
      step.substeps.map((substep) => [
        substep.kind,
        print(substep.before),
        print(substep.after),
      ]),
    ).toMatchInlineSnapshot(`
      [
        [
          "divide-each-term",
          "\\frac{a-b}{-c}",
          "\\frac{a}{-c}-\\frac{b}{-c}",
        ],
        [
          "dividing-positive-by-negative-is-negative",
          "\\frac{a}{-c}",
          "-\\frac{a}{c}",
        ],
        [
          "dividing-two-negatives-is-positive",
          "-\\frac{b}{-c}",
          "\\frac{b}{c}",
        ],
      ]
    `);
  });
});
