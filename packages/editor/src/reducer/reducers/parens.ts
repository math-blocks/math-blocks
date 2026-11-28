import * as b from '../../char/builders';
import { CharDelimited } from '../../char/types';

import * as PathUtils from '../path-utils';
import * as SelectionUtils from '../selection-utils';

import type { State } from '../types';

const leftGlyphMap = {
  '(': '(',
  ')': '(',
  '{': '{',
  '}': '{',
  '[': '[',
  ']': '[',
  '|': '|',
};

const rightGlyphMap = {
  '(': ')',
  ')': ')',
  '{': '}',
  '}': '}',
  '[': ']',
  ']': ']',
  '|': '|',
};

export const parens = (
  state: State,
  char: '(' | ')' | '[' | ']' | '{' | '}' | '|',
): State => {
  const { selection, row } = state;
  const { focus } = selection;

  if (!SelectionUtils.isCollapsed(selection)) {
    // Replaces the selection with a parens node.
    const { start, end } = SelectionUtils.getPathAndRange(selection);

    const newRow = PathUtils.spliceRowAtPath(
      row,
      focus.path,
      start,
      end,
      (selected) => [
        b.delimited(
          selected,
          b.char(leftGlyphMap[char]),
          b.char(rightGlyphMap[char]),
        ),
      ],
    );

    if (newRow !== row) {
      const newFocus =
        leftGlyphMap[char] === char
          ? {
              path: [...focus.path, start, 0],
              offset: 0,
            }
          : {
              ...focus,
              offset: start + 1, // move the right of the parens
            };

      return {
        ...state,
        row: newRow,
        selection: { anchor: newFocus, focus: newFocus },
      };
    }
  }

  const focusRow = PathUtils.getNodeAtPath(row, focus.path);
  if (focusRow?.type === 'row') {
    // If we're inside a delimited node with a pending paren and `char` matches
    // the pending paren, update the contents of the delimited and its parent and
    // set `pending: false` on the delimited.
    if (focus.path.length > 0) {
      const parentNode = PathUtils.getNodeAtPath(row, focus.path.slice(0, -1));
      if (parentNode?.type === 'delimited') {
        const grandparentPath = focus.path.slice(0, -2);
        const grandparentIndex = focus.path[focus.path.length - 2];
        if (parentNode.leftDelim.pending && leftGlyphMap[char] === char) {
          const newRow = PathUtils.updateRowAtPath(
            row,
            grandparentPath,
            (node) => {
              const inner = parentNode.children[0];
              const beforeLeftParen = inner.children.slice(0, focus.offset);
              const afterLeftParen = inner.children.slice(focus.offset);
              const newParens: CharDelimited = {
                ...parentNode,
                children: [b.row(afterLeftParen)],
                leftDelim: {
                  ...parentNode.leftDelim,
                  pending: false,
                },
              };
              return {
                ...node,
                children: [
                  ...beforeLeftParen,
                  newParens,
                  ...node.children.slice(1),
                ],
              };
            },
          );

          const newFocus = {
            path: [...grandparentPath, focus.offset, 0],
            offset: 0,
          };

          return {
            ...state,
            row: newRow,
            selection: { anchor: newFocus, focus: newFocus },
          };
        }
        if (parentNode.rightDelim.pending && rightGlyphMap[char] === char) {
          const newRow = PathUtils.updateRowAtPath(
            row,
            grandparentPath,
            (node) => {
              const inner = parentNode.children[0];
              const beforeRightParen = inner.children.slice(0, focus.offset);
              const afterRightParen = inner.children.slice(focus.offset);
              const newParens: CharDelimited = {
                ...parentNode,
                children: [b.row(beforeRightParen)],
                rightDelim: {
                  ...parentNode.rightDelim,
                  pending: false,
                },
              };
              return {
                ...node,
                children: [
                  ...node.children.slice(0, -1),
                  newParens,
                  ...afterRightParen,
                ],
              };
            },
          );

          const newFocus = {
            path: [...grandparentPath],
            offset: grandparentIndex + 1,
          };

          return {
            ...state,
            row: newRow,
            selection: { anchor: newFocus, focus: newFocus },
          };
        }
      }
    }

    // A closing paren wraps everything before the cursor, with a pending
    // opening paren. An opening paren wraps everything after it, with a
    // pending closing paren.
    const isRight = rightGlyphMap[char] === char;
    const [start, end] = isRight
      ? [0, focus.offset]
      : [focus.offset, focusRow.children.length];
    const newRow = PathUtils.spliceRowAtPath(
      row,
      focus.path,
      start,
      end,
      (wrapped) => [
        b.delimited(
          wrapped,
          b.char(leftGlyphMap[char], isRight),
          b.char(rightGlyphMap[char], leftGlyphMap[char] === char),
        ),
      ],
    );

    if (newRow !== row) {
      const newFocus =
        leftGlyphMap[char] === char
          ? {
              path: [...focus.path, focus.offset, 0],
              offset: 0,
            }
          : {
              path: focus.path,
              offset: 1,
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
