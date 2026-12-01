import type { Action } from './types';

const PARENS = ['(', ')', '[', ']', '{', '}', '|'] as const;
type Paren = (typeof PARENS)[number];

const isParen = (char: string): char is Paren =>
  (PARENS as readonly string[]).includes(char);

/**
 * The action that typing `char`, one character, into `MathEditor` does.
 *
 * Like typing, `-` becomes a minus sign (U+2212), `*` becomes a centered dot
 * (U+00B7), and brackets and `|` become `Parens` actions, which pair up with
 * each other. `\` becomes a `Backslash` action, which starts a command, and
 * whitespace a `Space` action, which finishes it; outside a command, a space
 * changes nothing. Unlike typing, `/`, `^` and `_` are inserted as they are
 * rather than starting a fraction, an exponent or a subscript.
 */
export const charToAction = (char: string): Action => {
  if (/^\s$/u.test(char)) {
    return { type: 'Space' };
  }
  if (char === '\\') {
    return { type: 'Backslash' };
  }
  if (isParen(char)) {
    return { type: 'Parens', char };
  }
  if (char === '-') {
    return { type: 'InsertChar', char: '\u2212' };
  }
  if (char === '*') {
    return { type: 'InsertChar', char: '\u00B7' };
  }
  return { type: 'InsertChar', char };
};

/**
 * Turns `text` into the actions that insert it at the cursor, one per
 * character, the way typing it into `MathEditor` would. Each character maps
 * as `charToAction` maps it, so `\pm ` inserts ± in MathEditor. A selection
 * is replaced by the first character.
 *
 * @example
 * textToActions('2x-1').reduce(reducer, state) // inserts 2, x, −, 1
 * textToActions('\\pm ').reduce(reducer, state) // inserts ±
 */
export const textToActions = (text: string): Action[] =>
  // Spreading a string goes by code point, so a char outside the BMP, such as
  // 𝑥, stays in one piece.
  [...text].map(charToAction);
