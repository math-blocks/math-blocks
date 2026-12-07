import * as PathUtils from '../path-utils';

import type { State } from '../types';
import type { CharNode } from '../../char/types';

/**
 * Removes the node whose part holds the cursor, such as a fraction when the
 * cursor is in its numerator, and keeps the contents of all its parts in its
 * place. Backspace does this at the start of a part and Delete at the end of
 * one.
 *
 * `cursor` says where the cursor goes: `'start'` puts it before the contents
 * of the part it was in, `'end'` after them.
 *
 * Returns `state` itself when the cursor isn't in a part of a node, e.g. in the
 * top-level row.
 */
export const unwrapNode = (state: State, cursor: 'start' | 'end'): State => {
  const { row, selection } = state;
  const { focus } = selection;

  if (focus.path.length === 0) {
    return state;
  }

  const nodePath = focus.path.slice(0, -1);
  const node = PathUtils.getNodeAtPath(row, nodePath);
  const partIndex = focus.path[focus.path.length - 1];
  const nodeIndex = focus.path[focus.path.length - 2];
  const rowPath = focus.path.slice(0, -2);

  if (
    !node ||
    node.type === 'row' ||
    node.type === 'char' ||
    node.type === 'operatorName'
  ) {
    return state;
  }

  const contents = (parts: typeof node.children): readonly CharNode[] =>
    parts.flatMap((part) => (part != null ? part.children : []));

  const newRow = PathUtils.spliceRowAtPath(
    row,
    rowPath,
    nodeIndex,
    nodeIndex + 1,
    () => contents(node.children),
  );

  if (newRow === row) {
    return state;
  }

  const partsBefore = node.children.slice(
    0,
    cursor === 'start' ? partIndex : partIndex + 1,
  );
  const newFocus = {
    path: rowPath,
    offset: nodeIndex + contents(partsBefore).length,
  };

  return {
    ...state,
    row: newRow,
    selection: { anchor: newFocus, focus: newFocus },
  };
};
