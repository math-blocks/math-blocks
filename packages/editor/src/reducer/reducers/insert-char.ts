import { getId } from '@math-blocks/core';

import * as builders from '../../char/builders';
import { isBigOperatorChar, makeBigOperator } from '../big-operators';
import * as PathUtils from '../path-utils';
import * as SelectionUtils from '../selection-utils';

import type { CharAtom } from '../../char/types';
import type { State } from '../types';

export const insertChar = (state: State, char: string): State => {
  const { row, selection } = state;
  const isBigOperator = isBigOperatorChar(char);
  const newNode = isBigOperator ? makeBigOperator(char) : builders.char(char);

  const { start, end, path } = SelectionUtils.getPathAndRange(selection);

  let composedChar: CharAtom | null = null;
  if (start === end && end > 0) {
    const prevNode = row.children[end - 1];
    if (char === '=' && prevNode.type === 'char' && prevNode.value === '<') {
      composedChar = {
        id: getId(),
        type: 'char',
        value: '\u2264',
        style: {},
        composition: [prevNode, builders.char('=')],
      };
    } else if (
      char === '=' &&
      prevNode.type === 'char' &&
      prevNode.value === '>'
    ) {
      composedChar = {
        id: getId(),
        type: 'char',
        value: '\u2265',
        style: {},
        composition: [prevNode, builders.char('=')],
      };
    }
  }

  // A composed char, such as '≤' from '<' and '=', replaces the char before
  // the cursor.
  const newRow = composedChar
    ? PathUtils.spliceRowAtPath(row, path, start - 1, end, () => [composedChar])
    : PathUtils.spliceRowAtPath(row, path, start, end, () => [newNode]);

  if (newRow === row) {
    console.log('row update failed');
    return state;
  }

  // A big operator puts the cursor in its lower limit.
  const newFocus = isBigOperator
    ? { path: [...path, start, 0], offset: 0 }
    : { path: path, offset: composedChar ? start : start + 1 };

  return {
    ...state,
    row: newRow,
    selection: { anchor: newFocus, focus: newFocus },
  };
};
