import * as PathUtils from '../path-utils';
import * as SelectionUtils from '../selection-utils';

import { moveLeft } from './move-left';
import { unwrapNode } from './unwrap-node';

import type { State } from '../types';
import type { CharDelimited } from '../../char/types';

// TODO:
// - add special casing to handle deleting delimiters so that it basically
//   undoes what completing a pending paren does

export const backspace = (state: State): State => {
  const { selection, row } = state;
  const { focus } = selection;

  if (!SelectionUtils.isCollapsed(selection)) {
    // Deletes the selected nodes. A selection whose ends are in different
    // rows, e.g. from inside a fraction to outside it, takes in whole nodes of
    // the row that holds both ends, so delete from that row, not the focus's.
    const { path, start, end } = SelectionUtils.getPathAndRange(selection);
    const newRow = PathUtils.spliceRowAtPath(row, path, start, end, () => []);

    // Moves the cursor to where the start of the selection was.
    return {
      ...state,
      row: newRow,
      selection: SelectionUtils.makeSelection(path, start),
    };
  }

  const focusParent = PathUtils.getNodeAtPath(row, selection.focus.path);

  if (focusParent?.type === 'row') {
    if (focus.offset > 0) {
      const prevOffset = focus.offset - 1;
      const prevNode = focusParent.children[prevOffset];

      if (prevNode.type === 'char' || prevNode.type === 'operatorName') {
        // Deletes the char or operator name to the left. A composed char,
        // such as '≤', goes back to the chars it was composed from, minus the
        // last one.
        const composition =
          prevNode.type === 'char' ? prevNode.composition : undefined;
        const newRow = PathUtils.spliceRowAtPath(
          row,
          selection.focus.path,
          prevOffset,
          focus.offset,
          () => composition?.slice(0, -1) ?? [],
        );

        if (newRow !== row) {
          const newFocus = {
            path: focus.path,
            offset: composition ? focus.offset : focus.offset - 1,
          };

          return {
            ...state,
            row: newRow,
            selection: { anchor: newFocus, focus: newFocus },
          };
        }
      } else if (prevNode.type === 'delimited') {
        const newDelimited: CharDelimited = {
          ...prevNode,
          rightDelim: {
            ...prevNode.rightDelim,
            pending: true,
          },
          children: [
            {
              ...prevNode.children[0],
              children: [
                ...prevNode.children[0].children,
                ...focusParent.children.slice(focus.offset),
              ],
            },
          ],
        };
        // The delimited takes in everything after it.
        const newRow = PathUtils.spliceRowAtPath(
          row,
          selection.focus.path,
          prevOffset,
          focusParent.children.length,
          () => [newDelimited],
        );

        if (newRow !== row) {
          const newFocus = {
            path: [...focus.path, focus.offset - 1, 0],
            offset: prevNode.children[0].children.length,
          };

          return {
            ...state,
            row: newRow,
            selection: { anchor: newFocus, focus: newFocus },
          };
        }
      } else {
        // Moves left into the node.
        return moveLeft(state);
      }
    } else if (focus.path.length > 0) {
      // Moves out of the node and keeps the contents of its parts.
      return unwrapNode(state, 'start');
    }
  }

  return state;
};
