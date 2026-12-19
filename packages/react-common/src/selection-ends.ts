// The rules for dragging one end of a selection with a handle: plain editor
// logic that MathEditor in @math-blocks/react and in
// @math-blocks/react-native share.
import type * as Editor from '@math-blocks/editor';

type Caret = Editor.Selection['anchor'];

/** Which end of a selection a handle is for. */
export type SelectionSide = 'start' | 'end';

/**
 * Compares two carets in reading order.
 *
 * A caret's path and offset, read as one list, sort like the document: a
 * caret inside node i of a row comes after offset i of that row, and before
 * offset i + 1.
 *
 * @returns A negative number when `a` comes first, a positive one when `b`
 *   does, and 0 when they're the same caret.
 */
export const compareCarets = (a: Caret, b: Caret): number => {
  const x = [...a.path, a.offset];
  const y = [...b.path, b.offset];
  for (let i = 0; i < Math.min(x.length, y.length); i++) {
    if (x[i] !== y[i]) {
      return x[i] - y[i];
    }
  }
  return x.length - y.length;
};

/**
 * Keeps a dragged end of the selection from reaching or crossing the other
 * one, as iOS's text selection does: once it does, the selection is the one
 * node next to the other end, on the dragged end's side.
 *
 * @param selection The selection after the drag, whose focus is the dragged
 *   end and whose anchor is the other one.
 * @param side Which end the focus is: the start or the end of the selection.
 * @returns The selection to use instead, or null when the ends are still
 *   apart and `selection` stands.
 */
export const keepEndsApart = (
  selection: Editor.Selection,
  side: SelectionSide,
): Editor.Selection | null => {
  const { anchor, focus } = selection;
  const order = compareCarets(focus, anchor);
  if (side === 'end' ? order > 0 : order < 0) {
    return null;
  }
  return {
    anchor,
    focus: {
      path: anchor.path,
      offset: anchor.offset + (side === 'end' ? 1 : -1),
    },
  };
};
