import * as b from '../../char/builders';
import { CharLimits, CharSubSup, CharRow } from '../../char/types';

import * as PathUtils from '../path-utils';
import * as SelectionUtils from '../selection-utils';

import type { Path, State } from '../types';

// The 'limits' node whose limit `_` or `^` goes into, and its path: the node
// right before the cursor, or the one whose empty limit the cursor is in, as
// it is right after typing `\sum`. This lets the limits be typed with `_` and
// `^` as in TeX, but without braces: `\sum _i=0 → ^n →`. Typing `{` inserts
// visible braces, so `_{i=0}` would put them in the lower limit. `lim` has no
// upper limit, so `^` never goes into one.
const findLimits = (
  state: State,
  index: 0 | 1,
): { readonly path: Path; readonly node: CharLimits } | null => {
  const { row, selection } = state;
  const { focus } = selection;
  const focusRow = PathUtils.getNodeAtPath(row, focus.path);
  const children = focusRow?.type === 'row' ? focusRow.children : [];
  const path =
    children[focus.offset - 1]?.type === 'limits'
      ? [...focus.path, focus.offset - 1]
      : children.length === 0
        ? focus.path.slice(0, -1)
        : null;
  const node = path && PathUtils.getNodeAtPath(row, path);
  return path &&
    node?.type === 'limits' &&
    (index === 0 || node.inner.type === 'char')
    ? { path, node }
    : null;
};

// Moves the cursor to the end of a limit of `node`, the 'limits' node at
// `path`, adding an empty upper limit if `index` is 1 and the node has none.
const enterLimit = (
  state: State,
  path: Path,
  node: CharLimits,
  index: 0 | 1,
): State => {
  const [lower, upper] = node.children;
  const limit = index === 0 ? lower : (upper ?? b.row([]));
  const offset = path[path.length - 1];
  const newRow =
    limit === upper || limit === lower
      ? state.row
      : PathUtils.spliceRowAtPath(
          state.row,
          path.slice(0, -1),
          offset,
          offset + 1,
          () => [{ ...node, children: [lower, limit] }],
        );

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

  const limits = findLimits(state, index);
  if (limits) {
    return enterLimit(state, limits.path, limits.node, index);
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
