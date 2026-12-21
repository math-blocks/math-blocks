import * as Semantic from '@math-blocks/semantic';

import { solveLinearStrategy } from '../../solve-linear/solve-linear';
import { getSimplifyStepsStrategy } from '../../simplify/simplify';
import { parse, print } from '../../test-util';
import { StepKind } from '../../types';

import { bothSidesMoves, type Explanation, explainStep } from '../combined';
import { diagnose } from '../diagnose';
import { MistakeKind } from '../mistakes';

const x = Semantic.builders.identifier('x');

// Each sequence as its rules and the expression after each.
const describeAll = (explanations: readonly Explanation[]): string[] =>
  explanations.map((explanation) =>
    explanation.moves
      .map((move) => `${move.rule}: ${print(move.node)}`)
      .join(' ; '),
  );

const explain = (
  before: string,
  after: string,
  options: Parameters<typeof explainStep>[2] = {},
): string[] => describeAll(explainStep(parse(before), parse(after), options));

describe('explainStep', () => {
  test('recognizes a step that combines two rules', () => {
    expect(explain('2(x + 1) + 3x', '5x + 2')).toEqual([
      'distribute: 2x+2+3x ; collect-like-terms: 5x+2',
    ]);
  });

  test('up to the order of terms', () => {
    expect(explain('2(x + 1) + 3x', '2 + 5x')).toEqual([
      'distribute: 2x+2+3x ; collect-like-terms: 5x+2',
    ]);
  });

  test('reports every sequence that reaches the step, shortest first', () => {
    // Moving the 3 and then simplifying each side, in either order.
    expect(explain('2x + 3 = 7', '2x = 4')).toEqual([
      'same-operation-on-both-sides: 2x+3-3=7-3 ; collect-like-terms: 2x=7-3 ; eval-add: 2x=4',
      'same-operation-on-both-sides: 2x+3-3=7-3 ; eval-add: 2x+3-3=4 ; collect-like-terms: 2x=4',
    ]);
  });

  test('a shorter sequence comes before a longer one', () => {
    const lengths = explainStep(parse('2x + 3x + 4 + 5'), parse('5x + 9')).map(
      (explanation) => explanation.moves.length,
    );
    expect(lengths).toEqual([...lengths].sort((a, b) => a - b));
    expect(lengths[0]).toEqual(1);
    expect(lengths.length).toBeGreaterThan(1);
  });

  test('stops at the depth limit', () => {
    expect(explain('2(x + 1) + 3x', '5x + 2', { maxDepth: 1 })).toEqual([]);
    expect(explain('2x + 3 = 7', '2x = 4', { maxDepth: 2 })).toEqual([]);
  });

  test('stops at the limit on expressions', () => {
    expect(explain('2x + 3 = 7', '2x = 4', { maxStates: 5 })).toEqual([]);
    // One expression is enough for a single step: the expressions it
    // reaches are compared, never tried.
    expect(
      explain('2(x + 1) + 3x', '2x + 2 + 3x', { maxStates: 1 }),
    ).not.toEqual([]);
    expect(explain('2(x + 1) + 3x', '5x + 2', { maxStates: 1 })).toEqual([]);
  });

  test('uses mistake rules only when asked', () => {
    expect(explain('3(x + 1) + 2x', '5x + 1')).toEqual([]);
    expect(explain('3(x + 1) + 2x', '5x + 1', { mistakes: true })).toEqual([
      'distribute-to-first-term-only: 3x+1+2x ; collect-like-terms: 5x+1',
    ]);
  });

  test('counts the mistakes in each sequence', () => {
    const [explanation] = explainStep(parse('3(x + 1) + 2x'), parse('5x + 1'), {
      mistakes: true,
    });
    expect(explanation.mistakes).toEqual(1);
  });
});

describe('bothSidesMoves', () => {
  test('adds the opposite of each term, divides by a lone coefficient, and multiplies by a denominator', () => {
    const steps = [...bothSidesMoves(parse('2x = \\frac{x}{3} + 1'))];
    expect(steps.map((step) => print(step.after))).toEqual([
      '2x-2x=\\frac{x}{3}+1-2x',
      '\\frac{2x}{2}=\\frac{\\frac{x}{3}+1}{2}',
      '2x-\\frac{x}{3}=\\frac{x}{3}+1-\\frac{x}{3}',
      '2x-1=\\frac{x}{3}+1-1',
      '2x*3=(\\frac{x}{3}+1)*3',
    ]);
  });

  test('does nothing to an expression', () => {
    expect([...bothSidesMoves(parse('2x + 1'))]).toEqual([]);
  });
});

describe('diagnosing combined steps', () => {
  const simplify = getSimplifyStepsStrategy();
  const linear = solveLinearStrategy(x);

  test('a valid step the search cannot explain is still accepted', () => {
    // `x + x` isn't something any rule writes.
    expect(diagnose(parse('x = 2'), parse('x + x = 4'), linear)).toEqual({
      kind: 'unrecognized',
      validity: 'valid',
    });
  });

  test('a combined step beyond the depth limit is still accepted', () => {
    expect(
      diagnose(parse('2(x + 1) + 3x'), parse('5x + 2'), simplify, {
        search: { maxDepth: 1 },
      }),
    ).toEqual({ kind: 'unrecognized', validity: 'valid' });
  });

  test('a combined step', () => {
    const diagnosis = diagnose(
      parse('2(x + 1) + 3x'),
      parse('5x + 2'),
      simplify,
    );
    expect(diagnosis.kind).toEqual('combined');
    if (diagnosis.kind === 'combined') {
      expect(describeAll(diagnosis.sequences)).toEqual([
        'distribute: 2x+2+3x ; collect-like-terms: 5x+2',
      ]);
      expect(diagnosis.sequences[0].moves[0].step).toMatchObject({
        kind: StepKind.Distribute,
      });
    }
  });

  test('an invalid combined step is explained by a sequence with a mistake', () => {
    const diagnosis = diagnose(
      parse('3(x + 1) + 2x'),
      parse('5x + 1'),
      simplify,
    );
    expect(diagnosis.kind).toEqual('mistake');
    if (diagnosis.kind === 'mistake') {
      expect(diagnosis.step.mistake).toEqual(
        MistakeKind.DistributedToFirstTermOnly,
      );
      expect(describeAll(diagnosis.sequences)).toEqual([
        'distribute-to-first-term-only: 3x+1+2x ; collect-like-terms: 5x+1',
      ]);
    }
  });

  test('dividing only one term, after dividing both sides', () => {
    const diagnosis = diagnose(parse('2x + 4 = 6'), parse('x + 4 = 3'), linear);
    expect(diagnosis.kind).toEqual('mistake');
    if (diagnosis.kind === 'mistake') {
      expect(diagnosis.step.mistake).toEqual(MistakeKind.DividedOnlyOneTerm);
      // The mistake on its own is the most likely explanation.
      expect(diagnosis.sequences[0].moves).toHaveLength(1);
    }
  });

  test('a single mistake is a sequence of one', () => {
    const diagnosis = diagnose(parse('x + 3 = 5'), parse('x = 5 + 3'), linear);
    expect(diagnosis.kind).toEqual('mistake');
    if (diagnosis.kind === 'mistake') {
      expect(diagnosis.sequences[0].moves.map((move) => move.rule)).toEqual([
        'move-term-without-changing-sign',
      ]);
    }
  });
});
