import { traverseNode } from '../../char/transforms';

import * as PathUtils from '../path-utils';

import type { State, Intersection, Path, Selection } from '../types';

export const setSelection = (
  state: State,
  intersections: readonly Intersection[],
  selecting: boolean,
): State => {
  const lastInt = intersections[intersections.length - 1];
  const secondLastInt = intersections[intersections.length - 2];

  if (lastInt?.type === 'content') {
    let newFocus: { path: Path; offset: number } | null = null;
    traverseNode(
      state.row,
      {
        exit(node, path) {
          if (node.id === lastInt.id) {
            newFocus = {
              path: path.slice(0, -1),
              offset: path[path.length - 1],
            };
            if (lastInt.side === 'right') {
              newFocus.offset += 1;
            }
          }
        },
      },
      [],
    );
    if (newFocus) {
      return {
        ...state,
        selection: selecting
          ? {
              anchor: state.selection.anchor,
              focus: newFocus,
            }
          : {
              anchor: newFocus,
              focus: newFocus,
            },
      };
    }
  } else if (lastInt?.type === 'padding' && secondLastInt?.type === 'content') {
    let newFocus: { path: Path; offset: number } | null = null;
    traverseNode(
      state.row,
      {
        exit(node, path) {
          if (node.id === secondLastInt.id && 'children' in node) {
            newFocus = {
              path: path,
              // TODO: make the Intersection type more consistent
              offset: lastInt.flag === 'start' ? 0 : node.children.length,
            };
          }
        },
      },
      [],
    );
    if (newFocus) {
      return {
        ...state,
        selection: selecting
          ? {
              anchor: state.selection.anchor,
              focus: newFocus,
            }
          : {
              anchor: newFocus,
              focus: newFocus,
            },
      };
    }
  }

  return state;
};

// Whether `point` is a place the cursor can be: an offset within a row.
const isValidPoint = (
  state: State,
  point: Selection['anchor'] | Selection['focus'],
): boolean => {
  const node = PathUtils.getNodeAtPath(state.row, point.path);
  return (
    node?.type === 'row' &&
    Number.isInteger(point.offset) &&
    point.offset >= 0 &&
    point.offset <= node.children.length
  );
};

/**
 * Sets the selection to `selection`, e.g. one an app builds with
 * `SelectionUtils.makeRangeSelection`. Returns `state` itself when either end
 * isn't a valid cursor position.
 */
export const selectRange = (state: State, selection: Selection): State => {
  if (!isValidPoint(state, selection.anchor)) {
    return state;
  }
  if (!isValidPoint(state, selection.focus)) {
    return state;
  }
  return { ...state, selection };
};
