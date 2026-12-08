import * as b from '../../char/builders';
import { isOperator } from '../../char/util';

import * as PathUtils from '../path-utils';
import * as SelectionUtils from '../selection-utils';

import type { CharNode } from '../../char/types';
import type { State } from '../types';

// Operators that apply to everything after them, such as ∑ in ∑ᵢ 1, so `/`
// doesn't take them, or their scripts, into the numerator. The large operators
// match the ones the typesetter spaces as TeX's Op atoms.
const LARGE_OPERATORS = [
  '\u2211', // ∑ \sum
  '\u220F', // ∏ \prod
  '\u2210', // ∐ \coprod
  '\u222B', // ∫ \int
  '\u222C', // ∬ \iint
  '\u222D', // ∭ \iiint
  '\u222E', // ∮ \oint
  '\u22C0', // ⋀ \bigwedge
  '\u22C1', // ⋁ \bigvee
  '\u22C2', // ⋂ \bigcap
  '\u22C3', // ⋃ \bigcup
  '\u2A00', // ⨀ \bigodot
  '\u2A01', // ⨁ \bigoplus
  '\u2A02', // ⨂ \bigotimes
  'lim',
  'liminf',
  'limsup',
];

const isLargeOperator = (node: CharNode | undefined): boolean =>
  node?.type === 'limits' ||
  (node?.type === 'char' && LARGE_OPERATORS.includes(node.value));

// Whether children[index] is a large operator, or a script on one. Typing
// `\sum_{i=0}^{n}` makes a ∑ char followed by 'subsup' nodes for its limits.
const isPartOfLargeOperator = (
  children: readonly CharNode[],
  index: number,
): boolean => {
  let i = index;
  while (i >= 0 && children[i].type === 'subsup') {
    i--;
  }
  return isLargeOperator(children[i]);
};

// Characters that end the numerator, along with operators and large
// operators. `isOperator` doesn't include them, because the typesetter would
// space them as operators: the separators aren't operators, and the middle dot
// that `*` inserts (U+00B7) is typeset as it is. It ends the numerator like
// \cdot (U+22C5) and \times do, so typing `1*5/5` puts only the second 5
// over the bar.
const NUMERATOR_STOPS = [',', ';', ':', '\u00B7'];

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
      (isOperator(child) || NUMERATOR_STOPS.includes(child.value))
    ) {
      break;
    }

    if (isPartOfLargeOperator(focusRow.children, index)) {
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
