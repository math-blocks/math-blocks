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
];

export const isBigOperatorChar = (value: string): boolean =>
  BIG_OPERATORS.includes(value);

/**
 * Makes the 'limits' node for a big operator, with empty limits. `lim` only
 * has a lower limit, and its inner node is a row of the letters l, i and m,
 * which is what the lexer reads as `lim`.
 */
export const makeBigOperator = (value: string): CharLimits =>
  value === 'lim'
    ? b.limits(b.row([b.char('l'), b.char('i'), b.char('m')]), [])
    : b.limits(b.char(value), [], []);
