// Math on the clipboard as TeX: what's copied as plain text and read back
// when pasted. The components that copy and paste, such as MathEditor in
// @math-blocks/react, add the platform's own clipboard handling and formats.
import * as Editor from '@math-blocks/editor';

import { parse } from './parser';
import { print } from './printer';

/**
 * The TeX for the selected part of a row, or null when nothing is selected.
 */
export const selectionToTeX = (
  row: Editor.types.CharRow,
  selection: Editor.Selection,
): string | null => {
  const selected = Editor.SelectionUtils.getSelectedRow(row, selection);
  return selected ? print(selected) : null;
};

// The delimiters TeX is often set off by in text, such as the `$…$` and
// `$$…$$` a text selection across a MathRenderer is copied with.
const DELIMITERS: readonly (readonly [string, string])[] = [
  ['$$', '$$'],
  ['\\[', '\\]'],
  ['$', '$'],
  ['\\(', '\\)'],
];

/**
 * The math in pasted text, read as TeX, or null when it isn't TeX the parser
 * understands. Delimiters around the whole text, such as `$…$`, are dropped.
 * Line breaks and tabs count as spaces, as they do in TeX.
 */
export const rowFromClipboard = (text: string): Editor.types.CharRow | null => {
  let tex = text.replace(/\s+/g, ' ').trim();
  for (const [open, close] of DELIMITERS) {
    const inner = tex.slice(open.length, -close.length);
    if (
      tex.length >= open.length + close.length &&
      tex.startsWith(open) &&
      tex.endsWith(close) &&
      // Not text with math in it, such as `$x$ and $y$`.
      !inner.includes(close)
    ) {
      tex = inner.trim();
      break;
    }
  }
  try {
    return parse(tex);
  } catch {
    return null;
  }
};
