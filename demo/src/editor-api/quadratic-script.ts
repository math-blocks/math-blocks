// A script that builds the quadratic formula,
//
//   x = \frac{-b \pm \sqrt{b^2 - 4ac}}{2a}
//
// one MathEditorHandle call at a time. Along the way it inserts and deletes
// symbols, moves the cursor, selects things, adds a fraction and a square
// root, and undoes and redoes a change. The editor-api page plays it, and the
// e2e test checks where it ends up.
import * as Editor from '@math-blocks/editor';
import type { MathEditorHandle } from '@math-blocks/react';

export type Step = {
  // The call, as the page's log shows it.
  readonly code: string;
  // What the step does, in English.
  readonly note: string;
  readonly run: (editor: MathEditorHandle) => void;
};

// The radicand, b² − 4ac, once the formula is built: the fraction is the
// third node of the top-level row ([2]), its numerator is part 0, the root is
// the fourth node of the numerator (after −, b and ±) and its radicand is part
// 1. It holds b, ², −, 4, a and c.
const RADICAND_PATH = [2, 0, 3, 1];
const RADICAND_LENGTH = 6;

export const QUADRATIC_STEPS: readonly Step[] = [
  {
    code: "editor.insert('x=')",
    note: 'Type x and an equals sign.',
    run: (editor) => editor.insert('x='),
  },
  {
    code: "editor.insert('-b')",
    note: 'Text goes in at the cursor. A hyphen becomes a minus sign.',
    run: (editor) => editor.insert('-b'),
  },
  {
    code: "editor.insert('+')",
    note: 'Oops: that should be ±.',
    run: (editor) => editor.insert('+'),
  },
  {
    code: 'editor.deleteBackward()',
    note: 'Delete the + before the cursor, like Backspace.',
    run: (editor) => editor.deleteBackward(),
  },
  {
    code: "editor.insert('±')",
    note: 'Any symbol can be inserted.',
    run: (editor) => editor.insert('±'),
  },
  {
    code: 'editor.insertSqrt()',
    note: 'Add a square root. The cursor goes inside it.',
    run: (editor) => editor.insertSqrt(),
  },
  {
    code: "editor.insert('b')",
    note: 'Type the start of the radicand.',
    run: (editor) => editor.insert('b'),
  },
  {
    code: 'editor.insertSuperscript()',
    note: 'Add an exponent to b. The cursor goes into it.',
    run: (editor) => editor.insertSuperscript(),
  },
  {
    code: "editor.insert('2')",
    note: 'Square it.',
    run: (editor) => editor.insert('2'),
  },
  {
    code: 'editor.moveRight()',
    note: 'Move right, out of the exponent.',
    run: (editor) => editor.moveRight(),
  },
  {
    code: "editor.insert('-4ac')",
    note: 'Finish the radicand.',
    run: (editor) => editor.insert('-4ac'),
  },
  {
    code: 'editor.moveRight()',
    note: 'Move right, out of the square root.',
    run: (editor) => editor.moveRight(),
  },
  {
    code: "editor.moveToStart('top')",
    note: 'Jump to the start of everything.',
    run: (editor) => editor.moveToStart('top'),
  },
  {
    code: 'editor.moveRight()',
    note: 'Step right, past the x…',
    run: (editor) => editor.moveRight(),
  },
  {
    code: 'editor.moveRight()',
    note: '…and past the equals sign.',
    run: (editor) => editor.moveRight(),
  },
  {
    code: "editor.moveToEnd('top', { extend: true })",
    note: 'Select from here to the end: this will be the numerator.',
    run: (editor) => editor.moveToEnd('top', { extend: true }),
  },
  {
    code: 'editor.insertFraction()',
    note: 'The selection becomes the numerator. The cursor goes in the denominator.',
    run: (editor) => editor.insertFraction(),
  },
  {
    code: "editor.insert('b2a')",
    note: 'Type the denominator, with a stray b at the start.',
    run: (editor) => editor.insert('b2a'),
  },
  {
    code: 'editor.moveToStart()',
    note: 'Move to the start of the denominator, the row the cursor is in.',
    run: (editor) => editor.moveToStart(),
  },
  {
    code: 'editor.deleteForward()',
    note: 'Delete the b after the cursor, like the Delete key.',
    run: (editor) => editor.deleteForward(),
  },
  {
    code: 'editor.undo()',
    note: 'Undo brings the b back…',
    run: (editor) => editor.undo(),
  },
  {
    code: 'editor.redo()',
    note: '…and redo deletes it again.',
    run: (editor) => editor.redo(),
  },
  {
    code: 'editor.moveUp()',
    note: 'Move up into the numerator.',
    run: (editor) => editor.moveUp(),
  },
  {
    code: 'editor.moveDown()',
    note: 'And back down into the denominator.',
    run: (editor) => editor.moveDown(),
  },
  {
    code: `editor.select(makeSelection2([${RADICAND_PATH.join(',')}], 0, [${RADICAND_PATH.join(',')}], ${RADICAND_LENGTH}))`,
    note: 'Select the discriminant, b² − 4ac, by its path in the formula.',
    run: (editor) =>
      editor.select(
        Editor.SelectionUtils.makeSelection2(
          RADICAND_PATH,
          0,
          RADICAND_PATH,
          RADICAND_LENGTH,
        ),
      ),
  },
  {
    code: "editor.moveToEnd('top')",
    note: 'Done. Move the cursor to the end.',
    run: (editor) => editor.moveToEnd('top'),
  },
];

// What Tex.print gives for the finished formula. Tex.print writes the minus
// sign as '-'.
export const QUADRATIC_TEX = 'x=\\frac{-b\\pm\\sqrt{b^{2}-4ac}}{2a}';
