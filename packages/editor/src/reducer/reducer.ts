import { UnreachableCaseError, getId } from '@math-blocks/core';

import * as builders from '../char/builders';

import { moveLeft } from './reducers/move-left';
import { moveRight } from './reducers/move-right';
import { backspace } from './reducers/backspace';
import { deleteForward } from './reducers/delete-forward';
import { frac } from './reducers/frac';
import { matrix } from './reducers/matrix';
import { moveVertically } from './reducers/move-vertically';
import { parens } from './reducers/parens';
import { cancel } from './reducers/cancel';
import { subsup } from './reducers/subsup';
import { root } from './reducers/root';
import { insertChar } from './reducers/insert-char';
import { insertRow } from './reducers/insert-row';
import { color } from './reducers/color';
import { setSelection } from './reducers/set-selection';
import { updateSelection } from './reducers/update-selection';
import {
  moveToStart,
  moveToEnd,
  moveByRow,
  exitRow,
  selectAll,
} from './reducers/move-to';
import { startMacro, completeMacro } from './reducers/macro';

import type { Action, State } from './types';

// Runs a reducer as if `selecting` were set, so the selection's focus moves
// and its anchor stays, then restores the `selecting` flag.
const extending = (
  state: State,
  extend: boolean | undefined,
  reduce: (state: State) => State,
): State => {
  if (!extend || state.selecting) {
    return reduce(state);
  }
  const newState = reduce({ ...state, selecting: true });
  return { ...newState, selecting: state.selecting };
};

const initialState: State = {
  row: builders.row([]),
  selecting: false,
  selection: {
    anchor: {
      path: [],
      offset: 0,
    },
    focus: {
      path: [],
      offset: 0,
    },
  },
};

export const getReducer =
  (macros: Record<string, string>) =>
  (state: State = initialState, action: Action): State => {
    switch (action.type) {
      case 'ArrowLeft':
        return extending(state, action.extend, moveLeft);
      case 'ArrowRight':
        return extending(state, action.extend, moveRight);
      case 'MoveToStart':
        return moveToStart(state, action.scope, action.extend ?? false);
      case 'MoveToEnd':
        return moveToEnd(state, action.scope, action.extend ?? false);
      case 'MoveByRow':
        return moveByRow(
          state,
          action.direction,
          action.extend ?? false,
          action.direction === 'backward' ? moveLeft : moveRight,
        );
      case 'ExitRow':
        return exitRow(state, action.direction);
      case 'SelectAll':
        return selectAll(state);
      case 'ArrowUp':
      case 'ArrowDown':
        return moveVertically(state, action);
      case 'Backspace':
        return backspace(state);
      case 'Delete':
        return deleteForward(state);
      case 'Subscript':
        return subsup(state, 0);
      case 'Superscript':
        return subsup(state, 1);
      case 'Parens':
        return parens(state, action.char);
      case 'Backslash':
        return startMacro(state);
      case 'Space':
        return completeMacro(macros, state);
      case 'Fraction':
        return frac(state);
      // TODO: use "Sqrt" and "NthRoot" to differentiate the two possibilities
      case 'Root':
        return root(state, false);
      case 'Color':
        return color(state, action.color);
      // Split this into cancel and uncancel
      case 'Cancel':
        return cancel(state, getId());
      case 'Uncancel':
        return cancel(state);
      // We don't handle any other actions yet so ignore them and return the
      // current startZipper.
      case 'InsertChar':
        return insertChar(state, action.char);
      case 'InsertRow':
        return insertRow(state, action.row);
      case 'StartSelecting':
        return state.selecting
          ? state
          : {
              ...state,
              selecting: true,
            };
      case 'StopSelecting':
        return state.selecting
          ? {
              ...state,
              selecting: false,
            }
          : state;
      case 'UpdateSelection':
        return updateSelection(state, action.intersections, action.selecting);
      case 'SetSelection':
        return setSelection(state, action.selection);
      case 'InsertMatrix':
      case 'AddRow':
      case 'AddColumn':
      case 'DeleteRow':
      case 'DeleteColumn':
        return matrix(state, action);
      default:
        throw new UnreachableCaseError(action);
    }

    return state;
  };
