// The imperative handle that MathEditor gives its `ref`, so apps can drive the
// editor without faking key events: an on-screen keypad, a tutorial, a test or
// autofill. See https://github.com/math-blocks/math-blocks/issues/950.
//
// Every method runs editor actions (the same ones typing and the keyboard
// shortcuts run) against the latest state and records the result in the undo
// history. None of them needs focus or moves it, except `focus` itself.
import * as Editor from '@math-blocks/editor';
import { macros } from '@math-blocks/tex';

const reducer = Editor.getReducer(macros);

/** Options for the methods that move the cursor. */
export type MoveOptions = {
  /**
   * Move the selection's focus and keep its anchor, as with Shift held. By
   * default the selection collapses to a cursor, as with a plain arrow key.
   */
  readonly extend?: boolean;
};

/**
 * Controls a `MathEditor` from code. Get one by passing a ref:
 *
 * ```tsx
 * const editorRef = useRef<MathEditorHandle>(null);
 * <MathEditor ref={editorRef} row={row} readonly={false} />;
 * editorRef.current?.insert('x=');
 * editorRef.current?.insertFraction();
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
   * step and one `onChange` call. This is the most general method. The others
   * are shorthands for common actions.
   */
  readonly apply: (
    actions: Editor.Action | readonly Editor.Action[],
  ) => Editor.State;
  /**
   * Inserts `text` at the cursor, replacing the selection, as typing it would.
   * See `Editor.textToActions` for how characters such as `-` are handled.
   */
  readonly insert: (text: string) => Editor.State;
  /** Deletes the selection or what's before the cursor, like Backspace. */
  readonly deleteBackward: () => Editor.State;
  /** Deletes the selection or what's after the cursor, like Delete. */
  readonly deleteForward: () => Editor.State;
  /** Moves left, into and out of nodes such as fractions. */
  readonly moveLeft: (options?: MoveOptions) => Editor.State;
  /** Moves right, into and out of nodes such as fractions. */
  readonly moveRight: (options?: MoveOptions) => Editor.State;
  /** Moves up, e.g. from a denominator to its numerator. */
  readonly moveUp: () => Editor.State;
  /** Moves down, e.g. from a numerator to its denominator. */
  readonly moveDown: () => Editor.State;
  /**
   * Moves to the start of the row the cursor is in (`'row'`, the default),
   * such as a numerator, or of everything (`'top'`).
   */
  readonly moveToStart: (
    scope?: Editor.MoveScope,
    options?: MoveOptions,
  ) => Editor.State;
  /** Moves to the end of the row the cursor is in, or of everything. */
  readonly moveToEnd: (
    scope?: Editor.MoveScope,
    options?: MoveOptions,
  ) => Editor.State;
  /**
   * Moves out of the row the cursor is in, to just after (`'forward'`, the
   * default) or before (`'backward'`) the node that holds it.
   */
  readonly exitRow: (direction?: 'forward' | 'backward') => Editor.State;
  /**
   * Sets the selection, or the cursor, e.g. with
   * `Editor.SelectionUtils.makeRangeSelection`. Does nothing if either end isn't in
   * a row.
   */
  readonly select: (selection: Editor.Selection) => Editor.State;
  /** Selects everything. */
  readonly selectAll: () => Editor.State;
  /**
   * Inserts a fraction. A selection, or else the term before the cursor,
   * becomes the numerator and the cursor goes in the denominator. With nothing
   * to take, the fraction is empty and the cursor goes in the numerator.
   */
  readonly insertFraction: () => Editor.State;
  /**
   * Inserts a square root. A selection becomes the radicand and the cursor goes
   * after the root. Otherwise the cursor goes in the empty radicand.
   */
  readonly insertSqrt: () => Editor.State;
  /** Adds a subscript to the node before the cursor, and moves into it. */
  readonly insertSubscript: () => Editor.State;
  /** Adds a superscript to the node before the cursor, and moves into it. */
  readonly insertSuperscript: () => Editor.State;
  /** Undoes the last change to the content. */
  readonly undo: () => Editor.State;
  /** Redoes the last change that was undone. */
  readonly redo: () => Editor.State;
  readonly canUndo: () => boolean;
  readonly canRedo: () => boolean;
  /** The current `row`, cursor and selection. */
  readonly getState: () => Editor.State;
  /** Focuses the editor so the user can type into it. */
  readonly focus: () => void;
  /** Takes focus away from the editor. */
  readonly blur: () => void;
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
    insert: (text) => apply(Editor.textToActions(text)),
    deleteBackward: () => apply({ type: 'Backspace' }),
    deleteForward: () => apply({ type: 'Delete' }),
    moveLeft: (options = {}) =>
      apply({ type: 'ArrowLeft', extend: options.extend }),
    moveRight: (options = {}) =>
      apply({ type: 'ArrowRight', extend: options.extend }),
    moveUp: () => apply({ type: 'ArrowUp' }),
    moveDown: () => apply({ type: 'ArrowDown' }),
    moveToStart: (scope = 'row', options = {}) =>
      apply({ type: 'MoveToStart', scope, extend: options.extend }),
    moveToEnd: (scope = 'row', options = {}) =>
      apply({ type: 'MoveToEnd', scope, extend: options.extend }),
    exitRow: (direction = 'forward') => apply({ type: 'ExitRow', direction }),
    select: (selection) => apply({ type: 'SetSelection', selection }),
    selectAll: () => apply({ type: 'SelectAll' }),
    insertFraction: () => apply({ type: 'Fraction' }),
    insertSqrt: () => apply({ type: 'Root' }),
    insertSubscript: () => apply({ type: 'Subscript' }),
    insertSuperscript: () => apply({ type: 'Superscript' }),
    undo: () => update(Editor.HistoryUtils.undo(getHistory())),
    redo: () => update(Editor.HistoryUtils.redo(getHistory())),
    canUndo: () => Editor.HistoryUtils.canUndo(getHistory()),
    canRedo: () => Editor.HistoryUtils.canRedo(getHistory()),
    getState: () => getHistory().present,
    focus,
    blur,
  };
};
