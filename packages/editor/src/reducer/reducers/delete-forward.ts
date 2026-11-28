import * as PathUtils from '../path-utils';
import * as SelectionUtils from '../selection-utils';

import { backspace } from './backspace';
import { moveRight } from './move-right';

import type { State } from '../types';
import type { CharNode } from '../../char/types';

/**
 * Deletes forward, like the Delete key in a text field:
 *
 * - With a selection, deletes it, as Backspace does.
 * - Before a char, deletes the char.
 * - Before any other node, such as a fraction, moves into it, the way
 *   Backspace moves into the node before the cursor.
 * - At the end of a part of a node, such as a numerator, removes the node and
 *   keeps the contents of all its parts, the way Backspace does at the start of
 *   one. The cursor stays after the contents of the part it was in.
 *
 * Returns `state` itself when there's nothing to delete, e.g. at the end of the
 * top-level row.
 */
export const deleteForward = (state: State): State => {
  const { selection, row } = state;
  const { focus } = selection;

  if (!SelectionUtils.isCollapsed(selection)) {
    return backspace(state);
  }

  const focusParent = PathUtils.getNodeAtPath(row, focus.path);
  if (focusParent?.type !== 'row') {
    return state;
  }

  if (focus.offset < focusParent.children.length) {
    const nextNode = focusParent.children[focus.offset];
    if (nextNode.type !== 'char') {
      return moveRight(state);
    }
    const newRow = PathUtils.spliceRowAtPath(
      row,
      focus.path,
      focus.offset,
      focus.offset + 1,
      () => [],
    );
    // The cursor stays where it is.
    return newRow === row
      ? state
      : { ...state, row: newRow, selection: { anchor: focus, focus } };
  }

  if (focus.path.length === 0) {
    return state;
  }

  // Removes the node the cursor is in and keeps its contents.
  const parentPath = focus.path.slice(0, -1);
  const parentNode = PathUtils.getNodeAtPath(row, parentPath);
  const partIndex = focus.path[focus.path.length - 1];
  const nodeIndex = focus.path[focus.path.length - 2];
  const rowPath = focus.path.slice(0, -2);

  if (!parentNode || parentNode.type === 'row' || parentNode.type === 'char') {
    return state;
  }

  const contents = (parts: typeof parentNode.children): readonly CharNode[] =>
    parts.flatMap((part) => (part != null ? part.children : []));

  const newRow = PathUtils.spliceRowAtPath(
    row,
    rowPath,
    nodeIndex,
    nodeIndex + 1,
    () => contents(parentNode.children),
  );

  if (newRow === row) {
    return state;
  }

  const newFocus = {
    path: rowPath,
    offset:
      nodeIndex + contents(parentNode.children.slice(0, partIndex + 1)).length,
  };

  return {
    ...state,
    row: newRow,
    selection: { anchor: newFocus, focus: newFocus },
  };
};
