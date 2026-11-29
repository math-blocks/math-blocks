import type { Action } from './types';

const PARENS = ['(', ')', '[', ']', '{', '}', '|'] as const;
type Paren = (typeof PARENS)[number];

const isParen = (char: string): char is Paren =>
  (PARENS as readonly string[]).includes(char);

/**
 * Turns `text` into the actions that insert it at the cursor, one per
 * character, the way typing it into `MathEditor` would. A selection is
 * replaced by the first character.
 *
 * Like typing, `-` becomes a minus sign (U+2212), `*` becomes a centered dot
 * (U+00B7), and brackets and `|` become `Parens` actions, which pair up with
 * each other. `\` starts a command and whitespace becomes a `Space` action,
 * which finishes the command, so `\pm ` inserts ± in MathEditor. Outside a
 * command, a space changes nothing. Unlike typing, `/`, `^` and `_` are inserted as they are
 * rather than starting a fraction, an exponent or a subscript.
 *
 * @example
 * textToActions('2x-1').reduce(reducer, state) // inserts 2, x, −, 1
 * textToActions('\\pm ').reduce(reducer, state) // inserts ±
 */
export const textToActions = (text: string): Action[] => {
  const actions: Action[] = [];
  // Iterating a string goes by code point, so a char outside the BMP, such as
  // 𝑥, stays in one piece.
  for (const char of text) {
    if (/^\s$/u.test(char)) {
      actions.push({ type: 'Space' });
    } else if (char === '\\') {
      actions.push({ type: 'Backslash' });
    } else if (isParen(char)) {
      actions.push({ type: 'Parens', char });
    } else if (char === '-') {
      actions.push({ type: 'InsertChar', char: '−' });
    } else if (char === '*') {
      actions.push({ type: 'InsertChar', char: '·' });
    } else {
      actions.push({ type: 'InsertChar', char });
    }
  }
  return actions;
};
