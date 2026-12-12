import * as Semantic from '@math-blocks/semantic';

import { getSimplifyStepsStrategy } from '../../simplify/simplify';
import { solveLinearStrategy } from '../../solve-linear/solve-linear';
import { parse, print } from '../../test-util';
import { StepKind } from '../../types';

import {
  checkValidity,
  type Diagnosis,
  diagnose,
  diagnoseSteps,
} from '../diagnose';
import { MistakeKind } from '../mistakes';

const x = Semantic.builders.identifier('x');
const linear = solveLinearStrategy(x);
const simplify = getSimplifyStepsStrategy();

// The diagnosis, in a form that's easy to compare.
const summary = (diagnosis: Diagnosis): string => {
  switch (diagnosis.kind) {
    case 'expected':
      return diagnosis.substep
        ? `expected: part of ${diagnosis.step.step.kind} (${diagnosis.substep.kind})`
        : `expected: ${diagnosis.step.step.kind}`;
    case 'detour':
      return `detour: ${diagnosis.step.rule} (${diagnosis.step.step.kind})`;
    case 'mistake':
      return `mistake: ${diagnosis.step.mistake}`;
    default:
      return diagnosis.kind;
  }
};

const check = (before: string, after: string, strategy = linear): string =>
  summary(diagnose(parse(before), parse(after), strategy));

describe('checkValidity', () => {
  test.each([
    ['2x + 3x', '5x', 'valid'],
    ['2x + 3x', '6x', 'invalid'],
    ['\\frac{x}{x}', '1', 'different-domain'],
    ['2x + 3 = 7', '2x = 4', 'valid'],
    ['2x + 3 = 7', '2x = 10', 'invalid'],
    ['x + 1 = 3', 'x(x + 1) = 3x', 'invalid'],
    ['2x + 3 > 7', '2x > 4', 'unknown'],
    ['2x + 3 = 7', '2x + 3', 'invalid'],
    ['\\sqrt{x} + \\sqrt{x}', '2\\sqrt{x}', 'unknown'],
  ])('%s -> %s is %s', (before, after, validity) => {
    expect(checkValidity(parse(before), parse(after))).toEqual(validity);
  });
});

describe('diagnose', () => {
  describe('expected steps', () => {
    test('the step the strategy takes', () => {
      expect(check('2(x + 1) + 3x', '2x + 2 + 3x', simplify)).toEqual(
        `expected: ${StepKind.Distribute}`,
      );
      expect(check('2x + 3 = 7', '2x = 4')).toEqual(
        `expected: ${StepKind.MoveTermsToOneSide}`,
      );
    });

    test('up to the order of terms', () => {
      expect(check('2(x + 1) + 3x', '3x + 2 + 2x', simplify)).toEqual(
        `expected: ${StepKind.Distribute}`,
      );
    });

    test('a micro-step: the first substep of distributing', () => {
      // The example from the issue: the solver's next step is "distribute",
      // and its first substep multiplies each term.
      expect(
        check('(x + 1)x + 3(x + 1)', '(x)(x) + (1)(x) + 3(x + 1)', simplify),
      ).toEqual(
        `expected: part of ${StepKind.Distribute} (${StepKind.MultiplyEachTerm})`,
      );
    });

    test('a micro-step of a phase: subtracting from both sides', () => {
      expect(check('2x + 3 = 7', '2x + 3 - 3 = 7 - 3')).toEqual(
        `expected: part of ${StepKind.MoveTermsToOneSide} (${StepKind.DoSameOperationToBothSides})`,
      );
    });

    test('a micro-step of a phase: simplifying one side', () => {
      expect(check('2x + 3 - 3 = 7 - 3', '2x = 7 - 3')).toEqual(
        `expected: part of ${StepKind.SimplifyBothSides} (${StepKind.SimplifyLeftHandSide})`,
      );
    });
  });

  describe('detours', () => {
    test('adding the same expression to both sides', () => {
      // No strategy suggests this, but it's valid.
      expect(check('2x + 3 = 7', '2x + 3 + 5x = 7 + 5x')).toEqual(
        `detour: same-operation-on-both-sides (${StepKind.DoSameOperationToBothSides})`,
      );
    });

    test('multiplying both sides by a number the strategy would not', () => {
      expect(check('2x = 6', '2x \\cdot 3 = 6 \\cdot 3')).toEqual(
        `detour: same-operation-on-both-sides (${StepKind.DoSameOperationToBothSides})`,
      );
    });

    test('subtracting the same expression from both sides', () => {
      expect(check('2x + 3 = 7', '2x + 3 - 5x = 7 - 5x')).toEqual(
        `detour: same-operation-on-both-sides (${StepKind.DoSameOperationToBothSides})`,
      );
    });

    test('dividing both sides by a number the strategy would not', () => {
      expect(check('2x = 6', '\\frac{2x}{5} = \\frac{6}{5}')).toEqual(
        `detour: same-operation-on-both-sides (${StepKind.DoSameOperationToBothSides})`,
      );
    });

    test('a rule the strategy would take somewhere else first', () => {
      // The strategy evaluates `2 \cdot 3` first.
      expect(
        check('2 \\cdot 3 + 4 \\cdot 5', '2 \\cdot 3 + 20', simplify),
      ).toEqual(`detour: eval-mul (${StepKind.EvaluateMultiplication})`);
    });
  });

  test('a valid step that combines several is accepted but unrecognized', () => {
    const diagnosis = diagnose(parse('2x + 3 = 7'), parse('x = 2'), linear);
    expect(diagnosis).toEqual({ kind: 'unrecognized', validity: 'valid' });
  });

  test('a step the checks cannot decide is accepted', () => {
    const diagnosis = diagnose(parse('2x + 3 > 7'), parse('x > 2'), linear);
    expect(diagnosis.validity).toEqual('unknown');
    expect(diagnosis.kind).toEqual('unrecognized');
  });

  describe('wrong steps', () => {
    test('a mistake rule explains the step', () => {
      expect(check('x + 3 = 5', 'x = 5 + 3')).toEqual(
        `mistake: ${MistakeKind.MovedTermWithoutChangingSign}`,
      );
      expect(check('2(x + 1) + 3x', '2x + 1 + 3x', simplify)).toEqual(
        `mistake: ${MistakeKind.DistributedToFirstTermOnly}`,
      );
      expect(check('(x + 1)^2', 'x^2 + 1^2', simplify)).toEqual(
        `mistake: ${MistakeKind.RaisedEachTermToPower}`,
      );
    });

    test('multiplying both sides by x only looks harmless', () => {
      // It adds the solution x = 0.
      expect(check('x + 1 = 3', 'x(x + 1) = 3x')).toEqual('invalid');
    });

    test('dividing both sides by x loses a solution', () => {
      expect(check('x^2 = 2x', 'x = 2')).toEqual('invalid');
    });

    test('no mistake rule explains the step', () => {
      expect(check('2x + 3 = 7', '2x = 5')).toEqual('invalid');
    });

    test('a step that matches a rule is still rejected if it is wrong', () => {
      // `3x = 6 -> x = 6 - 3` looks like moving a term, but it's wrong.
      expect(check('3x = 6', 'x = 3 + 1')).toEqual('invalid');
    });
  });
});

