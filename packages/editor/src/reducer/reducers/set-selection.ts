import * as PathUtils from '../path-utils';

import type { State, Selection } from '../types';

// Whether `point` is a place the cursor can be: an offset within a row.
const isValidPoint = (
  state: State,
  point: Selection['anchor'] | Selection['focus'],
): boolean => {
  const node = PathUtils.getNodeAtPath(state.row, point.path);
  return (
    node?.type === 'row' &&
    Number.isInteger(point.offset) &&
    point.offset >= 0 &&
    point.offset <= node.children.length
  );
};

/**
 * Sets the selection to `selection`, e.g. one an app builds with
 * `SelectionUtils.makeRangeSelection`. Returns `state` itself when either end
 * isn't a valid cursor position.
 */
export const setSelection = (state: State, selection: Selection): State => {
  if (!isValidPoint(state, selection.anchor)) {
    return state;
  }
  if (!isValidPoint(state, selection.focus)) {
    return state;
  }
  return { ...state, selection };
};
