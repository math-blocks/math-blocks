// The imperative handle that MathEditor gives its `ref`, so apps can drive the
// editor without faking key events: an on-screen keypad, a tutorial, a test or
// autofill.
//
// Every method runs editor actions or commands (the same ones typing and the
// keyboard shortcuts run) against the latest state and records the result in
// the undo history. None of them needs focus or moves it, except `focus`.
import * as Editor from '@math-blocks/editor';
import { macros } from '@math-blocks/tex';

import { runCommand } from './commands';
import type { EditorCommand } from './commands';

const reducer = Editor.getReducer(macros);

/**
 * Controls a `MathEditor` from code. Get one by passing a ref:
 *
 * ```tsx
 * const editorRef = useRef<MathEditorHandle>(null);
 * <MathEditor ref={editorRef} row={row} readonly={false} />;
 * editorRef.current?.insert('x=');
 * editorRef.current?.run('insertFraction');
 * ```
 *
 * Each method that changes the editor returns the new state. It calls
 * `onChange` once, when something changed. A change to the content is one undo
 * step, the same as a key press.
 *
 * Methods work whether or not the editor has focus, and while it's
 * `readonly`, which only stops the user from editing. Calls in a row each see
 * the state the last one left, even before the editor re-renders.
 */
export type MathEditorHandle = {
  /**
   * Applies one editor action, or several in order, as one update: one undo
   * step and one `onChange` call. Use it for anything `run` doesn't name, e.g.
   * `{type: 'SetSelection', selection}` to select part of the math.
   */
  readonly apply: (
    actions: Editor.Action | readonly Editor.Action[],
  ) => Editor.State;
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
  readonly run: (command: EditorCommand) => Editor.State;
  /**
   * Inserts `text` at the cursor, replacing the selection, as typing it would.
   * See `Editor.textToActions` for how characters such as `-` are handled.
   */
  readonly insert: (text: string) => Editor.State;
  /** The current `row`, cursor and selection. */
  readonly getState: () => Editor.State;
  readonly canUndo: () => boolean;
  readonly canRedo: () => boolean;
  /** Focuses the editor so the user can type into it. */
  readonly focus: () => void;
  /** Takes focus away from the editor. */
  readonly blur: () => void;
  /**
   * Reads CSS `font-variation-settings` where the editor is again, and
   * re-typesets if it changed. Does nothing unless the editor's
   * `cssFontSettings` is `'read'` or `'observe'`. With `'observe'`, the
   * editor notices most changes on its own; see `refreshFontSettings`.
   */
  readonly refresh: () => void;
};

type HandleOptions = {
  // The latest undo history, including changes not rendered yet.
  readonly getHistory: () => Editor.History;
  // Records a new history: updates what getHistory returns and re-renders.
  readonly setHistory: (history: Editor.History) => void;
  // Called with the new state after each change.
  readonly onChange: (state: Editor.State) => void;
  readonly focus: () => void;
  readonly blur: () => void;
  readonly refresh: () => void;
};

/**
 * Creates the handle that MathEditor exposes through its ref. It's separate
 * from MathEditor so it can be tested without rendering.
 */
export const createEditorHandle = ({
  getHistory,
  setHistory,
  onChange,
  focus,
  blur,
  refresh,
}: HandleOptions): MathEditorHandle => {
  const update = (newHistory: Editor.History): Editor.State => {
    if (newHistory !== getHistory()) {
      setHistory(newHistory);
      onChange(newHistory.present);
    }
    return newHistory.present;
  };

  const apply = (
    actions: Editor.Action | readonly Editor.Action[],
  ): Editor.State => {
    const history = getHistory();
    const list: readonly Editor.Action[] = Array.isArray(actions)
      ? actions
      : [actions as Editor.Action];
    const newState = list.reduce(reducer, history.present);
    return update(Editor.HistoryUtils.push(history, newState));
  };

  return {
    apply,
    run: (command) => update(runCommand(getHistory(), command)),
    insert: (text) => apply(Editor.textToActions(text)),
    getState: () => getHistory().present,
    canUndo: () => Editor.HistoryUtils.canUndo(getHistory()),
    canRedo: () => Editor.HistoryUtils.canRedo(getHistory()),
    focus,
    blur,
    refresh,
  };
};
