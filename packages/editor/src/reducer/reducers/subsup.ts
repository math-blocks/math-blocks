import * as b from '../../char/builders';
import { CharSubSup, CharRow } from '../../char/types';

import * as PathUtils from '../path-utils';
import * as SelectionUtils from '../selection-utils';

import type { Path, State } from '../types';

// The path of the 'limits' node whose limit `_` or `^` goes into: the node
// right before the cursor, or the one whose empty limit the cursor is in, as
// it is right after typing `\sum`. This lets `\sum_{i=0}^{n}` be typed as it
// is in TeX. `lim` has no upper limit, so `^` never goes into one.
const findLimits = (state: State, index: 0 | 1): Path | null => {
  const { row, selection } = state;
  const { focus } = selection;
  const focusRow = PathUtils.getNodeAtPath(row, focus.path);
  if (focusRow?.type !== 'row') {
    return null;
  }

  let path: Path | null = null;
  if (focusRow.children[focus.offset - 1]?.type === 'limits') {
    path = [...focus.path, focus.offset - 1];
  } else if (focusRow.children.length === 0 && focus.path.length >= 2) {
    const parentPath = focus.path.slice(0, -1);
    if (PathUtils.getNodeAtPath(row, parentPath)?.type === 'limits') {
      path = parentPath;
    }
  }

  const node = path && PathUtils.getNodeAtPath(row, path);
  if (node?.type !== 'limits') {
    return null;
  }
  if (index === 1 && node.inner.type !== 'char') {
    return null;
  }
  return path;
};

// Moves the cursor to the end of a limit of the 'limits' node at `path`,
// adding an empty upper limit if `index` is 1 and the node has none.
const enterLimit = (state: State, path: Path, index: 0 | 1): State => {
  const node = PathUtils.getNodeAtPath(state.row, path);
  if (node?.type !== 'limits') {
    return state;
  }

  const [lower, upper] = node.children;
  const limit = index === 0 ? lower : (upper ?? b.row([]));
  const newRow =
    index === 1 && !upper
      ? PathUtils.spliceRowAtPath(
          state.row,
          path.slice(0, -1),
          path[path.length - 1],
          path[path.length - 1] + 1,
          () => [{ ...node, children: [lower, limit] }],
        )
      : state.row;

  const newFocus = { path: [...path, index], offset: limit.children.length };
  return {
    ...state,
    row: newRow,
    selection: { anchor: newFocus, focus: newFocus },
  };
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

  const limitsPath = findLimits(state, index);
  if (limitsPath) {
    return enterLimit(state, limitsPath, index);
  }

  const focusRow = PathUtils.getNodeAtPath(row, focus.path);
  if (focusRow?.type === 'row') {
    const nextNode = focusRow.children[focus.offset];
    if (nextNode?.type === 'subsup') {
      // If the next node is already a 'subsup' either move the cursor into the
      // existing superscript/subscript or create a subsuperscript/subscript of
      // it doesn't exist on the existing 'subsup' node.
      const sub: CharRow | null =
        index === 0
          ? (nextNode.children[0] ?? b.row([]))
          : nextNode.children[0];
      const sup: CharRow | null =
        index === 1
          ? (nextNode.children[1] ?? b.row([]))
          : nextNode.children[1];

      const newSubsup: CharSubSup = {
        ...nextNode,
        children: [sub, sup],
      };

      const newRow = PathUtils.spliceRowAtPath(
        row,
        focus.path,
        focus.offset,
        focus.offset + 1,
        () => [newSubsup],
      );

      if (newRow !== row) {
        const newFocus = {
          path: [...focus.path, focus.offset, index],
          offset: 0,
        };

        return {
          ...state,
          row: newRow,
          selection: { anchor: newFocus, focus: newFocus },
        };
      }
    } else {
      // Create a new 'subsup' node.
      const newRow = PathUtils.spliceRowAtPath(
        row,
        focus.path,
        focus.offset,
        focus.offset,
        () => [index === 0 ? b.subsup([], undefined) : b.subsup(undefined, [])],
      );

      if (newRow !== row) {
        const newFocus = {
          path: [...focus.path, focus.offset, index],
          offset: 0,
        };

        return {
          ...state,
          row: newRow,
          selection: { anchor: newFocus, focus: newFocus },
        };
      }
    }
  }

  return state;
};
