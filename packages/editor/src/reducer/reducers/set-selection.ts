import * as PathUtils from '../path-utils';

import type { State, Selection } from '../types';

// Whether `caret` is a place the cursor can be: an offset within a row.
const isValidCaret = (
  state: State,
  caret: Selection['anchor'] | Selection['focus'],
): boolean => {
  const node = PathUtils.getNodeAtPath(state.row, caret.path);
  return (
    node?.type === 'row' &&
    Number.isInteger(caret.offset) &&
    caret.offset >= 0 &&
    caret.offset <= node.children.length
  );
};

/**
 * Sets the selection to `selection`, e.g. one an app builds with
 * `SelectionUtils.makeRangeSelection`. Returns `state` itself when either end
 * isn't a valid cursor position.
 */
export const setSelection = (state: State, selection: Selection): State => {
  if (!isValidCaret(state, selection.anchor)) {
    return state;
  }
  if (!isValidCaret(state, selection.focus)) {
    return state;
  }
  return { ...state, selection };
};
