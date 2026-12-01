import * as b from '../../char/builders';

import * as PathUtils from '../path-utils';
import * as SelectionUtils from '../selection-utils';

import type { State } from '../types';
export const root = (state: State, withIndex: boolean): State => {
  const { selection, row } = state;
  const { focus } = selection;

  const { start, end } = SelectionUtils.getPathAndRange(selection);

  const newRow = PathUtils.spliceRowAtPath(
    row,
    focus.path,
    start,
    end,
    (radicand) => [b.root(withIndex ? [] : null, radicand)],
  );

  if (newRow !== row) {
    // With an index, the cursor goes into the empty index. Otherwise it goes
    // into the empty radicand, or after the root when the selection became
    // the radicand.
    const newFocus = withIndex
      ? { path: [...focus.path, start, 0], offset: 0 }
      : !SelectionUtils.isCollapsed(selection)
        ? {
            path: focus.path,
            offset: start + 1,
          }
        : {
            path: [...focus.path, focus.offset, 1],
            offset: 0,
          };

    return {
      ...state,
      row: newRow,
      selection: { anchor: newFocus, focus: newFocus },
    };
  }

  return state;
};
