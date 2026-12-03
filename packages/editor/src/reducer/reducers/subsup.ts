import * as b from '../../char/builders';
import { CharSubSup, CharRow } from '../../char/types';

import * as PathUtils from '../path-utils';
import * as SelectionUtils from '../selection-utils';

import type { State } from '../types';

/**
 * Returns a copy of `node` that has the script at `index`, adding an empty
 * row for it if it's missing.
 */
const withScript = (node: CharSubSup, index: 0 | 1): CharSubSup => {
  const sub: CharRow | null =
    index === 0 ? (node.children[0] ?? b.row([])) : node.children[0];
  const sup: CharRow | null =
    index === 1 ? (node.children[1] ?? b.row([])) : node.children[1];
  return { ...node, children: [sub, sup] };
};

export const subsup = (state: State, index: 0 | 1): State => {
  const { selection, row } = state;
  const { focus } = selection;

  if (!SelectionUtils.isCollapsed(selection)) {
    // this will be similar to the 'with selection' case, but will
    // make the selection the contents of the subsup.

    // TODO: implement this
    return state;
  }

  // The splices below update the row at `focus.path`, so they always change
  // `row` once this check passes.
  const focusRow = PathUtils.getNodeAtPath(row, focus.path);
  if (focusRow?.type !== 'row') {
    return state;
  }

  const nextNode = focusRow.children[focus.offset];
  const prevNode = focusRow.children[focus.offset - 1];

  // Reuse an adjacent 'subsup' node, so that typing `_`, `i=0`, ArrowRight,
  // `^`, `n` gives one node with both scripts instead of two nodes. The node
  // after the cursor is preferred. If it already has the requested script,
  // the cursor moves into it, otherwise the script is added and the cursor
  // moves into the new, empty script. For the node after the cursor, the
  // cursor goes to the start of the script. For the node before the cursor,
  // it goes to the end, so that it stays next to where it was.
  let target: { node: CharSubSup; offset: number; atEnd: boolean } | null =
    null;
  if (nextNode?.type === 'subsup') {
    target = { node: nextNode, offset: focus.offset, atEnd: false };
  } else if (prevNode?.type === 'subsup') {
    target = { node: prevNode, offset: focus.offset - 1, atEnd: true };
  }

  if (target) {
    const newSubsup = withScript(target.node, index);
    const newRow = PathUtils.spliceRowAtPath(
      row,
      focus.path,
      target.offset,
      target.offset + 1,
      () => [newSubsup],
    );

    const script = newSubsup.children[index];
    const newFocus = {
      path: [...focus.path, target.offset, index],
      offset: target.atEnd && script ? script.children.length : 0,
    };

    return {
      ...state,
      row: newRow,
      selection: { anchor: newFocus, focus: newFocus },
    };
  }

  // Create a new 'subsup' node.
  const newRow = PathUtils.spliceRowAtPath(
    row,
    focus.path,
    focus.offset,
    focus.offset,
    () => [index === 0 ? b.subsup([], undefined) : b.subsup(undefined, [])],
  );

  const newFocus = {
    path: [...focus.path, focus.offset, index],
    offset: 0,
  };

  return {
    ...state,
    row: newRow,
    selection: { anchor: newFocus, focus: newFocus },
  };
};
