// The editor's commands: named operations that keyboard shortcuts and an
// editor handle's `run` share. Each one is an editor action, or undo or redo,
// which use the undo history instead of the reducer.
import * as HistoryUtils from './history';

import type { History } from './history';
import type { Action, State } from './types';

/**
 * A reducer that applies editor actions, such as the one `getReducer` returns
 * for a set of macros.
 */
export type Reducer = (state: State, action: Action) => State;

/**
 * A named command, e.g. `'moveRight'`, `'extendToEnd'`, `'insertFraction'` or
 * `'undo'`. It includes every command a keyboard shortcut can be bound to,
 * plus commands that plain keys already do, such as moving one step or
 * inserting a fraction.
 */
export type EditorCommand =
  | 'moveLeft'
  | 'moveRight'
  | 'moveUp'
  | 'moveDown'
  | 'moveToRowStart'
  | 'moveToRowEnd'
  | 'moveByRowBackward'
  | 'moveByRowForward'
  | 'moveToStart'
  | 'moveToEnd'
  | 'exitRowForward'
  | 'exitRowBackward'
  | 'extendLeft'
  | 'extendRight'
  | 'extendToRowStart'
  | 'extendToRowEnd'
  | 'extendByRowBackward'
  | 'extendByRowForward'
  | 'extendToStart'
  | 'extendToEnd'
  | 'selectAll'
  | 'undo'
  | 'redo'
  | 'deleteBackward'
  | 'deleteForward'
  | 'insertFraction'
  | 'insertSqrt'
  | 'insertSubscript'
  | 'insertSuperscript';

/**
 * The editor action each command runs. Undo and redo aren't reducer actions:
 * `runCommand` handles them with the undo history.
 */
const COMMAND_ACTIONS: {
  readonly [Command in Exclude<EditorCommand, 'undo' | 'redo'>]: Action;
} = {
  moveLeft: { type: 'ArrowLeft' },
  moveRight: { type: 'ArrowRight' },
  moveUp: { type: 'ArrowUp' },
  moveDown: { type: 'ArrowDown' },
  moveToRowStart: { type: 'MoveToStart', scope: 'row' },
  moveToRowEnd: { type: 'MoveToEnd', scope: 'row' },
  moveByRowBackward: { type: 'MoveByRow', direction: 'backward' },
  moveByRowForward: { type: 'MoveByRow', direction: 'forward' },
  moveToStart: { type: 'MoveToStart', scope: 'top' },
  moveToEnd: { type: 'MoveToEnd', scope: 'top' },
  exitRowForward: { type: 'ExitRow', direction: 'forward' },
  exitRowBackward: { type: 'ExitRow', direction: 'backward' },
  extendLeft: { type: 'ArrowLeft', extend: true },
  extendRight: { type: 'ArrowRight', extend: true },
  extendToRowStart: { type: 'MoveToStart', scope: 'row', extend: true },
  extendToRowEnd: { type: 'MoveToEnd', scope: 'row', extend: true },
  extendByRowBackward: {
    type: 'MoveByRow',
    direction: 'backward',
    extend: true,
  },
  extendByRowForward: { type: 'MoveByRow', direction: 'forward', extend: true },
  extendToStart: { type: 'MoveToStart', scope: 'top', extend: true },
  extendToEnd: { type: 'MoveToEnd', scope: 'top', extend: true },
  selectAll: { type: 'SelectAll' },
  deleteBackward: { type: 'Backspace' },
  deleteForward: { type: 'Delete' },
  insertFraction: { type: 'Fraction' },
  insertSqrt: { type: 'Root' },
  insertSubscript: { type: 'Subscript' },
  insertSuperscript: { type: 'Superscript' },
};

/**
 * Runs `command` against an undo history: undo, redo, or the command's editor
 * action, applied with `reducer` and recorded with `HistoryUtils.push`.
 * Returns `history` itself when nothing changes, such as undo with nothing to
 * undo or exiting a row at the top level.
 */
export const runCommand = (
  history: History,
  command: EditorCommand,
  reducer: Reducer,
): History => {
  if (command === 'undo') {
    return HistoryUtils.undo(history);
  }
  if (command === 'redo') {
    return HistoryUtils.redo(history);
  }
  return HistoryUtils.push(
    history,
    reducer(history.present, COMMAND_ACTIONS[command]),
  );
};
