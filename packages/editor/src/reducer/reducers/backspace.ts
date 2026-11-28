import * as PathUtils from '../path-utils';
import * as SelectionUtils from '../selection-utils';

import { moveLeft } from './move-left';

import type { State } from '../types';
import type { CharDelimited, CharNode } from '../../char/types';

// TODO:
// - add special casing to handle deleting delimiters so that it basically
//   undoes what completing a pending paren does

export const backspace = (state: State): State => {
  const { selection, row } = state;
  const { focus } = selection;

  const focusParent = PathUtils.getNodeAtPath(row, selection.focus.path);

  if (focusParent?.type === 'row') {
    if (!SelectionUtils.isCollapsed(selection)) {
      // Deletes the whole range.
      const { start, end } = SelectionUtils.getPathAndRange(selection);

      const newRow = PathUtils.spliceRowAtPath(
        row,
        selection.focus.path,
        start,
        end,
        () => [],
      );

      if (newRow !== row) {
        // Moves the cursor to where the start of the selection was.
        const newFocus = {
          path: focus.path,
          offset: start,
        };

        return {
          ...state,
          row: newRow,
          selection: { anchor: newFocus, focus: newFocus },
        };
      }
    } else if (focus.offset > 0) {
      const prevOffset = focus.offset - 1;
      const prevNode = focusParent.children[prevOffset];

      if (prevNode.type === 'char') {
        // Deletes the char node to the left. A composed char, such as '≤',
        // goes back to the chars it was composed from, minus the last one.
        const newRow = PathUtils.spliceRowAtPath(
          row,
          selection.focus.path,
          prevOffset,
          focus.offset,
          () => prevNode.composition?.slice(0, -1) ?? [],
        );

        if (newRow !== row) {
          const newFocus = {
            path: focus.path,
            offset: prevNode.composition ? focus.offset : focus.offset - 1,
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
      // Moves out and flatten children of parent node.
      const parentPath = focus.path.slice(0, -1);
      const parentNode = PathUtils.getNodeAtPath(row, parentPath);
      const parentIndex = focus.path[focus.path.length - 1];

      const grandparentIndex = focus.path[focus.path.length - 2];
      const grandparentPath = focus.path.slice(0, -2);

      if (
        parentNode &&
        parentNode.type !== 'row' &&
        parentNode.type !== 'char'
      ) {
        const contents = (
          parts: typeof parentNode.children,
        ): readonly CharNode[] =>
          parts.flatMap((part) => (part != null ? part.children : []));

        const newRow = PathUtils.spliceRowAtPath(
          row,
          grandparentPath,
          grandparentIndex,
          grandparentIndex + 1,
          () => contents(parentNode.children),
        );

        if (newRow !== row) {
          const newFocus = {
            path: grandparentPath,
            // The adjustment is so that the cursor appears to the left of
            // the node that it was to the left of before collapsing things.
            offset:
              grandparentIndex +
              contents(parentNode.children.slice(0, parentIndex)).length,
          };

          return {
            ...state,
            row: newRow,
            selection: { anchor: newFocus, focus: newFocus },
          };
        }
      }
    }
  }

  return state;
};
