import * as Editor from '@math-blocks/editor';
import * as Semantic from '@math-blocks/semantic';
import * as Solver from '@math-blocks/solver';
import * as Tex from '@math-blocks/tex';

import { describeStep } from '../step-description';

const parse = (tex: string): Semantic.types.Node =>
  Editor.parse(Tex.parse(tex));

// The description of each 'evaluate addition' step in simplifying `tex`.
const evaluateAdditionTexts = (tex: string): unknown[] => {
  const result = Solver.solveProblem({
    type: 'SimplifyExpression',
    expression: parse(tex),
  });
  if (!result || Solver.isGaveUp(result)) {
    throw new Error('no solution');
  }
  const walk = (steps: readonly Solver.Step[]): Solver.Step[] =>
    steps.flatMap((step) => [step, ...walk(step.substeps)]);
  return walk(result.steps)
    .filter((step) => step.kind === Solver.StepKind.EvaluateAddition)
    .map((step) => describeStep(step, step.after));
};

describe('describeStep', () => {
  test('evaluate addition reads as subtraction when every number after the first is subtracted', () => {
    // Adding the numbers, then dropping the zero they add up to, is one
    // 'evaluate addition' step with two substeps: adding the numbers, which
    // is also 'evaluate addition', and dropping the zero.
    // `evaluateAdditionTexts` lists only the 'evaluate addition' steps, so
    // the outer step and its first substep are both here, and the zero
    // isn't.
    expect(evaluateAdditionTexts('2x + 3 - 3')).toEqual([
      'Subtract the numbers',
      'Subtract the numbers',
    ]);
    expect(evaluateAdditionTexts('x - 4 - 3')).toEqual([
      'Subtract the numbers',
    ]);
    expect(evaluateAdditionTexts('-4 - 3')).toEqual(['Subtract the numbers']);
  });

  test('evaluate addition reads as adding when nothing is subtracted', () => {
    expect(evaluateAdditionTexts('x + 4 + 3')).toEqual(['Add the numbers']);
    // Adding a negative is still adding.
    expect(evaluateAdditionTexts('x + 4 + -3')).toEqual(['Add the numbers']);
  });

  test('evaluate addition reads as both when some numbers are subtracted', () => {
    expect(evaluateAdditionTexts('x + 5 - 2 + 1')).toEqual([
      'Add and subtract the numbers',
    ]);
  });

  test.each([
    [{ decimalPlaces: 2 }, 'Round to 2 decimal places'],
    [{ decimalPlaces: 1 }, 'Round to 1 decimal place'],
    [{ decimalPlaces: 0 }, 'Round to a whole number'],
    [{ significantFigures: 3 }, 'Round to 3 significant figures'],
  ] as const)('rounding to %j reads %s', (precision, text) => {
    const result = Solver.solveProblem({
      type: 'SimplifyExpression',
      expression: parse('\\sqrt{2}'),
      answerForm: { form: 'approximate', precision },
    });
    if (!result || Solver.isGaveUp(result)) {
      throw new Error('no solution');
    }
    const [step] = result.steps;
    expect(describeStep(step, step.after)).toBe(text);
  });
});
