// A script that builds the quadratic formula,
//
//   x = \frac{-b \pm \sqrt{b^2 - 4ac}}{2a}
//
// one MathEditorHandle call at a time, typing one character per call. Along
// the way it deletes a symbol, types a command (\pm), moves the cursor,
// selects things, and adds a fraction and a square root. The editor-api page
// plays it, and the e2e test checks where it ends up.
import * as Editor from '@math-blocks/editor';
import type { MathEditorHandle } from '@math-blocks/react';

export type Step = {
  // The call, as the page shows it.
  readonly code: string;
  // What the step does, in English.
  readonly note: string;
  readonly run: (editor: MathEditorHandle) => void;
};

// One step per character of `text`, each inserting that character. `note`
// describes them all.
const type = (text: string, note: string): Step[] =>
  [...text].map((char) => ({
    code: `editor.insert('${char}')`,
    note,
    run: (editor) => editor.insert(char),
  }));

// The radicand, b² − 4ac, once the formula is built: the fraction is the
// third node of the top-level row ([2]), its numerator is part 0, the root is
// the fourth node of the numerator (after −, b and ±) and its radicand is part
// 1. It holds b, ², −, 4, a and c.
const RADICAND_PATH = [2, 0, 3, 1];
const RADICAND_LENGTH = 6;

export const QUADRATIC_STEPS: readonly Step[] = [
  ...type('x=', 'Type x and an equals sign.'),
  ...type('-b', 'Type −b. A hyphen becomes a minus sign.'),
  ...type('+', 'Oops: that should be ±.'),
  {
    code: "editor.run('deleteBackward')",
    note: 'Delete the + before the cursor, like Backspace.',
    run: (editor) => editor.run('deleteBackward'),
  },
  {
    code: "editor.apply({ type: 'Backslash' })",
    note: 'Start a command, like typing \\. apply() runs any editor action.',
    run: (editor) => editor.apply({ type: 'Backslash' }),
  },
  ...type('pm', 'Type the command’s name.'),
  {
    code: "editor.apply({ type: 'Space' })",
    note: 'Space finishes the command: \\pm becomes ±.',
    run: (editor) => editor.apply({ type: 'Space' }),
  },
  {
    code: "editor.run('insertSqrt')",
    note: 'Add a square root. The cursor goes inside it.',
    run: (editor) => editor.run('insertSqrt'),
  },
  ...type('b', 'Type the start of the radicand.'),
  {
    code: "editor.run('insertSuperscript')",
    note: 'Add an exponent to b. The cursor goes into it.',
    run: (editor) => editor.run('insertSuperscript'),
  },
  ...type('2', 'Square it.'),
  {
    code: "editor.run('moveRight')",
    note: 'Move right, out of the exponent.',
    run: (editor) => editor.run('moveRight'),
  },
  ...type('-4ac', 'Finish the radicand.'),
  {
    code: "editor.run('moveRight')",
    note: 'Move right, out of the square root.',
    run: (editor) => editor.run('moveRight'),
  },
  {
    code: "editor.run('moveToStart')",
    note: 'Jump to the start of everything.',
    run: (editor) => editor.run('moveToStart'),
  },
  {
    code: "editor.run('moveRight')",
    note: 'Step right, past the x…',
    run: (editor) => editor.run('moveRight'),
  },
  {
    code: "editor.run('moveRight')",
    note: '…and past the equals sign.',
    run: (editor) => editor.run('moveRight'),
  },
  {
    code: "editor.run('extendToEnd')",
    note: 'Select from here to the end: this will be the numerator.',
    run: (editor) => editor.run('extendToEnd'),
  },
  {
    code: "editor.run('insertFraction')",
    note: 'The selection becomes the numerator. The cursor goes in the denominator.',
    run: (editor) => editor.run('insertFraction'),
  },
  ...type('2a', 'Type the denominator.'),
  {
    code: "editor.run('moveUp')",
    note: 'Move up into the numerator.',
    run: (editor) => editor.run('moveUp'),
  },
  {
    code: "editor.run('moveDown')",
    note: 'And back down into the denominator.',
    run: (editor) => editor.run('moveDown'),
  },
  {
    code: `editor.apply({ type: 'SetSelection', selection: makeRangeSelection([${RADICAND_PATH.join(',')}], 0, [${RADICAND_PATH.join(',')}], ${RADICAND_LENGTH}) })`,
    note: 'Select the discriminant, b² − 4ac, by its path in the formula.',
    run: (editor) =>
      editor.apply({
        type: 'SetSelection',
        selection: Editor.SelectionUtils.makeRangeSelection(
          RADICAND_PATH,
          0,
          RADICAND_PATH,
          RADICAND_LENGTH,
        ),
      }),
  },
  {
    code: "editor.run('moveToEnd')",
    note: 'Done. Move the cursor to the end.',
    run: (editor) => editor.run('moveToEnd'),
  },
];

// What Tex.print gives for the finished formula. Tex.print writes the minus
// sign as '-'.
export const QUADRATIC_TEX = 'x=\\frac{-b\\pm\\sqrt{b^{2}-4ac}}{2a}';
