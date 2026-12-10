import * as React from 'react';

import * as Editor from '@math-blocks/editor';
import { macros } from '@math-blocks/tex';

const defaultReducer: Editor.Reducer = Editor.getReducer(macros);

const initialState = (row: Editor.types.CharRow): Editor.State => ({
  selecting: false,
  selection: Editor.SelectionUtils.makeSelection([], 0),
  row,
});

export type EditorStateOptions = {
  /** The math to edit. A new row starts a new undo history. */
  readonly row: Editor.types.CharRow;
  /** Called with the new state after each change made through the handle. */
  readonly onChange?: (state: Editor.State) => unknown;
  /**
   * Applies editor actions. Defaults to the reducer for the TeX macros in
   * `@math-blocks/tex`, which `MathEditor` uses.
   */
  readonly reducer?: Editor.Reducer;
};

export type EditorStateResult = {
  /** The current `row`, cursor and selection. */
  readonly state: Editor.State;
  /**
   * Changes the state: typing, commands, undo and redo. Every change goes
   * through it, so each one is applied to the latest state, recorded in the
   * undo history and passed to `onChange` the same way. It's the same object
   * for the life of the component.
   */
  readonly handle: Editor.EditorHandleCore;
};

/**
 * An editor's state and undo history, for a component such as `MathEditor`.
 * It starts at the start of `row` and starts over when `row` changes.
 *
 * The handle's methods work on the latest state, even when they're called
 * several times before the component re-renders, and they read the latest
 * `onChange` and `reducer`.
 */
export const useEditorState = ({
  row,
  onChange,
  reducer = defaultReducer,
}: EditorStateOptions): EditorStateResult => {
  const [history, setHistory] = React.useState<Editor.History>(() =>
    Editor.HistoryUtils.create(initialState(row)),
  );
  // The latest history for the handle, which can change it several times
  // before the next render.
  const historyRef = React.useRef(history);
  historyRef.current = history;

  // The handle reads the latest options through refs, so it never changes.
  const optionsRef = React.useRef({ onChange, reducer });
  optionsRef.current = { onChange, reducer };

  const handle = React.useMemo(
    () =>
      Editor.createEditorHandle({
        getHistory: () => historyRef.current,
        setHistory: (newHistory) => {
          historyRef.current = newHistory;
          setHistory(newHistory);
        },
        onChange: (newState) => optionsRef.current.onChange?.(newState),
        reducer: (state, action) => optionsRef.current.reducer(state, action),
      }),
    [],
  );

  // A new row starts a new undo history.
  React.useEffect(() => {
    historyRef.current = Editor.HistoryUtils.create(initialState(row));
    setHistory(historyRef.current);
  }, [row]);

  return { state: history.present, handle };
};
