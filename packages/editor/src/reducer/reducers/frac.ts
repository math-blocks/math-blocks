import * as b from '../../char/builders';
import { isOperator } from '../../char/util';

import * as PathUtils from '../path-utils';
import * as SelectionUtils from '../selection-utils';

import type { State } from '../types';

// Separators that end the numerator, along with operators and large
// operators. They aren't operators, so `isOperator` doesn't include them: the
// typesetter would put space on both sides of them.
const SEPARATORS = [',', ';', ':'];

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

    if (
      child.type === 'char' &&
      (isOperator(child) || SEPARATORS.includes(child.value))
    ) {
      break;
    }

    if (child.type === 'limits') {
      break;
    }

    index--;
  }

  index++; // correct index

  // With nothing before the cursor to take as the numerator, e.g. at the start
  // of a row or right after '=', start === end: this inserts an empty fraction
  // and puts the cursor in its numerator instead of its denominator.
  if (
    focusRow?.type === 'row' &&
    (index !== focus.offset || SelectionUtils.isCollapsed(selection))
  ) {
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
        // The denominator, or the numerator when it's empty.
        path: [...focus.path, start, start === end ? 0 : 1],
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
