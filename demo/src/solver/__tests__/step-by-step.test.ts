import * as Editor from '@math-blocks/editor';
import type * as Semantic from '@math-blocks/semantic';
import * as Solver from '@math-blocks/solver';
import * as Tex from '@math-blocks/tex';

import { buildSolution } from '../solution-lines';
import type { StepView } from '../solution-lines';
import {
  lastStopIn,
  nextPosition,
  precedes,
  previousPosition,
  progressAt,
  revealFor,
  revealState,
  stepToSkip,
  stopFor,
  walkSteps,
} from '../step-by-step';

// 3x − y = 6, x + 2y = −1: five steps. Step 1 has 2 substeps, step 3 has 3
// and step 3.2 has substeps of its own.
const systemSteps = (): readonly StepView[] => {
  const given = Editor.parse(Tex.parse('3x − y = 6, x + 2y = −1'));
  const result = Solver.solveProblem({
    type: 'SolveSystemOfEquations',
    equations: given as Semantic.types.Sequence,
  });
  if (!result || Solver.isGaveUp(result)) {
    throw new Error('no solution');
  }
  return buildSolution(given, result.steps).steps;
};

describe('walkSteps', () => {
  test('a collapsed step is one stop', () => {
    expect(walkSteps(systemSteps(), new Set())).toEqual([
      '1',
      '2',
      '3',
      '4',
      '5',
    ]);
  });

  test("an expanded step's substeps take its place", () => {
    expect(walkSteps(systemSteps(), new Set(['3', '3.2']))).toEqual([
      '1',
      '2',
      '3.1',
      '3.2.1',
      '3.2.2',
      '3.3',
      '4',
      '5',
    ]);
  });
});

describe('precedes', () => {
  test('compares step numbers part by part', () => {
    expect(precedes('2', '3.1')).toBe(true);
    expect(precedes('2.4', '3.1')).toBe(true);
    expect(precedes('9', '10')).toBe(true);
    expect(precedes('3.1', '3.2')).toBe(true);
    expect(precedes('3.2', '3.1')).toBe(false);
  });

  test("a step doesn't precede the steps it contains, or itself", () => {
    expect(precedes('3', '3.1')).toBe(false);
    expect(precedes('3.1', '3')).toBe(false);
    expect(precedes('3', '3')).toBe(false);
  });
});

describe('stopFor', () => {
  const walk = ['1', '2', '3.1', '3.2', '4'];

  test('a stop is its own stop', () => {
    expect(stopFor(walk, '3.2')).toBe('3.2');
  });

  test('a substep of a collapsed step stops at that step', () => {
    expect(stopFor(walk, '2.3')).toBe('2');
  });

  test('an expanded step stops at its first substep', () => {
    expect(stopFor(walk, '3')).toBe('3.1');
  });

  test('anything else starts at the first step', () => {
    expect(stopFor(walk, null)).toBe('1');
    expect(stopFor(walk, '7')).toBe('1');
    expect(stopFor([], '1')).toBe(null);
  });
});

describe('moving through the stops', () => {
  const walk = ['1', '2', '3.1', '3.2', '4'];

  test('Next goes past the last step to the answer, and stays there', () => {
    expect(nextPosition(walk, '2')).toBe('3.1');
    expect(nextPosition(walk, '4')).toBe(null);
    expect(nextPosition(walk, null)).toBe(null);
  });

  test('Back goes from the answer to the last step, and stays on the first', () => {
    expect(previousPosition(walk, null)).toBe('4');
    expect(previousPosition(walk, '3.1')).toBe('2');
    expect(previousPosition(walk, '1')).toBe('1');
  });

  test('the last stop in a step', () => {
    expect(lastStopIn(walk, '3')).toBe('3.2');
    expect(lastStopIn(walk, '2')).toBe(null);
  });

  test('Skip goes to the end of the innermost step with stops left', () => {
    const nested = ['1', '3.1', '3.2.1', '3.2.2', '3.3', '4'];
    expect(stepToSkip(nested, '3.2.1')).toBe('3.2');
    // At the end of 3.2, skipping goes to the end of 3 instead.
    expect(stepToSkip(nested, '3.2.2')).toBe('3');
    // At the end of 3, or on a top-level step, it skips to the answer.
    expect(stepToSkip(nested, '3.3')).toBe(null);
    expect(stepToSkip(nested, '1')).toBe(null);
    expect(stepToSkip(nested, null)).toBe(null);
  });
});

describe('revealState', () => {
  const walk = ['1', '2', '3.1', '3.2', '4'];

  test('inside an expanded step', () => {
    const reveal = revealFor(walk, '3.2');
    expect(reveal.previous).toBe('3.1');
    expect(
      ['1', '2', '3', '3.1', '3.2', '3.3', '4'].map((num) =>
        revealState(num, reveal),
      ),
    ).toEqual([
      'earlier',
      'earlier',
      'containing',
      'previous',
      'current',
      'hidden',
      'hidden',
    ]);
  });

  test("on the first step, the step before it is the given problem's", () => {
    expect(revealFor(walk, '1').previous).toBe(null);
  });

  test('every step shows with the answer', () => {
    const reveal = revealFor(walk, null);
    expect(revealState('4', reveal)).toBe('shown');
    expect(revealState('3.1', reveal)).toBe('shown');
  });
});

describe('progressAt', () => {
  test('a top-level step', () => {
    const steps = systemSteps();
    const walk = walkSteps(steps, new Set());
    const progress = progressAt(steps, walk, '2');
    expect([progress.label, progress.detail]).toEqual(['Step 2', 'of 5']);
    expect(progress.segments.map((segment) => segment.reached)).toEqual([
      true,
      true,
      false,
      false,
      false,
    ]);
  });

  test("a substep counts within its step, and the step's segment splits", () => {
    const steps = systemSteps();
    const walk = walkSteps(steps, new Set(['3']));
    const progress = progressAt(steps, walk, '3.1');
    expect([progress.label, progress.detail]).toEqual([
      'Step 3',
      'of 5 · substep 1 of 3',
    ]);
    expect(progress.segments[2].stops).toEqual([true, false, false]);
  });

  test('a substep inside an expanded substep counts within its own step', () => {
    const steps = systemSteps();
    const walk = walkSteps(steps, new Set(['3', '3.2']));
    const progress = progressAt(steps, walk, '3.2.1');
    expect(progress.detail).toBe('of 5 · substep 1 of 2');
    // The top-level step's segment has one stop for each of its stops.
    expect(progress.segments[2].stops).toEqual([true, true, false, false]);
  });

  test('done', () => {
    const steps = systemSteps();
    const progress = progressAt(steps, walkSteps(steps, new Set()), null);
    expect(progress.label).toBe('Done');
    expect(progress.segments.every((segment) => segment.reached)).toBe(true);
  });
});
