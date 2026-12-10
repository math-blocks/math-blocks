// The core of the imperative handle that an editor component gives its `ref`,
// so apps can drive it without faking key events: an on-screen keypad, a
// tutorial, a test or autofill. MathEditor in @math-blocks/react and in
// @math-blocks/react-native each add the methods that need their platform,
// such as `focus`.
//
// Every method runs editor actions or commands (the same ones typing and the
// keyboard shortcuts run) against the latest state and records the result in
// the undo history.
import * as HistoryUtils from './history';
import { runCommand } from './commands';
import { textToActions } from './text-to-actions';

import type { EditorCommand, Reducer } from './commands';
import type { History } from './history';
import type { Action, State } from './types';

/**
 * The methods of an editor's handle that don't depend on the platform it runs
 * on.
 *
 * Each method that changes the editor returns the new state. It calls
 * `onChange` once, when something changed. A change to the content is one undo
 * step, the same as a key press.
 *
 * Methods work whether or not the editor has focus, and while it's read-only,
 * which only stops the user from editing. Calls in a row each see the state
 * the last one left, even before the editor re-renders.
 */
export type EditorHandleCore = {
  /**
   * Applies one editor action, or several in order, as one update: one undo
   * step and one `onChange` call. Use it for anything `run` doesn't name, e.g.
   * `{type: 'SetSelection', selection}` to select part of the math.
   */
  readonly apply: (actions: Action | readonly Action[]) => State;
  // Why one `run(command)` instead of a method per command (`moveRight()`,
  // `insertFraction()`, ...): keyboard shortcuts already name their commands,
  // so the handle takes the same names rather than keeping a second list that
  // could drift. A new command is one entry in `commands.ts`, and shortcuts and
  // the handle both get it. Commands are strings, so they can live in config,
  // toolbars and scripts. `EditorCommand` is a union, so typos are still type
  // errors. The cost: commands take no arguments, so anything that needs a
  // value, such as a selection, goes through `apply`.
  /**
   * Runs a named command, the same commands keyboard shortcuts run, e.g.
   * `'moveRight'`, `'extendToEnd'`, `'insertFraction'` or `'undo'`.
   */
  readonly run: (command: EditorCommand) => State;
  /**
   * Inserts `text` at the cursor, replacing the selection, as typing it would.
   * See `textToActions` for how characters such as `-` are handled.
   */
  readonly insert: (text: string) => State;
  /** The current `row`, cursor and selection. */
  readonly getState: () => State;
  readonly canUndo: () => boolean;
  readonly canRedo: () => boolean;
};

/** What `createEditorHandle` needs from the component that owns the state. */
export type EditorHandleOptions = {
  /** The latest undo history, including changes not rendered yet. */
  readonly getHistory: () => History;
  /** Records a new history: updates what getHistory returns and re-renders. */
  readonly setHistory: (history: History) => void;
  /** Called with the new state after each change. */
  readonly onChange: (state: State) => void;
  /** Applies editor actions, e.g. `getReducer(macros)`. */
  readonly reducer: Reducer;
};

/**
 * Creates the platform-independent methods of an editor's handle, which
 * apply every change to the latest history and report it through `onChange`.
 */
export const createEditorHandle = ({
  getHistory,
  setHistory,
  onChange,
  reducer,
}: EditorHandleOptions): EditorHandleCore => {
  const update = (newHistory: History): State => {
    if (newHistory !== getHistory()) {
      setHistory(newHistory);
      onChange(newHistory.present);
    }
    return newHistory.present;
  };

  const apply = (actions: Action | readonly Action[]): State => {
    const history = getHistory();
    const list: readonly Action[] = Array.isArray(actions)
      ? actions
      : [actions as Action];
    const newState = list.reduce(reducer, history.present);
    return update(HistoryUtils.push(history, newState));
  };

  return {
    apply,
    run: (command) => update(runCommand(getHistory(), command, reducer)),
    insert: (text) => apply(textToActions(text)),
    getState: () => getHistory().present,
    canUndo: () => HistoryUtils.canUndo(getHistory()),
    canRedo: () => HistoryUtils.canRedo(getHistory()),
  };
};
