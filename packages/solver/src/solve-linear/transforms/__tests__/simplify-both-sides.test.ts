import { types } from '@math-blocks/semantic';

import { parse, print } from '../../../test-util';
import { StepKind, type DraftStep } from '../../../types';

import { simplifyBothSidesStep as simplifyBothSides } from '../simplify-both-sides';

const parseNumRel = (input: string): types.NumericRelation => {
  return parse(input) as types.NumericRelation;
};

const simplify = (node: types.NumericRelation): DraftStep => {
  const result = simplifyBothSides(node);
  if (!result) {
    throw new Error('no step returned');
  }
  return result;
};

describe('simplify both sides', () => {
  test('2x+5-5=10-5', () => {
    const before = parseNumRel('2x+5-5=10-5');

    const step = simplify(before);

    expect(print(step.after)).toMatchInlineSnapshot(`"2x=5"`);
  });

  test('a step for each side when both change', () => {
    const step = simplify(parseNumRel('2x+5-5=10-5'));

    expect(step.kind).toEqual(StepKind.SimplifyBothSides);
    expect(step.substeps.map((substep) => substep.kind)).toEqual([
      StepKind.SimplifyLeftHandSide,
      StepKind.SimplifyRightHandSide,
    ]);
  });

  test("the changed side's step when only one side changes", () => {
    const before = parseNumRel('x=10-5');

    const step = simplify(before);

    expect(step.kind).toEqual(StepKind.SimplifyRightHandSide);
    expect(step.before).toBe(before);
    expect(print(step.after)).toEqual('x=5');
  });

  test('nothing when neither side changes', () => {
    expect(simplifyBothSides(parseNumRel('x=5'))).toBeUndefined();
  });
});