describe('diagnoseSteps', () => {
  const run = (start: string, steps: readonly string[]): string[] =>
    diagnoseSteps(parse(start), steps.map(parse), linear).map(summary);

  test('a sequence that follows the strategy', () => {
    expect(run('2x + 3 = 7', ['2x = 4', 'x = 2'])).toEqual([
      `expected: ${StepKind.MoveTermsToOneSide}`,
      `expected: ${StepKind.IsolateVariable}`,
    ]);
  });

  test('a sequence of micro-steps', () => {
    expect(
      run('2x + 3 = 7', ['2x + 3 - 3 = 7 - 3', '2x = 4', 'x = 2']),
    ).toEqual([
      `expected: part of ${StepKind.MoveTermsToOneSide} (${StepKind.DoSameOperationToBothSides})`,
      `expected: ${StepKind.SimplifyBothSides}`,
      `expected: ${StepKind.IsolateVariable}`,
    ]);
  });

  test('leaving the strategy partway with a valid step', () => {
    expect(
      run('2x + 3 = 7', [
        '2x = 4',
        '2x \\cdot 3 = 4 \\cdot 3',
        '6x = 12',
        'x = 2',
      ]),
    ).toEqual([
      `expected: ${StepKind.MoveTermsToOneSide}`,
      `detour: same-operation-on-both-sides (${StepKind.DoSameOperationToBothSides})`,
      // From the student's own equation, the strategy simplifies both sides.
      `expected: ${StepKind.SimplifyBothSides}`,
      `expected: ${StepKind.IsolateVariable}`,
    ]);
  });

  test('after a detour, the next expected step comes from the student', () => {
    // From `2x + 3 = 7` the strategy moves the 3. After the detour it
    // simplifies the student's equation instead.
    expect(run('2x + 3 = 7', ['2x + 3 + 1 = 7 + 1', '2x + 4 = 8'])).toEqual([
      `detour: same-operation-on-both-sides (${StepKind.DoSameOperationToBothSides})`,
      `expected: ${StepKind.SimplifyBothSides}`,
    ]);
  });

  test('a sequence with a wrong step', () => {
    expect(run('x + 3 = 5', ['x = 5 + 3', 'x = 8'])).toEqual([
      `mistake: ${MistakeKind.MovedTermWithoutChangingSign}`,
      // The next step is checked against the student's own equation.
      `expected: ${StepKind.SimplifyRightHandSide}`,
    ]);
  });

  test('keeps the phase after a step of the strategy', () => {
    // After moving the terms, `x = 2` is the next phase, not a combined step.
    const diagnoses = diagnoseSteps(
      parse('2x + 3 = 7'),
      [parse('2x = 4'), parse('x = 2')],
      linear,
    );
    const last = diagnoses[1];
    expect(last.kind).toEqual('expected');
    if (last.kind === 'expected') {
      expect(print(last.step.node)).toEqual('x=2');
    }
  });
});
