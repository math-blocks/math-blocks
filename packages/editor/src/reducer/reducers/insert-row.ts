import * as PathUtils from '../path-utils';
import * as SelectionUtils from '../selection-utils';

import type { CharRow } from '../../char/types';
import type { State } from '../types';

/**
 * Inserts the nodes of `inserted` at the cursor, or in place of the selection,
 * and leaves the cursor after them. A selection whose ends are in different
 * rows is replaced whole, in the row that holds both ends, as Backspace
 * deletes it.
 */
export const insertRow = (state: State, inserted: CharRow): State => {
  const { path, start, end } = SelectionUtils.getPathAndRange(state.selection);
  const nodes = inserted.children;
  if (nodes.length === 0 && start === end) {
    return state;
  }

  const newRow = PathUtils.spliceRowAtPath(
    state.row,
    path,
    start,
    end,
    () => nodes,
  );

  return {
    ...state,
    row: newRow,
    selection: SelectionUtils.makeSelection(path, start + nodes.length),
  };
};
