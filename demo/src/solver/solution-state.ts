import type * as Editor from '@math-blocks/editor';
import type * as Semantic from '@math-blocks/semantic';
import type * as Solver from '@math-blocks/solver';

import { buildSolution, toggleStep } from './solution-lines';
import type { Solution } from './solution-lines';
import {
  lastStopIn,
  nextPosition,
  previousPosition,
  stepToSkip,
  stopFor,
  walkSteps,
} from './step-by-step';
import type { Position } from './step-by-step';

/**
 * How the Solution card shows the solution: every step at once, or one step
 * at a time.
 */
export type Mode = 'all' | 'reveal';

/** What the Solver page shows below the Problem card. */
export type SolutionState = {
  readonly solution: Solution | null;
  readonly answer: Editor.types.CharRow | null;
  /** Why the last problem has no solution showing, if it doesn't. */
  readonly error: string | null;
  /** The numbers of the steps whose substeps are showing. */
  readonly expanded: ReadonlySet<string>;
  readonly mode: Mode;
  /** The step the Step by step view is on, or null once it shows the answer. */
  readonly position: Position;
};

export type SolutionAction =
  | {
      readonly type: 'solved';
      readonly given: Semantic.types.Node;
      readonly steps: readonly Solver.Step[];
      readonly answer: Editor.types.CharRow;
    }
  // The solution that's up stays, behind the error.
  | { readonly type: 'failed'; readonly error: string }
  | { readonly type: 'cleared' }
  | { readonly type: 'toggle'; readonly num: string }
  | { readonly type: 'collapseAll' }
  // `from` is where Step by step starts: the step last hovered over,
  // focused or expanded in the All steps view.
  | {
      readonly type: 'switchMode';
      readonly mode: Mode;
      readonly from: Position;
    }
  | { readonly type: 'back' }
  | { readonly type: 'next' }
  | { readonly type: 'skip' }
  | { readonly type: 'startOver' };

export const initialSolutionState: SolutionState = {
  solution: null,
  answer: null,
  error: null,
  expanded: new Set(),
  mode: 'all',
  position: null,
};

/** The stops of the Step by step view, from first to last. */
export const walkOf = ({
  solution,
  expanded,
}: Pick<SolutionState, 'solution' | 'expanded'>): readonly string[] =>
  solution ? walkSteps(solution.steps, expanded) : [];

// Expanding or collapsing steps changes the stops of the Step by step view.
// It stays on the same step: a step that's collapsed around it becomes the
// stop, and expanding the step it's on moves into its first substep.
const withExpanded = (
  state: SolutionState,
  expanded: ReadonlySet<string>,
): SolutionState => {
  const next = { ...state, expanded };
  return state.position == null
    ? next
    : { ...next, position: stopFor(walkOf(next), state.position) };
};

export const solutionReducer = (
  state: SolutionState,
  action: SolutionAction,
): SolutionState => {
  switch (action.type) {
    case 'solved': {
      const solution = buildSolution(action.given, action.steps);
      const expanded = new Set<string>();
      return {
        ...state,
        solution,
        answer: action.answer,
        error: null,
        expanded,
        position: walkSteps(solution.steps, expanded)[0] ?? null,
      };
    }
    case 'failed':
      return { ...state, error: action.error };
    case 'cleared':
      return { ...state, solution: null, answer: null, error: null };
    case 'toggle':
      return withExpanded(state, toggleStep(state.expanded, action.num));
    case 'collapseAll':
      return withExpanded(state, new Set());
    case 'switchMode':
      if (action.mode === state.mode) {
        return state;
      }
      // Switching to All steps keeps every step where it is.
      return action.mode === 'reveal'
        ? {
            ...state,
            mode: action.mode,
            position: stopFor(walkOf(state), action.from),
          }
        : { ...state, mode: action.mode };
    case 'back':
      return {
        ...state,
        position: previousPosition(walkOf(state), state.position),
      };
    case 'next':
      return {
        ...state,
        position: nextPosition(walkOf(state), state.position),
      };
    case 'skip': {
      const walk = walkOf(state);
      const step = stepToSkip(walk, state.position);
      return { ...state, position: step ? lastStopIn(walk, step) : null };
    }
    case 'startOver':
      return { ...state, position: walkOf(state)[0] ?? null };
  }
};
