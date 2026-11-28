import * as b from '../../char/builders';
import { isOperator } from '../../char/util';

import * as PathUtils from '../path-utils';
import * as SelectionUtils from '../selection-utils';

import type { State } from '../types';

export const frac = (state: State): State => {
  const { selection, row } = state;
  const { focus } = selection;

  if (!SelectionUtils.isCollapsed(selection)) {
    const { start, end } = SelectionUtils.getPathAndRange(selection);

    const newRow = PathUtils.spliceRowAtPath(
      row,
      focus.path,
      start,
      end,
      (selected) => [b.frac(selected, [])],
    );

    if (newRow !== row) {
      const newFocus = {
        path: [...focus.path, start, 1], // moves cursor into denominator
        offset: 0,
      };

      return {
        ...state,
        row: newRow,
        selection: { anchor: newFocus, focus: newFocus },
      };
    }
  }

  let index = focus.offset - 1;
  const focusRow = PathUtils.getNodeAtPath(row, focus.path);
  while (focusRow?.type === 'row' && index >= 0) {
    const child = focusRow.children[index];

    if (child.type === 'char' && isOperator(child)) {
      break;
    }

    if (child.type === 'limits') {
      break;
    }

    index--;
  }

  index++; // correct index

  if (index !== focus.offset) {
    const start = index;
    const end = focus.offset;

    const newRow = PathUtils.spliceRowAtPath(
      row,
      focus.path,
      start,
      end,
      (numerator) => [b.frac(numerator, [])],
    );

    if (newRow !== row) {
      const newFocus = {
        path: [...focus.path, start, 1], // moves cursor into denominator
        offset: 0,
      };

      return {
        ...state,
        row: newRow,
        selection: { anchor: newFocus, focus: newFocus },
      };
    }
  } else if (
    focusRow?.type === 'row' &&
    SelectionUtils.isCollapsed(selection)
  ) {
    // There's nothing before the cursor to take as the numerator, e.g. at the
    // start of a row or right after '=', so insert an empty fraction and put
    // the cursor in its numerator.
    const newRow = PathUtils.spliceRowAtPath(
      row,
      focus.path,
      focus.offset,
      focus.offset,
      () => [b.frac([], [])],
    );

    if (newRow !== row) {
      const newFocus = {
        path: [...focus.path, focus.offset, 0], // moves cursor into numerator
        offset: 0,
      };

      return {
        ...state,
        row: newRow,
        selection: { anchor: newFocus, focus: newFocus },
      };
    }
  }

  return state;
};
