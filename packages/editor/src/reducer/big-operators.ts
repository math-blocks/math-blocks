import * as b from '../char/builders';

import type { CharLimits } from '../char/types';

// The big operators that the editor inserts as a 'limits' node, keyed by the
// value of the char that inserts them, the way the macro for `\sum` inserts
// '∑'. The typesetter draws a 'limits' node the way TeX draws `\sum_{i=0}^{n}`:
// in display style, large with its limits above and below, and otherwise at
// text size with its limits beside it. An integral keeps its limits beside it
// in every style, like TeX's `\int`.
const BIG_OPERATORS = [
  '∑', // ∑ \sum
  '∏', // ∏ \prod
  '∫', // ∫ \int
  'lim', // \lim
  'max', // \max
  'min', // \min
];

// The big operators whose inner node is a row of the letters of their name.
// Each one only has a lower limit, such as the condition in
// `\max_{x \in S} f(x)`.
const WORD_BIG_OPERATORS = ['lim', 'max', 'min'];

export const isBigOperatorChar = (value: string): boolean =>
  BIG_OPERATORS.includes(value);

/**
 * Makes the 'limits' node for a big operator, with empty limits. `lim`, `max`
 * and `min` only have a lower limit, and their inner node is a row of the
 * letters of their name, which is what the lexer reads as that name.
 */
export const makeBigOperator = (value: string): CharLimits =>
  WORD_BIG_OPERATORS.includes(value)
    ? b.limits(b.row([...value].map((letter) => b.char(letter))), [])
    : b.limits(b.char(value), [], []);
