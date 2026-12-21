import * as Editor from '@math-blocks/editor';
import type * as Semantic from '@math-blocks/semantic';
import * as Solver from '@math-blocks/solver';
import * as Tex from '@math-blocks/tex';

import {
  initialSolutionState,
  solutionReducer,
  walkOf,
} from '../solution-state';
import type { SolutionAction, SolutionState } from '../solution-state';

// 3x − y = 6, x + 2y = −1: five steps. Step 3 has 3 substeps, and step 3.2
// has substeps of its own.
const solved = (): SolutionAction => {
  const given = Editor.parse(Tex.parse('3x − y = 6, x + 2y = −1'));
  const result = Solver.solveProblem({
    type: 'SolveSystemOfEquations',
    equations: given as Semantic.types.Sequence,
  });
  if (!result || Solver.isGaveUp(result)) {
    throw new Error('no solution');
  }
  return {
    type: 'solved',
    given,
    steps: result.steps,
    answer: Editor.print(result.answer),
  };
};

const run = (...actions: SolutionAction[]): SolutionState =>
  actions.reduce(solutionReducer, initialSolutionState);

describe('solutionReducer', () => {
  test('solving shows every step collapsed, with Step by step at the start', () => {
    const state = run(
      solved(),
      { type: 'toggle', num: '3' },
      { type: 'next' },
      solved(),
    );
    expect(state.expanded.size).toBe(0);
    expect(state.position).toBe('1');
    expect(walkOf(state)).toEqual(['1', '2', '3', '4', '5']);
  });

  test('a failed solve keeps the old solution behind the error', () => {
    const state = run(solved(), { type: 'failed', error: 'Too complex' });
    expect(state.error).toBe('Too complex');
    expect(state.solution).not.toBe(null);
    expect(run(solved(), { type: 'failed', error: 'x' }, solved()).error).toBe(
      null,
    );
  });

  test('clearing takes the solution away', () => {
    const state = run(solved(), { type: 'cleared' });
    expect(state.solution).toBe(null);
    expect(state.answer).toBe(null);
  });

  test('expanding the current step moves into its first substep', () => {
    const state = run(
      solved(),
      { type: 'switchMode', mode: 'reveal', from: '3' },
      { type: 'toggle', num: '3' },
    );
    expect(state.position).toBe('3.1');
  });

  test('collapsing a step around the current step stops on that step', () => {
    const state = run(
      solved(),
      { type: 'toggle', num: '3' },
      { type: 'switchMode', mode: 'reveal', from: '3.2' },
      { type: 'collapseAll' },
    );
    expect(state.expanded.size).toBe(0);
    expect(state.position).toBe('3');
  });

  test("expanding steps once the answer is showing doesn't move off it", () => {
    const state = run(
      solved(),
      { type: 'switchMode', mode: 'reveal', from: '5' },
      { type: 'next' },
      { type: 'toggle', num: '3' },
    );
    expect(state.position).toBe(null);
  });

  test('Step by step starts where All steps was last touched', () => {
    const state = run(solved(), {
      type: 'switchMode',
      mode: 'reveal',
      from: '4',
    });
    expect(state.mode).toBe('reveal');
    expect(state.position).toBe('4');
    // With nothing touched, it starts at the first step.
    expect(
      run(solved(), { type: 'switchMode', mode: 'reveal', from: null })
        .position,
    ).toBe('1');
  });

  test('switching to the mode that is showing changes nothing', () => {
    const before = run(solved(), { type: 'next' });
    expect(
      solutionReducer(before, { type: 'switchMode', mode: 'all', from: '4' }),
    ).toBe(before);
  });

  test('Back and Next move through the stops, past the end to the answer', () => {
    const atEnd = run(
      solved(),
      { type: 'switchMode', mode: 'reveal', from: '5' },
      { type: 'next' },
    );
    expect(atEnd.position).toBe(null);
    expect(solutionReducer(atEnd, { type: 'back' }).position).toBe('5');
    expect(run(solved(), { type: 'back' }).position).toBe('1');
  });

  test('Skip goes to the end of the current step, or to the answer', () => {
    const inStep = run(
      solved(),
      { type: 'toggle', num: '3' },
      { type: 'switchMode', mode: 'reveal', from: '3.1' },
      { type: 'skip' },
    );
    expect(inStep.position).toBe('3.3');
    expect(solutionReducer(inStep, { type: 'skip' }).position).toBe(null);
  });

  test('Start over goes back to the first step', () => {
    const state = run(
      solved(),
      { type: 'switchMode', mode: 'reveal', from: '4' },
      { type: 'startOver' },
    );
    expect(state.position).toBe('1');
  });
});
