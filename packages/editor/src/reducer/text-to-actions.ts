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
 * each other. Unlike typing, `/`, `^`, `_` and `\` are inserted as they are
 * rather than starting a fraction, an exponent, a subscript or a command, and
 * whitespace is skipped.
 *
 * @example
 * textToActions('2x-1').reduce(reducer, state) // inserts 2, x, −, 1
 */
export const textToActions = (text: string): Action[] => {
  const actions: Action[] = [];
  // Iterating a string goes by code point, so a char outside the BMP, such as
  // 𝑥, stays in one piece.
  for (const char of text) {
    if (/^\s$/u.test(char)) {
      continue;
    }
    if (isParen(char)) {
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
