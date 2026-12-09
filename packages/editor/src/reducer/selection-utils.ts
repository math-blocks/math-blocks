import * as builders from '../char/builders';
import { CharNode, CharRow } from '../char/types';

import * as PathUtils from './path-utils';

import type { Path, Selection } from './types';

export const updateSelection = (
  selection: Selection,
  selecting: boolean,
  newFocus: {
    readonly path: Path;
    readonly offset: number;
  },
): Selection => {
  return selecting
    ? { anchor: selection.anchor, focus: newFocus }
    : // We can reuse newFocus here because all its properties are readonly
      { anchor: newFocus, focus: newFocus };
};

export const getPathAndRange = (
  selection: Selection,
): { readonly path: Path; readonly start: number; readonly end: number } => {
  const { anchor, focus } = selection;
  const commonPrefix = PathUtils.getCommonPrefix(anchor.path, focus.path);

  if (commonPrefix.length % 2) {
    const lastIndex = commonPrefix[commonPrefix.length - 1];
    return {
      path: commonPrefix.slice(0, -1),
      start: lastIndex,
      end: lastIndex + 1,
    };
  }

  const anchorOffset =
    anchor.path.length > commonPrefix.length
      ? anchor.path[commonPrefix.length]
      : anchor.offset;

  const focusOffset =
    focus.path.length > commonPrefix.length
      ? focus.path[commonPrefix.length]
      : focus.offset;

  const start = Math.min(anchorOffset, focusOffset);
  let end = Math.max(anchorOffset, focusOffset);

  if (end === focusOffset && focus.path.length > commonPrefix.length) {
    end += 1;
  }
  if (end === anchorOffset && anchor.path.length > commonPrefix.length) {
    end += 1;
  }

  return {
    path: commonPrefix,
    start,
    end,
  };
};

export const isCollapsed = (selection: Selection): boolean => {
  return (
    PathUtils.equals(selection.anchor.path, selection.focus.path) &&
    selection.anchor.offset === selection.focus.offset
  );
};

export const makeSelection = (path: Path, offset: number): Selection => {
  return {
    anchor: { path, offset },
    focus: { path, offset },
  };
};

/**
 * A selection from the anchor, where it starts, to the focus, where it ends.
 * The focus can come before the anchor, for a selection made backwards.
 */
export const makeRangeSelection = (
  anchorPath: Path,
  anchorOffset: number,
  focusPath: Path,
  focusOffset: number,
): Selection => {
  return {
    anchor: { path: anchorPath, offset: anchorOffset },
    focus: { path: focusPath, offset: focusOffset },
  };
};

/** A selection of everything in `row`, the top-level row. */
export const selectAll = (row: CharRow): Selection =>
  makeRangeSelection([], 0, [], row.children.length);

/**
 * Replaces the selection, or inserts at the cursor when the selection is
 * collapsed, with the node `callback` returns.
 */
export const replaceSelection = (
  root: CharRow,
  selection: Selection,
  callback: () => CharNode,
): CharRow => {
  const { start, end, path } = getPathAndRange(selection);

  return PathUtils.spliceRowAtPath(root, path, start, end, () => [callback()]);
};

/**
 * The nodes a selection covers, as a row of their own, or null when the
 * selection is collapsed or doesn't fit the row.
 */
export const getSelectedRow = (
  row: CharRow,
  selection: Selection,
): CharRow | null => {
  if (isCollapsed(selection)) {
    return null;
  }
  const { path, start, end } = getPathAndRange(selection);
  const parent = PathUtils.getNodeAtPath(row, path);
  if (parent?.type !== 'row') {
    return null;
  }
  const children = parent.children.slice(start, end);
  return children.length > 0 ? builders.row(children) : null;
};
